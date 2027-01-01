-- Use the composite trigram index for governorate-scoped Arabic map search.
CREATE INDEX IF NOT EXISTS map_place_suggestions_gov_search_trgm_idx
ON public.map_place_suggestions
USING gin (governorate_key extensions.text_ops, lower(name_ar || ' ' || coalesce(address, '') || ' ' || coalesce(search_terms, '')) extensions.gin_trgm_ops)
WHERE is_active = true;

CREATE OR REPLACE FUNCTION public.search_map_place_suggestions_ranked(
  p_governorate_key text, p_query text, p_limit integer DEFAULT 50,
  p_center_lat double precision DEFAULT NULL, p_center_lng double precision DEFAULT NULL
)
RETURNS TABLE (id uuid, name_ar text, address text, latitude double precision, longitude double precision)
LANGUAGE sql STABLE SET search_path TO public, pg_catalog
AS $function$
  WITH query_data AS (
    SELECT lower(trim(coalesce(p_query, ''))) AS q,
      CASE
        WHEN lower(trim(coalesce(p_query, ''))) LIKE 'مرقد الامام العباس%' THEN 'العتبة العباسية المقدسة'
        WHEN lower(trim(coalesce(p_query, ''))) LIKE 'مرقد الامام الحسين%' THEN 'ضريح الامام الحسين'
        ELSE replace(lower(trim(coalesce(p_query, ''))), 'مرقد الامام', 'ضريح الامام')
      END AS q_synonym,
      regexp_split_to_array(lower(trim(coalesce(p_query, ''))), E'\\s+') AS tokens
  )
  SELECT s.id, s.name_ar, s.address, s.latitude, s.longitude
  FROM public.map_place_suggestions s CROSS JOIN query_data qd
  WHERE s.governorate_key = p_governorate_key AND s.is_active = true AND length(qd.q) >= 2
    AND (
      lower(s.name_ar || ' ' || coalesce(s.address, '') || ' ' || coalesce(s.search_terms, '')) LIKE '%' || qd.q || '%'
      OR (qd.q_synonym <> qd.q AND lower(s.name_ar || ' ' || coalesce(s.address, '') || ' ' || coalesce(s.search_terms, '')) LIKE '%' || qd.q_synonym || '%')
      OR (cardinality(qd.tokens) > 1 AND NOT EXISTS (
        SELECT 1 FROM unnest(qd.tokens) AS token(value)
        WHERE token.value <> '' AND lower(s.name_ar || ' ' || coalesce(s.address, '') || ' ' || coalesce(s.search_terms, '')) NOT LIKE '%' || token.value || '%'
      ))
    )
  ORDER BY
    CASE WHEN s.source = 'manual' THEN 0 WHEN s.source = 'openstreetmap' THEN 1 WHEN s.source = 'photon' THEN 2 ELSE 3 END,
    CASE WHEN lower(s.name_ar) = qd.q OR lower(s.name_ar) = qd.q_synonym THEN 0
      WHEN lower(s.name_ar) LIKE qd.q || '%' OR lower(s.name_ar) LIKE qd.q_synonym || '%' THEN 1 ELSE 5 END,
    CASE WHEN p_center_lat IS NOT NULL AND p_center_lng IS NOT NULL
      THEN power((s.latitude - p_center_lat) * cos(radians(p_center_lat)), 2) + power(s.longitude - p_center_lng, 2) ELSE 0 END,
    length(s.name_ar), s.name_ar ASC
  LIMIT greatest(1, least(coalesce(p_limit, 50), 50));
$function$;
