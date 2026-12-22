-- Schema/security contract checks for the trip-change proposal migration.
-- Run after applying migrations in a disposable Supabase/PostgreSQL test database.
DO $test$
DECLARE
  v_rls boolean;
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

  RAISE NOTICE 'PASS: trip-change schema and privilege contract';
END
$test$;
