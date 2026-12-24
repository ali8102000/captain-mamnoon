-- Restore complete provider acceptance flows with request-scoped dispatch locks and role/specialty revalidation.

CREATE OR REPLACE FUNCTION public.accept_service_request(_request_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  r public.service_requests%ROWTYPE;
  v_customer uuid;
  v_role text;
  v_team_size integer := 1;
  v_people_before integer := 0;
  v_people_after integer := 0;
  v_target integer := 1;
  v_inserted integer := 0;
  v_is_first boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;

  SELECT * INTO r FROM public.service_requests WHERE id = _request_id FOR UPDATE;
  IF NOT FOUND OR r.status NOT IN ('pending','searching') THEN
    RAISE EXCEPTION 'request_unavailable';
  END IF;

  v_role := CASE
    WHEN r.type::text = 'service' THEN 'worker'
    WHEN r.type::text = 'taxi' AND r.vehicle_category = 'large'::public.vehicle_category THEN 'large_driver'
    WHEN r.type::text = 'taxi' THEN 'driver'
    ELSE NULL
  END;
  IF v_role IS NULL OR NOT public.has_role(auth.uid(), v_role::public.app_role) THEN
    RAISE EXCEPTION 'provider_role_required';
  END IF;
  IF r.type::text = 'taxi' AND r.provider_id IS NOT NULL THEN
    RAISE EXCEPTION 'request_unavailable';
  END IF;
  IF r.type::text = 'service' AND r.pricing_mode::text = 'negotiable' THEN
    RAISE EXCEPTION 'service_requires_offer';
  END IF;
  IF EXISTS (SELECT 1 FROM public.user_blocks b
      WHERE b.user_id = auth.uid() AND (b.expires_at IS NULL OR b.expires_at > now())) THEN
    RAISE EXCEPTION 'user_blocked';
  END IF;

  PERFORM 1 FROM public.request_offers o
  WHERE o.request_id = _request_id AND o.provider_id = auth.uid()
    AND o.provider_role = v_role AND o.status = 'pending' AND o.expires_at > now()
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'request_offer_expired'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(_request_id::text, 91840061));
  PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text || ':' || v_role, 0));

  IF EXISTS (SELECT 1 FROM public.service_requests active
      WHERE active.provider_id = auth.uid() AND active.provider_role = v_role
        AND active.id <> _request_id AND active.status IN ('accepted','in_progress'))
     OR (v_role = 'worker' AND EXISTS (
       SELECT 1 FROM public.service_request_providers srp
       JOIN public.service_requests active_service ON active_service.id = srp.request_id
       WHERE srp.provider_id = auth.uid() AND active_service.provider_role = 'worker'
         AND active_service.id <> _request_id
         AND active_service.status IN ('pending','searching','accepted','in_progress')
     )) THEN
    RAISE EXCEPTION 'provider_has_active_request';
  END IF;

  IF v_role = 'driver' THEN
    PERFORM 1 FROM public.driver_profiles dp
    WHERE dp.user_id = auth.uid() AND dp.status = 'approved' AND dp.available = true
      AND (dp.suspended_until IS NULL OR dp.suspended_until <= now())
      AND dp.vehicle_category IN ('economy','premium','luxury')
      AND CASE dp.vehicle_category::text
        WHEN 'economy' THEN 1 WHEN 'premium' THEN 2 WHEN 'luxury' THEN 3 ELSE 0 END
        >= CASE r.vehicle_category::text
        WHEN 'economy' THEN 1 WHEN 'premium' THEN 2 WHEN 'luxury' THEN 3 ELSE 99 END
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'provider_profile_not_eligible'; END IF;

  ELSIF v_role = 'large_driver' THEN
    IF COALESCE(r.customer_price, r.customer_payable, r.price_estimate, 0) <= 0 THEN
      RAISE EXCEPTION 'customer_price_missing';
    END IF;
    PERFORM 1 FROM public.naqil_profiles np
    WHERE np.user_id = auth.uid() AND np.vehicle_category = 'large'::public.vehicle_category
      AND np.status = 'approved' AND np.available = true
      AND (np.suspended_until IS NULL OR np.suspended_until <= now())
      AND (r.vehicle_type IS NULL OR np.vehicle_type = r.vehicle_type)
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'provider_profile_not_eligible'; END IF;

  ELSE
    IF r.service_id IS NULL THEN RAISE EXCEPTION 'provider_specialty_mismatch'; END IF;
    SELECT COALESCE(wp.team_size, 1) INTO v_team_size
    FROM public.worker_profiles wp
    WHERE wp.user_id = auth.uid() AND wp.status = 'approved' AND wp.available = true
      AND (wp.suspended_until IS NULL OR wp.suspended_until <= now())
      AND (r.level_required IS NULL OR wp.level = r.level_required)
      AND EXISTS (SELECT 1 FROM public.worker_services ws
        WHERE ws.worker_id = auth.uid() AND ws.service_id = r.service_id)
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'provider_specialty_mismatch'; END IF;

    SELECT COALESCE(sum(srp.team_size), 0)::integer INTO v_people_before
    FROM public.service_request_providers srp WHERE srp.request_id = _request_id;
    v_target := GREATEST(COALESCE(r.workers_count, 1), 1);
    IF v_people_before >= v_target THEN RAISE EXCEPTION 'request_fully_staffed'; END IF;
    v_team_size := LEAST(GREATEST(v_team_size, 1), v_target - v_people_before);

    INSERT INTO public.service_request_providers(request_id, provider_id, team_size)
    VALUES (_request_id, auth.uid(), v_team_size)
    ON CONFLICT (request_id, provider_id) DO NOTHING;
    GET DIAGNOSTICS v_inserted = ROW_COUNT;
    IF v_inserted = 0 THEN RAISE EXCEPTION 'provider_already_accepted'; END IF;

    v_people_after := v_people_before + v_team_size;
    v_is_first := r.provider_id IS NULL;
    v_customer := r.customer_id;

    PERFORM set_config('mamnoon.allow_provider_request_transition', 'true', true);
    UPDATE public.service_requests
    SET provider_id = COALESCE(provider_id, auth.uid()), provider_role = 'worker',
        status = CASE WHEN v_people_after >= v_target THEN 'accepted'::public.request_status
                      ELSE 'searching'::public.request_status END,
        accepted_at = CASE WHEN v_people_after >= v_target THEN now() ELSE NULL END,
        updated_at = now()
    WHERE id = _request_id AND status IN ('pending','searching');
    IF NOT FOUND THEN
      PERFORM set_config('mamnoon.allow_provider_request_transition', 'false', true);
      RAISE EXCEPTION 'request_unavailable';
    END IF;
    PERFORM set_config('mamnoon.allow_provider_request_transition', 'false', true);

    IF v_is_first THEN
      INSERT INTO public.chats(request_id, customer_id, provider_id)
      VALUES (_request_id, v_customer, auth.uid())
      ON CONFLICT (request_id) DO UPDATE
        SET provider_id = EXCLUDED.provider_id, updated_at = now();
    END IF;

    UPDATE public.request_offers
    SET status = 'accepted', responded_at = now()
    WHERE request_id = _request_id AND provider_id = auth.uid() AND status = 'pending';

    IF v_people_after >= v_target THEN
      DELETE FROM public.service_dispatch_queue WHERE request_id = _request_id;
      UPDATE public.request_offers SET status = 'cancelled', responded_at = now()
      WHERE request_id = _request_id AND status = 'pending';
      INSERT INTO public.notifications(user_id, type, title, body, link, data)
      VALUES (v_customer, 'request_accepted', 'تم قبول طلبك',
        'مقدّم الخدمة قبل طلبك ويمكنك متابعة التفاصيل الآن.',
        '/request/' || _request_id::text,
        jsonb_build_object('request_id', _request_id, 'accepted_people_count', v_people_after,
          'workers_count', v_target, 'remaining_people_count', 0));
    ELSE
      INSERT INTO public.notifications(user_id, type, title, body, link, data)
      VALUES (v_customer, 'request_provider_added', 'انضم فني إلى طلبك',
        'انضم فني. تم توفير ' || v_people_after::text || ' من ' || v_target::text ||
        ' فنيين. المتبقي ' || (v_target - v_people_after)::text || '.' ,
        '/request/' || _request_id::text,
        jsonb_build_object('request_id', _request_id, 'accepted_people_count', v_people_after,
          'workers_count', v_target, 'remaining_people_count', v_target - v_people_after));
    END IF;
    RETURN true;
  END IF;

  PERFORM set_config('mamnoon.allow_provider_request_transition', 'true', true);
  UPDATE public.service_requests
  SET provider_id = auth.uid(), provider_role = v_role, status = 'accepted',
      accepted_at = now(), updated_at = now()
  WHERE id = _request_id AND status IN ('pending','searching') AND provider_id IS NULL
  RETURNING customer_id INTO v_customer;
  PERFORM set_config('mamnoon.allow_provider_request_transition', 'false', true);
  IF v_customer IS NULL THEN RAISE EXCEPTION 'request_unavailable'; END IF;

  INSERT INTO public.chats(request_id, customer_id, provider_id)
  VALUES (_request_id, v_customer, auth.uid())
  ON CONFLICT (request_id) DO UPDATE
    SET provider_id = EXCLUDED.provider_id, updated_at = now();
  UPDATE public.request_offers
  SET status = CASE WHEN provider_id = auth.uid() THEN 'accepted' ELSE 'cancelled' END,
      responded_at = now()
  WHERE request_id = _request_id AND status = 'pending';
  INSERT INTO public.notifications(user_id, type, title, body, link, data)
  VALUES (v_customer, 'request_accepted', 'تم قبول طلبك',
    'مقدّم الخدمة قبل طلبك ويمكنك متابعة التفاصيل الآن.',
    '/request/' || _request_id::text,
    jsonb_build_object('request_id', _request_id, 'provider_id', auth.uid(), 'provider_role', v_role));
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.accept_large_vehicle_request(_request_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  r public.service_requests%ROWTYPE;
  v_customer uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'large_driver') THEN RAISE EXCEPTION 'large_driver_role_required'; END IF;
  IF EXISTS (SELECT 1 FROM public.user_blocks b WHERE b.user_id = auth.uid() AND (b.expires_at IS NULL OR b.expires_at > now())) THEN RAISE EXCEPTION 'user_blocked'; END IF;
  SELECT * INTO r FROM public.service_requests WHERE id = _request_id FOR UPDATE;
  IF NOT FOUND OR r.type::text <> 'taxi' OR r.vehicle_category::text <> 'large'
     OR r.status::text NOT IN ('pending','searching') OR r.provider_id IS NOT NULL THEN RAISE EXCEPTION 'request_unavailable'; END IF;
  IF r.customer_id = auth.uid() THEN RAISE EXCEPTION 'cannot_accept_own_request'; END IF;
  IF COALESCE(r.customer_price, r.customer_payable, r.price_estimate, 0) <= 0 THEN RAISE EXCEPTION 'customer_price_missing'; END IF;
  PERFORM 1 FROM public.request_offers o
  WHERE o.request_id = _request_id AND o.provider_id = auth.uid() AND o.provider_role = 'large_driver'
    AND o.status IN ('pending','rejected','expired')
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'request_offer_unavailable'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(_request_id::text, 91840061));
  PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text || ':large_driver', 0));
  IF EXISTS (SELECT 1 FROM public.service_requests sr WHERE sr.provider_id = auth.uid()
      AND sr.provider_role = 'large_driver' AND sr.id <> _request_id AND sr.status IN ('accepted','in_progress')) THEN
    RAISE EXCEPTION 'provider_has_active_request';
  END IF;
  PERFORM 1 FROM public.naqil_profiles p
  WHERE p.user_id = auth.uid() AND p.vehicle_category = 'large'::public.vehicle_category
    AND p.status = 'approved' AND p.available = true
    AND (p.suspended_until IS NULL OR p.suspended_until <= now())
    AND (r.vehicle_type IS NULL OR p.vehicle_type = r.vehicle_type)
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'large_driver_no_longer_eligible'; END IF;
  PERFORM set_config('mamnoon.allow_provider_request_transition', 'true', true);
  UPDATE public.service_requests sr
  SET provider_id = auth.uid(), provider_role = 'large_driver', status = 'accepted', accepted_at = now(), updated_at = now()
  WHERE sr.id = _request_id AND sr.status IN ('pending','searching') AND sr.provider_id IS NULL
  RETURNING sr.customer_id INTO v_customer;
  PERFORM set_config('mamnoon.allow_provider_request_transition', 'false', true);
  IF v_customer IS NULL THEN RAISE EXCEPTION 'request_unavailable'; END IF;
  INSERT INTO public.chats(request_id, customer_id, provider_id)
  VALUES (_request_id, v_customer, auth.uid())
  ON CONFLICT (request_id) DO UPDATE SET provider_id = EXCLUDED.provider_id, updated_at = now();
  UPDATE public.request_offers
  SET status = CASE WHEN provider_id = auth.uid() THEN 'accepted' ELSE 'cancelled' END, responded_at = now()
  WHERE request_id = _request_id AND status IN ('pending','rejected','expired');
  INSERT INTO public.notifications(user_id, type, title, body, link, data)
  VALUES (v_customer, 'request_accepted', 'تم قبول طلب السيارة الكبيرة',
    'قبل صاحب السيارة أجرتك المحددة، ويمكنك متابعة تفاصيل الرحلة الآن.', '/request/' || _request_id::text,
    jsonb_build_object('request_id', _request_id, 'provider_id', auth.uid(), 'provider_role', 'large_driver',
      'accepted_customer_price', COALESCE(r.customer_price, r.customer_payable, r.price_estimate)));
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.submit_large_vehicle_offer(_request_id uuid, _price integer, _message text DEFAULT NULL::text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE r public.service_requests%ROWTYPE; v_offer uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'large_driver') THEN RAISE EXCEPTION 'large_driver_role_required'; END IF;
  IF _price IS NULL OR _price < 15000 OR _price > 500000 OR _price % 5000 <> 0 THEN RAISE EXCEPTION 'invalid_offer_price'; END IF;
  IF EXISTS (SELECT 1 FROM public.user_blocks b WHERE b.user_id=auth.uid() AND (b.expires_at IS NULL OR b.expires_at>now())) THEN RAISE EXCEPTION 'user_blocked'; END IF;

  SELECT * INTO r FROM public.service_requests WHERE id=_request_id FOR UPDATE;
  IF NOT FOUND OR r.type::text<>'taxi' OR r.vehicle_category::text<>'large'
     OR r.status::text NOT IN ('pending','searching') OR r.provider_id IS NOT NULL THEN RAISE EXCEPTION 'request_unavailable'; END IF;
  IF r.customer_id=auth.uid() THEN RAISE EXCEPTION 'cannot_offer_on_own_request'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(_request_id::text, 91840061));
  PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text || ':large_driver', 0));
  IF _price < GREATEST(COALESCE(r.customer_price, 0), 0) THEN RAISE EXCEPTION 'invalid_offer_price'; END IF;
  PERFORM 1 FROM public.naqil_profiles dp WHERE dp.user_id=auth.uid() AND dp.available=true AND dp.status='approved' AND dp.vehicle_category::text='large' AND (r.vehicle_type IS NULL OR dp.vehicle_type=r.vehicle_type) AND (dp.suspended_until IS NULL OR dp.suspended_until<=now()) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'driver_vehicle_not_eligible'; END IF;
  IF EXISTS (SELECT 1 FROM public.service_requests sr WHERE sr.provider_id=auth.uid() AND sr.provider_role='large_driver' AND sr.id <> _request_id AND sr.status IN ('accepted','in_progress')) THEN RAISE EXCEPTION 'provider_has_active_request'; END IF;

  UPDATE public.request_offers
  SET proposed_price=_price, offer_message=NULLIF(LEFT(TRIM(COALESCE(_message,'')),500),''),
      status='pending',sent_at=now(),expires_at=now()+interval '24 hours',responded_at=NULL
  WHERE request_id=_request_id AND provider_id=auth.uid() AND provider_role='large_driver'
    AND status IN ('pending','rejected','expired')
  RETURNING id INTO v_offer;
  IF v_offer IS NULL THEN RAISE EXCEPTION 'request_offer_expired'; END IF;

  INSERT INTO public.notifications(user_id,type,title,body,link,data)
  VALUES(r.customer_id,'large_vehicle_price_offer','عرض سعر لسيارتك الكبيرة',
    'أرسل صاحب سيارة عرضاً بقيمة '||_price::text||' دينار.','/request/'||r.id::text,
    jsonb_build_object('request_id',r.id,'offer_id',v_offer,'price_iqd',_price));
  RETURN v_offer;
END;
$function$;

CREATE OR REPLACE FUNCTION public.submit_worker_service_offer(_request_id uuid, _price integer, _message text DEFAULT NULL::text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE r public.service_requests%ROWTYPE; wp public.worker_profiles%ROWTYPE; v_offer uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'worker') THEN RAISE EXCEPTION 'worker_role_required'; END IF;
  IF _price IS NULL OR _price < 15000 OR _price > 500000 OR _price % 5000 <> 0 THEN RAISE EXCEPTION 'invalid_offer_price'; END IF;
  IF EXISTS(SELECT 1 FROM public.user_blocks b WHERE b.user_id=auth.uid() AND (b.expires_at IS NULL OR b.expires_at>now())) THEN RAISE EXCEPTION 'user_blocked'; END IF;

  SELECT * INTO r FROM public.service_requests WHERE id=_request_id FOR UPDATE;
  IF NOT FOUND OR r.type::text<>'service' OR r.pricing_mode<>'negotiable'
    OR r.status::text NOT IN ('pending','searching') OR r.provider_id IS NOT NULL THEN RAISE EXCEPTION 'service_offer_unavailable'; END IF;
  IF r.customer_id=auth.uid() THEN RAISE EXCEPTION 'cannot_offer_on_own_request'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(_request_id::text, 91840061));
  PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text || ':worker', 0));
  IF _price < GREATEST(COALESCE(r.customer_price, 0), 0) THEN RAISE EXCEPTION 'invalid_offer_price'; END IF;

  SELECT * INTO wp FROM public.worker_profiles
  WHERE user_id=auth.uid() AND status='approved' AND available=true
    AND (suspended_until IS NULL OR suspended_until<=now())
    AND (r.level_required IS NULL OR level=r.level_required)
    AND EXISTS(SELECT 1 FROM public.worker_services ws WHERE ws.worker_id=auth.uid() AND ws.service_id=r.service_id)
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'worker_not_eligible'; END IF;
  IF coalesce(wp.team_size,1)<greatest(coalesce(r.workers_count,1),1) THEN RAISE EXCEPTION 'worker_team_capacity_insufficient'; END IF;
  IF EXISTS(SELECT 1 FROM public.service_requests sr WHERE sr.provider_id=auth.uid() AND sr.provider_role='worker' AND sr.id <> _request_id AND sr.status IN ('pending','searching','accepted','in_progress'))
    OR EXISTS(SELECT 1 FROM public.service_request_providers srp JOIN public.service_requests sr ON sr.id=srp.request_id
      WHERE srp.provider_id=auth.uid() AND sr.id <> _request_id AND sr.status IN ('pending','searching','accepted','in_progress')) THEN RAISE EXCEPTION 'provider_has_active_request'; END IF;

  UPDATE public.request_offers
  SET proposed_price=_price,offer_message=NULLIF(LEFT(TRIM(COALESCE(_message,'')),500),''),
    status='pending',sent_at=now(),expires_at=now()+interval '24 hours',responded_at=NULL
  WHERE request_id=_request_id AND provider_id=auth.uid() AND provider_role='worker'
    AND status IN ('pending','rejected','expired')
  RETURNING id INTO v_offer;
  IF v_offer IS NULL THEN RAISE EXCEPTION 'request_offer_expired'; END IF;

  INSERT INTO public.notifications(user_id,type,title,body,link,data)
  VALUES(r.customer_id,'worker_service_price_offer','عرض سعر لخدمتك',
    'أرسل الفني عرضاً بقيمة '||_price::text||' دينار.','/request/'||r.id::text,
    jsonb_build_object('request_id',r.id,'offer_id',v_offer,'price_iqd',_price,'provider_role','worker'));
  RETURN v_offer;
END;
$function$;

CREATE OR REPLACE FUNCTION public.process_service_dispatch()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_id uuid;
BEGIN
  FOR v_id IN
    SELECT q.request_id
    FROM public.service_dispatch_queue q
    JOIN public.service_requests r ON r.id = q.request_id
    WHERE q.next_at <= now()
    ORDER BY COALESCE(r.urgency_multiplier, 1) DESC, r.service_urgency_enabled DESC, q.next_at, q.request_id
    LIMIT 100
    FOR UPDATE OF q SKIP LOCKED
  LOOP
    PERFORM public.advance_service_dispatch(v_id);
  END LOOP;

  IF NOT EXISTS (SELECT 1 FROM public.service_dispatch_queue) THEN
    PERFORM cron.unschedule('mamnoon-service-dispatch');
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.process_taxi_dispatch()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_id uuid;
BEGIN
  -- Permanent worker: urgent large-vehicle requests are advanced before ordinary requests.
  FOR v_id IN
    SELECT q.request_id
    FROM public.taxi_dispatch_queue q
    JOIN public.service_requests r ON r.id = q.request_id
    WHERE q.next_at <= now()
    ORDER BY
      COALESCE(r.urgency_multiplier, 1) DESC,
      r.large_vehicle_urgency_enabled DESC,
      r.taxi_urgency_enabled DESC,
      q.next_at,
      q.request_id
    LIMIT 100
    FOR UPDATE OF q SKIP LOCKED
  LOOP
    BEGIN
      PERFORM public.advance_taxi_dispatch(v_id);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'Taxi dispatch failed for request %: %', v_id, SQLERRM;
      UPDATE public.taxi_dispatch_queue
      SET next_at = now() + interval '30 seconds'
      WHERE request_id = v_id;
    END;
  END LOOP;
END;
$function$;


CREATE OR REPLACE FUNCTION public.accept_large_vehicle_offer(_offer_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  o public.request_offers%ROWTYPE;
  r public.service_requests%ROWTYPE;
  dp public.naqil_profiles%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
  SELECT * INTO o FROM public.request_offers WHERE id = _offer_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'offer_unavailable'; END IF;
  SELECT * INTO r FROM public.service_requests WHERE id = o.request_id FOR UPDATE;
  IF NOT FOUND OR r.customer_id <> auth.uid() OR r.type::text <> 'taxi'
     OR r.vehicle_category::text <> 'large' OR r.status::text NOT IN ('pending','searching')
     OR r.provider_id IS NOT NULL THEN RAISE EXCEPTION 'request_unavailable'; END IF;
  SELECT * INTO o FROM public.request_offers WHERE id = _offer_id AND request_id = r.id FOR UPDATE;
  IF NOT FOUND OR o.status <> 'pending' OR o.expires_at <= now()
     OR o.proposed_price IS NULL OR COALESCE(o.provider_role, 'large_driver') <> 'large_driver'
     OR o.proposed_price < 15000 OR o.proposed_price > 500000 OR o.proposed_price % 5000 <> 0
     OR o.proposed_price < GREATEST(COALESCE(r.customer_price, r.customer_payable, 0), 0) THEN
    RAISE EXCEPTION 'offer_unavailable';
  END IF;
  IF o.provider_id = auth.uid() OR NOT public.has_role(o.provider_id, 'large_driver') THEN
    RAISE EXCEPTION 'large_driver_role_required';
  END IF;
  IF EXISTS (SELECT 1 FROM public.user_blocks b WHERE b.user_id = o.provider_id AND (b.expires_at IS NULL OR b.expires_at > now())) THEN
    RAISE EXCEPTION 'provider_blocked';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(r.id::text, 91840061));
  PERFORM pg_advisory_xact_lock(hashtextextended(o.provider_id::text || ':large_driver', 0));
  IF EXISTS (SELECT 1 FROM public.service_requests sr WHERE sr.provider_id = o.provider_id AND sr.provider_role = 'large_driver' AND sr.id <> r.id AND sr.status IN ('accepted','in_progress')) THEN
    RAISE EXCEPTION 'provider_has_active_request';
  END IF;
  SELECT * INTO dp FROM public.naqil_profiles
  WHERE user_id = o.provider_id AND vehicle_category::text = 'large' AND status = 'approved' AND available = true
    AND (suspended_until IS NULL OR suspended_until <= now())
    AND (r.vehicle_type IS NULL OR vehicle_type = r.vehicle_type)
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'large_driver_no_longer_eligible'; END IF;
  PERFORM set_config('mamnoon.allow_large_vehicle_accept', 'true', true);
  UPDATE public.service_requests
  SET provider_id = o.provider_id, provider_role = 'large_driver', status = 'accepted',
      accepted_at = now(), price_estimate = o.proposed_price, customer_price = o.proposed_price,
      pricing_mode = 'fixed', updated_at = now()
  WHERE id = r.id AND status IN ('pending','searching') AND provider_id IS NULL;
  PERFORM set_config('mamnoon.allow_large_vehicle_accept', 'false', true);
  IF NOT FOUND THEN RAISE EXCEPTION 'request_unavailable'; END IF;
  UPDATE public.request_offers
  SET status = CASE WHEN id = _offer_id THEN 'accepted' ELSE 'cancelled' END, responded_at = now()
  WHERE request_id = r.id AND status = 'pending';
  INSERT INTO public.chats(request_id, customer_id, provider_id)
  VALUES (r.id, r.customer_id, o.provider_id)
  ON CONFLICT (request_id) DO UPDATE SET customer_id = EXCLUDED.customer_id, provider_id = EXCLUDED.provider_id, updated_at = now();
  INSERT INTO public.notifications(user_id, type, title, body, link, data)
  VALUES (o.provider_id, 'large_vehicle_offer_accepted', 'تم قبول عرضك',
    'وافق الزبون على عرضك. افتح الطلب للتواصل والبدء.', '/request/' || r.id::text,
    jsonb_build_object('request_id', r.id, 'offer_id', _offer_id));
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.accept_worker_service_offer(_offer_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  o public.request_offers%ROWTYPE;
  r public.service_requests%ROWTYPE;
  wp public.worker_profiles%ROWTYPE;
  v_target integer;
  v_team_size integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
  SELECT * INTO o FROM public.request_offers WHERE id = _offer_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'offer_unavailable'; END IF;
  SELECT * INTO r FROM public.service_requests WHERE id = o.request_id FOR UPDATE;
  IF NOT FOUND OR r.customer_id <> auth.uid() OR r.type::text <> 'service'
     OR r.pricing_mode::text <> 'negotiable' OR r.status::text NOT IN ('pending','searching')
     OR r.provider_id IS NOT NULL OR r.service_id IS NULL THEN RAISE EXCEPTION 'service_offer_unavailable'; END IF;
  SELECT * INTO o FROM public.request_offers WHERE id = _offer_id AND request_id = r.id FOR UPDATE;
  IF NOT FOUND OR o.status <> 'pending' OR o.expires_at <= now() OR o.proposed_price IS NULL
     OR o.provider_role <> 'worker' OR o.proposed_price < 15000 OR o.proposed_price > 500000
     OR o.proposed_price % 5000 <> 0 OR o.proposed_price < GREATEST(COALESCE(r.customer_price,0),0) THEN
    RAISE EXCEPTION 'offer_unavailable';
  END IF;
  IF o.provider_id = auth.uid() OR NOT public.has_role(o.provider_id, 'worker') THEN
    RAISE EXCEPTION 'worker_role_required';
  END IF;
  IF EXISTS (SELECT 1 FROM public.user_blocks b WHERE b.user_id = o.provider_id AND (b.expires_at IS NULL OR b.expires_at > now())) THEN
    RAISE EXCEPTION 'provider_blocked';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(r.id::text, 91840061));
  PERFORM pg_advisory_xact_lock(hashtextextended(o.provider_id::text || ':worker', 0));
  IF EXISTS (SELECT 1 FROM public.service_requests sr WHERE sr.provider_id = o.provider_id AND sr.provider_role = 'worker' AND sr.id <> r.id AND sr.status IN ('pending','searching','accepted','in_progress'))
     OR EXISTS (SELECT 1 FROM public.service_request_providers srp JOIN public.service_requests sr ON sr.id = srp.request_id WHERE srp.provider_id = o.provider_id AND sr.id <> r.id AND sr.status IN ('pending','searching','accepted','in_progress')) THEN
    RAISE EXCEPTION 'provider_has_active_request';
  END IF;
  SELECT * INTO wp FROM public.worker_profiles
  WHERE user_id = o.provider_id AND status = 'approved' AND available = true
    AND (suspended_until IS NULL OR suspended_until <= now())
    AND (r.level_required IS NULL OR level = r.level_required)
    AND EXISTS (SELECT 1 FROM public.worker_services ws WHERE ws.worker_id = o.provider_id AND ws.service_id = r.service_id)
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'worker_no_longer_eligible'; END IF;
  v_target := GREATEST(COALESCE(r.workers_count, 1), 1);
  IF COALESCE(wp.team_size, 1) < v_target THEN RAISE EXCEPTION 'worker_team_capacity_insufficient'; END IF;
  v_team_size := LEAST(GREATEST(COALESCE(wp.team_size, 1), 1), v_target);
  INSERT INTO public.service_request_providers(request_id, provider_id, team_size)
  VALUES (r.id, o.provider_id, v_team_size)
  ON CONFLICT (request_id, provider_id) DO NOTHING;
  IF NOT FOUND THEN RAISE EXCEPTION 'provider_already_accepted'; END IF;
  PERFORM set_config('mamnoon.allow_worker_service_offer_accept', 'true', true);
  UPDATE public.service_requests
  SET provider_id = o.provider_id, provider_role = 'worker', status = 'accepted', accepted_at = now(),
      price_estimate = o.proposed_price, customer_price = o.proposed_price, pricing_mode = 'fixed', updated_at = now()
  WHERE id = r.id AND status IN ('pending','searching') AND provider_id IS NULL;
  PERFORM set_config('mamnoon.allow_worker_service_offer_accept', 'false', true);
  IF NOT FOUND THEN RAISE EXCEPTION 'service_offer_unavailable'; END IF;
  UPDATE public.request_offers
  SET status = CASE WHEN id = _offer_id THEN 'accepted' ELSE 'cancelled' END, responded_at = now()
  WHERE request_id = r.id AND status = 'pending';
  DELETE FROM public.service_dispatch_queue WHERE request_id = r.id;
  INSERT INTO public.chats(request_id, customer_id, provider_id)
  VALUES (r.id, r.customer_id, o.provider_id)
  ON CONFLICT (request_id) DO UPDATE SET customer_id = EXCLUDED.customer_id, provider_id = EXCLUDED.provider_id, updated_at = now();
  INSERT INTO public.notifications(user_id, type, title, body, link, data)
  VALUES (o.provider_id, 'worker_service_offer_accepted', 'تم قبول عرضك',
    'وافق الزبون على عرضك. افتح الطلب للتواصل والبدء.', '/request/' || r.id::text,
    jsonb_build_object('request_id', r.id, 'offer_id', _offer_id, 'provider_role', 'worker'));
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.reject_worker_service_offer(_offer_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  o public.request_offers%ROWTYPE;
  r public.service_requests%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
  SELECT * INTO o FROM public.request_offers WHERE id = _offer_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'offer_unavailable'; END IF;
  SELECT * INTO r FROM public.service_requests WHERE id = o.request_id FOR UPDATE;
  IF NOT FOUND OR r.customer_id <> auth.uid() OR r.type::text <> 'service'
     OR r.pricing_mode::text <> 'negotiable' OR r.status::text NOT IN ('pending','searching') OR r.provider_id IS NOT NULL THEN
    RAISE EXCEPTION 'service_offer_unavailable';
  END IF;
  SELECT * INTO o FROM public.request_offers WHERE id = _offer_id AND request_id = r.id FOR UPDATE;
  IF NOT FOUND OR o.status <> 'pending' OR o.expires_at <= now() OR o.provider_role <> 'worker' THEN
    RAISE EXCEPTION 'offer_unavailable';
  END IF;
  UPDATE public.request_offers SET status = 'rejected', responded_at = now()
  WHERE id = _offer_id AND status = 'pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'offer_unavailable'; END IF;
  INSERT INTO public.notifications(user_id, type, title, body, link, data)
  VALUES (o.provider_id, 'worker_service_offer_rejected', 'تم رفض عرضك',
    'لم يوافق الزبون على عرضك. يمكنك مراجعة التفاصيل وتقديم عرض آخر إذا كان الطلب متاحاً.', '/request/' || r.id::text,
    jsonb_build_object('request_id', r.id, 'offer_id', _offer_id, 'provider_role', 'worker'));
  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.accept_large_vehicle_offer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_large_vehicle_offer(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.accept_worker_service_offer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_worker_service_offer(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.reject_worker_service_offer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reject_worker_service_offer(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.accept_service_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_service_request(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.accept_large_vehicle_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_large_vehicle_request(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.submit_large_vehicle_offer(uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_large_vehicle_offer(uuid, integer, text) TO authenticated;
REVOKE ALL ON FUNCTION public.submit_worker_service_offer(uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_worker_service_offer(uuid, integer, text) TO authenticated;
REVOKE ALL ON FUNCTION public.process_service_dispatch() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_service_dispatch() TO service_role;
REVOKE ALL ON FUNCTION public.process_taxi_dispatch() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_taxi_dispatch() TO service_role;
