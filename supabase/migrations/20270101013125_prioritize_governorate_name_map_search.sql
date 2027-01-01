-- Fast governorate-name searches must not match every address/search-term row.
CREATE INDEX IF NOT EXISTS map_place_suggestions_gov_name_trgm_idx
ON public.map_place_suggestions
USING gin (governorate_key extensions.text_ops, lower(name_ar) extensions.gin_trgm_ops)
WHERE is_active = true;
