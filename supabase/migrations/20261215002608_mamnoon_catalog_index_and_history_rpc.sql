-- Query-path indexes for the public catalogue and active conversation lookups.
-- Existing category, cart, provider-team, message, and request-history indexes were
-- reviewed first; only the missing composite access paths are added here.

CREATE INDEX IF NOT EXISTS idx_partner_business_profiles_public_vertical_name
  ON public.partner_business_profiles (partner_type, business_vertical, business_name)
  WHERE is_published = true;


-- One bounded, RLS-respecting history query for customer, primary provider and team provider.
CREATE OR REPLACE FUNCTION public.get_my_request_history(
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  id uuid,
  request_code text,
  type public.request_type,
  status public.request_status,
  price_estimate numeric,
  pickup_text text,
  dest_text text,
  created_at timestamptz,
  attachment_path text,
  customer_id uuid,
  provider_id uuid,
  cancelled_by uuid,
  cancellation_reason text
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $function$
  SELECT
    sr.id, sr.request_code, sr.type, sr.status, sr.price_estimate,
    sr.pickup_text, sr.dest_text, sr.created_at, sr.attachment_path,
    sr.customer_id, sr.provider_id, sr.cancelled_by, sr.cancellation_reason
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

-- Ordered provider catalog management and support ticket pagination.
CREATE INDEX IF NOT EXISTS idx_partner_catalog_business_item_order
  ON public.partner_catalog_items (business_profile_id, item_type, sort_order, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_support_tickets_user_created
  ON public.support_tickets (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_support_tickets_created
  ON public.support_tickets (created_at DESC);

-- Admin review queues are ordered newest-first without a status filter.
CREATE INDEX IF NOT EXISTS idx_partner_applications_created
  ON public.partner_applications (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_app_campaign_entries_created
  ON public.app_campaign_entries (created_at DESC);

-- Admin moderation and messaging queues are ordered newest-first.
CREATE INDEX IF NOT EXISTS idx_friends_created_at
  ON public.friends (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_friend_requests_created_at
  ON public.friend_requests (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_chats_updated_at
  ON public.chats (updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_messages_created_at
  ON public.messages (created_at DESC);

-- Paginated friend list for the customer app.
CREATE OR REPLACE FUNCTION public.list_my_friends_page(
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  id uuid,
  full_name text,
  phone text,
  total_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;

  RETURN QUERY
  WITH friend_rows AS (
    SELECT p.id, p.full_name, p.phone
    FROM public.friends f
    JOIN public.profiles p ON p.id = f.friend_id
    WHERE f.user_id = v_user_id
    ORDER BY p.full_name
  )
  SELECT friend_rows.id, friend_rows.full_name, friend_rows.phone,
         count(*) OVER () AS total_count
  FROM friend_rows
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 20), 20))
  OFFSET GREATEST(COALESCE(p_offset, 0), 0);
END;
$$;

REVOKE ALL ON FUNCTION public.list_my_friends_page(integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_my_friends_page(integer, integer) TO authenticated;

-- The customer friend list and incoming friend requests are paginated separately.
CREATE OR REPLACE FUNCTION public.list_pending_friend_requests_page(
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  id uuid,
  sender_id uuid,
  sender_full_name text,
  sender_phone text,
  total_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  RETURN QUERY
  WITH pending_rows AS (
    SELECT fr.id, fr.sender_id, p.full_name, p.phone
    FROM public.friend_requests fr
    JOIN public.profiles p ON p.id = fr.sender_id
    WHERE fr.receiver_id = v_user_id AND fr.status = 'pending'
    ORDER BY fr.created_at DESC
  )
  SELECT pending_rows.id, pending_rows.sender_id, pending_rows.full_name,
         pending_rows.phone, count(*) OVER () AS total_count
  FROM pending_rows
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 20), 20))
  OFFSET GREATEST(COALESCE(p_offset, 0), 0);
END;
$$;

REVOKE ALL ON FUNCTION public.list_pending_friend_requests_page(integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_pending_friend_requests_page(integer, integer) TO authenticated;

CREATE INDEX IF NOT EXISTS idx_friends_user_created
  ON public.friends (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_friend_requests_receiver_status_created
  ON public.friend_requests (receiver_id, status, created_at DESC);

-- Paginated coupon issue history; aggregate usage steps once instead of per coupon row.
CREATE OR REPLACE FUNCTION public.admin_list_coupon_issued_codes_v3(
  p_template_id uuid DEFAULT NULL,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  coupon_id uuid,
  source_coupon_id uuid,
  code text,
  category_key text,
  user_id uuid,
  full_name text,
  phone text,
  assigned_at timestamptz,
  used boolean,
  active boolean,
  expires_at timestamptz,
  discount_type text,
  discount_value numeric,
  usage_count integer,
  max_uses integer,
  uses_remaining integer,
  max_discount_iqd bigint,
  usage_steps jsonb,
  total_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT (
    public.has_admin_access(auth.uid()) OR
    public.admin_has_permission('promotions.read', 'global', NULL)
  ) THEN
    RAISE EXCEPTION 'missing_promotions_read_permission';
  END IF;

  RETURN QUERY
  WITH filtered AS (
    SELECT c.id, c.source_coupon_id, c.code, c.category_key, a.user_id,
           p.full_name, p.phone, a.assigned_at, c.used_count, c.max_uses,
           c.active, c.expires_at, c.type, c.value, c.max_discount_iqd
    FROM public.coupons c
    JOIN public.coupon_assignments a ON a.coupon_id = c.id
    LEFT JOIN public.profiles p ON p.id = a.user_id
    WHERE c.issued_to_user_id IS NOT NULL
      AND a.user_id = c.issued_to_user_id
      AND (p_template_id IS NULL OR c.source_coupon_id = p_template_id)
  ),
  steps AS (
    SELECT s.coupon_id,
           jsonb_agg(jsonb_build_object('use', s.usage_number, 'percent', s.discount_percent)
                     ORDER BY s.usage_number) AS usage_steps
    FROM public.coupon_usage_steps s
    WHERE s.coupon_id IN (SELECT f.id FROM filtered f)
    GROUP BY s.coupon_id
  )
  SELECT f.id, f.source_coupon_id, f.code, f.category_key, f.user_id,
         f.full_name, f.phone, f.assigned_at, f.used_count >= f.max_uses,
         f.active, f.expires_at, f.type, f.value, f.used_count, f.max_uses,
         GREATEST(f.max_uses - f.used_count, 0), f.max_discount_iqd,
         COALESCE(steps.usage_steps, '[]'::jsonb), count(*) OVER ()
  FROM filtered f
  LEFT JOIN steps ON steps.coupon_id = f.id
  ORDER BY f.assigned_at DESC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 20), 20))
  OFFSET GREATEST(COALESCE(p_offset, 0), 0);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_coupon_issued_codes_v3(uuid, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_coupon_issued_codes_v3(uuid, integer, integer) TO authenticated;

CREATE INDEX IF NOT EXISTS idx_account_wallet_transactions_created_at
  ON public.account_wallet_transactions (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_coupon_assignments_assigned_at
  ON public.coupon_assignments (assigned_at DESC);
