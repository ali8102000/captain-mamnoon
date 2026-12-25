-- Allow a taxi captain to close a confirmed no-show after a server-enforced wait.
-- The customer must be contacted first; this path is exempt from provider-cancellation penalties.
CREATE OR REPLACE FUNCTION public.guard_no_cancel_after_taxi_acceptance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF OLD.type::text = 'taxi'
     AND OLD.status::text IN ('accepted','in_progress')
     AND NEW.status::text = 'cancelled'
     AND auth.uid() IS NOT NULL
     AND NOT public.has_admin_access(auth.uid()) THEN
    IF current_setting('mamnoon.allow_provider_taxi_no_show', true) = 'true'
       AND auth.uid() = OLD.provider_id
       AND NEW.cancelled_by = auth.uid()
       AND NEW.cancellation_reason = 'customer_no_show'
       AND OLD.status::text = 'accepted'
       AND OLD.provider_arrived_at IS NOT NULL THEN
      RETURN NEW;
    END IF;

    IF current_setting('mamnoon.allow_customer_taxi_cancel', true) = 'true'
       AND auth.uid() = OLD.customer_id
       AND OLD.status::text = 'accepted' THEN
      RETURN NEW;
    END IF;

    RAISE EXCEPTION 'taxi_cancellation_disabled_after_acceptance';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.report_taxi_customer_no_show(
  _request_id uuid,
  _contact_attempted boolean
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  r public.service_requests%ROWTYPE;
  v_updated integer := 0;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
  IF NOT COALESCE(_contact_attempted, false) THEN
    RAISE EXCEPTION 'customer_contact_attempt_required';
  END IF;

  SELECT * INTO r FROM public.service_requests WHERE id = _request_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'request_not_found'; END IF;
  IF r.provider_id IS DISTINCT FROM auth.uid()
     OR NOT public.has_role(auth.uid(), 'driver') THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF r.type::text <> 'taxi' OR COALESCE(r.vehicle_category::text, '') = 'large' THEN
    RAISE EXCEPTION 'taxi_no_show_only';
  END IF;

  -- Match the cancellation RPC's payment lock order to avoid racing a ZainCash settlement.
  PERFORM 1
  FROM public.payment_transactions
  WHERE request_id = _request_id
    AND purpose = 'service_request'
    AND provider = 'zaincash'
    AND status IN ('pending','paid')
  ORDER BY id
  FOR UPDATE;

  SELECT * INTO r FROM public.service_requests WHERE id = _request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'request_not_found'; END IF;
  IF r.provider_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF r.type::text <> 'taxi' OR COALESCE(r.vehicle_category::text, '') = 'large' THEN
    RAISE EXCEPTION 'taxi_no_show_only';
  END IF;
  IF r.status <> 'accepted' THEN RAISE EXCEPTION 'request_not_eligible_for_no_show'; END IF;
  IF r.provider_arrived_at IS NULL THEN RAISE EXCEPTION 'provider_arrival_required'; END IF;
  IF now() < r.provider_arrived_at + interval '5 minutes' THEN
    RAISE EXCEPTION 'no_show_wait_not_elapsed';
  END IF;

  PERFORM set_config('mamnoon.allow_provider_request_transition', 'true', true);
  PERFORM set_config('mamnoon.allow_provider_taxi_no_show', 'true', true);
  UPDATE public.service_requests
  SET status = 'cancelled',
      cancelled_by = auth.uid(),
      cancellation_reason = 'customer_no_show'
  WHERE id = _request_id
    AND status = 'accepted'
    AND provider_id = auth.uid();
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  PERFORM set_config('mamnoon.allow_provider_taxi_no_show', 'false', true);
  PERFORM set_config('mamnoon.allow_provider_request_transition', 'false', true);

  IF v_updated = 0 THEN RAISE EXCEPTION 'request_not_eligible_for_no_show'; END IF;

  DELETE FROM public.request_offers WHERE request_id = _request_id;
  INSERT INTO public.notifications(user_id, type, title, body, link, data)
  VALUES (
    r.customer_id, 'request_cancelled', 'أُلغيت الرحلة لعدم الحضور',
    'أكد الكابتن وصوله وانتظر خمس دقائق وحاول التواصل معك، ثم أُلغيت الرحلة لعدم الحضور.',
    '/request/' || _request_id,
    jsonb_build_object('request_id', _request_id, 'reason', 'customer_no_show')
  );
  RETURN 'cancelled_no_show';
END;
$function$;

-- Do not assess a provider cancellation penalty when the customer did not show up.
DROP TRIGGER IF EXISTS trg_provider_cancellation_penalty ON public.service_requests;
CREATE TRIGGER trg_provider_cancellation_penalty
AFTER UPDATE OF cancelled_by ON public.service_requests
FOR EACH ROW
WHEN (
  NEW.cancelled_by IS NOT NULL
  AND NEW.cancelled_by IS DISTINCT FROM OLD.cancelled_by
  AND NEW.cancellation_reason IS DISTINCT FROM 'customer_no_show'
)
EXECUTE FUNCTION public.apply_provider_cancellation_penalty();

REVOKE ALL ON FUNCTION public.report_taxi_customer_no_show(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.report_taxi_customer_no_show(uuid, boolean) TO authenticated;
