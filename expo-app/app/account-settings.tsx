import { useEffect, useRef, useState } from "react";
import * as ImagePicker from "expo-image-picker";
import MapView from "react-native-maps";
import * as Location from "expo-location";
import { View, Text, StyleSheet, ScrollView, Alert, TouchableOpacity } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import * as Linking from "expo-linking";
import { supabase } from "@/lib/supabase";
import { normalizePhone, isValidPhone } from "@/lib/phone";
import { useAuth } from "@/lib/auth-context";
import { Button, RealInput } from "@/components/ui";
import { premiumScreenPalette as palette, radius, space } from "@/styles/theme";
import { useThemePreference, type ThemeMode } from "@/lib/theme-preference";
import { useLanguage } from "@/lib/language-preference";
import { loadNotificationPreferences, setNotificationPreferences } from "@/lib/notification-sound";
import Svg, { Path } from "react-native-svg";
import { safeNavigate } from "@/lib/safe-navigation";
import { APP_VARIANT } from "@/lib/app-variant";

export default function AccountSettingsScreen() {
  const { user, profile, roles, refresh, signOut } = useAuth();
  const routeParams = useLocalSearchParams<{partner?: string}>();
  const { mode, setMode } = useThemePreference();
  const { language, setLanguage } = useLanguage();
  const [selectedLanguage, setSelectedLanguage] = useState(language);
  const [signingOut, setSigningOut] = useState(false);
  useEffect(() => setSelectedLanguage(language), [language]);
  const languageUi = language === "en" ? {
    appearance: "App appearance", appearanceHint: "Choose the theme you prefer. It is saved on this device.",
    system: "System", light: "Light", dark: "Dark", language: "App language",
    languageNote: "Your language choice is saved. RTL/LTR direction applies after restarting the app. Translation of the remaining screens is still in progress; other text currently remains Arabic.",
    notifications: "Notification settings", notificationsHint: "Control notification sounds and vibration. Preferences are saved on this device and synced with registered account devices.",
    sound: "Notification sound", soundHint: "Turn notification sounds on or off", vibration: "Notification vibration", vibrationHint: "Turn vibration on or off",
    enabled: "On", muted: "Muted", disabled: "Off", saving: "Saving settings...",
  } : language === "ku" ? {
    appearance: "ڕووکارى ئەپ", appearanceHint: "ئەو دۆخە هەڵبژێرە کە پێت باشە؛ لەسەر ئەم ئامێرە پاشەکەوت دەکرێت.",
    system: "بەپێی ئامێر", light: "ڕووناک", dark: "تاریک", language: "زمانی ئەپ",
    languageNote: "هەڵبژاردنی زمان پاشەکەوت دەکرێت. ئاراستەی RTL/LTR دوای داخستن و کردنەوەی ئەپ جێبەجێ دەبێت. وەرگێڕانی شاشەکانی تر هێشتا لە کاردایە؛ ئێستا دەقی تر بە عەرەبییە.",
    notifications: "ڕێکخستنەکانی ئاگادارکردنەوە", notificationsHint: "دەنگ و لەرزینی ئاگادارکردنەوەکان کۆنترۆڵ بکە. ڕێکخستنەکان لەسەر ئامێرەکەت پاشەکەوت و لەگەڵ ئامێرەکانی هەژمارەکەت هاوکات دەکرێن.",
    sound: "دەنگی ئاگادارکردنەوە", soundHint: "چالاککردن یان بێدەنگکردنی دەنگ", vibration: "لەرزینی ئاگادارکردنەوە", vibrationHint: "چالاککردن یان ناچالاککردنی لەرزین",
    enabled: "چالاک", muted: "بێدەنگ", disabled: "ناچالاک", saving: "پاشەکەوتکردنی ڕێکخستنەکان...",
  } : {
    appearance: "مظهر التطبيق", appearanceHint: "اختار الوضع اللي يناسبك، وينحفظ على جهازك.",
    system: "حسب الجهاز", light: "نهاري", dark: "ليلي", language: "لغة التطبيق / App language",
    languageNote: "يُحفظ اختيار اللغة ويُطبّق اتجاه RTL أو LTR بعد إغلاق التطبيق وفتحه مجدداً. ترجمة بقية الشاشات ما زالت قيد التنفيذ؛ النصوص الأخرى حالياً بالعربية.",
    notifications: "إعدادات الإشعارات", notificationsHint: "تحكم بصوت واهتزاز تنبيهات ممنون. تنحفظ الإعدادات على جهازك وتتزامن مع أجهزة الحساب المسجلة.",
    sound: "صوت الإشعارات", soundHint: "تشغيل أو كتم صوت التنبيهات", vibration: "اهتزاز الإشعارات", vibrationHint: "تشغيل أو إيقاف الاهتزاز",
    enabled: "مفعّل", muted: "مكتوم", disabled: "متوقف", saving: "جارٍ حفظ الإعدادات...",
  };
  async function saveSelectedLanguage() {
    await setLanguage(selectedLanguage);
    Alert.alert(selectedLanguage === "en" ? "Language saved" : selectedLanguage === "ku" ? "زمان پاشەکەوت کرا" : "تم حفظ اللغة", selectedLanguage === "en" ? "Your language preference was saved." : selectedLanguage === "ku" ? "هەڵبژاردنی زمانەکەت پاشەکەوت کرا." : "تم حفظ اختيار اللغة.");
  }

  function confirmSignOut() {
    Alert.alert(language === "en" ? "Sign out" : language === "ku" ? "چوونەدەرەوە" : "تسجيل الخروج", language === "en" ? "Do you want to sign out on this device?" : language === "ku" ? "دەتەوێت لەم ئامێرە بچیتە دەرەوە؟" : "هل تريد إنهاء جلستك على هذا الجهاز؟", [
      { text: language === "en" ? "Cancel" : language === "ku" ? "پاشگەزبوونەوە" : "إلغاء", style: "cancel" },
      { text: language === "en" ? "Sign out" : language === "ku" ? "چوونەدەرەوە" : "تسجيل الخروج", style: "destructive", onPress: async () => {
        setSigningOut(true);
        try { await signOut(); router.replace("/auth"); }
        catch (error: any) { Alert.alert("تعذر تسجيل الخروج", error?.message || "تحقق من اتصال الإنترنت وحاول مرة ثانية."); }
        finally { setSigningOut(false); }
      } },
    ]);
  }

  const actualEmail = (()=> { const candidate = String(user?.email ?? "").trim().toLowerCase(); return candidate && !/^phone\d+@mamnoon\.app$/.test(candidate) ? candidate : ""; })();
  const [email, setEmail] = useState(actualEmail);
  const [fullName, setFullName] = useState(profile?.full_name ?? "");
  const [phone, setPhone] = useState(profile?.phone ?? "");
  const [otp, setOtp] = useState("");
  const [phonePending, setPhonePending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notificationSound, setNotificationSound] = useState(true);
  const [notificationVibration, setNotificationVibration] = useState(true);
  const [notificationPrefsBusy, setNotificationPrefsBusy] = useState(false);
  const [companyName, setCompanyName] = useState("شركة ممنون");
  const [partnerFormOpen, setPartnerFormOpen] = useState(false);
  const [partnerType, setPartnerType] = useState<"hotel" | "restaurant" | "store" | "mall">("hotel");
  const [partnerName, setPartnerName] = useState("");
  const [partnerContact, setPartnerContact] = useState(profile?.full_name ?? "");
  const [partnerPhone, setPartnerPhone] = useState(profile?.phone ?? "");
  const [partnerEmail, setPartnerEmail] = useState(actualEmail);
  const [partnerGovernorate, setPartnerGovernorate] = useState("najaf");
  const [partnerCity, setPartnerCity] = useState("");
  const [partnerAddress, setPartnerAddress] = useState("");
  const [partnerDescription, setPartnerDescription] = useState("");
  const [partnerLicenseNumber, setPartnerLicenseNumber] = useState("");
  const [partnerDocs, setPartnerDocs] = useState<{license:ImagePicker.ImagePickerAsset|null;idFront:ImagePicker.ImagePickerAsset|null;idBack:ImagePicker.ImagePickerAsset|null}>({license:null,idFront:null,idBack:null});
  const [partnerLat, setPartnerLat] = useState(32.0000);
  const [partnerLng, setPartnerLng] = useState(44.3300);
  const [partnerLocationSelected, setPartnerLocationSelected] = useState(false);
  const partnerMapRef = useRef<MapView | null>(null);
  const [partnerPlaceQuery, setPartnerPlaceQuery] = useState("");
  const [partnerMapBusy, setPartnerMapBusy] = useState(false);
  const [partnerApplications, setPartnerApplications] = useState<any[]>([]);
  const [partnerBusy, setPartnerBusy] = useState(false);
  const providerType = APP_VARIANT === "worker" ? "worker" : APP_VARIANT === "large_driver" ? "large_driver" : "driver";
  const [vehicleMake, setVehicleMake] = useState("");
  const [vehicleModel, setVehicleModel] = useState("");
  const [vehicleYear, setVehicleYear] = useState("");
  const [vehiclePlate, setVehiclePlate] = useState("");
  const [vehicleColor, setVehicleColor] = useState("");
  const [vehicleBusy, setVehicleBusy] = useState(false);
  const [personalRequests, setPersonalRequests] = useState<any[]>([]);
  const [vehicleLoadError, setVehicleLoadError] = useState("");
  const governorateLabels: Record<string,string> = {baghdad:"بغداد",basra:"البصرة",nineveh:"نينوى",erbil:"أربيل",sulaymaniyah:"السليمانية",duhok:"دهوك",kirkuk:"كركوك",najaf:"النجف",karbala:"كربلاء",babil:"بابل",anbar:"الأنبار",diyala:"ديالى",saladin:"صلاح الدين",wasit:"واسط",dhiqar:"ذي قار",maysan:"ميسان",muthanna:"المثنى",qadisiyah:"القادسية"};

  const isCompanyAdmin = user?.email?.toLowerCase() === "a7md0555666@gmail.com" && roles.includes("super_admin");

  useEffect(() => { setEmail(actualEmail); }, [actualEmail]);
  useEffect(() => { if (routeParams.partner === "1") setPartnerFormOpen(true); }, [routeParams.partner]);
  useEffect(() => { if (user?.id) void loadPartnerApplications(); }, [user?.id]);
  useEffect(() => { if (user?.id) void loadProfileChangeRequests(); }, [user?.id]);
  useEffect(() => {
    if (!user?.id || APP_VARIANT === "customer") return;
    let active = true;
    void (async () => {
      setVehicleLoadError("");
      const table = providerType === "worker" ? "worker_profiles" : "driver_profiles";
      const { data, error } = await (supabase as any).from(table)
        .select("vehicle_make,vehicle_model,vehicle_year,vehicle_plate,vehicle_color")
        .eq("user_id", user.id).maybeSingle();
      if (!active) return;
      if (error) {
        setVehicleLoadError("تعذر تحميل بيانات المركبة. تأكد من تحديث قاعدة البيانات.");
      } else if (data) {
        setVehicleMake(data.vehicle_make ?? "");
        setVehicleModel(data.vehicle_model ?? "");
        setVehicleYear(data.vehicle_year == null ? "" : String(data.vehicle_year));
        setVehiclePlate(data.vehicle_plate ?? "");
        setVehicleColor(data.vehicle_color ?? "");
      }
      const { data: requests, error: requestError } = await (supabase as any).from("provider_change_requests")
        .select("id,status,rejection_reason,created_at,requested_data")
        .eq("user_id", user.id).eq("provider_type", providerType)
        .order("created_at", { ascending: false }).limit(5);
      if (!active) return;
      if (!requestError) setPersonalRequests(requests ?? []);
    })().catch((error) => {
      if (active) setVehicleLoadError(error instanceof Error ? error.message : "تعذر تحميل بيانات المركبة.");
    });
    return () => { active = false; };
  }, [user?.id, providerType]);
  useEffect(() => {
    let active = true;
    void (async () => {
      const local = await loadNotificationPreferences();
      let next = local;
      if (user?.id) {
        const full = await (supabase as any).from("user_push_tokens")
          .select("sound_enabled,vibration_enabled").eq("user_id", user.id).order("updated_at", { ascending: false }).limit(1).maybeSingle();
        if (!full.error && full.data) {
          next = {
            soundEnabled: typeof full.data.sound_enabled === "boolean" ? full.data.sound_enabled : local.soundEnabled,
            vibrationEnabled: typeof full.data.vibration_enabled === "boolean" ? full.data.vibration_enabled : local.vibrationEnabled,
          };
        } else if (full.error?.code === "42703" || full.error?.message?.toLowerCase().includes("vibration_enabled")) {
          const legacy = await (supabase as any).from("user_push_tokens")
            .select("sound_enabled").eq("user_id", user.id).order("updated_at", { ascending: false }).limit(1).maybeSingle();
          if (!legacy.error && typeof legacy.data?.sound_enabled === "boolean") {
            next = { ...local, soundEnabled: legacy.data.sound_enabled };
          }
        }
      }
      if (!active) return;
      setNotificationSound(next.soundEnabled);
      setNotificationVibration(next.vibrationEnabled);
      await setNotificationPreferences(next);
    })().catch((error) => console.warn("[notifications] Could not load account preferences:", error));
    return () => { active = false; };
  }, [user?.id]);

  async function saveNotificationPreference(next: { soundEnabled: boolean; vibrationEnabled: boolean }) {
    setNotificationSound(next.soundEnabled);
    setNotificationVibration(next.vibrationEnabled);
    await setNotificationPreferences(next);
    if (!user?.id) return;
    setNotificationPrefsBusy(true);
    try {
      const { error } = await (supabase as any).from("user_push_tokens")
        .update({ sound_enabled: next.soundEnabled, vibration_enabled: next.vibrationEnabled, updated_at: new Date().toISOString() })
        .eq("user_id", user.id);
      if (error && (error.code === "42703" || error.message?.toLowerCase().includes("vibration_enabled"))) {
        const fallback = await (supabase as any).from("user_push_tokens")
          .update({ sound_enabled: next.soundEnabled, updated_at: new Date().toISOString() })
          .eq("user_id", user.id);
        if (fallback.error) console.warn("[notifications] Could not sync sound preference:", fallback.error.message);
      } else if (error) {
        console.warn("[notifications] Could not sync preferences:", error.message);
      }
    } finally {
      setNotificationPrefsBusy(false);
    }
  }

  async function loadPartnerApplications() {
    if (!user?.id) return;
    const { data, error } = await (supabase as any).from("partner_applications")
      .select("id,partner_type,business_name,status,admin_note,created_at,license_number,business_latitude,business_longitude")
      .eq("user_id", user.id).order("created_at", { ascending: false }).limit(10);
    if (error) { console.warn("[partner-applications] load failed:", error.message); return; }
    setPartnerApplications(data ?? []);
  }

  async function pickPartnerDoc(key: "license" | "idFront" | "idBack") {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, quality: 0.85 });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    if (asset.fileSize && asset.fileSize > 8 * 1024 * 1024) { Alert.alert("حجم الملف كبير", "الحد الأعلى لكل مستند 8 ميغابايت"); return; }
    setPartnerDocs(old => ({ ...old, [key]: asset }));
  }
  function setPartnerBusinessPoint(latitude: number, longitude: number) {
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return;
    setPartnerLat(latitude); setPartnerLng(longitude); setPartnerLocationSelected(true);
    partnerMapRef.current?.animateToRegion({ latitude, longitude, latitudeDelta: 0.035, longitudeDelta: 0.035 }, 600);
  }
  async function locatePartnerBusiness() {
    setPartnerMapBusy(true);
    try {
      let permission = await Location.getForegroundPermissionsAsync();
      if (!permission.granted) permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) throw new Error("اسمح لممنون بالوصول للموقع حتى نحدد موقع المنشأة.");
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setPartnerBusinessPoint(position.coords.latitude, position.coords.longitude);
    } catch (error) {
      Alert.alert("تعذر تحديد الموقع", error instanceof Error ? error.message : "حاول مرة ثانية.");
    } finally { setPartnerMapBusy(false); }
  }
  async function searchPartnerBusiness() {
    const query = partnerPlaceQuery.trim();
    if (query.length < 3) { Alert.alert("اكتب المكان", "اكتب اسم المنطقة أو الشارع أو المكان."); return; }
    setPartnerMapBusy(true);
    try {
      const searchText = [query, partnerCity.trim(), governorateLabels[partnerGovernorate], "Iraq"].filter(Boolean).join(", ");
      const matches = await Location.geocodeAsync(searchText);
      if (!matches.length) throw new Error("ما لكيت هذا المكان. جرّب اسم منطقة أو شارع أوضح.");
      setPartnerBusinessPoint(matches[0].latitude, matches[0].longitude);
    } catch (error) {
      Alert.alert("تعذر البحث", error instanceof Error ? error.message : "حاول مرة ثانية.");
    } finally { setPartnerMapBusy(false); }
  }
  async function submitPartnerApplication() {
    if (!user?.id) return;
    if (partnerName.trim().length < 2 || partnerContact.trim().length < 2 || partnerPhone.trim().length < 7 || partnerCity.trim().length < 2 || partnerAddress.trim().length < 4 || partnerLicenseNumber.trim().length < 2) {
      Alert.alert("بيانات ناقصة", "كمّل اسم المنشأة واسم المسؤول والهاتف ورقم الإجازة والمدينة والعنوان."); return;
    }
    if (!partnerLocationSelected) { Alert.alert("حدد موقع المنشأة", "حرّك الخريطة إلى مدخل الفندق أو المول وحدد الموقع قبل الإرسال."); return; }
    if (!partnerDocs.license || !partnerDocs.idFront || !partnerDocs.idBack) { Alert.alert("المستندات مطلوبة", "ارفع إجازة العمل وصورتي هوية الوجهين."); return; }
    setPartnerBusy(true);
    try {
      const uploadPartnerDoc = async (asset: ImagePicker.ImagePickerAsset, key: string) => {
        const extension = (asset.fileName?.split(".").pop() || asset.mimeType?.split("/")[1] || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
        const path = user.id + "/partner-applications/" + key + "-" + Date.now() + "." + extension;
        const bytes = await fetch(asset.uri).then(response => response.arrayBuffer());
        const { data, error } = await supabase.storage.from("provider-verification").upload(path, bytes, { contentType: asset.mimeType || "image/jpeg", upsert: false });
        if (error) throw error; return data.path;
      };
      const [license_document_path, id_front_path, id_back_path] = await Promise.all([uploadPartnerDoc(partnerDocs.license, "license"), uploadPartnerDoc(partnerDocs.idFront, "id-front"), uploadPartnerDoc(partnerDocs.idBack, "id-back")]);
      const { error } = await (supabase as any).from("partner_applications").insert({
        user_id: user.id, partner_type: partnerType, business_name: partnerName.trim(),
        contact_name: partnerContact.trim(), phone: partnerPhone.trim(),
        email: partnerEmail.trim() || null, governorate_key: partnerGovernorate,
        city: partnerCity.trim(), address: partnerAddress.trim(),
        description: partnerDescription.trim() || null,
        mall_unit_type: partnerType === "store" ? "shop" : partnerType === "mall" ? "mall" : null,
        license_number: partnerLicenseNumber.trim(), license_document_path, id_front_path, id_back_path,
        business_latitude: partnerLat, business_longitude: partnerLng
      });
      if (error) throw error;
      Alert.alert("تم إرسال الطلب", "وصل طلب الشراكة إلى إدارة ممنون وبانتظار المراجعة.");
      setPartnerFormOpen(false);
      setPartnerLocationSelected(false); setPartnerPlaceQuery("");
      setPartnerName(""); setPartnerCity(""); setPartnerAddress(""); setPartnerDescription(""); setPartnerLicenseNumber(""); setPartnerDocs({license:null,idFront:null,idBack:null});
      await loadPartnerApplications();
    } catch (error) {
      Alert.alert("تعذر إرسال الطلب", error instanceof Error ? error.message : "حاول مرة ثانية.");
    } finally { setPartnerBusy(false); }
  }


  useEffect(() => {
    if (!isCompanyAdmin) return;
    (supabase as any).from("company_settings").select("company_name").eq("id", 1).maybeSingle()
      .then(({ data }: any) => { if (data?.company_name) setCompanyName(data.company_name); });
  }, [isCompanyAdmin]);

  async function saveProfileInformation() {
    const nextName = fullName.trim().replace(/\\s+/g, " ");
    if (!user?.id) { Alert.alert("تعذر الحفظ", "سجّل الدخول من جديد."); return; }
    if (nextName.length < 2 || nextName.length > 80) {
      Alert.alert("اسم غير صحيح", "اكتب الاسم الكامل بين حرفين و80 حرفاً.");
      return;
    }
    if (personalRequests.some((item) => item.status === "pending" && item.requested_data?.profile_update)) {
      Alert.alert("طلب قيد المراجعة", "عندك طلب تحديث بيانات ينتظر موافقة الإدارة حالياً."); return;
    }
    setBusy(true);
    try {
      const { error } = await (supabase as any).rpc("submit_provider_profile_change_request", {
        _provider_type: providerType,
        _requested_data: { profile_update: { full_name: nextName } },
      });
      if (error) throw error;
      Alert.alert("تم إرسال الطلب", "وصل تحديث بياناتك إلى الإدارة للمراجعة. يبقى اسمك الحالي معتمداً إلى حين الموافقة.");
      await loadProfileChangeRequests();
    } catch (error) {
      Alert.alert("تعذر إرسال طلب التحديث", error instanceof Error ? error.message : "حاول مرة ثانية.");
    } finally {
      setBusy(false);
    }
  }

  async function loadProfileChangeRequests() {
    if (!user?.id) return;
    const { data } = await (supabase as any).from("provider_change_requests")
      .select("id,status,rejection_reason,created_at,requested_data")
      .eq("user_id", user.id).eq("provider_type", providerType)
      .order("created_at", { ascending: false }).limit(8);
    setPersonalRequests(data ?? []);
  }

  async function submitVehicleUpdate() {
    if (!user?.id) { Alert.alert("تعذر الإرسال", "سجّل الدخول من جديد."); return; }
    const make = vehicleMake.trim();
    const model = vehicleModel.trim();
    const year = vehicleYear.trim();
    const plate = vehiclePlate.trim();
    const color = vehicleColor.trim();
    if (make.length < 2 || make.length > 40 || model.length < 1 || model.length > 60) {
      Alert.alert("بيانات المركبة", "اكتب الماركة والموديل بصورة صحيحة."); return;
    }
    if (!/^\\d{4}$/.test(year) || Number(year) < 1900 || Number(year) > new Date().getFullYear() + 1) {
      Alert.alert("سنة الصنع", "أدخل سنة صنع صحيحة من أربعة أرقام."); return;
    }
    if (plate.length < 2 || plate.length > 30 || color.length > 40) {
      Alert.alert("بيانات المركبة", "تأكد من رقم اللوحة واللون."); return;
    }
    if (personalRequests.some((item) => item.status === "pending")) {
      Alert.alert("طلب قيد المراجعة", "عندك طلب تحديث مركبة ينتظر موافقة الإدارة حالياً."); return;
    }
    setVehicleBusy(true);
    try {
      const vehicle_update = {
        vehicle_make: make,
        vehicle_model: model,
        vehicle_year: Number(year),
        vehicle_plate: plate,
        vehicle_color: color || null,
      };
      const { error } = providerType === "worker"
        ? await (supabase as any).rpc("submit_worker_vehicle_change_request", { _vehicle_update: vehicle_update })
        : await (supabase as any).rpc("submit_provider_change_request", { _provider_type: providerType, _requested_data: { vehicle_update } });
      if (error) throw error;
      Alert.alert("تم إرسال الطلب", "وصل تحديث المركبة إلى الإدارة للمراجعة. تبقى بيانات مركبتك الحالية فعالة إلى حين الموافقة.");
      const { data } = await (supabase as any).from("provider_change_requests")
        .select("id,status,rejection_reason,created_at,requested_data")
        .eq("user_id", user.id).eq("provider_type", providerType)
        .order("created_at", { ascending: false }).limit(5);
      setPersonalRequests(data ?? []);
    } catch (error) {
      Alert.alert("تعذر إرسال التحديث", error instanceof Error ? error.message : "حاول مرة ثانية.");
    } finally {
      setVehicleBusy(false);
    }
  }

  async function saveCompanyName() {
    const next = companyName.trim().replace(/\s+/g, " ");
    if (next.length < 2 || next.length > 60) { Alert.alert("تنبيه", "اسم الشركة لازم يكون بين حرفين و60 حرفاً"); return; }
    if (!isCompanyAdmin || !user?.id) { Alert.alert("غير مخوّل", "هذه الصلاحية لحساب مالك شركة ممنون فقط"); return; }
    setBusy(true);
    try {
      const { error } = await (supabase as any).from("company_settings")
        .upsert({ id: 1, company_name: next, updated_by: user.id }, { onConflict: "id" });
      if (error) throw error;
      Alert.alert("تم", "تم تحديث اسم الشركة الظاهر للمستخدمين.");
    } catch (e) { Alert.alert("تعذر تحديث الاسم", e instanceof Error ? e.message : "حدث خطأ"); }
    finally { setBusy(false); }
  }

  async function changeEmail() {
    const next = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next)) {
      Alert.alert("تنبيه", "أدخل بريداً إلكترونياً صحيحاً"); return;
    }
    if (next === actualEmail) {
      Alert.alert("معلومة", "هذا هو بريدك الحالي"); return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser(
        { email: next },
        { emailRedirectTo: Linking.createURL("/auth/callback") },
      );
      if (error) throw error;
      Alert.alert("تم إرسال رسالة التأكيد", "افتح الرسالة في البريد الجديد واضغط رابط التأكيد حتى يتغير بريد حسابك.");
    } catch (e) {
      Alert.alert("تعذر تغيير البريد", e instanceof Error ? e.message : "حدث خطأ");
    } finally { setBusy(false); }
  }

  async function requestPhoneChange() {
    if (!isValidPhone(phone)) { Alert.alert("تنبيه", "رقم الهاتف غير صحيح"); return; }
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ phone: normalizePhone(phone) });
      if (error) throw error;
      setPhonePending(true);
      Alert.alert("أرسلنا رمز التحقق", "أدخل رمز SMS الذي وصل إلى رقم الهاتف الجديد.");
    } catch (e) {
      Alert.alert("تعذر إرسال الرمز", e instanceof Error ? e.message : "تأكد من تفعيل مزود SMS في Supabase.");
    } finally { setBusy(false); }
  }

  async function verifyPhone() {
    if (!otp.trim()) { Alert.alert("تنبيه", "أدخل رمز التحقق"); return; }
    setBusy(true);
    try {
      const { error } = await supabase.auth.verifyOtp({
        phone: normalizePhone(phone), token: otp.trim(), type: "phone_change",
      });
      if (error) throw error;
      await refresh();
      setPhonePending(false); setOtp("");
      Alert.alert("تم", "تم تأكيد رقم الهاتف وتحديثه في حسابك.");
    } catch (e) {
      Alert.alert("فشل التحقق", e instanceof Error ? e.message : "رمز التحقق غير صحيح");
    } finally { setBusy(false); }
  }

  return <SafeAreaView style={styles.safe}><ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
    <Text style={styles.kicker}>MAMNOON · ACCOUNT</Text>
    <Text style={styles.title}>إعدادات حسابك</Text>
    <Text style={styles.subtitle}>إدارة معلومات حسابك وإعدادات التطبيق بأمان</Text>
    <View style={styles.nameSection}>
      <Text style={styles.sectionTitle}>معلوماتي الشخصية</Text>
      <Text style={styles.label}>الاسم الكامل</Text>
      <RealInput value={fullName} onChangeText={setFullName} placeholder="اكتب اسمك الكامل" autoCapitalize="words" />
      <View style={{ height: 12 }} />
      <Button title={busy ? "جارٍ حفظ المعلومات..." : "حفظ تحديث المعلومات"} onPress={saveProfileInformation} loading={busy} />
      <Text style={styles.hint}>يُحفظ الاسم في ملف حسابك الحقيقي، وتبقى صلاحية التطبيق كما هي.</Text>
    </View>
    {APP_VARIANT !== "customer" && <View style={styles.nameSection}>
      <Text style={styles.sectionTitle}>{providerType === "worker" ? "معلومات مركبتي للعمل" : "معلومات مركبتي"}</Text>
      <Text style={styles.note}>أي تعديل ترسله يروح للإدارة للمراجعة، وما تتغير بيانات المركبة المعتمدة إلا بعد الموافقة.</Text>
      {!!vehicleLoadError && <Text style={styles.note}>{vehicleLoadError}</Text>}
      <Text style={styles.label}>ماركة المركبة</Text>
      <RealInput value={vehicleMake} onChangeText={setVehicleMake} placeholder="مثال: تويوتا أو كيا" maxLength={40} />
      <Text style={styles.label}>موديل المركبة</Text>
      <RealInput value={vehicleModel} onChangeText={setVehicleModel} placeholder="مثال: كورولا أو حمل" maxLength={60} />
      <Text style={styles.label}>سنة الصنع</Text>
      <RealInput value={vehicleYear} onChangeText={setVehicleYear} placeholder="2022" keyboardType="numeric" maxLength={4} />
      <Text style={styles.label}>رقم اللوحة</Text>
      <RealInput value={vehiclePlate} onChangeText={setVehiclePlate} placeholder="رقم لوحة المركبة" maxLength={30} />
      <Text style={styles.label}>اللون (اختياري)</Text>
      <RealInput value={vehicleColor} onChangeText={setVehicleColor} placeholder="مثال: أبيض" maxLength={40} />
      {personalRequests.some((item) => item.status === "pending") && <Text style={styles.hint}>طلب تحديث المركبة قيد مراجعة الإدارة حالياً. بياناتك المعتمدة لم تتغير.</Text>}
      {personalRequests.filter((item) => item.status === "rejected").slice(0,1).map((item) => <Text key={item.id} style={styles.note}>آخر طلب مرفوض: {item.rejection_reason || "يرجى مراجعة الإدارة لمعرفة السبب."}</Text>)}
      {personalRequests.filter((item) => item.status === "approved").slice(0,1).map((item) => <Text key={item.id} style={styles.hint}>آخر طلب تحديث تمت الموافقة عليه.</Text>)}
      <View style={{ height: 12 }} />
      <Button title={vehicleBusy ? "جارٍ إرسال طلب المراجعة..." : "إرسال تحديث المركبة للمراجعة"} onPress={submitVehicleUpdate} loading={vehicleBusy} />
      {personalRequests.filter((item) => item.requested_data?.profile_update).slice(0,3).map((item) => <View key={item.id} style={styles.note}>
        <Text style={styles.note}>{item.status === "pending" ? "طلب تحديث بياناتك قيد مراجعة الإدارة" : item.status === "approved" ? "تمت الموافقة على آخر تحديث لبياناتك" : "تم رفض آخر تحديث لبياناتك"}</Text>
        {item.status === "rejected" && <Text style={styles.note}>سبب الرفض: {item.rejection_reason || "يرجى التواصل مع الإدارة"}</Text>}
      </View>)}
    </View>}
    {isCompanyAdmin && <View style={styles.nameSection}>
      <Text style={styles.sectionTitle}>اسم الشركة الظاهر للمستخدمين</Text>
      <Text style={styles.note}>يظهر هذا الاسم في رسائل انتظار الموافقة والتنبيهات بدلاً من اسم الشخص.</Text>
      <RealInput value={companyName} onChangeText={setCompanyName} placeholder="مثال: شركة ممنون" maxLength={60} />
      <View style={{ height: 12 }} />
      <Button title="حفظ اسم الشركة" onPress={saveCompanyName} loading={busy} />
    </View>}
    <Text style={styles.sectionTitle}>{languageUi.appearance}</Text>
    <Text style={styles.note}>{languageUi.appearanceHint}</Text>
    <View style={styles.roleGrid}>{([{key:"system",label:languageUi.system},{key:"light",label:languageUi.light},{key:"dark",label:languageUi.dark}] as const).map((item)=><TouchableOpacity key={item.key} onPress={()=>{void setMode(item.key as ThemeMode);}} style={[styles.roleCard,{minHeight:58,backgroundColor:mode===item.key?palette.brandSoft:palette.surface,borderColor:mode===item.key?palette.brand:palette.line}]}><Text style={[styles.roleTitle,{color:palette.ink}]}>{item.label}{mode===item.key?" ✓":""}</Text></TouchableOpacity>)}</View>
    <Text style={styles.sectionTitle}>{languageUi.language}</Text>
    <View style={styles.roleGrid}>{([{key:"ar",label:"🇮🇶 العربية"},{key:"ku",label:"☀️ کوردی"},{key:"en",label:"🇬🇧 English"}] as const).map((item)=><TouchableOpacity key={item.key} onPress={()=>setSelectedLanguage(item.key)} style={[styles.roleCard,{minHeight:58,backgroundColor:selectedLanguage===item.key?palette.brandSoft:palette.surface,borderColor:selectedLanguage===item.key?palette.brand:palette.line}]}><Text style={[styles.roleTitle,{color:palette.ink}]}>{item.label}{selectedLanguage===item.key?" ✓":""}</Text></TouchableOpacity>)}</View>
    <Button title={language==="en"?"Save language":language==="ku"?"پاشەکەوتکردنی زمان":"حفظ اختيار اللغة"} onPress={() => void saveSelectedLanguage()} />
    <Text style={styles.hint}>{languageUi.languageNote}</Text>
    <Text style={styles.sectionTitle}>{languageUi.notifications}</Text>
    <Text style={styles.note}>{languageUi.notificationsHint}</Text>
    <View style={styles.notificationPrefsCard}>
      <View style={styles.notificationPrefsRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.notificationPrefsTitle}>{languageUi.sound}</Text>
          <Text style={styles.notificationPrefsHint}>{languageUi.soundHint}</Text>
        </View>
        <TouchableOpacity disabled={notificationPrefsBusy} onPress={() => void saveNotificationPreference({ soundEnabled: !notificationSound, vibrationEnabled: notificationVibration })} style={[styles.notificationPrefsToggle, notificationSound && styles.notificationPrefsToggleOn]}>
          <Text style={[styles.notificationPrefsToggleText, notificationSound && styles.notificationPrefsToggleTextOn]}>{notificationSound ? languageUi.enabled : languageUi.muted}</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.notificationPrefsDivider} />
      <View style={styles.notificationPrefsRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.notificationPrefsTitle}>{languageUi.vibration}</Text>
          <Text style={styles.notificationPrefsHint}>{languageUi.vibrationHint}</Text>
        </View>
        <TouchableOpacity disabled={notificationPrefsBusy} onPress={() => void saveNotificationPreference({ soundEnabled: notificationSound, vibrationEnabled: !notificationVibration })} style={[styles.notificationPrefsToggle, notificationVibration && styles.notificationPrefsToggleOn]}>
          <Text style={[styles.notificationPrefsToggleText, notificationVibration && styles.notificationPrefsToggleTextOn]}>{notificationVibration ? languageUi.enabled : languageUi.disabled}</Text>
        </TouchableOpacity>
      </View>
      {notificationPrefsBusy && <Text style={styles.notificationPrefsHint}>{languageUi.saving}</Text>}
    </View>
    <View style={styles.quickLinksCard}>
      <TouchableOpacity onPress={() => router.push("/profile")} style={styles.quickLinkRow}>
        <Text style={styles.quickLinkText}>{language === "en" ? "Wallet and payments" : language === "ku" ? "جزدان و پارەدان" : "المحفظة والدفعات"}</Text><Text style={styles.quickLinkIcon}>💳</Text>
      </TouchableOpacity>
      <View style={styles.quickLinkDivider} />
      <TouchableOpacity onPress={() => router.push("/support")} style={styles.quickLinkRow}>
        <Text style={styles.quickLinkText}>{language === "en" ? "Help and support" : language === "ku" ? "ناوەندی یارمەتی" : "مركز المساعدة والدعم"}</Text><Text style={styles.quickLinkIcon}>🎧</Text>
      </TouchableOpacity>
      <View style={styles.quickLinkDivider} />
      <TouchableOpacity onPress={() => router.push("/about")} style={styles.quickLinkRow}>
        <Text style={styles.quickLinkText}>{language === "en" ? "About Mamnoon" : language === "ku" ? "دەربارەی مەمنوون" : "حول ممنون"}</Text><Text style={styles.quickLinkIcon}>ⓘ</Text>
      </TouchableOpacity>
    </View>
    {APP_VARIANT === "customer" && (
    <View style={styles.joinSection}>
      <View style={styles.roleSectionHeading}>
        <View style={[styles.roleSwitchIcon, { backgroundColor: palette.gold }]}>
          <Text style={{ color: palette.brandDeep, fontSize: 22, fontWeight: "900" }}>م</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.roleSectionTitle}>الشركاء</Text>
          <Text style={styles.roleSectionHint}>انضم إلى شبكة شركاء ممنون من الفنادق والمطاعم والمحلات والمولات</Text>
        </View>
      </View>
      <View style={styles.partnerJoinBox}>
        <Text style={styles.partnerJoinTitle}>انضم كشريك</Text>
        <Text style={styles.note}>سجّل منشأتك بفندق أو مطعم أو محل أو مول، وطلبك يروح للإدارة للمراجعة.</Text>
        <TouchableOpacity activeOpacity={0.85} onPress={() => setPartnerFormOpen(v => !v)} style={styles.partnerJoinButton}>
          <Text style={styles.partnerJoinButtonText}>{partnerFormOpen ? "إغلاق تسجيل الشريك" : "انضم كشريك"}</Text>
        </TouchableOpacity>
        {partnerFormOpen && <View style={styles.partnerForm}>
          <Text style={styles.partnerLabel}>اختار نوع الشراكة</Text>
          <View style={styles.partnerTypeGrid}>
            {([{key:"hotel",label:"🏨 فندق"},{key:"restaurant",label:"🍽️ مطعم"},{key:"store",label:"🏪 محل"},{key:"mall",label:"🏬 مول"}] as const).map(item => <TouchableOpacity key={item.key} onPress={() => setPartnerType(item.key)} style={[styles.partnerTypeOption, partnerType===item.key && styles.partnerTypeSelected]}><Text style={styles.partnerTypeText}>{item.label}</Text></TouchableOpacity>)}
          </View>
          <Text style={styles.partnerLabel}>اسم المنشأة</Text><RealInput value={partnerName} onChangeText={setPartnerName} placeholder="اسم الفندق أو المطعم أو المحل" maxLength={120} />
          <Text style={styles.partnerLabel}>اسم الشخص المسؤول</Text><RealInput value={partnerContact} onChangeText={setPartnerContact} placeholder="الاسم الكامل" maxLength={100} />
          <Text style={styles.partnerLabel}>رقم الهاتف</Text><RealInput value={partnerPhone} onChangeText={setPartnerPhone} placeholder="07XXXXXXXXX" keyboardType="phone-pad" />
          <Text style={styles.partnerLabel}>البريد الإلكتروني (اختياري)</Text><RealInput value={partnerEmail} onChangeText={setPartnerEmail} placeholder="name@example.com" keyboardType="email-address" autoCapitalize="none" />
          <Text style={styles.partnerLabel}>المحافظة</Text>
          <View style={styles.partnerGovernorates}>{Object.entries(governorateLabels).map(([key,label])=><TouchableOpacity key={key} onPress={()=>setPartnerGovernorate(key)} style={[styles.partnerGovernorateChip,partnerGovernorate===key&&styles.partnerTypeSelected]}><Text style={styles.partnerGovernorateText}>{label}</Text></TouchableOpacity>)}</View>
          <Text style={styles.partnerLabel}>المدينة / القضاء</Text><RealInput value={partnerCity} onChangeText={setPartnerCity} placeholder="مثال: النجف الأشرف" maxLength={80} />
          <Text style={styles.partnerLabel}>العنوان التفصيلي</Text><RealInput value={partnerAddress} onChangeText={setPartnerAddress} placeholder="الحي والشارع وأقرب نقطة دالة" maxLength={240} />          <Text style={styles.partnerLabel}>رقم إجازة العمل / الترخيص</Text><RealInput value={partnerLicenseNumber} onChangeText={setPartnerLicenseNumber} placeholder="رقم الإجازة الرسمية" maxLength={100} />
          <Text style={styles.partnerLabel}>حدد موقع المنشأة بالدبوس</Text>
          <Text style={styles.note}>اضغط على الخريطة أو حرّك الدبوس إلى موقع الفندق أو المتجر أو المول.</Text>
          <View style={{gap:8}}>
            <View style={{flexDirection:"row",gap:8}}>
              <View style={{flex:1}}><RealInput value={partnerPlaceQuery} onChangeText={setPartnerPlaceQuery} placeholder="ابحث عن المنطقة أو الشارع"/></View>
              <TouchableOpacity disabled={partnerMapBusy} onPress={()=>void searchPartnerBusiness()} style={styles.partnerDocButton}><Text style={styles.partnerDocTitle}>بحث</Text></TouchableOpacity>
            </View>
            <TouchableOpacity disabled={partnerMapBusy} onPress={()=>void locatePartnerBusiness()} style={styles.partnerDocButton}><Text style={styles.partnerDocTitle}>{partnerMapBusy?"جارٍ تحديد الموقع...":"تحديد موقعي الحالي"}</Text></TouchableOpacity>
            <View style={{height:250,borderRadius:14,overflow:"hidden",marginBottom:10}}>
              <MapView ref={partnerMapRef} style={{flex:1}} initialRegion={{latitude:partnerLat,longitude:partnerLng,latitudeDelta:0.035,longitudeDelta:0.035}} onPanDrag={()=>setPartnerLocationSelected(true)} onRegionChangeComplete={region=>{setPartnerLat(region.latitude);setPartnerLng(region.longitude);}} showsUserLocation>
              </MapView>
              <View pointerEvents="none" style={{position:"absolute",left:"50%",top:"50%",marginLeft:-14,marginTop:-30,width:28,height:36,alignItems:"center",justifyContent:"center"}}><Text style={{fontSize:30,color:"#D32F2F",fontWeight:"900",textShadowColor:"#fff",textShadowRadius:3}}>📍</Text></View>
            </View>
          </View>
          <Text style={styles.note}>الإحداثيات: {partnerLat.toFixed(6)}, {partnerLng.toFixed(6)} · {partnerLocationSelected?"تم تحديد الموقع":"حرّك الخريطة لتحديد الموقع"}</Text>
          <Text style={styles.partnerLabel}>المستندات الإلزامية</Text>
          {([{key:"license",label:"إجازة العمل / رخصة النشاط"},{key:"idFront",label:"هوية صاحب المنشأة - الوجه الأمامي"},{key:"idBack",label:"هوية صاحب المنشأة - الوجه الخلفي"}] as const).map(item=><TouchableOpacity key={item.key} onPress={()=>void pickPartnerDoc(item.key)} style={styles.partnerDocButton}><Text style={styles.partnerDocTitle}>{item.label}</Text><Text style={styles.note}>{partnerDocs[item.key]?.fileName||"اضغط لاختيار صورة واضحة"}</Text></TouchableOpacity>)}
          <Text style={styles.note}>المستندات سرية ولا تظهر للزبائن، والحد الأعلى 8 ميغابايت لكل صورة.</Text>
          <Text style={styles.partnerLabel}>نبذة عن المنشأة (اختياري)</Text><RealInput value={partnerDescription} onChangeText={setPartnerDescription} placeholder="الخدمات أو المنتجات" />
          <Button title={partnerBusy ? "جارٍ إرسال الطلب..." : "إرسال طلب الشراكة"} onPress={submitPartnerApplication} loading={partnerBusy} />
        </View>}
        {partnerApplications.length>0 && <View style={{marginTop:12,gap:8}}><Text style={styles.partnerLabel}>طلبات الشراكة السابقة</Text>{partnerApplications.map(item=><View key={item.id} style={styles.partnerApplicationCard}><Text style={styles.partnerApplicationName}>{item.business_name}</Text><Text style={styles.partnerApplicationStatus}>{item.status==="approved"?"تمت الموافقة":item.status==="suspended"?"موقوف من الإدارة":item.status==="rejected"?"مرفوض":"قيد المراجعة"} · {({hotel:"فندق",restaurant:"مطعم",store:"محل",mall:"مول"} as Record<string,string>)[item.partner_type]}</Text>
<Text style={styles.note}>رقم الإجازة: {item.license_number||"قيد المراجعة أو غير مرفق"} · {item.business_latitude!=null&&item.business_longitude!=null?"تم حفظ دبوس الموقع":"لا يوجد دبوس موقع محفوظ"}</Text>{item.admin_note?<Text style={styles.note}>ملاحظة الإدارة: {item.admin_note}</Text>:null}</View>)}</View>}
        {partnerApplications.some(item=>item.status==="approved" && ["store","restaurant"].includes(item.partner_type)) && <TouchableOpacity activeOpacity={0.85} onPress={()=>router.push("/partner/dashboard")} style={styles.partnerJoinButton}><Text style={styles.partnerJoinButtonText}>إعدادات أعمالي</Text></TouchableOpacity>}
      </View>
      <Text style={styles.note}>كل خيارات الانضمام مجمّعة هنا. بعد إكمال بياناتك ومستنداتك تراجع الإدارة طلبك.</Text>
    </View>
    )}
    <Text style={styles.note}>أي تغيير ببيانات الدخول لا يعتمد إلا بعد إكمال التحقق.</Text>
    <Text style={styles.label}>البريد الإلكتروني</Text>
    {actualEmail ? <Text style={styles.current} selectable>{actualEmail}</Text> : <Text style={styles.hint}>ماكو بريد إلكتروني حقيقي مسجّل بحسابك. أضف بريدك حتى تستلم رسائل التأكيد واستعادة الحساب.</Text>}
    <Text style={styles.label}>{actualEmail ? "تغيير البريد الإلكتروني" : "إضافة بريد إلكتروني حقيقي"}</Text>
    <RealInput value={email} onChangeText={setEmail} placeholder="اكتب بريدك الحقيقي" keyboardType="email-address" autoCapitalize="none" textContentType="emailAddress" />
    <View style={{ height: 12 }} />
    <Button title={actualEmail ? "تأكيد تغيير البريد" : "إضافة البريد وإرسال رابط التأكيد"} onPress={changeEmail} loading={busy} />
    <View style={styles.separator} />
    <Text style={styles.label}>رقم الهاتف الحالي</Text>
    <Text style={styles.current} selectable>{profile?.phone || user?.phone || "غير مسجل"}</Text>
    <Text style={styles.label}>رقم الهاتف الجديد</Text>
    <RealInput value={phone} onChangeText={setPhone} placeholder="07XXXXXXXXX" keyboardType="phone-pad" />
    {!phonePending ? <>
      <View style={{ height: 12 }} />
      <Button title="إرسال رمز SMS للتحقق من الرقم" onPress={requestPhoneChange} loading={busy} />
      <Text style={styles.hint}>يتطلب هذا الخيار تفعيل خدمة SMS والتحقق الهاتفي في إعدادات Supabase.</Text>
    </> : <>
      <Text style={styles.label}>رمز التحقق</Text>
      <RealInput value={otp} onChangeText={setOtp} placeholder="أدخل رمز SMS" keyboardType="numeric" />
      <View style={{ height: 12 }} />
      <Button title="تأكيد الرقم الجديد" onPress={verifyPhone} loading={busy} />
    </>}
    <TouchableOpacity activeOpacity={0.85} onPress={() => router.push("/support-chat")} style={styles.supportCard}>
      <View style={{ flex: 1 }}><Text style={styles.supportTitle}>مراسلة دعم ممنون</Text><Text style={styles.supportHint}>راسل الإدارة وتابع الردود من نفس الحساب</Text></View>
      <Text style={styles.supportAction}>مراسلة الدعم</Text>
    </TouchableOpacity>
    <TouchableOpacity accessibilityRole="button" disabled={signingOut} onPress={confirmSignOut} style={styles.logoutButton}><Text style={styles.logoutButtonText}>{signingOut ? (language === "en" ? "Signing out..." : language === "ku" ? "چوونەدەرەوە..." : "جارٍ تسجيل الخروج...") : (language === "en" ? "Sign out" : language === "ku" ? "چوونەدەرەوە" : "تسجيل الخروج")}</Text></TouchableOpacity>
    <Text style={styles.back} onPress={() => router.back()}>رجوع</Text>
  </ScrollView></SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.pageCanvas },
  container: { flexGrow: 1, paddingHorizontal: space.xl, paddingTop: space.xl, paddingBottom: space.huge },
  kicker: { color: palette.gold, fontSize: 10, fontWeight: "900", letterSpacing: 1.3, marginBottom: 8 },
  title: { fontSize: 27, fontWeight: "900", color: palette.ink, marginBottom: 5 },
  subtitle: { fontSize: 13, color: palette.muted, marginBottom: space.xl },
  sectionTitle: { fontSize: 17, fontWeight: "900", color: palette.ink, marginTop: 20, marginBottom: 8 },
  quickLinksCard: { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, borderRadius: radius.lg, paddingHorizontal: 14, marginTop: 12, marginBottom: 16 },
  quickLinkRow: { minHeight: 52, flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: 12 },
  quickLinkText: { color: palette.ink, fontSize: 13, fontWeight: "800" },
  quickLinkIcon: { fontSize: 18 },
  quickLinkDivider: { height: 1, backgroundColor: palette.line },
  accountSummaryCard: { minHeight: 82, flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: radius.xl, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, marginBottom: 14 },
  accountAvatar: { width: 48, height: 48, borderRadius: 16, backgroundColor: palette.brandSoft, alignItems: "center", justifyContent: "center" },
  accountAvatarText: { color: palette.brand, fontSize: 22, fontWeight: "900" },
  accountName: { color: palette.ink, fontSize: 15, fontWeight: "900", textAlign: "right" },
  accountPhone: { color: palette.muted, fontSize: 12, marginTop: 4, textAlign: "right" },
  accountBadge: { color: palette.brand, fontSize: 10, fontWeight: "900", backgroundColor: palette.brandSoft, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 10 },
  logoutButton: { minHeight: 52, marginTop: 18, marginBottom: 8, borderRadius: radius.lg, borderWidth: 1, borderColor: "#DC262655", backgroundColor: "#FDECEC", alignItems: "center", justifyContent: "center" },
  logoutButtonText: { color: "#C62828", fontSize: 14, fontWeight: "900" },
  nameSection: { backgroundColor: palette.surface, borderRadius: radius.xl, padding: space.lg, borderWidth: 1, borderColor: palette.line, marginBottom: 12 },
  joinSection: { marginTop: 8, marginBottom: 12, padding: 14, borderRadius: radius.xl, borderWidth: 1, borderColor: palette.gold + "88", backgroundColor: palette.surface + "CC" },
  partnerJoinBox: { marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: palette.line },
  partnerJoinTitle: { color: palette.ink, fontSize: 16, fontWeight: "900", textAlign: "right", marginBottom: 6 },
  partnerJoinButton: { backgroundColor: palette.brand, borderRadius: radius.lg, padding: 15, alignItems: "center", marginTop: 8 },
  partnerJoinButtonText: { color: "#FFFFFF", fontSize: 14, fontWeight: "900" },
  partnerForm: { marginTop: 12, padding: 12, borderRadius: radius.lg, backgroundColor: palette.pageCanvas, borderWidth: 1, borderColor: palette.line, gap: 8 },
  partnerLabel: { color: palette.ink, fontSize: 12, fontWeight: "900", textAlign: "right", marginTop: 6 },
  partnerTypeGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  partnerTypeOption: { width: "48%", padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: palette.line, backgroundColor: palette.surface, alignItems: "center" },
  partnerTypeSelected: { borderColor: palette.brand, backgroundColor: palette.brandSoft },
  partnerTypeText: { color: palette.ink, fontSize: 12, fontWeight: "900" },
  partnerGovernorates: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  partnerGovernorateChip: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: palette.line, backgroundColor: palette.surface },
  partnerGovernorateText: { color: palette.ink, fontSize: 10, fontWeight: "700" },
  partnerDocButton: { borderWidth:1,borderColor:palette.line,borderRadius:12,padding:12,marginBottom:8,backgroundColor:palette.surface },
  partnerDocTitle: { color:palette.ink,fontSize:12,fontWeight:"900",textAlign:"right" },
  partnerApplicationCard: { borderWidth: 1, borderColor: palette.line, borderRadius: radius.md, backgroundColor: palette.surface, padding: 12 },
  partnerApplicationName: { color: palette.ink, fontSize: 13, fontWeight: "900", textAlign: "right" },
  partnerApplicationStatus: { color: palette.brand, fontSize: 11, fontWeight: "800", textAlign: "right", marginTop: 4 },

  registrationList: { gap: 9, marginTop: 8 },
  registrationCard: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 76, padding: 12, borderRadius: radius.lg, borderWidth: 1, borderColor: palette.line, backgroundColor: palette.surface },
  registrationMark: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: palette.brandSoft },
  registrationMarkText: { color: palette.brand, fontSize: 19, fontWeight: "900" },
  registrationTitle: { color: palette.ink, fontSize: 13, fontWeight: "900", textAlign: "right" },
  registrationHint: { color: palette.muted, fontSize: 10, marginTop: 4, textAlign: "right" },
  registrationAction: { color: palette.brand, fontSize: 10, fontWeight: "900", textAlign: "center" },
  roleSectionHeading: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 20, marginBottom: 8 },
  roleSwitchIcon: { width: 46, height: 46, borderRadius: 16, backgroundColor: palette.brand, justifyContent: "center", alignItems: "center", borderWidth: 1, borderColor: palette.gold + "88", shadowColor: palette.brand, shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
  roleSectionTitle: { fontSize: 17, fontWeight: "900", color: palette.ink },
  roleSectionHint: { fontSize: 10, color: palette.muted, marginTop: 3 },
  roleCurrentHint: { fontSize: 9, color: palette.muted, fontWeight: "700" },
  roleGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 18 },
  roleCard: { width: "48%", minHeight: 124, borderRadius: radius.lg, padding: 14, justifyContent: "center", alignItems: "center", borderWidth: 1, borderColor: "transparent" },
  roleCardActive: { borderColor: palette.gold },
  roleMark: { width: 42, height: 42, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.75)", justifyContent: "center", alignItems: "center", marginBottom: 8 },
  roleEmoji: { fontSize: 20, fontWeight: "900" },
  roleTitle: { fontSize: 14, fontWeight: "900" },
  roleHint: { fontSize: 10, fontWeight: "800", marginTop: 5, opacity: 0.9 },
  notificationPrefsCard: { backgroundColor: palette.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: palette.line, paddingHorizontal: 14, marginBottom: 18 },
  notificationPrefsRow: { minHeight: 66, flexDirection: "row", alignItems: "center", gap: 12 },
  notificationPrefsTitle: { color: palette.ink, fontSize: 13, fontWeight: "900", textAlign: "right" },
  notificationPrefsHint: { color: palette.muted, fontSize: 10, marginTop: 4, textAlign: "right" },
  notificationPrefsToggle: { minWidth: 78, paddingHorizontal: 12, paddingVertical: 9, borderRadius: radius.md, borderWidth: 1, borderColor: palette.line, backgroundColor: palette.pageCanvas, alignItems: "center" },
  notificationPrefsToggleOn: { borderColor: palette.brand, backgroundColor: palette.brandSoft },
  notificationPrefsToggleText: { color: palette.muted, fontSize: 11, fontWeight: "900" },
  notificationPrefsToggleTextOn: { color: palette.brand },
  notificationPrefsDivider: { height: 1, backgroundColor: palette.line },
  note: { color: palette.muted, lineHeight: 21, marginBottom: 16, fontSize: 12 },
  label: { fontSize: 12, fontWeight: "900", color: palette.ink, marginTop: 16, marginBottom: 8 },
  current: { color: palette.muted, fontSize: 14, paddingVertical: 8 },
  separator: { height: 1, backgroundColor: palette.line, marginVertical: 24 },
  hint: { color: palette.muted, fontSize: 11, lineHeight: 19, marginTop: 10 },
  supportCard: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: palette.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: palette.gold, padding: 16, marginTop: 22 },
  supportTitle: { color: palette.ink, fontSize: 14, fontWeight: "900", textAlign: "right" },
  supportHint: { color: palette.muted, fontSize: 11, marginTop: 5, textAlign: "right" },
  supportAction: { color: palette.white, backgroundColor: palette.brand, paddingHorizontal: 13, paddingVertical: 10, borderRadius: radius.md, fontSize: 11, fontWeight: "900" },
  back: { textAlign: "center", color: palette.brand, fontWeight: "900", padding: 24 },
});
