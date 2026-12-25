-- Baly-aligned taxi no-show handling: wait five minutes after arrival,
-- attempt to contact the customer, then release the request for fresh dispatch.
-- This is a provider release, not a provider cancellation, so no cancellation
-- penalty is assessed for a customer no-show.

CREATE TABLE IF NOT EXISTS public.provider_no_show_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.service_requests(id) ON DELETE RESTRICT,
  provider_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  contact_attempted_at timestamptz NOT NULL DEFAULT now(),
  reason text NOT NULL CHECK (length(btrim(reason)) >= 2),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (request_id, provider_id)
);

ALTER TABLE public.provider_no_show_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS provider_no_show_reports_participant_read
  ON public.provider_no_show_reports;
CREATE POLICY provider_no_show_reports_participant_read
  ON public.provider_no_show_reports
  FOR SELECT TO authenticated
  USING (
    provider_id = auth.uid()
    OR public.has_admin_access(auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.service_requests r
      WHERE r.id = provider_no_show_reports.request_id
        AND r.customer_id = auth.uid()
    )
  );

REVOKE INSERT, UPDATE, DELETE ON public.provider_no_show_reports
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.provider_no_show_reports TO authenticated;

CREATE OR REPLACE FUNCTION public.provider_report_taxi_customer_no_show(
  _request_id uuid,
  _contact_attempted boolean,
  _reason text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_request public.service_requests%ROWTYPE;
  v_reason text := nullif(left(btrim(coalesce(_reason, '')), 300), '');
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;
  IF _contact_attempted IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'customer_contact_attempt_required';
  END IF;
  IF v_reason IS NULL OR length(v_reason) < 2 THEN
    RAISE EXCEPTION 'no_show_reason_required';
  END IF;

  SELECT * INTO v_request
  FROM public.service_requests
  WHERE id = _request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'request_not_found';
  END IF;
  IF v_request.provider_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  IF v_request.type::text <> 'taxi' THEN
    RAISE EXCEPTION 'no_show_taxi_only';
  END IF;
  IF v_request.status::text <> 'accepted' THEN
    RAISE EXCEPTION 'invalid_no_show_status';
  END IF;
  IF v_request.provider_arrived_at IS NULL THEN
    RAISE EXCEPTION 'provider_arrival_required';
  END IF;
  IF v_request.provider_arrived_at > now() - interval '5 minutes' THEN
    RAISE EXCEPTION 'no_show_wait_period_not_elapsed';
  END IF;
  IF v_request.started_at IS NOT NULL OR v_request.completed_at IS NOT NULL THEN
    RAISE EXCEPTION 'taxi_trip_already_started';
  END IF;

  INSERT INTO public.provider_no_show_reports (
    request_id, provider_id, contact_attempted_at, reason
  )
  VALUES (_request_id, auth.uid(), now(), v_reason)
  ON CONFLICT (request_id, provider_id) DO NOTHING;

  PERFORM set_config('mamnoon.allow_provider_request_transition', 'true', true);
  UPDATE public.service_requests
  SET status = 'searching',
      provider_id = NULL,
      accepted_at = NULL,
      provider_arrived_at = NULL,
      cancelled_by = NULL,
      cancellation_reason = 'customer_no_show: ' || v_reason
  WHERE id = _request_id;
  PERFORM set_config('mamnoon.allow_provider_request_transition', 'false', true);

  UPDATE public.request_offers
  SET status = 'cancelled', responded_at = now()
  WHERE request_id = _request_id
    AND provider_id = auth.uid()
    AND status IN ('pending', 'accepted');

  INSERT INTO public.notifications(user_id, type, title, body, link, data)
  VALUES (
    v_request.customer_id,
    'provider_released',
    'الكابتن بانتظارك',
    'وصل الكابتن وانتظر خمس دقائق وحاول الاتصال بك، ولم يتمكن من الوصول إليك. أعدنا الطلب للبحث عن كابتن آخر.',
    '/request/' || _request_id,
    jsonb_build_object(
      'request_id', _request_id,
      'reason', 'customer_no_show',
      'wait_minutes', 5
    )
  );

  RETURN 'released';
END;
$function$;

REVOKE ALL ON FUNCTION public.provider_report_taxi_customer_no_show(uuid, boolean, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.provider_report_taxi_customer_no_show(uuid, boolean, text)
  TO authenticated;
