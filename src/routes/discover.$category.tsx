import { useCallback, useEffect, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, MapPin, RefreshCw, Store } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { MobileShell } from "@/components/mobile-shell";
import { getOrLoadDiscoverData } from "@/lib/discover-cache";

type PartnerType = "hotel" | "restaurant" | "store" | "mall";
type Coordinates = { latitude: number; longitude: number };
type Category = { category_key: string; vertical: "store" | "restaurant" | "hotel" | "grocery"; title: string; image_url: string };
type Business = { id: string; partner_type: PartnerType; business_name: string; city: string; address: string; description: string | null; phone: string; promotion_latitude: number | null; promotion_longitude: number | null };
type Product = { id: string; name: string; description: string | null; price_amount: number; currency: string; image_urls: string[]; profile: { id: string; business_name: string; city: string; address: string; business_vertical: string; partner_type: PartnerType; promotion_latitude: number | null; promotion_longitude: number | null } };

export const Route = createFileRoute("/discover/$category")({ ssr: false, component: DiscoverCategoryPage });

function distanceKm(a: Coordinates, b: Coordinates) {
  const rad = (v: number) => v * Math.PI / 180;
  const dLat = rad(b.latitude - a.latitude), dLng = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
function getBrowserLocation(): Promise<Coordinates | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation) return Promise.resolve(null);
  return new Promise(resolve => navigator.geolocation.getCurrentPosition(
    p => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude }),
    () => resolve(null),
    { enableHighAccuracy: false, timeout: 7000, maximumAge: 120000 },
  ));
}
function sortByNearest<T extends { promotion_latitude: number | null; promotion_longitude: number | null }>(rows: T[], location: Coordinates | null) {
  if (!location) return rows;
  return [...rows].sort((a, b) => {
    const distance = (x: T) => x.promotion_latitude == null || x.promotion_longitude == null ? Number.POSITIVE_INFINITY : distanceKm(location, { latitude: x.promotion_latitude, longitude: x.promotion_longitude });
    return distance(a) - distance(b);
  });
}

type DiscoverPayload = { categories: Category[]; items: Business[]; products: Product[]; title?: string; error?: string };
const PAGE_SIZE = 20;

function sortProductsByNearest(rows: Product[], location: Coordinates | null) {
  if (!location) return rows;
  return [...rows].sort((a, b) => {
    const distance = (p: Product) => p.profile.promotion_latitude == null || p.profile.promotion_longitude == null
      ? Number.POSITIVE_INFINITY
      : distanceKm(location, { latitude: p.profile.promotion_latitude, longitude: p.profile.promotion_longitude });
    return distance(a) - distance(b);
  });
}

function DiscoverCategoryPage() {
  const { category: raw } = Route.useParams();
  const isStore = raw.startsWith("store-"), isRestaurant = raw.startsWith("restaurant-"), isHotelCategory = raw.startsWith("hotel-"), isGrocery = raw === "grocery" || raw.startsWith("grocery-");
  const isStoreSection = raw === "store", isRestaurantSection = raw === "restaurant";
  const categoryKey = isStore ? raw.slice(6) : isRestaurant ? raw.slice(11) : isHotelCategory ? raw.slice(6) : isGrocery ? (raw === "grocery" ? "grocery" : raw.slice(8)) : null;
  const vertical = isStore || isStoreSection ? "store" : isRestaurant || isRestaurantSection ? "restaurant" : isGrocery ? "grocery" : isHotelCategory || raw === "hotel" ? "hotel" : null;
  const [title, setTitle] = useState(isGrocery ? "سوبر ماركت وبقالة" : vertical === "store" ? "المتاجر والمولات" : vertical === "restaurant" ? "المطاعم" : raw === "hotel" ? "الفنادق" : "اكتشاف");
  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<Business[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [location, setLocation] = useState<Coordinates | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const categoryStripRef = useRef<HTMLDivElement | null>(null);
  const loadSequenceRef = useRef(0);

  const load = useCallback(async (requestedPage = 0, append = false) => {
    const loadId = ++loadSequenceRef.current;
    if (append) setLoadingMore(true);
    else { setLoading(true); setHasMore(false); }
    const rangeStart = requestedPage * PAGE_SIZE;
    const rangeEnd = rangeStart + PAGE_SIZE - 1;
    setError("");
    // Location lookup runs alongside catalog queries and never blocks first paint.
    const locationPromise = getBrowserLocation();
    const cacheKey = "discover:web:" + raw + ":page:" + requestedPage;

    try {
      const payload = await getOrLoadDiscoverData<DiscoverPayload>(cacheKey, async () => {
        if (vertical && !categoryKey) {
          let businessQuery = (supabase as any).from("partner_business_profiles")
            .select("id,partner_type,business_name,city,address,description,phone,promotion_latitude,promotion_longitude")
            .eq("is_published", true)
            .in("partner_type", vertical === "restaurant" ? ["restaurant"] : vertical === "hotel" ? ["hotel"] : ["store", "mall"]);
          if (vertical === "store") businessQuery = businessQuery.in("business_vertical", ["store", "grocery"]);
          else if (vertical !== "hotel") businessQuery = businessQuery.eq("business_vertical", vertical);
          const [categoryResult, businessResult] = await Promise.all([
            (supabase as any).from("partner_catalog_categories")
              .select("category_key,vertical,title,image_url")
              .in("vertical", vertical === "store" ? ["store", "grocery"] : [vertical])
              .eq("is_active", true).order("sort_order"),
            businessQuery.order("business_name").range(rangeStart, rangeEnd),
          ]);
          if (categoryResult.error || businessResult.error) throw categoryResult.error || businessResult.error;
          return {
            categories: ((categoryResult.data ?? []) as Category[])
              .filter(category => vertical !== "store" || category.vertical === "store" || category.category_key === "grocery")
              .map(category => category.vertical === "grocery" && category.category_key === "grocery" ? { ...category, title: "سوبر ماركت وبقالة" } : category),
            items: (businessResult.data ?? []) as Business[],
            products: [],
          };
        }

        if (categoryKey) {
          const [cat, rows, categoryList] = await Promise.all([
            (supabase as any).from("partner_catalog_categories").select("title").eq("category_key", categoryKey).maybeSingle(),
            (supabase as any).from("partner_catalog_items")
              .select("id,name,description,price_amount,currency,image_urls,profile:partner_business_profiles!inner(id,business_name,city,address,business_vertical,partner_type,promotion_latitude,promotion_longitude)")
              .eq("category_key", categoryKey).eq("is_active", true).eq("profile.is_published", true)
              .order("created_at", { ascending: false }).range(rangeStart, rangeEnd),
            vertical === "store" || vertical === "restaurant" || vertical === "grocery"
              ? (supabase as any).from("partner_catalog_categories")
                  .select("category_key,vertical,title,image_url")
                  .in("vertical", vertical === "store" ? ["store", "grocery"] : [vertical])
                  .eq("is_active", true).order("sort_order")
              : Promise.resolve({ data: [], error: null }),
          ]);
          if (rows.error || categoryList.error) throw rows.error || categoryList.error;
          const visible = ((rows.data ?? []) as Product[]).filter(p =>
            isGrocery ? p.profile.business_vertical === "grocery"
              : isHotelCategory ? p.profile.partner_type === "hotel"
              : isStore ? p.profile.business_vertical === "store" && ["store", "mall"].includes(p.profile.partner_type)
              : isRestaurant ? p.profile.partner_type === "restaurant" && p.profile.business_vertical === "restaurant"
              : true
          );
          return {
            title: cat.data?.title,
            categories: ((categoryList.data ?? []) as Category[])
              .filter(category => vertical !== "store" || category.vertical === "store" || category.category_key === "grocery")
              .map(category => category.vertical === "grocery" && category.category_key === "grocery" ? { ...category, title: "سوبر ماركت وبقالة" } : category),
            items: [],
            products: visible,
          };
        }

        const types: PartnerType[] = raw === "hotel" ? ["hotel"] : [];
        if (!types.length) throw new Error("هذا القسم غير متاح.");
        const { data, error: queryError } = await (supabase as any).from("partner_business_profiles")
          .select("id,partner_type,business_name,city,address,description,phone,promotion_latitude,promotion_longitude")
          .eq("is_published", true).in("partner_type", types).order("business_name").range(rangeStart, rangeEnd);
        if (queryError) throw queryError;
        return { categories: [], items: (data ?? []) as Business[], products: [] };
      });

      if (loadId !== loadSequenceRef.current) return;
      if (payload.title) setTitle(payload.title);
      setCategories(payload.categories);
      setItems(current => append ? [...current, ...payload.items] : payload.items);
      setProducts(current => append ? [...current, ...payload.products] : payload.products);
      setHasMore((categoryKey ? payload.products.length : payload.items.length) === PAGE_SIZE);
      setError(payload.error ?? "");
      setLoading(false);
      setLoadingMore(false);

      void locationPromise.then((currentLocation) => {
        if (loadId !== loadSequenceRef.current) return;
        setLocation(currentLocation);
        if (currentLocation) {
          setItems(current => sortByNearest(current, currentLocation));
          setProducts(current => sortProductsByNearest(current, currentLocation));
        }
      });
    } catch (loadError) {
      if (loadId !== loadSequenceRef.current) return;
      setError(loadError instanceof Error && loadError.message === "هذا القسم غير متاح." ? loadError.message : "تعذر تحميل القسم حالياً.");
      setLoading(false);
      setLoadingMore(false);
    }
  }, [raw, categoryKey, vertical, isGrocery, isStore, isRestaurant, isHotelCategory]);

  const loadMore = useCallback(() => {
    const currentCount = categoryKey ? products.length : items.length;
    if (!hasMore || loadingMore || currentCount === 0) return;
    void load(Math.floor(currentCount / PAGE_SIZE), true);
  }, [categoryKey, products.length, items.length, hasMore, loadingMore, load]);

  useEffect(() => { void load(0, false); return () => { loadSequenceRef.current += 1; }; }, [load]);
  useEffect(() => {
    if (categories.length < 2) return;
    const timer = window.setInterval(() => {
      const node = categoryStripRef.current;
      if (!node) return;
      const max = node.scrollWidth - node.clientWidth;
      if (max <= 0) return;
      node.scrollTo({ left: node.scrollLeft >= max - 4 ? 0 : node.scrollLeft + 84, behavior: "smooth" });
    }, 3200);
    return () => window.clearInterval(timer);
  }, [categories]);
  const distanceLabel = (lat: number | null, lng: number | null) => location && lat != null && lng != null ? `يبعد ${distanceKm(location, { latitude: lat, longitude: lng }).toFixed(1)} كم` : "";

  return <MobileShell><main dir="rtl" className="mx-auto min-h-[75vh] max-w-3xl space-y-5 px-4 pb-12 pt-6">
    <Link to="/home" className="inline-flex items-center gap-2 text-sm font-black text-primary"><ArrowRight className="h-4 w-4" /> رجوع للرئيسية</Link>
    <section className="rounded-3xl bg-gradient-to-br from-primary to-primary-glow p-6 text-primary-foreground"><div className="flex items-center gap-3"><Store className="h-8 w-8" /><div><h1 className="text-2xl font-black">{title}</h1><p className="mt-1 text-sm opacity-90">{categoryKey ? (isHotelCategory ? "الغرف المنشورة ضمن هذه الفئة" : "المنتجات المنشورة ضمن هذه الفئة") : "اختار القسم اللي تريده وتصفح الأقرب إلك"}</p></div></div><p className="mt-4 text-xs opacity-80">{categoryKey ? products.length : items.length} {categoryKey ? "منتج" : "منشأة"}</p></section>
    {!location && !loading && <p className="rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">فعّل إذن الموقع حتى نرتّب النتائج حسب الأقرب إلك. ما تحتاج تحدد محافظتك.</p>}
    {loading ? <div className="space-y-3">{[0, 1, 2].map(item => <div key={item} className="rounded-2xl border p-4 space-y-3 animate-pulse"><div className="h-4 w-2/3 rounded bg-muted" /><div className="h-3 w-full rounded bg-muted" /><div className="h-3 w-1/3 rounded bg-muted" /></div>)}</div> : error ? <div role="alert" className="rounded-2xl border border-destructive/30 p-5 text-sm text-destructive">{error}<button onClick={() => void load(0, false)} className="mr-3 inline-flex items-center gap-1 font-bold"><RefreshCw className="h-3.5 w-3.5" /> إعادة المحاولة</button></div> : <>
      {categories.length > 0 && <section className="space-y-2"><h2 className="font-black">الأقسام</h2><div ref={categoryStripRef} dir="rtl" className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">{categories.map(c => <Link key={c.category_key} to="/discover/$category" params={{ category: c.vertical + "-" + c.category_key }} className={`relative h-[76px] w-[76px] shrink-0 overflow-hidden rounded-2xl border bg-card shadow-sm ${categoryKey === c.category_key ? "border-primary ring-2 ring-primary/30" : "border-border"}`}><img src={c.image_url} alt={c.title} loading="lazy" className="h-full w-full object-cover" /><span className="absolute inset-x-0 bottom-0 truncate bg-black/60 px-2 py-1 text-right text-[11px] font-black text-white">{c.title}</span></Link>)}</div></section>}
      {categoryKey ? products.length === 0 ? <div className="rounded-2xl border border-dashed p-8 text-center"><h2 className="font-black">ماكو منتجات منشورة بهذه الفئة حالياً</h2></div> : <div className="grid gap-3 sm:grid-cols-2">{products.map(p => <Link key={p.id} to="/partner/$id" params={{ id: p.profile.id }} className="overflow-hidden rounded-2xl border bg-card">{p.image_urls?.[0] ? <img src={p.image_urls[0]} alt={p.name} loading="lazy" className="h-44 w-full object-cover" /> : <div className="h-24 bg-muted" />}<div className="space-y-2 p-4"><h2 className="font-black">{p.name}</h2>{p.description && <p className="line-clamp-2 text-xs text-muted-foreground">{p.description}</p>}<strong className="text-sm text-primary">{Number(p.price_amount).toLocaleString("ar-IQ")} {p.currency === "USD" ? "$" : "د.ع"}</strong><p className="text-[11px] text-muted-foreground">{p.profile.business_name} · {p.profile.city}</p><span className="mt-2 inline-flex rounded-full border-2 border-primary/60 bg-primary/5 px-3 py-1 text-[10px] font-black text-primary">اطلب الآن ←</span></div></Link>)}</div> : items.length === 0 ? <div className="rounded-2xl border border-dashed p-8 text-center"><h2 className="font-black">ماكو منشآت منشورة حالياً</h2></div> : <div className="grid gap-3 sm:grid-cols-2">{items.map(item => <Link key={item.id} to="/partner/$id" params={{ id: item.id }} className="rounded-2xl border bg-card p-4"><div className="flex items-center justify-between gap-2"><span className="rounded-full bg-primary/10 px-3 py-1 text-[10px] font-black text-primary">{item.partner_type === "hotel" ? "فندق" : item.partner_type === "restaurant" ? "مطعم" : item.partner_type === "mall" ? "مول" : "متجر"}</span><h2 className="text-base font-black">{item.business_name}</h2></div><p className="mt-3 flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="h-3.5 w-3.5" />{item.city} · {item.address}</p>{distanceLabel(item.promotion_latitude, item.promotion_longitude) && <p className="mt-1 text-xs font-bold text-primary">{distanceLabel(item.promotion_latitude, item.promotion_longitude)}</p>}{item.description && <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">{item.description}</p>}<span className="mt-3 inline-flex rounded-full border-2 border-primary/60 bg-primary/5 px-3 py-1 text-[10px] font-black text-primary">اطلب الآن ←</span></Link>)}</div>}
      {hasMore ? <button type="button" disabled={loadingMore} onClick={loadMore} className="w-full rounded-xl border border-primary px-4 py-3 text-sm font-black text-primary disabled:opacity-50">{loadingMore ? "جارٍ تحميل المزيد..." : "تحميل 20 نتيجة إضافية"}</button> : null}
    </>}
  </main></MobileShell>;
}
