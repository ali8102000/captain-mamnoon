-- Performance indexes for the most frequent mobile list queries.
-- Safe to run repeatedly and intentionally limited to verified filters/orderings.
CREATE INDEX IF NOT EXISTS idx_request_offers_provider_status_expiry
  ON public.request_offers (provider_id, status, expires_at DESC);

CREATE INDEX IF NOT EXISTS idx_service_requests_provider_status_created
  ON public.service_requests (provider_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_service_requests_customer_status_created
  ON public.service_requests (customer_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_transactions_user_type_created
  ON public.transactions (user_id, type, created_at DESC);
