-- Tag each push token with the standalone Mamnoon app that registered it.
ALTER TABLE public.user_push_tokens
  ADD COLUMN IF NOT EXISTS app_variant text
  CHECK (app_variant IS NULL OR app_variant IN ('customer','worker','driver','large_driver'));
CREATE INDEX IF NOT EXISTS idx_user_push_tokens_user_app_variant
  ON public.user_push_tokens(user_id, app_variant);

CREATE OR REPLACE FUNCTION public.enqueue_notification_push()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_target_variant text;
BEGIN
  IF NEW.type = 'request_offer' THEN RETURN NEW; END IF;
  v_target_variant := CASE
    WHEN NEW.type = 'ride_offer' THEN 'large_driver'
    WHEN NEW.type IN ('request_accepted','request_cancelled','request_completed',
      'large_vehicle_price_offer','worker_service_price_offer','request_staffing_resumed') THEN 'customer'
    WHEN NEW.data ? 'app_variant' THEN NEW.data->>'app_variant'
    WHEN NEW.type = 'company_announcement' AND NEW.data->>'target' IN ('worker','driver','large_driver') THEN NEW.data->>'target'
    WHEN NEW.type = 'broadcast' AND NEW.data->>'target' = 'workers' THEN 'worker'
    WHEN NEW.type = 'broadcast' AND NEW.data->>'target' = 'drivers' THEN 'driver'
    WHEN NEW.type = 'broadcast' AND NEW.data->>'target' = 'large_drivers' THEN 'large_driver'
    WHEN NEW.type = 'broadcast' AND NEW.data->>'target' = 'customers' THEN 'customer'
    ELSE NULL END;

  INSERT INTO public.push_delivery_outbox(notification_id,request_id,provider_id,expo_push_token,payload)
  SELECT NEW.id,
    CASE WHEN (NEW.data->>'request_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN (NEW.data->>'request_id')::uuid ELSE NULL END,
    NEW.user_id,t.expo_push_token,
    jsonb_build_object(
      'to',t.expo_push_token,'title',NEW.title,'body',NEW.body,
      'sound',CASE WHEN coalesce(t.sound_enabled,true) THEN 'default' ELSE NULL END,
      'priority',CASE WHEN NEW.type IN ('urgent_request','request_accepted') OR NEW.data->>'plan'='gold' THEN 'high' ELSE 'normal' END,
      'channelId',CASE
        WHEN coalesce(t.sound_enabled,true) AND coalesce(t.vibration_enabled,true) THEN 'mamnoon_sound_vibrate'
        WHEN coalesce(t.sound_enabled,true) THEN 'mamnoon_sound_only'
        WHEN coalesce(t.vibration_enabled,true) THEN 'mamnoon_vibrate_only'
        ELSE 'mamnoon_silent' END,
      'data',jsonb_build_object('type',NEW.type,'notification_id',NEW.id,
        'request_id',NEW.data->>'request_id','url',coalesce(NEW.link,'/profile')))
  FROM public.user_push_tokens t
  WHERE t.user_id=NEW.user_id
    AND (v_target_variant IS NULL OR coalesce(t.app_variant,v_target_variant)=v_target_variant)
    AND (t.expo_push_token LIKE 'ExpoPushToken[%' OR t.expo_push_token LIKE 'ExponentPushToken[%')
  ON CONFLICT (notification_id,expo_push_token) WHERE notification_id IS NOT NULL DO NOTHING;
  PERFORM public.process_mamnoon_push_outbox();
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.on_request_completed()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_commission numeric:=0; v_earning numeric:=0; v_pct numeric:=0; v_gross numeric:=0;
BEGIN
 IF NEW.status='completed' AND OLD.status IS DISTINCT FROM 'completed' AND NEW.provider_id IS NOT NULL THEN
  IF NEW.provider_role='driver' THEN
   UPDATE public.driver_profiles SET completed_rides=completed_rides+1 WHERE user_id=NEW.provider_id;
  ELSIF NEW.provider_role='large_driver' THEN
   UPDATE public.naqil_profiles SET completed_rides=completed_rides+1 WHERE user_id=NEW.provider_id;
  ELSIF NEW.provider_role='worker' THEN
   UPDATE public.worker_profiles SET completed_jobs=completed_jobs+1 WHERE user_id=NEW.provider_id;
  END IF;
  v_gross:=coalesce(NEW.customer_price::numeric,NEW.price_estimate,0);
  IF v_gross>0 THEN
   IF NEW.type='taxi' AND NEW.vehicle_category IS NOT NULL THEN
    SELECT coalesce(pr.commission_pct,0) INTO v_pct FROM public.pricing_rules pr
    WHERE pr.vehicle_category=NEW.vehicle_category::text AND pr.active=true ORDER BY pr.updated_at DESC LIMIT 1;
    v_pct:=coalesce(v_pct,0);
   ELSE v_pct:=0; END IF;
   v_commission:=round(v_gross*v_pct/100); v_earning:=v_gross-v_commission;
   INSERT INTO public.driver_wallets(user_id,balance,total_earned,total_commission)
   VALUES(NEW.provider_id,v_earning,v_earning,v_commission)
   ON CONFLICT(user_id) DO UPDATE SET balance=public.driver_wallets.balance+EXCLUDED.balance,
    total_earned=public.driver_wallets.total_earned+EXCLUDED.total_earned,
    total_commission=public.driver_wallets.total_commission+EXCLUDED.total_commission,updated_at=now();
   INSERT INTO public.transactions(user_id,request_id,type,amount,note)
   VALUES(NEW.provider_id,NEW.id,'earning',v_earning,
    CASE WHEN NEW.provider_role='large_driver' THEN 'كسب من طلب ناقل'
      WHEN NEW.provider_role='driver' THEN 'كسب من طلب سيارة' ELSE 'كسب من طلب خدمة' END);
   IF v_commission>0 THEN
    INSERT INTO public.transactions(user_id,request_id,type,amount,note)
    VALUES(NEW.provider_id,NEW.id,'commission',-v_commission,'عمولة المنصة');
   END IF;
   UPDATE public.service_requests SET commission=v_commission WHERE id=NEW.id;
   INSERT INTO public.notifications(user_id,type,title,body,link,data)
   VALUES(NEW.provider_id,'earning','أرباح جديدة','تمت إضافة '||v_earning::text||' د.ع إلى محفظتك','/profile',
    jsonb_build_object('app_variant',NEW.provider_role,'request_id',NEW.id));
  END IF;
  INSERT INTO public.notifications(user_id,type,title,body,link,data)
  VALUES(NEW.customer_id,'request_completed','اكتمل الطلب','يرجى تقييم مقدّم الخدمة','/request/'||NEW.id,
   jsonb_build_object('app_variant','customer','request_id',NEW.id));
 END IF;
 RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enqueue_request_offer_push()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_type text; v_pickup text; v_title text; v_body text; v_urgency smallint; v_price numeric;
BEGIN
 IF NEW.status<>'pending' THEN RETURN NEW; END IF;
 -- Large vehicles already get one detailed ride_offer notification.
 IF NEW.provider_role='large_driver' THEN RETURN NEW; END IF;
 SELECT r.type::text,r.pickup_text,r.urgency_multiplier,
  CASE WHEN r.type::text='taxi' AND r.vehicle_category::text<>'large'
    THEN coalesce(r.customer_payable,r.price_estimate) ELSE r.customer_price END
 INTO v_type,v_pickup,v_urgency,v_price FROM public.service_requests r WHERE r.id=NEW.request_id;
 IF NOT FOUND THEN RETURN NEW; END IF;
 IF coalesce(v_urgency,1)>1 THEN
  v_title:='طلب عاجل ×'||v_urgency::text;
  v_body:='الزبون فعّل وضع الاستعجال ورفع الأجر إلى '||to_char(coalesce(v_price,0),'FM999,999,999')||' د.ع. افتح ممنون لقبول الطلب.';
 ELSIF v_type='taxi' THEN
  v_title:='طلب رحلة جديد';
  v_body:='وصلتك رحلة جديدة'||CASE WHEN nullif(trim(v_pickup),'') IS NOT NULL THEN ' من '||left(trim(v_pickup),90) ELSE '' END||'. افتح ممنون للرد.';
 ELSE
  v_title:='طلب خدمة جديد'; v_body:='وصلك طلب خدمة جديد من زبون قريب. افتح ممنون للتفاصيل.';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.notifications n WHERE n.user_id=NEW.provider_id AND n.type='request_offer' AND n.data->>'offer_id'=NEW.id::text) THEN
  INSERT INTO public.notifications(user_id,type,title,body,link,data)
  VALUES(NEW.provider_id,'request_offer',v_title,v_body,'/request/'||NEW.request_id::text,
   jsonb_build_object('type','request_offer','request_id',NEW.request_id,'offer_id',NEW.id,'urgency_multiplier',coalesce(v_urgency,1)));
 END IF;
 INSERT INTO public.push_delivery_outbox(offer_id,request_id,provider_id,expo_push_token,payload)
 SELECT NEW.id,NEW.request_id,NEW.provider_id,t.expo_push_token,
  CASE WHEN lower(coalesce(t.device_platform,''))='android' AND t.overlay_capable THEN
   jsonb_build_object('to',t.expo_push_token,'priority','high','ttl',180,
    'data',jsonb_build_object('type','provider_request_overlay','request_id',NEW.request_id,'offer_id',NEW.id,
     'urgency_multiplier',coalesce(v_urgency,1),'overlay_title',v_title,'overlay_body',v_body,
     'sound_enabled',coalesce(t.sound_enabled,true),'vibration_enabled',coalesce(t.vibration_enabled,true),
     'url','/request/'||NEW.request_id::text))
  ELSE jsonb_strip_nulls(jsonb_build_object('to',t.expo_push_token,'title',v_title,'body',v_body,
   'sound',CASE WHEN coalesce(t.sound_enabled,true) THEN 'default' ELSE NULL END,'priority','high',
   'channelId',CASE WHEN coalesce(t.sound_enabled,true) AND coalesce(t.vibration_enabled,true) THEN 'mamnoon_sound_vibrate'
    WHEN coalesce(t.sound_enabled,true) THEN 'mamnoon_sound_only' WHEN coalesce(t.vibration_enabled,true) THEN 'mamnoon_vibrate_only'
    ELSE 'mamnoon_silent' END,
   'data',jsonb_build_object('type','request_offer','request_id',NEW.request_id,'offer_id',NEW.id,
    'urgency_multiplier',coalesce(v_urgency,1),'url','/request/'||NEW.request_id::text))) END
 FROM public.user_push_tokens t
 WHERE t.user_id=NEW.provider_id AND coalesce(t.app_variant,NEW.provider_role)=NEW.provider_role
  AND (t.expo_push_token LIKE 'ExpoPushToken[%' OR t.expo_push_token LIKE 'ExponentPushToken[%')
 ON CONFLICT(offer_id,expo_push_token) DO NOTHING;
 PERFORM public.process_mamnoon_push_outbox();
 RETURN NEW;
END;
$function$;
