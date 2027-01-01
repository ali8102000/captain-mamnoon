-- Search governorate aliases in both place names and addresses for every Iraqi governorate.
CREATE OR REPLACE FUNCTION public.search_map_place_suggestions_ranked(
  p_governorate_key text,p_query text,p_limit integer DEFAULT 50,
  p_center_lat double precision DEFAULT NULL,p_center_lng double precision DEFAULT NULL
)
RETURNS TABLE(id uuid,name_ar text,address text,latitude double precision,longitude double precision)
LANGUAGE plpgsql STABLE SET search_path TO public,pg_catalog
AS $function$
DECLARE
 v_query text:=lower(trim(coalesce(p_query,'')));
 v_synonym text; v_governorate_name text; v_governorate_alias text;
 v_tokens text[]; v_limit integer:=greatest(1,least(coalesce(p_limit,50),50));
BEGIN
 IF length(v_query)<2 THEN RETURN; END IF;
 v_synonym:=CASE WHEN v_query LIKE 'مرقد الامام العباس%' THEN 'العتبة العباسية المقدسة'
 WHEN v_query LIKE 'مرقد الامام الحسين%' THEN 'ضريح الامام الحسين'
 ELSE replace(v_query,'مرقد الامام','ضريح الامام') END;
 v_tokens:=regexp_split_to_array(v_query,E'\\s+');
 v_governorate_name:=CASE p_governorate_key
 WHEN 'baghdad' THEN 'بغداد' WHEN 'basra' THEN 'البصره'
 WHEN 'nineveh' THEN 'نينوى' WHEN 'erbil' THEN 'اربيل'
 WHEN 'sulaymaniyah' THEN 'السليمانيه' WHEN 'duhok' THEN 'دهوك'
 WHEN 'kirkuk' THEN 'كركوك' WHEN 'najaf' THEN 'النجف'
 WHEN 'karbala' THEN 'كربلاء' WHEN 'babil' THEN 'بابل'
 WHEN 'anbar' THEN 'الانبار' WHEN 'diyala' THEN 'ديالى'
 WHEN 'saladin' THEN 'صلاح الدين' WHEN 'wasit' THEN 'واسط'
 WHEN 'dhiqar' THEN 'ذي قار' WHEN 'maysan' THEN 'ميسان'
 WHEN 'muthanna' THEN 'المثنى' WHEN 'qadisiyah' THEN 'القادسيه' ELSE '' END;
 v_governorate_alias:=CASE p_governorate_key
 WHEN 'basra' THEN 'البصرة' WHEN 'erbil' THEN 'أربيل'
 WHEN 'sulaymaniyah' THEN 'السليمانية' WHEN 'anbar' THEN 'الأنبار'
 WHEN 'qadisiyah' THEN 'القادسية' ELSE v_governorate_name END;
 IF v_query=v_governorate_name THEN
  RETURN QUERY SELECT s.id,s.name_ar,s.address,s.latitude,s.longitude
  FROM public.map_place_suggestions s
  WHERE s.governorate_key=p_governorate_key AND s.is_active=true
   AND (lower(s.name_ar) LIKE '%'||v_query||'%' OR lower(coalesce(s.address,'')) LIKE '%'||v_query||'%'
    OR lower(s.name_ar) LIKE '%'||v_governorate_alias||'%' OR lower(coalesce(s.address,'')) LIKE '%'||v_governorate_alias||'%')
  ORDER BY CASE WHEN s.source='manual' THEN 0 WHEN s.source='openstreetmap' THEN 1 WHEN s.source='photon' THEN 2 ELSE 3 END,
   CASE WHEN lower(s.name_ar)=v_query OR lower(s.name_ar)=v_governorate_alias THEN 0
    WHEN lower(s.name_ar) LIKE v_query||'%' OR lower(s.name_ar) LIKE v_governorate_alias||'%' THEN 1
    WHEN lower(coalesce(s.address,'')) LIKE '%'||v_query||'%' OR lower(coalesce(s.address,'')) LIKE '%'||v_governorate_alias||'%' THEN 2 ELSE 5 END,
   CASE WHEN p_center_lat IS NOT NULL AND p_center_lng IS NOT NULL
    THEN power((s.latitude-p_center_lat)*cos(radians(p_center_lat)),2)+power(s.longitude-p_center_lng,2) ELSE 0 END,
   length(s.name_ar),s.name_ar ASC LIMIT v_limit;
  RETURN;
 END IF;
 RETURN QUERY SELECT s.id,s.name_ar,s.address,s.latitude,s.longitude
 FROM public.map_place_suggestions s
 WHERE s.governorate_key=p_governorate_key AND s.is_active=true AND (
  lower(s.name_ar||' '||coalesce(s.address,'')||' '||coalesce(s.search_terms,'')) LIKE '%'||v_query||'%'
  OR (v_synonym<>v_query AND lower(s.name_ar||' '||coalesce(s.address,'')||' '||coalesce(s.search_terms,'')) LIKE '%'||v_synonym||'%')
  OR (cardinality(v_tokens)>1 AND NOT EXISTS(SELECT 1 FROM unnest(v_tokens) AS token(value)
   WHERE token.value<>'' AND lower(s.name_ar||' '||coalesce(s.address,'')||' '||coalesce(s.search_terms,'')) NOT LIKE '%'||token.value||'%'))
 )
 ORDER BY CASE WHEN s.source='manual' THEN 0 WHEN s.source='openstreetmap' THEN 1 WHEN s.source='photon' THEN 2 ELSE 3 END,
  CASE WHEN lower(s.name_ar)=v_query OR lower(s.name_ar)=v_synonym THEN 0
   WHEN lower(s.name_ar) LIKE v_query||'%' OR lower(s.name_ar) LIKE v_synonym||'%' THEN 1 ELSE 5 END,
  CASE WHEN p_center_lat IS NOT NULL AND p_center_lng IS NOT NULL
   THEN power((s.latitude-p_center_lat)*cos(radians(p_center_lat)),2)+power(s.longitude-p_center_lng,2) ELSE 0 END,
  length(s.name_ar),s.name_ar ASC LIMIT v_limit;
END;
$function$;