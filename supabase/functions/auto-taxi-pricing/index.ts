import { createClient } from "https://esm.sh/@supabase/supabase-js@2.119.0";
import { getSupabasePublishableKey, getSupabaseSecretKey, createSupabaseFetch } from "../_shared/api-keys.ts";
import boundaries from "./iraq-governorate-boundaries.json" with { type: "json" };
import { calculateServerTaxiFare } from "../_shared/taxi-pricing.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: corsHeaders });
const TAXI_REQUEST_IDEMPOTENCY_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
async function sha256HexJson(value: unknown): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function replayTaxiRequestIfPresent(
  admin: any,
  userClient: any,
  userId: string,
  requestKey: string,
  payloadHash: string,
  couponCode: string | null,
): Promise<Response | null> {
  const { data: existing, error: existingError } = await admin.from("service_requests")
    .select("id,coupon_code,client_request_hash,coupon_discount,customer_payable,price_estimate,distance_km,duration_min,taxi_auto_percent")
    .eq("customer_id", userId)
    .eq("client_request_key", requestKey)
    .maybeSingle();

  if (existingError) {
    console.error("[auto-taxi-pricing] idempotency lookup failed:", existingError.code || "unknown");
    return json({ error: "تعذر التحقق من نتيجة إرسال الطلب. أعد المحاولة بنفس الطلب.", code: "IDEMPOTENCY_LOOKUP_FAILED" }, 503);
  }
  if (!existing) return null;
  if (existing.client_request_hash !== payloadHash) {
    return json({ error: "تم استخدام معرّف المحاولة مع بيانات طلب مختلفة.", code: "IDEMPOTENCY_KEY_REUSED" }, 409);
  }

  let replayCouponResult: any = null;
  let couponWarning: string | null = null;
  if (couponCode && !existing.coupon_code) {
    const { data: applied, error: applyError } = await userClient.rpc("apply_coupon_to_existing_request", {
      p_request_id: existing.id,
      p_code: couponCode,
    });
    if (applyError) couponWarning = "تم إنشاء الطلب، لكن تعذّر تطبيق الكوبون. يمكنك متابعة الطلب دون الخصم.";
    else replayCouponResult = applied;
  }

  return json({
    requestId: existing.id,
    distanceKm: Number(existing.distance_km),
    durationMin: Number(existing.duration_min),
    priceEstimate: Number(existing.price_estimate),
    autoPercent: Number(existing.taxi_auto_percent ?? 0),
    trafficPercent: 0,
    demandPercent: 0,
    routeSource: "idempotent_replay",
    couponDiscount: Number(replayCouponResult?.discount ?? existing.coupon_discount ?? 0),
    customerPayable: replayCouponResult?.payable ?? existing.customer_payable ?? null,
    couponWarning,
    replayed: true,
  });
}
type Category = "economy" | "premium" | "luxury";
type Point = { lat: number; lng: number };
const names: Record<string,string> = {
  baghdad:"Baghdad",basra:"Al-Basrah",nineveh:"Ninawa",erbil:"Erbil",
  sulaymaniyah:"Al-Sulaimaniyah",duhok:"Dohuk",kirkuk:"Kirkuk",najaf:"An-Najaf",
  karbala:"Karbala",babil:"Babil",anbar:"Al-Anbar",diyala:"Diyala",
  saladin:"Salah al-Din",wasit:"Wasit",dhiqar:"Dhi Qar",maysan:"Maysan",
  muthanna:"Al-Muthanna",qadisiyah:"Al-Qadisiyah",
};
const governorates = [
  ["baghdad","بغداد",33.3152,44.3661],["basra","البصرة",30.5085,47.7804],
  ["nineveh","نينوى",36.34,43.13],["erbil","أربيل",36.1911,44.0092],
  ["sulaymaniyah","السليمانية",35.5613,45.4306],["duhok","دهوك",36.8669,42.9503],
  ["kirkuk","كركوك",35.4681,44.3922],["najaf","النجف",32.0259,44.3462],
  ["karbala","كربلاء",32.616,44.0249],["babil","بابل",32.4637,44.4196],
  ["anbar","الأنبار",33.4206,43.3058],["diyala","ديالى",33.7502,44.6066],
  ["saladin","صلاح الدين",34.6,43.68],["wasit","واسط",32.5128,45.8182],
  ["dhiqar","ذي قار",31.0439,46.2573],["maysan","ميسان",31.8356,47.1449],
  ["muthanna","المثنى",31.3099,45.2803],["qadisiyah","القادسية",31.9929,44.925],
] as const;
function validPoint(p: any): p is Point {
  return p && Number.isFinite(p.lat) && Number.isFinite(p.lng) &&
    p.lat >= -90 && p.lat <= 90 && p.lng >= -180 && p.lng <= 180;
}
function inRing(point: Point, ring: number[][]) {
  let hit=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[i],b=ring[j]; if(!a||!b) continue;
    if(a[1]>point.lat!==b[1]>point.lat &&
      point.lng<((b[0]-a[0])*(point.lat-a[1]))/(b[1]-a[1])+a[0]) hit=!hit;
  }
  return hit;
}
function featureFor(key:string) {
  const shape=names[key];
  return (boundaries as any).features.find((f:any)=>f.properties?.shapeName===shape);
}
function isInGovernorate(point:Point,key:string) {
  const feature=featureFor(key); if(!feature) return false;
  const rings=feature.geometry.coordinates;
  return !!rings[0] && inRing(point,rings[0]) && !rings.slice(1).some((ring:number[][])=>inRing(point,ring));
}

function governorateKeyFor(point: Point): string | null {
  return governorates.find((item) => isInGovernorate(point, item[0]))?.[0] ?? null;
}

function decodeGooglePolyline(encoded:string):Point[] {
  const points:Point[]=[]; let index=0,lat=0,lng=0;
  while(index<encoded.length) {
    let result=0,shift=0,byte=0;
    do { byte=encoded.charCodeAt(index++)-63; result|=(byte&0x1f)<<shift; shift+=5; } while(byte>=0x20&&index<encoded.length);
    lat+=(result&1)?~(result>>1):(result>>1);
    result=0;shift=0;
    do { byte=encoded.charCodeAt(index++)-63; result|=(byte&0x1f)<<shift; shift+=5; } while(byte>=0x20&&index<encoded.length);
    lng+=(result&1)?~(result>>1):(result>>1);
    points.push({lat:lat/1e5,lng:lng/1e5});
  }
  return points;
}
// Reject provider/cache distances that are physically implausible for the
// submitted endpoints. This is a guardrail, not a replacement for road routing.
function straightLineDistanceKm(from: Point, to: Point) {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const dLat = radians(to.lat - from.lat);
  const dLng = radians(to.lng - from.lng);
  const lat1 = radians(from.lat);
  const lat2 = radians(to.lat);
  const rawA = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  const a = Math.max(0, Math.min(1, rawA));
  return 6371.0088 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function plausibleRoadDistance(from: Point, to: Point, distanceKm: number) {
  const directKm = straightLineDistanceKm(from, to);
  if (!Number.isFinite(directKm) || directKm <= 0 ||
      !Number.isFinite(distanceKm) || distanceKm <= 0) return false;
  const maximumPlausibleKm = Math.max(directKm * 4, directKm + 8, 3);
  return distanceKm >= directKm * 0.95 && distanceKm <= maximumPlausibleKm;
}

async function route(from:Point,to:Point,admin:any,intermediates:Point[] = []) {
  const key=Deno.env.get("GOOGLE_MAPS_API_KEY");
  if(!key) throw new Error("سنصل إليك قريباً. خدمة التحقق من الطريق والازدحام غير متاحة حالياً.");
  // Do not use the 24-hour distance cache for a fare quote: it cannot prove
  // that the road is still open or reflect current traffic.
  const response=await fetch("https://routes.googleapis.com/directions/v2:computeRoutes",{
    method:"POST",
    headers:{"Content-Type":"application/json","X-Goog-Api-Key":key,
      "X-Goog-FieldMask":"routes.distanceMeters,routes.duration,routes.staticDuration,routes.polyline.encodedPolyline"},
    body:JSON.stringify({
      origin:{location:{latLng:{latitude:from.lat,longitude:from.lng}}},
      destination:{location:{latLng:{latitude:to.lat,longitude:to.lng}}},
      travelMode:"DRIVE",routingPreference:"TRAFFIC_AWARE_OPTIMAL",
      departureTime:new Date().toISOString(),computeAlternativeRoutes:false,
      languageCode:"ar",units:"METRIC",
      ...(intermediates.length ? {intermediates:intermediates.map((point)=>({location:{latLng:{latitude:point.lat,longitude:point.lng}}}))} : {})
    }),
    signal:AbortSignal.timeout(12000)
  });
  if(!response.ok) throw new Error("سنصل إليك قريباً. تعذّر التحقق من حالة الطريق والازدحام حالياً.");
  const result=await response.json() as any;
  const selected=(result.routes??[]).find((r:any)=>
    Number.isFinite(r.distanceMeters)&&r.distanceMeters>0&&
    typeof r.duration==="string"&&/^\\d+(\\.\\d+)?s$/.test(r.duration)&&parseFloat(r.duration)>0&&
    typeof r.staticDuration==="string"&&/^\\d+(\\.\\d+)?s$/.test(r.staticDuration)&&parseFloat(r.staticDuration)>0&&typeof r.polyline?.encodedPolyline==="string");
  if(!selected) throw new Error("سنصل إليك قريباً. لم نعثر على طريق سيارة صالح ومؤكد بين الموقعين.");
  const distanceKm=Number(selected.distanceMeters)/1000;
  const durationMin=parseFloat(selected.duration)/60;
  const staticDurationMin=parseFloat(selected.staticDuration)/60;
  const roadGeometryPoints=decodeGooglePolyline(selected.polyline.encodedPolyline).filter(validPoint);
  if(roadGeometryPoints.length<2) throw new Error("سنصل إليك قريباً. تعذّر رسم الطريق على الخريطة.");
  const routePoints=[from,...intermediates,to];
  const directPathKm=routePoints.slice(1).reduce((sum,point,index)=>sum+straightLineDistanceKm(routePoints[index],point),0);
  const plausible=intermediates.length===0
    ? plausibleRoadDistance(from,to,distanceKm)
    : Number.isFinite(directPathKm)&&directPathKm>0&&distanceKm>=directPathKm*0.95&&distanceKm<=Math.max(directPathKm*4,directPathKm+8,3);
  if(!plausible||!Number.isFinite(durationMin)||durationMin<=0||
     !Number.isFinite(staticDurationMin)||staticDurationMin<=0) {
    throw new Error("سنصل إليك قريباً. بيانات الطريق أو المسافة غير متطابقة، لذلك لم نعرض سعراً.");
  }
  return {
    distanceKm,durationMin,staticDurationMin,
    trafficRatio:durationMin/staticDurationMin,
    routePoints:roadGeometryPoints,
    routeSource:"google_routes_traffic",cacheHit:false
  };
}

async function finalizeApprovedTripChange(user:any,admin:any,proposalId:string):Promise<Response> {
  const {data:proposal,error:proposalError}=await admin.from("trip_change_proposals")
    .select("id,request_id,target_user,payload,status,expires_at")
    .eq("id",proposalId).maybeSingle();
  if(proposalError) return json({error:"تعذّر التحقق من موافقة تعديل الرحلة."},503);
  if(!proposal||proposal.target_user!==user.id||proposal.status!=="approved"||new Date(proposal.expires_at).getTime()<=Date.now()) {
    return json({error:"طلب التعديل غير موجود أو لم تتم الموافقة عليه من الطرف الآخر."},403);
  }
  const {data:request,error:requestError}=await admin.from("service_requests")
    .select("id,customer_id,provider_id,provider_role,type,status,vehicle_category,pickup_lat,pickup_lng,dest_lat,dest_lng,extra_stops,trip_type,extra_minutes,taxi_urgency_enabled,work_hours")
    .eq("id",proposal.request_id).maybeSingle();
  if(requestError||!request) return json({error:"تعذّر تحميل بيانات الرحلة."},503);
  if(!["accepted","in_progress"].includes(String(request.status))||!request.provider_id) {
    return json({error:"لا يمكن تعديل رحلة غير نشطة."},409);
  }
  const payload=proposal.payload??{};
  if(request.type==="service") {
    if(request.provider_role!=="worker") return json({error:"تعديلات مواقع العمل والمدة متاحة لطلبات الأسطة فقط.",code:"TRIP_CHANGE_REQUIRES_USTA"},403);
    const hasWorkHours=Object.prototype.hasOwnProperty.call(payload,"extra_work_hours");
    const hasExtraSites=Object.prototype.hasOwnProperty.call(payload,"extra_stops");
    const addedHours=hasWorkHours?Number(payload.extra_work_hours):0;
    const stops=hasExtraSites?payload.extra_stops:[];
    if((!hasWorkHours&&!hasExtraSites)||
       Object.keys(payload).some((key)=>key!=="extra_work_hours"&&key!=="extra_stops")||
       (hasWorkHours&&(!Number.isFinite(addedHours)||addedHours<0.5||addedHours>8||Math.round(addedHours*2)!==addedHours*2))||
       (hasExtraSites&&(!Array.isArray(stops)||stops.length<1||stops.length>3||
         stops.some((stop:any)=>typeof stop?.label!=="string"||!stop.label.trim()||stop.label.length>300||
           !validPoint({lat:Number(stop.lat),lng:Number(stop.lng)}))))) {
      return json({error:"طلب موقع العمل أو تمديد المدة غير صالح.",code:"INVALID_SERVICE_CHANGE"},400);
    }
    const {data:applied,error:applyError}=await admin.rpc("finalize_trip_change_proposal",{
      _proposal_id:proposalId,
      _distance_km:null,
      _duration_min:null,
      _price_estimate:null,
      _fare_breakdown:null,
      _is_intercity:null
    });
    if(applyError||applied!==true) {
      console.error("[auto-taxi-pricing] service change finalization failed",applyError?.code||"unknown");
      return json({error:"تعذّر اعتماد تعديل موقع العمل أو مدته.",code:"SERVICE_CHANGE_FINALIZE_FAILED"},409);
    }
    return json({success:true,proposalId,requestId:request.id,
      ...(hasWorkHours?{workHoursAdded:addedHours,workHoursTotal:Number(request.work_hours??0)+addedHours}:{}),
      ...(hasExtraSites?{extraSitesCount:stops.length}:{})});
  }
  if(request.type!=="taxi") return json({error:"نوع الطلب لا يدعم تعديل الرحلة.",code:"UNSUPPORTED_TRIP_CHANGE_TYPE"},400);
  const from={lat:Number(request.pickup_lat),lng:Number(request.pickup_lng)};
  const to={
    lat:Number(payload.dest_lat??request.dest_lat),
    lng:Number(payload.dest_lng??request.dest_lng)
  };
  if(!validPoint(from)||!validPoint(to)) return json({error:"موقع الانطلاق أو الوجهة غير صالح."},400);
  const stops=Array.isArray(payload.extra_stops)?payload.extra_stops:
    Array.isArray(request.extra_stops)?request.extra_stops:[];
  if(stops.length>3) return json({error:"عدد المحطات الإضافية يتجاوز الحد المسموح."},400);
  const intermediates:Point[]=stops.map((stop:any)=>({lat:Number(stop.lat),lng:Number(stop.lng)}));
  if(intermediates.some((point)=>!validPoint(point))) return json({error:"إحداثيات إحدى المحطات غير صالحة."},400);
  const tripType=String(payload.trip_type??request.trip_type??"one_way");
  const extraMinutes=Number(payload.extra_minutes??request.extra_minutes??0);
  if(!["one_way","round_trip","second_trip","stop"].includes(tripType)||
     !Number.isInteger(extraMinutes)||extraMinutes<0||extraMinutes>120||extraMinutes%5!==0) {
    return json({error:"خيارات الرحلة أو وقت التوقف غير صالح."},400);
  }
  let routeData:any;
  try { routeData=await route(from,to,admin,intermediates); }
  catch(error) {
    console.error("[auto-taxi-pricing] approved trip change route failed",error instanceof Error?error.message:"unknown");
    return json({error:error instanceof Error?error.message:"تعذّر حساب الطريق الجديد.",code:"TRIP_CHANGE_ROUTE_FAILED"},503);
  }
  const fromGovernorate=governorateKeyFor(from);
  const toGovernorate=governorateKeyFor(to);
  if(!fromGovernorate||!toGovernorate) return json({error:"يجب أن تكون الوجهة داخل العراق."},400);
  const isIntercity=fromGovernorate!==toGovernorate;
  let priceEstimate:number|null=null;
  let fareBreakdown:any=null;
  if(request.type==="taxi"&&request.vehicle_category!=="large") {
    const {data:quote,error:quoteError}=await admin.rpc("calculate_taxi_quote_internal",{
      p_governorate_key:fromGovernorate,
      p_is_intercity:isIntercity,
      p_distance_km:Number(routeData.distanceKm),
      p_duration_min:Number(routeData.durationMin),
      p_trip_type:tripType,
      p_extra_minutes:extraMinutes,
      p_urgency_enabled:request.taxi_urgency_enabled===true,
      p_auto_percent:0
    });
    if(quoteError||!quote) return json({error:"تعذّر احتساب أجرة التعديل بالتعرفة المعتمدة.",code:"TRIP_CHANGE_QUOTE_FAILED"},503);
    const prices=quote.categoryPrices as Record<Category,number>;
    const minimums=quote.minFares as Record<Category,number>;
    const economyRaw=Number(quote.economyRaw);
    const peakPercent=Number(quote.peakPercent);
    const regionalPercent=Number(quote.regionalPercent);
    const autoPercent=Number(quote.autoPercent);
    const urgencyPercent=Number(quote.urgencyPercent);
    if(!prices||!minimums||!Number.isFinite(economyRaw)||!Number.isFinite(peakPercent)||
       !Number.isFinite(regionalPercent)||!Number.isFinite(autoPercent)||!Number.isFinite(urgencyPercent)) {
      return json({error:"بيانات التسعير المعتمدة غير مكتملة."},503);
    }
    for(const category of ["economy","premium","luxury"] as Category[]) {
      const expected=calculateServerTaxiFare({
        category,economyRaw,minFare:Number(minimums[category]),tripType:tripType as any,
        extraMinutes,peakPercent,regionalPercent,autoPercent,urgencyPercent
      });
      if(expected!==Number(prices[category])) return json({error:"لم تتطابق نتيجة التسعير مع حساب قاعدة البيانات.",code:"TRIP_CHANGE_FARE_PARITY_FAILED"},503);
    }
    priceEstimate=Number(prices[request.vehicle_category as Category]);
    if(!Number.isSafeInteger(priceEstimate)||priceEstimate<1000) return json({error:"الأجرة الجديدة غير صالحة."},503);
    fareBreakdown={
      source:"canonical_database_quote",
      distanceKm:Number(routeData.distanceKm),
      durationMin:Number(routeData.durationMin),
      tripType,extraMinutes,peakPercent,regionalPercent,autoPercent,urgencyPercent,
      categoryPrices:prices
    };
  }
  const {data:applied,error:applyError}=await admin.rpc("finalize_trip_change_proposal",{
    _proposal_id:proposalId,
    _distance_km:Number(routeData.distanceKm),
    _duration_min:Number(routeData.durationMin),
    _price_estimate:priceEstimate,
    _fare_breakdown:fareBreakdown,
    _is_intercity:isIntercity
  });
  if(applyError||applied!==true) {
    console.error("[auto-taxi-pricing] trip change finalization failed",applyError?.code||"unknown");
    return json({error:"تعذّر اعتماد تعديل الرحلة. لم نغيّر بياناتها.",code:"TRIP_CHANGE_FINALIZE_FAILED"},409);
  }
  return json({
    success:true,proposalId,requestId:request.id,
    distanceKm:Number(routeData.distanceKm),durationMin:Number(routeData.durationMin),
    priceEstimate,routeSource:routeData.routeSource,tripType,extraMinutes
  });
}

Deno.serve(async (req) => {
  if(req.method==="OPTIONS") return new Response("ok",{headers:corsHeaders});
  if(req.method!=="POST") return json({error:"الطريقة غير مدعومة"},405);
  const url=Deno.env.get("SUPABASE_URL"), anon=getSupabasePublishableKey(), service=getSupabaseSecretKey();
  if(!url||!anon||!service) return json({error:"إعدادات خدمة التسعير غير مكتملة"},503);
  const auth=req.headers.get("Authorization")||"";
  if(!auth.startsWith("Bearer ")) return json({error:"سجّل الدخول أولاً"},401);
  const userClient=createClient(url,anon,{global:{fetch:createSupabaseFetch(anon),headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  const admin=createClient(url,service,{global:{fetch:createSupabaseFetch(service)},auth:{persistSession:false,autoRefreshToken:false}});
  // Edge Functions have no browser session storage: validate the bearer token explicitly.
  const {data:{user},error:userError}=await userClient.auth.getUser(auth.slice(7));
  if(userError||!user) {
    console.error("[auto-taxi-pricing] bearer validation failed", userError?.code || "no_user", userError?.message || "");
    return json({error:"انتهت جلسة الدخول أو تعذّر التحقق منها. سجّل الدخول مجدداً وحاول.",code:"AUTH_SESSION_INVALID"},401);
  }
  const body=await req.json().catch(()=>null);
  if(body?.action==="finalizeChange") {
    const proposalId=typeof body.proposalId==="string"?body.proposalId.trim():"";
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(proposalId)) {
      return json({error:"معرّف طلب التعديل غير صالح."},400);
    }
    return await finalizeApprovedTripChange(user,admin,proposalId);
  }
  const {data:roles,error:rolesError}=await admin.from("user_roles").select("role").eq("user_id",user.id);
  if(rolesError||!roles?.some((r:any)=>r.role==="customer"))
    return json({error:"إنشاء طلبات التاكسي متاح لحسابات الزبائن فقط"},403);
  if(!body||!validPoint(body.from)||!validPoint(body.to)) return json({error:"إحداثيات الانطلاق والوجهة غير صالحة"},400);
  const rawCategory=typeof body.vehicleCategory==="string"?body.vehicleCategory.trim().toLowerCase():"";
  if(!["economy","premium","luxury"].includes(rawCategory)) {
    console.warn("[auto-taxi-pricing] invalid vehicle category", { action: body.action, category: rawCategory.slice(0,40) || "(missing)" });
    return json({error:"فئة السيارة المرسلة غير مدعومة للتسعير التلقائي",code:"INVALID_VEHICLE_CATEGORY",receivedCategory:rawCategory||null,allowedCategories:["economy","premium","luxury"]},400);
  }
  const category=rawCategory as Category;
  const allowedTripTypes = ["one_way","round_trip","second_trip","stop"] as const;
  if (body.tripType != null && !allowedTripTypes.includes(body.tripType)) {
    return json({error:"نوع الرحلة غير صالح",code:"INVALID_TRIP_TYPE"},400);
  }
  const tripType = (body.tripType ?? "one_way") as typeof allowedTripTypes[number];
  const extraMinutes=Number(body.extraMinutes??0);
  if(!Number.isInteger(extraMinutes)||extraMinutes<0||extraMinutes>120||extraMinutes%5!==0) return json({error:"وقت التوقف يجب أن يكون من 0 إلى 120 دقيقة وبفواصل 5 دقائق"},400);
  const suppliedPickupKey = typeof body.pickupGovernorateKey === "string"
    ? body.pickupGovernorateKey
    : typeof body.governorateKey === "string" ? body.governorateKey : null;
  const suppliedDestinationKey = typeof body.destinationGovernorateKey === "string"
    ? body.destinationGovernorateKey
    : null;
  // Validate both coordinates against the exact same Iraq governorate polygons
  // used by maps-proxy, then use the same route cache/provider directly. This
  // removes a second Edge Function hop and duplicate auth validation.
  const fromGovernorate = governorateKeyFor(body.from);
  const toGovernorate = governorateKeyFor(body.to);
  if (!fromGovernorate || !toGovernorate) {
    return json({ error: "يجب أن تكون نقطتا الانطلاق والوجهة داخل حدود العراق", code: "ROUTE_VALIDATION_FAILED" }, 400);
  }
  const isIntercity = fromGovernorate !== toGovernorate;
  if ((suppliedPickupKey && suppliedPickupKey !== fromGovernorate) ||
      (suppliedDestinationKey && suppliedDestinationKey !== toGovernorate)) {
    return json({ error: "المحافظة المحددة لا تطابق موقع الرحلة الفعلي. حدّد المحافظات من جديد." }, 400);
  }
  if (body.action !== "quote" && isIntercity && !suppliedDestinationKey) {
    return json({ error: "أنت خارج محافظتك، يرجى تحديد المحافظة المراد التوجه إليها." }, 400);
  }
  if (typeof body.isIntercity === "boolean" && body.isIntercity !== isIntercity) {
    return json({ error: "المحافظة المحددة لا تطابق مسار الرحلة. حدّد محافظة الوجهة من جديد." }, 400);
  }
  if (body.action !== "quote" && body.action !== "create") {
    return json({ error: "نوع العملية غير مدعوم" }, 400);
  }

  const clientRequestId = body.action === "create" && body.clientRequestId != null
    ? String(body.clientRequestId).trim().toLowerCase()
    : null;
  if (body.action === "create" && body.clientRequestId != null && !TAXI_REQUEST_IDEMPOTENCY_UUID.test(clientRequestId ?? "")) {
    return json({ error: "معرّف محاولة الطلب غير صالح", code: "INVALID_IDEMPOTENCY_KEY" }, 400);
  }
  const couponCode = typeof body.couponCode === "string" && body.couponCode.trim()
    ? body.couponCode.trim().toUpperCase()
    : null;
  const idempotencyPayloadHash = clientRequestId
    ? await sha256HexJson({
        customerId: user.id,
        category,
        pickup: { lat: Number(body.from.lat), lng: Number(body.from.lng) },
        destination: { lat: Number(body.to.lat), lng: Number(body.to.lng) },
        pickupText: String(body.pickupText || "موقع محدد على الخريطة").slice(0, 300),
        destinationText: String(body.destinationText || "الوجهة المحددة على الخريطة").slice(0, 300),
        notes: typeof body.notes === "string" ? body.notes.slice(0, 2000) : null,
        tripType,
        extraMinutes,
        urgencyEnabled: body.urgencyEnabled === true,
        couponCode,
        suppliedPickupKey,
        suppliedDestinationKey,
        isIntercity,
      })
    : null;

  if (clientRequestId && idempotencyPayloadHash) {
    const replayResponse = await replayTaxiRequestIfPresent(
      admin, userClient, user.id, clientRequestId, idempotencyPayloadHash, couponCode,
    );
    if (replayResponse) return replayResponse;
  }

  let routeData: any;
  try {
    routeData = await route(body.from, body.to, admin);
  } catch (error) {
    console.error("[auto-taxi-pricing] driving route unavailable", error instanceof Error ? error.message : "unknown");
    return json({ error: error instanceof Error ? error.message : "تعذّر حساب مسار الطريق", code: "ROUTE_VALIDATION_FAILED" }, 503);
  }
  if (!Number.isFinite(Number(routeData.distanceKm)) || Number(routeData.distanceKm) <= 0 ||
      !Number.isFinite(Number(routeData.durationMin)) || Number(routeData.durationMin) <= 0) {
    return json({ error: "سنصل إليك قريباً. بيانات الطريق أو المسافة غير صالحة، لذلك لم نعرض سعراً.", code: "ROUTE_VALIDATION_FAILED" }, 503);
  }
  // Quotes already derive the exact destination governorate from the
  // submitted coordinates. Do not force an extra client lookup before showing
  // the price; request creation still requires the returned exact key.
  const {data:controlRows,error:controlError}=await admin.from("taxi_pricing_auto_controls")
    .select("governorate_key,auto_monitor_enabled,traffic_surcharge_cap_percent,demand_increase_cap_percent,demand_discount_cap_percent,auto_demand_percent")
    .in("governorate_key",[fromGovernorate,"all"]);
  if(controlError) {
    console.error("[auto-taxi-pricing] automatic pricing controls unavailable",controlError.code||"unknown");
    return json({error:"سنصل إليك قريباً. تعذّر التحقق من إعدادات التسعير الآلي حالياً.",code:"AUTO_PRICING_CONTROLS_UNAVAILABLE"},503);
  }
  const activeControls=(controlRows??[]).find((row:any)=>row.governorate_key===fromGovernorate)
    ??(controlRows??[]).find((row:any)=>row.governorate_key==="all");
  const autoMonitorEnabled=activeControls?.auto_monitor_enabled===true;
  const trafficRatio=Number(routeData.trafficRatio);
  if(!Number.isFinite(trafficRatio)||trafficRatio<=0) {
    return json({error:"سنصل إليك قريباً. لم نستطع التحقق من زمن الطريق الحالي.",code:"TRAFFIC_VERIFICATION_FAILED"},503);
  }
  const trafficPercent=autoMonitorEnabled
    ? Math.min(Math.max(0,Number(activeControls?.traffic_surcharge_cap_percent)||0),Math.max(0,(trafficRatio-1)*100))
    : 0;
  const demandPercent=autoMonitorEnabled
    ? Number(activeControls?.auto_demand_percent)||0
    : 0;
  const demandDiscountCap=Math.max(0,Number(activeControls?.demand_discount_cap_percent)||0);
  const autoPercent=autoMonitorEnabled
    ? Math.max(-demandDiscountCap,Math.min(200,demandPercent+trafficPercent))
    : 0;
  const routed = {
    distanceKm: Number(routeData.distanceKm),
    durationMin: Number(routeData.durationMin),
    routeSource: String(routeData.routeSource || "maps_proxy"),
    cacheHit: routeData.cacheHit === true,
  };
  // Supabase is the single source of truth for tariffs and fare arithmetic.
  // The private RPC is executable only by service_role; it resolves local then global admin tariffs.
  const {data:quoteData,error:quoteError}=await admin.rpc("calculate_taxi_quote_internal",{
    p_governorate_key:fromGovernorate,
    p_is_intercity:isIntercity,
    p_distance_km:routed.distanceKm,
    p_duration_min:routed.durationMin,
    p_trip_type:tripType,
    p_extra_minutes:extraMinutes,
    p_urgency_enabled:body.urgencyEnabled===true,
    p_auto_percent:autoPercent,
  });
  if(quoteError||!quoteData) {
    console.error("[auto-taxi-pricing] canonical Supabase quote failed",quoteError?.code||"no_quote");
    return json({error:"سنصل إليك قريباً. تعذّر التحقق من السعر المعتمد من الإدارة.",code:"CANONICAL_PRICING_FAILED"},503);
  }
  const categoryPrices=quoteData.categoryPrices as Record<Category,number>;
  const minFares=quoteData.minFares as Record<Category,number>;
  const economyRaw=Number(quoteData.economyRaw);
  const peakPercent=Number(quoteData.peakPercent);
  const regionalPercent=Number(quoteData.regionalPercent);
  const quotedAutoPercent=Number(quoteData.autoPercent);
  const urgencyPercent=Number(quoteData.urgencyPercent);
  if(!categoryPrices||!minFares||!Number.isFinite(economyRaw)||economyRaw<0||
     !Number.isFinite(peakPercent)||peakPercent<0||peakPercent>200||
     !Number.isFinite(regionalPercent)||regionalPercent<0||regionalPercent>200||
     !Number.isFinite(quotedAutoPercent)||quotedAutoPercent < -50 || quotedAutoPercent > 200||
     !Number.isFinite(urgencyPercent)||urgencyPercent<0||urgencyPercent>100||
     !Number.isSafeInteger(Number(categoryPrices.economy))||
     !Number.isSafeInteger(Number(categoryPrices.premium))||
     !Number.isSafeInteger(Number(categoryPrices.luxury))) {
    console.error("[auto-taxi-pricing] canonical quote returned invalid fields");
    return json({error:"سنصل إليك قريباً. بيانات السعر غير مكتملة، لذلك أوقفنا الطلب للحماية.",code:"INVALID_CANONICAL_QUOTE"},503);
  }
  // Independent parity check: if edge and database arithmetic ever diverge,
  // reject the quote rather than show a price that could differ on insert.
  for(const fareCategory of ["economy","premium","luxury"] as Category[]) {
    const minimum=Number(minFares[fareCategory]);
    if(!Number.isFinite(minimum)||minimum<0) {
      return json({error:"سنصل إليك قريباً. تعذّر التحقق من الحد الأدنى للأجرة.",code:"INVALID_CATEGORY_MINIMUM"},503);
    }
    const expected=calculateServerTaxiFare({
      category:fareCategory,economyRaw,minFare:minimum,tripType,extraMinutes,peakPercent,regionalPercent,autoPercent:quotedAutoPercent,urgencyPercent,
    });
    if(expected!==Number(categoryPrices[fareCategory])) {
      console.error("[auto-taxi-pricing] database/edge fare parity mismatch",fareCategory);
      return json({error:"سنصل إليك قريباً. تعذّر مطابقة السعر النهائي، لذلك لم نعرض مبلغاً غير مؤكد.",code:"FARE_PARITY_MISMATCH"},503);
    }
  }
  const priceEstimate=Number(categoryPrices[category]);
  const urgencyAllowed=Boolean(quoteData.urgencyAllowed);
  const urgencyIsEnabled=Boolean(quoteData.urgencyEnabled);
  if(body.action==="quote") return json({...routed,priceEstimate,categoryPrices,currency:"IQD",vehicleCategory:category,peakPercent,regionalPercent,autoPercent:quotedAutoPercent,trafficPercent,demandPercent,trafficRatio,urgencyEnabled:urgencyIsEnabled,urgencyAllowed,urgencyPercent,governorateKey:fromGovernorate,fromGovernorateKey:fromGovernorate,toGovernorateKey:toGovernorate,isIntercity});
  if (body.action !== "create") return json({ error: "نوع العملية غير مدعوم" }, 400);
  const expectedPrice=Number(body.expectedPriceEstimate);
  if(!Number.isSafeInteger(expectedPrice)||expectedPrice!==priceEstimate) {
    return json({error:"تغيّر السعر بعد آخر عرض. حدّث السعر وراجعه قبل إرسال الطلب.",code:"FARE_CHANGED",currentPrice:priceEstimate},409);
  }
  const governorate=fromGovernorate;
  if(couponCode) {
    const {data:preview,error:previewError}=await userClient.rpc("preview_my_coupon",{p_code:couponCode,p_amount:priceEstimate});
    const previewRow=Array.isArray(preview)?preview[0]:preview;
    if(previewError||!previewRow) return json({error:"الكوبون غير متاح لهذا السعر أو لهذا الحساب"},400);
  }
  const insert={
    customer_id:user.id,type:"taxi",status:"pending",governorate_key:governorate,
    coupon_code:null,
    vehicle_category:category,vehicle_type:null,
    pickup_text:String(body.pickupText||"موقع محدد على الخريطة").slice(0,300),
    pickup_lat:body.from.lat,pickup_lng:body.from.lng,
    dest_text:String(body.destinationText||"الوجهة المحددة على الخريطة").slice(0,300),
    dest_lat:body.to.lat,dest_lng:body.to.lng,
    notes:typeof body.notes==="string"?body.notes.slice(0,2000):null,
    distance_km:routed.distanceKm,duration_min:routed.durationMin,
    price_estimate:priceEstimate,is_intercity:isIntercity,trip_type:tripType,extra_minutes:extraMinutes,
    taxi_auto_percent:quotedAutoPercent,
    regional_peak_percent:regionalPercent,
    taxi_urgency_enabled:urgencyPercent>0,taxi_urgency_percent:urgencyPercent,taxi_peak_percent:peakPercent
  };
  const payloadHash = idempotencyPayloadHash;
  const requestInsert = clientRequestId && payloadHash
    ? { ...insert, client_request_key: clientRequestId, client_request_hash: payloadHash }
    : insert;
  const {data:created,error:createError}=await admin.from("service_requests").insert(requestInsert)
    .select("id,coupon_code,coupon_discount,customer_payable,price_estimate,distance_km,duration_min")
    .single();

  if (createError?.code === "23505" && clientRequestId && payloadHash) {
    const replayResponse = await replayTaxiRequestIfPresent(
      admin, userClient, user.id, clientRequestId, payloadHash, couponCode,
    );
    if (replayResponse) return replayResponse;
  }

  if(createError||!created){console.error("[auto-taxi-pricing] request insert failed:",createError?.code||"unknown");return json({error:"سنصل إليك قريباً. تعذّر اعتماد الطريق والسعر النهائي، ولم نرسل الطلب."},400);}
  let couponResult:any=null;
  let couponWarning:string|null=null;
  if(couponCode) {
    const {data:applied,error:applyError}=await userClient.rpc("apply_coupon_to_existing_request",{p_request_id:created.id,p_code:couponCode});
    if(applyError) couponWarning="تم إنشاء الطلب، لكن تعذّر تطبيق الكوبون. يمكنك متابعة الطلب دون الخصم.";
    else couponResult=applied;
  }
  return json({requestId:created.id,distanceKm:Number(created.distance_km),durationMin:Number(created.duration_min),priceEstimate:Number(created.price_estimate),autoPercent:quotedAutoPercent,trafficPercent,demandPercent,routeSource:routed.routeSource,couponDiscount:Number(couponResult?.discount||0),customerPayable:couponResult?.payable??created.customer_payable??null,couponWarning});
});