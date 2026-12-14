-- Query-path indexes for the public catalogue and active conversation lookups.
-- Existing category, cart, provider-team, message, and request-history indexes were
-- reviewed first; only the missing composite access paths are added here.

CREATE INDEX IF NOT EXISTS idx_partner_business_profiles_public_vertical_name
  ON public.partner_business_profiles (partner_type, business_vertical, business_name)
  WHERE is_published = true;

CREATE INDEX IF NOT EXISTS idx_chats_request_created_at
  ON public.chats (request_id, created_at DESC)
  WHERE request_id IS NOT NULL;
