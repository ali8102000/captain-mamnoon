BEGIN;

ALTER TABLE public.service_requests
  ADD COLUMN IF NOT EXISTS extra_stops jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.service_requests
  ADD CONSTRAINT service_requests_extra_stops_array_check
  CHECK (CASE WHEN jsonb_typeof(extra_stops) = 'array' THEN jsonb_array_length(extra_stops) <= 3 ELSE false END);

CREATE TABLE IF NOT EXISTS public.trip_change_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.service_requests(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_user uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  change_type text NOT NULL CHECK (change_type IN ('destination','second_destination','trip_options')),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected','applied','expired')),
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '10 minutes'),
  responded_at timestamptz,
  applied_at timestamptz,
  CHECK (created_by <> target_user),
  CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS trip_change_proposals_request_created_idx
  ON public.trip_change_proposals(request_id, created_at DESC);
CREATE INDEX IF NOT EXISTS trip_change_proposals_target_status_idx
  ON public.trip_change_proposals(target_user, status, expires_at);
CREATE UNIQUE INDEX IF NOT EXISTS trip_change_one_pending_per_request_idx
  ON public.trip_change_proposals(request_id) WHERE status = 'pending';

ALTER TABLE public.trip_change_proposals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trip_change_proposals FROM anon, authenticated;
GRANT SELECT ON public.trip_change_proposals TO authenticated;
GRANT ALL ON public.trip_change_proposals TO service_role;

DROP POLICY IF EXISTS trip_change_proposals_participant_select ON public.trip_change_proposals;
CREATE POLICY trip_change_proposals_participant_select
  ON public.trip_change_proposals FOR SELECT TO authenticated
  USING (
    created_by = auth.uid() OR target_user = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.service_requests r
      WHERE r.id = request_id AND (r.customer_id = auth.uid() OR r.provider_id = auth.uid())
    )
  );

CREATE OR REPLACE FUNCTION public.submit_trip_change_proposal(
  _request_id uuid, _change_type text, _payload jsonb
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_request public.service_requests%ROWTYPE;
  v_target uuid;
  v_id uuid;
  v_keys text[];
  v_stops jsonb;
  v_hours numeric;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
  IF _request_id IS NULL OR _change_type IS NULL OR _change_type NOT IN ('destination','second_destination','trip_options')
     OR _payload IS NULL OR jsonb_typeof(_payload) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'invalid_trip_change_payload';
  END IF;

  SELECT * INTO v_request
  FROM public.service_requests
  WHERE id = _request_id
  FOR UPDATE;
  IF NOT FOUND OR v_request.provider_id IS NULL
     OR v_request.status::text NOT IN ('accepted','in_progress') THEN
    RAISE EXCEPTION 'trip_change_request_unavailable';
  END IF;

  UPDATE public.trip_change_proposals
  SET status = 'expired'
  WHERE request_id = _request_id AND status = 'pending' AND expires_at <= now();

  IF auth.uid() = v_request.customer_id THEN
    v_target := v_request.provider_id;
  ELSIF auth.uid() = v_request.provider_id THEN
    v_target := v_request.customer_id;
  ELSE
    RAISE EXCEPTION 'trip_change_not_participant';
  END IF;

  SELECT array_agg(k) INTO v_keys FROM jsonb_object_keys(_payload) AS keys(k);
  IF v_request.type::text = 'service' THEN
    IF v_request.provider_role IS DISTINCT FROM 'worker' THEN
      RAISE EXCEPTION 'trip_change_requires_usta_provider';
    END IF;
    IF _change_type <> 'trip_options'
       OR NOT (v_keys <@ ARRAY['extra_work_hours','extra_stops']::text[]) THEN
      RAISE EXCEPTION 'invalid_service_change_fields';
    END IF;
    IF NOT (_payload ? 'extra_work_hours') AND NOT (_payload ? 'extra_stops') THEN
      RAISE EXCEPTION 'empty_service_change';
    END IF;
    IF _payload ? 'extra_work_hours' THEN
      v_hours := CASE WHEN jsonb_typeof(_payload->'extra_work_hours') = 'number'
        THEN (_payload->>'extra_work_hours')::numeric ELSE NULL END;
      IF v_hours IS NULL OR v_hours < 0.5 OR v_hours > 8 OR mod(v_hours * 2, 1) <> 0 THEN
        RAISE EXCEPTION 'invalid_extra_work_hours';
      END IF;
    END IF;
    IF _payload ? 'extra_stops' THEN
      v_stops := _payload->'extra_stops';
      IF jsonb_typeof(v_stops) IS DISTINCT FROM 'array'
         OR jsonb_array_length(v_stops) NOT BETWEEN 1 AND 3
         OR EXISTS (
           SELECT 1 FROM jsonb_array_elements(v_stops) AS items(s)
           WHERE jsonb_typeof(s) <> 'object'
             OR length(trim(coalesce(s->>'label',''))) NOT BETWEEN 1 AND 300
             OR jsonb_typeof(s->'lat') IS DISTINCT FROM 'number'
             OR jsonb_typeof(s->'lng') IS DISTINCT FROM 'number'
             OR (s->>'lat')::numeric NOT BETWEEN -90 AND 90
             OR (s->>'lng')::numeric NOT BETWEEN -180 AND 180
         ) THEN RAISE EXCEPTION 'invalid_service_extra_stops'; END IF;
    END IF;
  ELSIF v_request.type::text = 'taxi' THEN
    IF _change_type = 'destination' THEN
      IF NOT (v_keys <@ ARRAY['dest_text','dest_lat','dest_lng']::text[])
         OR length(trim(coalesce(_payload->>'dest_text',''))) NOT BETWEEN 1 AND 300
         OR jsonb_typeof(_payload->'dest_lat') IS DISTINCT FROM 'number'
         OR jsonb_typeof(_payload->'dest_lng') IS DISTINCT FROM 'number'
         OR (_payload->>'dest_lat')::numeric NOT BETWEEN -90 AND 90
         OR (_payload->>'dest_lng')::numeric NOT BETWEEN -180 AND 180 THEN
        RAISE EXCEPTION 'invalid_trip_destination';
      END IF;
    ELSIF _change_type = 'second_destination' THEN
      v_stops := _payload->'extra_stops';
      IF cardinality(v_keys) <> 1 OR v_keys[1] <> 'extra_stops'
         OR jsonb_typeof(v_stops) IS DISTINCT FROM 'array'
         OR jsonb_array_length(v_stops) NOT BETWEEN 1 AND 3
         OR EXISTS (
           SELECT 1 FROM jsonb_array_elements(v_stops) AS items(s)
           WHERE jsonb_typeof(s) <> 'object'
             OR length(trim(coalesce(s->>'label',''))) NOT BETWEEN 1 AND 300
             OR jsonb_typeof(s->'lat') IS DISTINCT FROM 'number'
             OR jsonb_typeof(s->'lng') IS DISTINCT FROM 'number'
             OR (s->>'lat')::numeric NOT BETWEEN -90 AND 90
             OR (s->>'lng')::numeric NOT BETWEEN -180 AND 180
         ) THEN RAISE EXCEPTION 'invalid_trip_extra_stops'; END IF;
    ELSE
      IF NOT (v_keys <@ ARRAY['trip_type','extra_minutes']::text[])
         OR NOT (_payload ? 'trip_type' OR _payload ? 'extra_minutes')
         OR (_payload ? 'trip_type' AND coalesce(_payload->>'trip_type','') NOT IN ('one_way','round_trip','second_trip','stop'))
         OR (_payload ? 'extra_minutes' AND (
           jsonb_typeof(_payload->'extra_minutes') IS DISTINCT FROM 'number'
           OR (_payload->>'extra_minutes')::numeric <> trunc((_payload->>'extra_minutes')::numeric)
           OR (_payload->>'extra_minutes')::numeric NOT BETWEEN 0 AND 120
           OR mod((_payload->>'extra_minutes')::numeric,5) <> 0
         )) THEN RAISE EXCEPTION 'invalid_trip_options'; END IF;
    END IF;
  ELSE
    RAISE EXCEPTION 'unsupported_trip_change_type';
  END IF;

  INSERT INTO public.trip_change_proposals(request_id,created_by,target_user,change_type,payload)
  VALUES (_request_id,auth.uid(),v_target,_change_type,_payload)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_trip_change_proposal(
  _proposal_id uuid, _decision text, _reason text DEFAULT NULL
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_proposal public.trip_change_proposals%ROWTYPE;
  v_request public.service_requests%ROWTYPE;
  v_request_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
  IF _decision NOT IN ('approved','rejected') THEN RAISE EXCEPTION 'invalid_trip_change_decision'; END IF;
  SELECT request_id INTO v_request_id FROM public.trip_change_proposals WHERE id = _proposal_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'trip_change_proposal_unavailable'; END IF;
  SELECT * INTO v_request FROM public.service_requests WHERE id = v_request_id FOR UPDATE;
  IF NOT FOUND OR v_request.status::text NOT IN ('accepted','in_progress')
     OR NOT (v_request.customer_id = auth.uid() OR v_request.provider_id = auth.uid()) THEN
    RAISE EXCEPTION 'trip_change_request_unavailable';
  END IF;
  SELECT * INTO v_proposal FROM public.trip_change_proposals
  WHERE id = _proposal_id AND request_id = v_request_id FOR UPDATE;
  IF NOT FOUND OR v_proposal.target_user <> auth.uid() OR v_proposal.status <> 'pending'
     OR v_proposal.expires_at <= now() THEN
    RAISE EXCEPTION 'trip_change_proposal_unavailable';
  END IF;
  IF NOT (v_request.customer_id = auth.uid() OR v_request.provider_id = auth.uid()) THEN
    RAISE EXCEPTION 'trip_change_request_unavailable';
  END IF;
  UPDATE public.trip_change_proposals
  SET status = _decision,
      reason = CASE WHEN _decision = 'rejected' THEN left(trim(coalesce(_reason,'تم رفض التعديل')),500) ELSE NULL END,
      responded_at = now()
  WHERE id = _proposal_id;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.finalize_trip_change_proposal(
  _proposal_id uuid,
  _distance_km numeric,
  _duration_min numeric,
  _price_estimate numeric,
  _fare_breakdown jsonb,
  _is_intercity boolean
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_proposal public.trip_change_proposals%ROWTYPE;
  v_request public.service_requests%ROWTYPE;
  v_request_id uuid;
  v_payload jsonb;
BEGIN
  SELECT request_id INTO v_request_id FROM public.trip_change_proposals WHERE id = _proposal_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'approved_trip_change_unavailable'; END IF;
  SELECT * INTO v_request FROM public.service_requests WHERE id = v_request_id FOR UPDATE;
  IF NOT FOUND OR v_request.status::text NOT IN ('accepted','in_progress')
     OR v_request.provider_id IS NULL THEN
    RAISE EXCEPTION 'trip_change_request_unavailable';
  END IF;
  SELECT * INTO v_proposal FROM public.trip_change_proposals
  WHERE id = _proposal_id AND request_id = v_request_id FOR UPDATE;
  IF NOT FOUND OR v_proposal.status <> 'approved' OR v_proposal.expires_at <= now() THEN
    RAISE EXCEPTION 'approved_trip_change_unavailable';
  END IF;
  v_payload := v_proposal.payload;

  IF v_request.type::text = 'service' THEN
    IF v_request.provider_role IS DISTINCT FROM 'worker' THEN
      RAISE EXCEPTION 'trip_change_requires_usta_provider';
    END IF;
    IF v_payload ? 'extra_work_hours' THEN
      UPDATE public.service_requests
      SET work_hours = coalesce(work_hours,0) + (v_payload->>'extra_work_hours')::numeric,
          updated_at = now()
      WHERE id = v_request.id;
    END IF;
    IF v_payload ? 'extra_stops' THEN
      UPDATE public.service_requests
      SET extra_stops = v_payload->'extra_stops', updated_at = now()
      WHERE id = v_request.id;
    END IF;
  ELSIF v_request.type::text = 'taxi' THEN
    IF _distance_km IS NULL OR _distance_km <= 0 OR _duration_min IS NULL OR _duration_min <= 0
       OR _is_intercity IS NULL THEN RAISE EXCEPTION 'invalid_route_result'; END IF;
    UPDATE public.service_requests
    SET dest_text = CASE WHEN v_proposal.change_type = 'destination' THEN v_payload->>'dest_text' ELSE dest_text END,
        dest_lat = CASE WHEN v_proposal.change_type = 'destination' THEN (v_payload->>'dest_lat')::numeric ELSE dest_lat END,
        dest_lng = CASE WHEN v_proposal.change_type = 'destination' THEN (v_payload->>'dest_lng')::numeric ELSE dest_lng END,
        extra_stops = CASE WHEN v_proposal.change_type = 'second_destination' THEN v_payload->'extra_stops' ELSE extra_stops END,
        trip_type = coalesce(v_payload->>'trip_type',trip_type),
        extra_minutes = coalesce((v_payload->>'extra_minutes')::integer,extra_minutes),
        distance_km = _distance_km,
        duration_min = _duration_min,
        price_estimate = coalesce(_price_estimate,price_estimate),
        fare_breakdown = coalesce(_fare_breakdown,fare_breakdown),
        is_intercity = _is_intercity,
        updated_at = now()
    WHERE id = v_request.id;
  ELSE
    RAISE EXCEPTION 'unsupported_trip_change_type';
  END IF;

  UPDATE public.trip_change_proposals
  SET status = 'applied', applied_at = now()
  WHERE id = _proposal_id AND status = 'approved';
  IF NOT FOUND THEN RAISE EXCEPTION 'trip_change_already_finalized'; END IF;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_trip_change_proposal(uuid,text,jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.respond_trip_change_proposal(uuid,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.finalize_trip_change_proposal(uuid,numeric,numeric,numeric,jsonb,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_trip_change_proposal(uuid,text,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.respond_trip_change_proposal(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_trip_change_proposal(uuid,numeric,numeric,numeric,jsonb,boolean) TO service_role;

COMMIT;
