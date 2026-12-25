-- Match the documented taxi lifecycle: accepted -> arrived at pickup -> passenger boarded.
-- Preserve the existing service-request arrival gate and add an arrival notification
-- so the customer is informed immediately when the provider reaches the pickup point.

CREATE OR REPLACE FUNCTION public.mark_service_request_arrived(_request_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v public.service_requests%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  SELECT *
  INTO v
  FROM public.service_requests
  WHERE id = _request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'request_not_found';
  END IF;

  IF v.provider_id IS DISTINCT FROM auth.uid()
     AND NOT (
       v.type::text = 'service'
       AND public.is_service_request_provider(_request_id, auth.uid())
     ) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  IF v.status <> 'accepted' THEN
    RAISE EXCEPTION 'invalid_status_transition';
  END IF;

  IF v.provider_arrived_at IS NULL THEN
    UPDATE public.service_requests
    SET provider_arrived_at = now()
    WHERE id = _request_id;

    INSERT INTO public.notifications(user_id, type, title, body, link, data)
    VALUES (
      v.customer_id,
      'provider_arrived',
      CASE WHEN v.type::text = 'taxi' THEN 'وصل الكابتن' ELSE 'وصل مقدم الخدمة' END,
      CASE WHEN v.type::text = 'taxi'
        THEN 'الكابتن وصل إلى نقطة الانطلاق. تقدر تتواصل وياه من داخل ممنون.'
        ELSE 'مقدم الخدمة وصل إلى موقعك.'
      END,
      '/request/' || _request_id,
      jsonb_build_object('request_id', _request_id, 'provider_id', auth.uid())
    );
  END IF;

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.mark_service_request_arrived(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_service_request_arrived(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.transition_service_request(
  _request_id uuid,
  _status public.request_status,
  _reason text DEFAULT NULL::text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v public.service_requests%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  SELECT *
  INTO v
  FROM public.service_requests
  WHERE id = _request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'request_not_found';
  END IF;

  IF _status = 'cancelled' THEN
    PERFORM public.cancel_service_request(_request_id, _reason);
    RETURN true;
  END IF;

  IF v.provider_id IS DISTINCT FROM auth.uid()
     AND NOT (
       v.type::text = 'service'
       AND public.is_service_request_provider(_request_id, auth.uid())
     ) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  IF _status = 'in_progress' AND v.status = 'accepted' THEN
    IF v.type::text IN ('taxi', 'service')
       AND v.provider_arrived_at IS NULL THEN
      RAISE EXCEPTION 'provider_not_arrived';
    END IF;

    PERFORM set_config('mamnoon.allow_provider_request_transition', 'true', true);
    UPDATE public.service_requests
    SET status = 'in_progress',
        started_at = now()
    WHERE id = _request_id;
    PERFORM set_config('mamnoon.allow_provider_request_transition', 'false', true);
    RETURN true;
  END IF;

  IF _status = 'completed' AND v.status = 'in_progress' THEN
    PERFORM set_config('mamnoon.allow_provider_request_transition', 'true', true);
    UPDATE public.service_requests
    SET status = 'completed',
        completed_at = now()
    WHERE id = _request_id;
    PERFORM set_config('mamnoon.allow_provider_request_transition', 'false', true);
    RETURN true;
  END IF;

  RAISE EXCEPTION 'invalid_status_transition';
END;
$function$;

REVOKE ALL ON FUNCTION public.transition_service_request(uuid, public.request_status, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.transition_service_request(uuid, public.request_status, text) TO authenticated;


-- Keep taxi commission timing unchanged: standard taxi commission is charged
-- when the ride starts, not merely when the captain arrives at pickup.
-- Services and large-vehicle requests retain their existing arrival milestone.
CREATE OR REPLACE FUNCTION public.charge_commission_on_provider_milestone()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF NEW.provider_id IS NULL OR NEW.type::text NOT IN ('taxi', 'service') THEN
    RETURN NEW;
  END IF;

  IF (
    OLD.provider_arrived_at IS NULL
    AND NEW.provider_arrived_at IS NOT NULL
    AND (
      NEW.type::text = 'service'
      OR (
        NEW.type::text = 'taxi'
        AND COALESCE(NEW.vehicle_category::text, '') = 'large'
      )
    )
  ) OR (
    NEW.type::text = 'taxi'
    AND COALESCE(NEW.vehicle_category::text, '') <> 'large'
    AND OLD.status::text IS DISTINCT FROM 'in_progress'
    AND NEW.status::text = 'in_progress'
  ) THEN
    PERFORM public.charge_mamnoon_commission_on_accept(
      NEW.provider_id,
      NEW.id,
      COALESCE(
        NEW.customer_payable::bigint,
        NEW.customer_price::bigint,
        NEW.price_estimate::bigint
      )
    );
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.charge_commission_on_provider_milestone() FROM PUBLIC, anon, authenticated;
