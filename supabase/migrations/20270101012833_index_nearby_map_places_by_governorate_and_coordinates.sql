-- Speed up the governorate-scoped bounding-box lookup for nearby landmarks.
CREATE INDEX IF NOT EXISTS map_place_suggestions_nearby_bbox_idx
ON public.map_place_suggestions (governorate_key, latitude, longitude)
WHERE is_active = true;
