CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;

CREATE SCHEMA auth;
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
CREATE OR REPLACE FUNCTION auth.role() RETURNS text
LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('request.jwt.claim.role', true), '') $$;

CREATE TYPE public.request_type AS ENUM ('taxi','service');
CREATE TYPE public.request_status AS ENUM ('pending','searching','accepted','in_progress','completed','cancelled');

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY
);

CREATE TABLE public.service_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.profiles(id),
  provider_id uuid REFERENCES public.profiles(id),
  type public.request_type NOT NULL,
  status public.request_status NOT NULL DEFAULT 'pending',
  provider_role text,
  work_hours numeric,
  updated_at timestamptz NOT NULL DEFAULT now(),
  dest_text text,
  dest_lat numeric,
  dest_lng numeric,
  trip_type text NOT NULL DEFAULT 'one_way',
  extra_minutes integer NOT NULL DEFAULT 0,
  distance_km numeric,
  duration_min numeric,
  price_estimate numeric,
  fare_breakdown jsonb,
  is_intercity boolean NOT NULL DEFAULT false
);
GRANT SELECT ON public.service_requests TO authenticated;
GRANT USAGE ON SCHEMA auth TO authenticated;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;
