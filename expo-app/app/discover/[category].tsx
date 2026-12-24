import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Pressable, ScrollView, Text, View, type ScrollViewInstance } from "react-native";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { supabase } from "@/lib/supabase";
import { palette, radius, space } from "@/styles/theme";
import * as Location from "expo-location";
import { getOrLoadDiscoverData } from "@/lib/discover-cache";

type PartnerType = "hotel" | "restaurant" | "store" | "mall";
type Coordinates = { latitude: number; longitude: number };
type Category = { category_key: string; vertical: "store" | "restaurant" | "hotel" | "grocery"; title: string; image_url: string };
type Business = { id: string; partner_type: PartnerType; business_name: string; city: string; address: string; description: string | null; promotion_latitude: number | null; promotion_longitude: number | null };
type Product = { id: string; name: string; description: string | null; price_amount: number; currency: string; image_urls: string[]; profile: { id: string; business_name: string; city: string; address: string; business_vertical: string; partner_type: PartnerType; promotion_latitude: number | null; promotion_longitude: number | null } };
function distanceKm(a: Coordinates, b: Coordinates) {
  const rad = (v: number) => v * Math.PI / 180;
  const dLat = rad(b.latitude - a.latitude), dLng = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
async function getDeviceLocation(): Promise<Coordinates | null> {
  try {
    let permission = await Location.getForegroundPermissionsAsync();
    if (!permission.granted) permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) return null;
    const point = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    return { latitude: point.coords.latitude, longitude: point.coords.longitude };
  } catch { return null; }
}
function sortByNearest<T extends { promotion_latitude: number | null; promotion_longitude: number | null }>(rows: T[], location: Coordinates | null) {
  if (!location) return rows;
  return [...rows].sort((a, b) => {
    const dist = (x: T) => x.promotion_latitude == null || x.promotion_longitude == null ? Number.POSITIVE_INFINITY : distanceKm(location, { latitude: x.promotion_latitude, longitude: x.promotion_longitude });
    return dist(a) - dist(b);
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

export default function DiscoverCategoryScreen() {
  const { category: rawParam } = useLocalSearchParams<{ category: string }>();
  const raw = String(rawParam ?? "");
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
  const categoryScrollRef = useRef<ScrollViewInstance | null>(null);
  const categoryScrollX = useRef(0);
  const categoryScrollMax = useRef(0);
  const loadSequenceRef = useRef(0);

  const load = useCallback(async (requestedPage = 0, append = false) => {
    const loadId = ++loadSequenceRef.current;
    if (append) setLoadingMore(true);
    else { setLoading(true); setHasMore(false); setItems([]); setProducts([]); }
    const rangeStart = requestedPage * PAGE_SIZE;
    const rangeEnd = rangeStart + PAGE_SIZE - 1;
    setError("");
    // Start permission/location lookup without holding up catalog rendering.
    const locationPromise = getDeviceLocation();
    const cacheKey = "discover:android:" + raw + ":page:" + requestedPage;

    try {
      const payload = await getOrLoadDiscoverData<DiscoverPayload>(cacheKey, async () => {
        if (vertical && !categoryKey) {
          let businessQuery = (supabase as any).from("partner_business_profiles")
            .select("id,partner_type,business_name,city,address,description,promotion_latitude,promotion_longitude")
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
          .select("id,partner_type,business_name,city,address,description,promotion_latitude,promotion_longitude")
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
    const timer = setInterval(() => {
      const max = categoryScrollMax.current;
      if (max <= 0) return;
      const next = categoryScrollX.current + 84;
      const target = next >= max - 4 ? 0 : next;
      categoryScrollRef.current?.scrollTo({ x: target, animated: true });
      categoryScrollX.current = target;
    }, 3200);
    return () => clearInterval(timer);
  }, [categories]);
  const distanceLabel = (lat: number | null, lng: number | null) => location && lat != null && lng != null ? `يبعد ${distanceKm(location, { latitude: lat, longitude: lng }).toFixed(1)} كم` : "";

  return <FlatList
    style={{ flex: 1, backgroundColor: palette.pageCanvas }}
    contentContainerStyle={{ padding: space.lg, paddingBottom: 48, gap: 14 }}
    data={(categoryKey ? products : items) as Array<Product | Business>}
    keyExtractor={item => item.id}
    initialNumToRender={6}
    maxToRenderPerBatch={8}
    windowSize={5}
    removeClippedSubviews
    keyboardShouldPersistTaps="handled"
    ListHeaderComponent={
      <View style={{ gap: 14 }}>
        <Pressable onPress={() => router.back()} style={{ alignSelf: "flex-start", paddingVertical: 8 }}><Text style={{ color: palette.brand, fontWeight: "900" }}>→ رجوع</Text></Pressable>
        <View style={{ backgroundColor: palette.brand, borderRadius: radius.xl, padding: 20, gap: 6 }}>
          <Text style={{ color: "#fff", fontSize: 24, fontWeight: "900", textAlign: "right" }}>{title}</Text>
          <Text style={{ color: "#fff", opacity: .9, fontSize: 12, textAlign: "right" }}>{categoryKey ? (isHotelCategory ? "الغرف المنشورة ضمن هذه الفئة" : "المنتجات المنشورة ضمن هذه الفئة") : "اختار القسم اللي تريده وتصفح الأقرب إلك"}</Text>
          <Text style={{ color: "#fff", opacity: .8, fontSize: 11, textAlign: "right" }}>{categoryKey ? products.length : items.length} {categoryKey ? "منتج" : "منشأة"}</Text>
        </View>
        {!location && !loading ? <Text style={{ color: palette.muted, fontSize: 11, textAlign: "right" }}>اسمح بالوصول للموقع حتى نرتّب النتائج حسب الأقرب إلك. ما تحتاج تحدد محافظتك.</Text> : null}
        {categories.length > 0 ? <View style={{ gap: 8 }}>
          <Text style={{ color: palette.ink, fontWeight: "900", textAlign: "right" }}>الأقسام</Text>
          <ScrollView ref={categoryScrollRef} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }} onScroll={event => { categoryScrollX.current = event.nativeEvent.contentOffset.x; }} scrollEventThrottle={100} onContentSizeChange={width => { categoryScrollMax.current = Math.max(0, width - 24); }}>
            {categories.map(c => <Pressable key={c.category_key} onPress={() => router.push({ pathname: "/discover/[category]", params: { category: c.vertical + "-" + c.category_key } })} style={{ width: 76, height: 76, borderRadius: 16, borderWidth: categoryKey === c.category_key ? 2 : 1, borderColor: categoryKey === c.category_key ? palette.brand : palette.line, overflow: "hidden", backgroundColor: palette.surface }}>
              <Image source={{ uri: c.image_url }} style={{ width: "100%", height: "100%" }} contentFit="cover" cachePolicy="memory-disk" transition={150} />
              <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: "#0009", paddingHorizontal: 7, paddingVertical: 5 }}><Text numberOfLines={1} style={{ color: "#fff", fontSize: 11, fontWeight: "900", textAlign: "right" }}>{c.title}</Text></View>
            </Pressable>)}
          </ScrollView>
        </View> : null}
        {loading ? <View style={{ gap: 10, marginTop: 4 }}>{[0, 1, 2].map(item => <View key={item} style={{ backgroundColor: palette.surface, borderRadius: radius.lg, padding: 16, gap: 10 }}><View style={{ height: 16, width: "55%", borderRadius: 8, backgroundColor: palette.surfaceSoft }} /><View style={{ height: 11, width: "90%", borderRadius: 8, backgroundColor: palette.surfaceSoft }} /><View style={{ height: 11, width: "40%", borderRadius: 8, backgroundColor: palette.surfaceSoft }} /></View>)}</View> : error ? <View style={{ backgroundColor: palette.surface, borderRadius: radius.lg, padding: 18, gap: 10 }}><Text style={{ color: palette.danger, textAlign: "right" }}>{error}</Text><Pressable onPress={() => void load(0, false)}><Text style={{ color: palette.brand, fontWeight: "900", textAlign: "right" }}>إعادة المحاولة</Text></Pressable></View> : null}
        {!loading && !error && (categoryKey ? products.length === 0 : items.length === 0) ? <View style={{ backgroundColor: palette.surface, borderRadius: radius.lg, padding: 22 }}><Text style={{ color: palette.ink, fontWeight: "900", textAlign: "center" }}>{categoryKey ? "ماكو منتجات منشورة بهذه الفئة حالياً" : "ماكو منشآت منشورة حالياً"}</Text></View> : null}
      </View>
    }
    renderItem={({ item }) => categoryKey ? (() => {
      const p = item as Product;
      return <Pressable onPress={() => router.push({ pathname: "/partner/[id]", params: { id: p.profile.id } })} style={{ backgroundColor: palette.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: palette.line, overflow: "hidden" }}>
        {p.image_urls?.[0] ? <Image source={{ uri: p.image_urls[0] }} style={{ width: "100%", height: 170 }} contentFit="cover" cachePolicy="memory-disk" transition={150} /> : null}
        <View style={{ padding: 14, gap: 6 }}><Text style={{ color: palette.ink, fontSize: 15, fontWeight: "900", textAlign: "right" }}>{p.name}</Text>{p.description ? <Text style={{ color: palette.muted, fontSize: 11, textAlign: "right" }}>{p.description}</Text> : null}<Text style={{ color: palette.brand, fontWeight: "900", textAlign: "right" }}>{Number(p.price_amount).toLocaleString("ar-IQ")} {p.currency === "USD" ? "$" : "د.ع"}</Text><Text style={{ color: palette.muted, fontSize: 10, textAlign: "right" }}>{p.profile.business_name} · {p.profile.city}</Text><View style={{ alignSelf: "flex-start", marginTop: 6, borderWidth: 1.5, borderColor: palette.brand, backgroundColor: palette.brandSoft, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 5 }}><Text style={{ color: palette.brand, fontSize: 10, fontWeight: "900" }}>اطلب الآن ←</Text></View></View>
      </Pressable>;
    })() : (() => {
      const business = item as Business;
      return <Pressable onPress={() => router.push({ pathname: "/partner/[id]", params: { id: business.id } })} style={{ backgroundColor: palette.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: palette.line, padding: 16, gap: 7 }}>
        <Text style={{ color: palette.ink, fontSize: 17, fontWeight: "900", textAlign: "right" }}>{business.business_name}</Text><Text style={{ color: palette.muted, fontSize: 12, textAlign: "right" }}>📍 {business.city} · {business.address}</Text>{distanceLabel(business.promotion_latitude, business.promotion_longitude) ? <Text style={{ color: palette.brand, fontSize: 11, fontWeight: "900", textAlign: "right" }}>{distanceLabel(business.promotion_latitude, business.promotion_longitude)}</Text> : null}{business.description ? <Text style={{ color: palette.muted, fontSize: 12, textAlign: "right" }}>{business.description}</Text> : null}<View style={{ alignSelf: "flex-start", marginTop: 4, borderWidth: 1.5, borderColor: palette.brand, backgroundColor: palette.brandSoft, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 5 }}><Text style={{ color: palette.brand, fontSize: 10, fontWeight: "900" }}>اطلب الآن ←</Text></View>
      </Pressable>;
    })()}
    ListFooterComponent={hasMore ? <Pressable disabled={loadingMore} onPress={loadMore} style={{ backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.brand, borderRadius: radius.lg, padding: 14, alignItems: "center", opacity: loadingMore ? 0.6 : 1 }}><Text style={{ color: palette.brand, fontWeight: "900" }}>{loadingMore ? "جارٍ تحميل المزيد..." : "تحميل 20 نتيجة إضافية"}</Text></Pressable> : undefined}
  />;
}
