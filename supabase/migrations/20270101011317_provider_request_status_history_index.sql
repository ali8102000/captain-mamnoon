-- Speed up provider request lists filtered by provider and status, newest first.
-- This complements the existing provider-only and active-role indexes.
CREATE INDEX IF NOT EXISTS idx_service_requests_provider_status_created
  ON public.service_requests (provider_id, status, created_at DESC);
