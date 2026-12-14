-- Query-path indexes for the public catalogue and active conversation lookups.
-- Existing category, cart, provider-team, message, and request-history indexes were
-- reviewed first; only the missing composite access paths are added here.

CREATE INDEX IF NOT EXISTS idx_partner_business_profiles_public_vertical_name
  ON public.partner_business_profiles (partner_type, business_vertical, business_name)
  WHERE is_published = true;

CREATE INDEX IF NOT EXISTS idx_chats_request_created_at
  ON public.chats (request_id, created_at DESC)
  WHERE request_id IS NOT NULL;

-- One bounded, RLS-respecting history query for customer, primary provider and team provider.
CREATE OR REPLACE FUNCTION public.get_my_request_history(
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
)
RETURNS SETOF public.service_requests
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $function$
  SELECT sr.*
  FROM public.service_requests AS sr
  WHERE sr.customer_id = (SELECT auth.uid())
     OR sr.provider_id = (SELECT auth.uid())
     OR EXISTS (
       SELECT 1
       FROM public.service_request_providers AS srp
       WHERE srp.request_id = sr.id
         AND srp.provider_id = (SELECT auth.uid())
     )
  ORDER BY sr.created_at DESC, sr.id DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50)
  OFFSET GREATEST(COALESCE(p_offset, 0), 0);
$function$;

REVOKE ALL ON FUNCTION public.get_my_request_history(integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_request_history(integer, integer) TO authenticated;
