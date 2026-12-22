-- Run after trip_change_proposal_workflow_setup.sql and the migration.
DO $test$
DECLARE
  v_rls boolean;
  v_taxi_proposal uuid;
  v_usta_proposal uuid;
  v_unauthorized_rejected boolean := false;
  v_replay_rejected boolean := false;
  v_non_usta_rejected boolean := false;
  v_request public.service_requests%ROWTYPE;
BEGIN
  IF to_regclass('public.trip_change_proposals') IS NULL THEN
    RAISE EXCEPTION 'trip_change_proposals table is missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='service_requests' AND column_name='extra_stops'
  ) THEN
    RAISE EXCEPTION 'service_requests.extra_stops is missing';
  END IF;
  IF to_regprocedure('public.submit_trip_change_proposal(uuid,text,jsonb)') IS NULL
     OR to_regprocedure('public.respond_trip_change_proposal(uuid,text,text)') IS NULL
     OR to_regprocedure('public.finalize_trip_change_proposal(uuid,numeric,numeric,numeric,jsonb,boolean)') IS NULL THEN
    RAISE EXCEPTION 'one or more trip-change RPCs are missing';
  END IF;

  SELECT c.relrowsecurity INTO v_rls
  FROM pg_class c WHERE c.oid='public.trip_change_proposals'::regclass;
  IF v_rls IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'trip_change_proposals RLS is not enabled';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='trip_change_proposals'
      AND policyname='trip_change_proposals_participant_select'
  ) THEN
    RAISE EXCEPTION 'participant read policy is missing';
  END IF;
  IF has_function_privilege('authenticated',
      'public.finalize_trip_change_proposal(uuid,numeric,numeric,numeric,jsonb,boolean)', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated must not execute the service-only finalizer';
  END IF;
  IF NOT has_function_privilege('service_role',
      'public.finalize_trip_change_proposal(uuid,numeric,numeric,numeric,jsonb,boolean)', 'EXECUTE') THEN
    RAISE EXCEPTION 'service_role must execute the finalizer';
  END IF;
  IF has_table_privilege('authenticated','public.trip_change_proposals','INSERT')
     OR has_table_privilege('authenticated','public.trip_change_proposals','UPDATE')
     OR has_table_privilege('authenticated','public.trip_change_proposals','DELETE') THEN
    RAISE EXCEPTION 'authenticated must not write proposal rows directly';
  END IF;

  INSERT INTO public.profiles(id) VALUES
    ('00000000-0000-4000-8000-000000000001'),
    ('00000000-0000-4000-8000-000000000002'),
    ('00000000-0000-4000-8000-000000000003')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.service_requests(
    id,customer_id,provider_id,type,status,provider_role,dest_text,dest_lat,dest_lng,
    trip_type,extra_minutes,work_hours
  ) VALUES
    ('10000000-0000-4000-8000-000000000001',
     '00000000-0000-4000-8000-000000000001',
     '00000000-0000-4000-8000-000000000002',
     'taxi','accepted',NULL,'Destination',33.3,44.3,'one_way',0,NULL),
    ('10000000-0000-4000-8000-000000000002',
     '00000000-0000-4000-8000-000000000001',
     '00000000-0000-4000-8000-000000000002',
     'service','in_progress','worker',NULL,NULL,NULL,'one_way',0,2.5),
    ('10000000-0000-4000-8000-000000000003',
     '00000000-0000-4000-8000-000000000001',
     '00000000-0000-4000-8000-000000000002',
     'service','accepted','large_driver',NULL,NULL,NULL,'one_way',0,1)
  ON CONFLICT DO NOTHING;

  PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
  v_taxi_proposal := public.submit_trip_change_proposal(
    '10000000-0000-4000-8000-000000000001',
    'destination',
    '{"dest_text":"New destination","dest_lat":33.31,"dest_lng":44.31}'::jsonb
  );
  PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
  PERFORM public.respond_trip_change_proposal(v_taxi_proposal,'approved',NULL);
  PERFORM set_config('request.jwt.claim.role','service_role',true);
  PERFORM public.finalize_trip_change_proposal(v_taxi_proposal,12.5,24,15000,'{"source":"test"}'::jsonb,false);

  SELECT * INTO v_request FROM public.service_requests
  WHERE id='10000000-0000-4000-8000-000000000001';
  IF v_request.dest_text <> 'New destination' OR v_request.distance_km <> 12.5
     OR v_request.price_estimate <> 15000 THEN
    RAISE EXCEPTION 'taxi destination or fare finalization failed';
  END IF;

  BEGIN
    PERFORM public.finalize_trip_change_proposal(v_taxi_proposal,12.5,24,15000,'{"source":"test"}'::jsonb,false);
  EXCEPTION WHEN OTHERS THEN
    v_replay_rejected := true;
  END;
  IF NOT v_replay_rejected THEN RAISE EXCEPTION 'finalization replay was not rejected'; END IF;

  PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
  v_usta_proposal := public.submit_trip_change_proposal(
    '10000000-0000-4000-8000-000000000002',
    'trip_options',
    '{"extra_work_hours":1.5,"extra_stops":[{"label":"Second site","lat":33.3,"lng":44.3}]}'::jsonb
  );
  PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
  PERFORM public.respond_trip_change_proposal(v_usta_proposal,'approved',NULL);
  PERFORM public.finalize_trip_change_proposal(v_usta_proposal,NULL,NULL,NULL,NULL,NULL);

  SELECT * INTO v_request FROM public.service_requests
  WHERE id='10000000-0000-4000-8000-000000000002';
  IF v_request.work_hours <> 4 OR jsonb_array_length(v_request.extra_stops) <> 1 THEN
    RAISE EXCEPTION 'Usta work-hours or work-sites finalization failed';
  END IF;

  PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
  BEGIN
    PERFORM public.submit_trip_change_proposal(
      '10000000-0000-4000-8000-000000000001',
      'destination',
      '{"dest_text":"Unauthorized","dest_lat":33.3,"dest_lng":44.3}'::jsonb
    );
  EXCEPTION WHEN OTHERS THEN
    v_unauthorized_rejected := true;
  END;
  IF NOT v_unauthorized_rejected THEN RAISE EXCEPTION 'non-participant submission was not rejected'; END IF;

  PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
  BEGIN
    PERFORM public.submit_trip_change_proposal(
      '10000000-0000-4000-8000-000000000003',
      'trip_options',
      '{"extra_work_hours":1}'::jsonb
    );
  EXCEPTION WHEN OTHERS THEN
    v_non_usta_rejected := true;
  END;
  IF NOT v_non_usta_rejected THEN RAISE EXCEPTION 'non-Usta service provider change was not rejected'; END IF;

  RAISE NOTICE 'PASS: trip-change schema, grants, taxi flow, Usta flow, authorization, role isolation, and replay protection';
END
$test$;

-- Verify participant-only row visibility under the authenticated database role.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
DO $rls$
DECLARE
  v_visible integer;
BEGIN
  SELECT count(*) INTO v_visible FROM public.trip_change_proposals;
  IF v_visible <> 2 THEN
    RAISE EXCEPTION 'participant should see exactly their two proposals, saw %', v_visible;
  END IF;
END
$rls$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',false);
DO $rls$
DECLARE
  v_visible integer;
BEGIN
  SELECT count(*) INTO v_visible FROM public.trip_change_proposals;
  IF v_visible <> 0 THEN
    RAISE EXCEPTION 'unrelated user can see proposal rows';
  END IF;
END
$rls$;
RESET ROLE;
