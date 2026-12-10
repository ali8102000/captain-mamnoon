import { useState, useEffect } from "react";
import { router } from "expo-router";
import { View, Text, Image, StyleSheet, ScrollView, TouchableOpacity, Alert, ActivityIndicator, Linking, Share, Modal, TextInput } from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as SecureStore from "expo-secure-store";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";
import { MyPartnerOrders } from "@/components/my-partner-orders";
import { palette, radius, space } from "@/styles/theme";
import { useLanguage } from "@/lib/language-preference";

type AccountWallet = { balance_iqd: number; currency?: string };
type DriverWallet = { balance: number; total_earned: number; total_commission: number };
type WalletTransaction = { id: string; type: string; created_at: string; amount: number };
type EarningsSummary = { last24h: number; week: number; month: number; year: number };

function getProviderEarningsQueryStart(): string {
  const now = new Date();
  const last24h = now.getTime() - 86400000;
  const week = new Date(now);
  week.setHours(0, 0, 0, 0);
  week.setDate(week.getDate() - ((week.getDay() + 6) % 7));
  const month = new Date(now.getFullYear(), now.getMonth(), 1);
  const year = new Date(now.getFullYear(), 0, 1);
  return new Date(Math.min(last24h, week.getTime(), month.getTime(), year.getTime())).toISOString();
}

function summarizeProviderEarnings(rows: WalletTransaction[]): EarningsSummary {
  const now = new Date();
  const last24hStart = now.getTime() - 86400000;
  const weekStart = new Date(now);
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const yearStart = new Date(now.getFullYear(), 0, 1);
  const sumSince = (start: number) => rows.reduce((sum, row) => {
    const createdAt = Date.parse(row.created_at);
    return row.type === "earning" && Number.isFinite(createdAt) && createdAt >= start
      ? sum + Number(row.amount || 0)
      : sum;
  }, 0);
  return {
    last24h: sumSince(last24hStart),
    week: sumSince(weekStart.getTime()),
    month: sumSince(monthStart.getTime()),
    year: sumSince(yearStart.getTime()),
  };
}

export default function ProfileScreen() {
  const { user, profile, roles, activeRole, setActiveRole, signOut, refresh } = useAuth();
  const { language } = useLanguage();
  const profileUi = language === "en" ? {
    invite: "Invite link", changePhoto: "Change profile photo", user: "User", admin: "✓ Verified Mamnoon administrator",
    customerRole: "Customer", captainRole: "Taxi captain", largeRole: "Large-vehicle driver", workerRole: "Technician",
    roleError: "Could not switch role", roleErrorHint: "Check your internet connection and try again.",
    walletOffline: "Unable to refresh the balance from the server right now.", wallet: "💳 My wallet",
    loading: "Loading", preparing: "Preparing...", topup: "Top up with ZainCash", hideTransactions: "Hide transactions",
    transactions: "Transaction history", noTransactions: "No financial transactions yet",
    topupCredit: "Wallet top-up", payment: "Payment", deduction: "Deduction", refund: "Refund",
    providerOffline: "Saved earnings are shown temporarily and may not be up to date.",
    earnings: "My earnings · Last 24 hours", hide: "Hide", earningsDetails: "Earnings details",
    week: "This week", month: "This month", year: "This year", due: "Amounts due to Mamnoon",
    coupons: "My coupons and offers", support: "Technical support and tickets", privacy: "Privacy policy",
    terms: "Terms and conditions", settings: "Settings and join us", adminCenter: "Mamnoon administration",
    complaints: "Track complaints and Mamnoon messages", topupTitle: "Top up Mamnoon wallet",
    amountHint: "Choose an amount or enter the amount you want", amount: "Amount in Iraqi dinars",
    amountPlaceholder: "Enter any amount", minMax: "Minimum 5,000 IQD; maximum 5,000,000 IQD",
    pay: "Continue to payment", cancel: "Cancel", logoutProgress: "Signing out...", logout: "Sign out",
  } : language === "ku" ? {
    invite: "بەستەری بانگهێشت", changePhoto: "گۆڕینی وێنەی کەسی", user: "بەکارهێنەر", admin: "✓ بەڕێوەبەری پشتڕاستکراوی ممنون",
    customerRole: "کڕیار", captainRole: "شۆفێری تەکسی", largeRole: "شۆفێری ئۆتۆمبێلی گەورە", workerRole: "تەکنیکار",
    roleError: "نەتوانرا ڕۆڵ بگۆڕدرێت", roleErrorHint: "پەیوەندی ئینتەرنێت بپشکنە و دووبارە هەوڵ بدەرەوە.",
    walletOffline: "ئێستا نوێکردنەوەی باڵانس لە ڕاژەکارەوە نەکرا.", wallet: "💳 جزدانەکەم",
    loading: "بارکردن", preparing: "ئامادەکردن...", topup: "پڕکردنەوە بە زەین‌کاش", hideTransactions: "شاردنەوەی مامەڵەکان",
    transactions: "مێژووی مامەڵەکان", noTransactions: "هێشتا هیچ مامەڵەیەکی دارایی نییە",
    topupCredit: "پڕکردنەوەی باڵانس", payment: "پارەدان", deduction: "لێبڕین", refund: "گەڕاندنەوەی پارە",
    providerOffline: "داهاتی پاشەکەوتکراو بە شێوەی کاتی پیشان دەدرێت و لەوانەیە نوێ نەبێت.",
    earnings: "داهاتەکانم · ٢٤ کاتژمێری ڕابردوو", hide: "شاردنەوە", earningsDetails: "وردەکاری داهات",
    week: "ئەم هەفتەیە", month: "ئەم مانگە", year: "ئەم ساڵە", due: "پارەی ماوە بۆ کۆمپانیای ممنون",
    coupons: "کوپۆن و ئۆفەرەکانم", support: "پشتگیری تەکنیکی و تیکەتەکان", privacy: "سیاسەتی تایبەتمەندی",
    terms: "مەرج و ڕێساکان", settings: "ڕێکخستنەکان و بەشداری", adminCenter: "بەڕێوەبردنی ممنون",
    complaints: "بەدواداچوونی سکاڵا و نامەکانی ممنون", topupTitle: "پڕکردنەوەی جزدانی ممنون",
    amountHint: "بڕێک هەڵبژێرە یان بڕەکە بنووسە", amount: "بڕ بە دیناری عێراقی",
    amountPlaceholder: "هەر بڕێک بنووسە", minMax: "کەمترین ٥٬٠٠٠ و زۆرترین ٥٬٠٠٠٬٠٠٠ دینار",
    pay: "بەردەوامبوونی پارەدان", cancel: "پاشگەزبوونەوە", logoutProgress: "چوونەدەرەوە...", logout: "چوونەدەرەوە",
  } : {
    invite: "رابط الدعوة", changePhoto: "تغيير الصورة الشخصية", user: "مستخدم", admin: "✓ مسؤول ممنون موثق",
    customerRole: "زبون", captainRole: "كابتن تكسي", largeRole: "سائق سيارات كبيرة", workerRole: "فني",
    roleError: "تعذر تبديل الدور", roleErrorHint: "تحقق من اتصال الإنترنت وحاول مرة ثانية.",
    walletOffline: "تعذر تحديث الرصيد من الخادم حالياً.", wallet: "💳 محفظتي",
    loading: "جارٍ التحميل", preparing: "جارٍ التجهيز...", topup: "شحن عبر زين كاش", hideTransactions: "إخفاء الحركات",
    transactions: "سجل الحركات", noTransactions: "لا توجد حركات مالية حالياً",
    topupCredit: "شحن رصيد", payment: "دفع", deduction: "استقطاع", refund: "استرجاع",
    providerOffline: "بيانات الأرباح المحفوظة معروضة مؤقتاً وقد لا تكون محدثة.",
    earnings: "أرباحي · آخر ٢٤ ساعة", hide: "إخفاء", earningsDetails: "تفاصيل الأرباح",
    week: "هذا الأسبوع", month: "هذا الشهر", year: "هذه السنة", due: "الأموال المستحقة من شركة ممنون",
    coupons: "كوبوناتي والعروض", support: "الدعم الفني والتذاكر", privacy: "سياسة الخصوصية",
    terms: "الشروط والأحكام", settings: "الإعدادات وسجّل معنا", adminCenter: "مركز إدارة ممنون",
    complaints: "متابعة الشكاوى ومراسلات ممنون", topupTitle: "شحن محفظة ممنون",
    amountHint: "اختار مبلغاً أو اكتب المبلغ اللي تريده", amount: "المبلغ بالدينار العراقي",
    amountPlaceholder: "اكتب أي مبلغ", minMax: "الحد الأدنى ٥٬٠٠٠ د.ع والحد الأعلى ٥٬٠٠٠٬٠٠٠ د.ع",
    pay: "متابعة الدفع", cancel: "إلغاء", logoutProgress: "جارٍ تسجيل الخروج...", logout: "تسجيل الخروج",
  };
  const isProvider = activeRole === "worker" || activeRole === "driver" || activeRole === "large_driver";
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [accountWallet, setAccountWallet] = useState<AccountWallet | null>(null);
  const [accountWalletTransactions, setAccountWalletTransactions] = useState<any[]>([]);
  const [accountWalletOffline, setAccountWalletOffline] = useState(false);
  const [walletTopupLoading, setWalletTopupLoading] = useState(false);
  const [showWalletTopup, setShowWalletTopup] = useState(false);
  const [walletTopupAmount, setWalletTopupAmount] = useState("");
  const [showRecentTransactions, setShowRecentTransactions] = useState(false);
  const [providerEarnings, setProviderEarnings] = useState<EarningsSummary>({ last24h: 0, week: 0, month: 0, year: 0 });
  const [providerPayables, setProviderPayables] = useState<{ outstanding_iqd: number; payable_iqd: number; settled_iqd: number; coupon_subsidy_iqd: number } | null>(null);
  const [providerPayablesLoading, setProviderPayablesLoading] = useState(false);
  const [providerWallet, setProviderWallet] = useState<DriverWallet | null>(null);
  const [providerTransactions, setProviderTransactions] = useState<WalletTransaction[]>([]);
  const [providerWalletOffline, setProviderWalletOffline] = useState(false);
  const [showProviderEarningsDetails, setShowProviderEarningsDetails] = useState(false);
  const [showLogout, setShowLogout] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [staffRank, setStaffRank] = useState<string | null>(null);
  const [referralSummary, setReferralSummary] = useState<{referral_code:string;successful_signups:number}|null>(null);
  const isGeneralManager = staffRank === "general_manager";
  void providerWallet;
  void providerTransactions;
  const hasStaffRank = ["general_manager", "department_manager", "supervisor"].includes(staffRank ?? "");

  useEffect(() => {
    let active = true;
    async function loadStaffRank() {
      if (!user?.id) {
        setStaffRank(null);
        return;
      }
      const { data, error } = await (supabase as any)
        .from("staff_assignments")
        .select("rank")
        .eq("user_id", user.id)
        .eq("active", true)
        .maybeSingle();
      if (active) setStaffRank(!error && data?.rank ? String(data.rank) : null);
    }
    void loadStaffRank();
    return () => { active = false; };
  }, [user?.id]);

  useEffect(() => {
    let active = true;
    const loadAccountWallet = async () => {
      if (!user?.id) {
        setAccountWallet(null);
        setAccountWalletTransactions([]);
        return;
      }
      try {
        const { data, error } = await (supabase as any).rpc("get_my_account_wallet");
        if (error) throw error;
        if (!active) return;
        setAccountWallet(data?.wallet ?? null);
        setAccountWalletTransactions(Array.isArray(data?.transactions) ? data.transactions : []);
        setAccountWalletOffline(false);
      } catch (error) {
        console.warn("[wallet] Universal account wallet unavailable:", error);
        if (!active) return;
        setAccountWallet(null);
        setAccountWalletTransactions([]);
        setAccountWalletOffline(true);
      }
    };
    void loadAccountWallet();
    if (!user?.id) return () => { active = false; };
    // Native Android fallback: refresh wallet data periodically rather than
    // registering Realtime callbacks that can race during tab remounts.
    const refreshTimer = setInterval(() => { void loadAccountWallet(); }, 15_000);
    return () => { active = false; clearInterval(refreshTimer); };
  }, [user?.id]);

  useEffect(() => {
    let active = true;
    if (!user?.id || !isProvider) {
      setProviderPayables(null);
      setProviderPayablesLoading(false);
      return () => { active = false; };
    }
    const loadProviderPayables = async () => {
      setProviderPayablesLoading(true);
      try {
        const { data, error } = await (supabase as any).rpc("get_my_provider_payables_summary");
        if (error) throw error;
        if (active) setProviderPayables(data ?? null);
      } catch (error) {
        console.warn("[provider payables] Unable to refresh company payable:", error);
        if (active) setProviderPayables(null);
      } finally {
        if (active) setProviderPayablesLoading(false);
      }
    };
    void loadProviderPayables();
    const refreshTimer = setInterval(() => { void loadProviderPayables(); }, 15000);
    return () => { active = false; clearInterval(refreshTimer); };
  }, [user?.id, isProvider]);

  useEffect(() => {
    let active = true;
    if (!user?.id) { setReferralSummary(null); return () => { active = false; }; }
    (supabase as any).rpc("get_my_referral_summary").then(({ data, error }: any) => {
      if (!active || error) return;
      const row = Array.isArray(data) ? data[0] : data;
      if (row?.referral_code) setReferralSummary({ referral_code: String(row.referral_code), successful_signups: Number(row.successful_signups) || 0 });
    });
    return () => { active = false; };
  }, [user?.id]);

  async function shareReferralLink() {
    if (!referralSummary?.referral_code) return;
    const link = `https://mamnoon-theta.vercel.app/invite?ref=${encodeURIComponent(referralSummary.referral_code)}`;
    await Share.share({
      message: `انضم إلى ممنون باستخدام رمز الإحالة الخاص بي: ${referralSummary.referral_code}\\nرابط الدعوة: ${link}\\nفتح التطبيق مباشرة: mamnoon://auth?ref=${encodeURIComponent(referralSummary.referral_code)}`,
      url: link,
    });
  }

  async function handleWalletTopup(amountIQD: number) {
    if (walletTopupLoading) return;
    setWalletTopupLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("zaincash-create-payment", {
        body: { purpose: "wallet_topup", amountIQD },
      });
      if (error) throw error;
      if (!data?.redirectUrl) throw new Error(data?.error || "تعذر إنشاء رابط الدفع");
      await Linking.openURL(data.redirectUrl);
    } catch (error: any) {
      Alert.alert("تعذر بدء الشحن", error?.message || "تأكد من تفعيل بوابة زين كاش ثم حاول مرة ثانية.");
    } finally {
      setWalletTopupLoading(false);
    }
  }

  function chooseWalletTopup() {
    setWalletTopupAmount("");
    setShowWalletTopup(true);
  }

  function submitWalletTopup() {
    const normalized = walletTopupAmount
      .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
      .replace(/[٬,،\s]/g, "");
    const amount = Number(normalized);
    if (!Number.isSafeInteger(amount) || amount < 5000 || amount > 5000000) {
      Alert.alert("مبلغ غير صحيح", "اكتب مبلغاً صحيحاً من ٥٬٠٠٠ إلى ٥٬٠٠٠٬٠٠٠ دينار.");
      return;
    }
    setShowWalletTopup(false);
    void handleWalletTopup(amount);
  }

  useEffect(() => {
    let active = true;
    async function loadProviderEarnings() {
      if (!user?.id || !isProvider) {
        setProviderEarnings({ last24h: 0, week: 0, month: 0, year: 0 });
        setProviderWallet(null);
        setProviderTransactions([]);
        setProviderWalletOffline(false);
        return;
      }
      const cacheKey = `mamnoon-wallet-v1:${user.id}`;
      try {
        const earningsStart = getProviderEarningsQueryStart();
        const since24Hours = new Date(Date.now() - 86400000).toISOString();
        const [walletResult, recentResult] = await Promise.all([
          supabase.from("driver_wallets").select("balance,total_earned,total_commission").eq("user_id", user.id).maybeSingle(),
          supabase.from("transactions").select("id,type,created_at,amount").eq("user_id", user.id)
            .gte("created_at", since24Hours).order("created_at", { ascending: false }).limit(30),
        ]);
        if (walletResult.error) throw walletResult.error;
        if (recentResult.error) throw recentResult.error;
        const earningsRows: WalletTransaction[] = [];
        let offset = 0;
        while (true) {
          const { data, error } = await supabase.from("transactions")
            .select("id,type,created_at,amount").eq("user_id", user.id).eq("type", "earning")
            .gte("created_at", earningsStart).order("created_at", { ascending: true })
            .range(offset, offset + 999);
          if (error) throw error;
          const page = (data || []) as WalletTransaction[];
          earningsRows.push(...page);
          if (page.length < 1000) break;
          offset += 1000;
        }
        const nextWallet = walletResult.data as DriverWallet | null;
        const nextTransactions = (recentResult.data || []) as WalletTransaction[];
        const nextEarnings = summarizeProviderEarnings(earningsRows);
        if (!active) return;
        setProviderWallet(nextWallet);
        setProviderTransactions(nextTransactions);
        setProviderEarnings(nextEarnings);
        setProviderWalletOffline(false);
        try {
          await SecureStore.setItemAsync(cacheKey, JSON.stringify({
            wallet: nextWallet, transactions: nextTransactions, earnings: nextEarnings, cachedAt: Date.now(),
          }));
        } catch (cacheError) {
          console.warn("[offline] Could not save provider wallet snapshot:", cacheError);
        }
      } catch (error) {
        console.warn("[offline] Provider wallet unavailable; restoring saved wallet snapshot.", error);
        try {
          const raw = await SecureStore.getItemAsync(cacheKey);
          const saved = raw ? JSON.parse(raw) : null;
          if (!active) return;
          setProviderWallet(saved?.wallet ?? null);
          setProviderTransactions(Array.isArray(saved?.transactions) ? saved.transactions : []);
          setProviderEarnings(saved?.earnings ?? { last24h: 0, week: 0, month: 0, year: 0 });
        } catch {
          if (!active) return;
          setProviderWallet(null);
          setProviderTransactions([]);
          setProviderEarnings({ last24h: 0, week: 0, month: 0, year: 0 });
        }
        if (active) setProviderWalletOffline(true);
      }
    }
    void loadProviderEarnings();
    return () => { active = false; };
  }, [user?.id, isProvider]);

  async function chooseAndUploadAvatar() {
    if (!user?.id || uploadingAvatar) return;
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("إذن الصور", "اسمح لممنون بالوصول إلى الصور حتى تختار صورتك الشخصية.");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.82,
      });
      if (result.canceled || !result.assets?.[0]) return;
      setUploadingAvatar(true);
      const asset = result.assets[0];
      const response = await fetch(asset.uri);
      const body = await response.arrayBuffer();
      const mime = asset.mimeType || "image/jpeg";
      const extension = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
      const path = `${user.id}/avatar-${Date.now()}.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(path, body, { contentType: mime, cacheControl: "3600", upsert: false });
      if (uploadError) throw uploadError;
      const { data } = supabase.storage.from("avatars").getPublicUrl(path);
      const { error: updateError } = await supabase
        .from("profiles")
        .update({ avatar_url: data.publicUrl })
        .eq("id", user.id);
      if (updateError) throw updateError;
      await refresh();
      Alert.alert("تم", "تم حفظ صورتك الشخصية بنجاح.");
    } catch (error: any) {
      Alert.alert("تعذر رفع الصورة", error?.message || "تأكد من اتصال الإنترنت ثم حاول مرة ثانية.");
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleSignOut() {
    if (signingOut) return;
    Alert.alert("تسجيل الخروج", "هل تريد إنهاء جلستك على هذا الجهاز؟", [
      { text: "البقاء بالحساب", style: "cancel" },
      { text: "تسجيل الخروج", style: "destructive", onPress: async () => {
        setSigningOut(true);
        try { await signOut(); router.replace("/auth"); }
        catch (error: any) { Alert.alert("تعذر تسجيل الخروج", error?.message || "تحقق من اتصال الإنترنت وحاول مرة ثانية."); }
        finally { setSigningOut(false); }
      } },
    ]);
  }

  return (
    <View style={styles.screen}>
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ paddingBottom: 170 }}
      scrollEventThrottle={100}
      onScroll={(event) => {
        const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
        setShowLogout(contentOffset.y + layoutMeasurement.height >= contentSize.height - 32);
      }}
    >
      <View style={styles.header}>
        <View style={styles.avatar}>
          {profile?.avatar_url ? (
            <Image source={{ uri: profile.avatar_url }} style={styles.avatarImage} />
          ) : (
            <Text style={styles.avatarText}>{(profile?.full_name || "؟")[0]}</Text>
          )}
        </View>
              {referralSummary ? (
        <TouchableOpacity onPress={() => void shareReferralLink()} activeOpacity={0.75} style={{ alignSelf: "center", marginTop: 3, marginBottom: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20, borderWidth: 1, borderColor: palette.line, backgroundColor: palette.surface }}>
          <Text style={{ color: palette.muted, fontSize: 9, fontWeight: "600" }}>{profileUi.invite} · {referralSummary.referral_code} ↗</Text>
        </TouchableOpacity>
      ) : null}
        {!isProvider && <TouchableOpacity style={styles.avatarButton} onPress={chooseAndUploadAvatar} disabled={uploadingAvatar}>
          {uploadingAvatar ? <ActivityIndicator color="#fff" /> : <Text style={styles.avatarButtonText}>{profileUi.changePhoto}</Text>}
        </TouchableOpacity>}
        <View style={styles.nameRow}>
          <Text style={styles.name}>{profile?.full_name || profileUi.user}</Text>
          {roles.some((r) => r === "admin" || r === "super_admin") && (
            <View style={styles.adminVerifiedBadge}>
              <Text style={styles.adminVerifiedBadgeText}>{profileUi.admin}</Text>
            </View>
          )}
        </View>
        <Text style={styles.phone}>{profile?.phone}</Text>
      </View>


      <View style={styles.rolesRow}>
        {roles.filter((r) => ["customer", "driver", "large_driver", "worker"].includes(r)).map((r) => (
          <TouchableOpacity
            key={r}
            activeOpacity={0.78}
            disabled={r === activeRole}
            onPress={async () => {
              if (r === activeRole || !user?.id) return;
              try {
                if (activeRole === "driver" || activeRole === "large_driver" || activeRole === "worker") {
                  const table = activeRole === "worker" ? "worker_profiles" : activeRole === "large_driver" ? "naqil_profiles" : "driver_profiles";
                  const { error } = await (supabase as any).from(table).update({ available: false }).eq("user_id", user.id);
                  if (error) throw error;
                }
                await setActiveRole(r);
                router.replace("/home");
              } catch (error: any) {
                Alert.alert(profileUi.roleError, error?.message || profileUi.roleErrorHint);
              }
            }}
            style={[styles.roleBadge, r === activeRole && styles.roleBadgeActive]}
            accessibilityRole="button"
            accessibilityState={{ selected: r === activeRole, disabled: r === activeRole }}
          >
            <Text style={[styles.roleBadgeText, r === activeRole && styles.roleBadgeTextActive]}>
              {r === "customer" ? profileUi.customerRole : r === "driver" ? profileUi.captainRole : r === "large_driver" ? profileUi.largeRole : profileUi.workerRole}
              {r === activeRole ? " ✓" : " ↔"}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      {isProvider ? (
        <>
        <View style={styles.walletEarningsRow}>
          <View style={[styles.walletCard, styles.compactWalletCard]}>
            {accountWalletOffline && <View style={styles.walletOfflineNotice}><Text style={styles.walletOfflineText}>{profileUi.walletOffline}</Text></View>}
            <Text style={styles.walletTitle}>{profileUi.wallet}</Text>
            <Text style={styles.compactWalletBalance}>{accountWallet ? accountWallet.balance_iqd.toLocaleString("en") : accountWalletOffline ? "—" : profileUi.loading} د.ع</Text>
            {accountWallet && accountWallet.balance_iqd <= -5000 && (
              <Text style={{ color: "#B91C1C", backgroundColor: "#FEF2F2", borderRadius: 10, padding: 8, fontSize: 10, fontWeight: "800", textAlign: "right", marginBottom: 8 }}>
                وصلت إلى حد المديونية (-5,000 د.ع). استقبال الطلبات متوقف حتى تشحن محفظتك.
              </Text>
            )}
            <TouchableOpacity style={styles.compactDetailsButton} onPress={chooseWalletTopup} disabled={walletTopupLoading}>
              <Text style={styles.walletDetailsButtonText}>{walletTopupLoading ? profileUi.preparing : profileUi.topup}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.compactDetailsButton} onPress={() => setShowRecentTransactions((v) => !v)}>
              <Text style={styles.walletDetailsButtonText}>{showRecentTransactions ? profileUi.hideTransactions : profileUi.transactions}</Text>
            </TouchableOpacity>
            {showRecentTransactions && (
              <View style={styles.walletDetails}>
                {accountWalletTransactions.length === 0 ? <Text style={styles.emptyTransactions}>{profileUi.noTransactions}</Text> : accountWalletTransactions.map((txn) => (
                  <View key={txn.id} style={styles.txnCard}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.txnType}>{txn.type === "zaincash_topup" || txn.type === "topup" ? profileUi.topupCredit : txn.type === "payment" ? profileUi.payment : txn.type === "deduction" ? profileUi.deduction : txn.type === "refund" ? profileUi.refund : txn.type}</Text>
                      <Text style={styles.txnDate}>{new Date(txn.created_at).toLocaleString("ar-IQ")}</Text>
                    </View>
                    <Text style={[styles.txnAmount, { color: Number(txn.amount_iqd) >= 0 ? "#16a34a" : "#dc2626" }]}>{Number(txn.amount_iqd) >= 0 ? "+" : "-"}{Math.abs(Number(txn.amount_iqd) || 0).toLocaleString("en")} د.ع</Text>
                  </View>
                ))}
              </View>
            )}
          </View>
          <View style={[styles.walletCard, styles.compactEarningsCard]}>
            {providerWalletOffline && <View style={styles.walletOfflineNotice}><Text style={styles.walletOfflineText}>{profileUi.providerOffline}</Text></View>}
            <Text style={styles.walletTitle}>{profileUi.earnings}</Text>
            <Text style={styles.compactWalletBalance}>{providerEarnings.last24h.toLocaleString("en")} د.ع</Text>
            <TouchableOpacity style={styles.compactDetailsButton} onPress={() => setShowProviderEarningsDetails((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: showProviderEarningsDetails }}>
              <Text style={styles.walletDetailsButtonText}>{showProviderEarningsDetails ? profileUi.hide : profileUi.earningsDetails}</Text>
              <Text style={styles.walletDetailsArrow}>{showProviderEarningsDetails ? "⌄" : "←"}</Text>
            </TouchableOpacity>
            {showProviderEarningsDetails && (
              <View style={styles.earningsDetails}>
                <View style={styles.earningsPeriod}><Text style={styles.earningsPeriodLabel}>{profileUi.week}</Text><Text style={styles.earningsPeriodValue}>{providerEarnings.week.toLocaleString("en")} د.ع</Text></View>
                <View style={styles.earningsPeriod}><Text style={styles.earningsPeriodLabel}>{profileUi.month}</Text><Text style={styles.earningsPeriodValue}>{providerEarnings.month.toLocaleString("en")} د.ع</Text></View>
                <View style={styles.earningsPeriod}><Text style={styles.earningsPeriodLabel}>{profileUi.year}</Text><Text style={styles.earningsPeriodValue}>{providerEarnings.year.toLocaleString("en")} د.ع</Text></View>
              </View>
            )}
          </View>
        </View>
        <View style={[styles.walletCard, { marginTop: 12, borderColor: palette.gold, borderWidth: 1.5 }]}>
          <Text style={styles.walletTitle}>{profileUi.due}</Text>
          <Text style={styles.compactWalletBalance}>
            {providerPayablesLoading && !providerPayables ? "جارٍ التحميل..." : Number(providerPayables?.outstanding_iqd ?? 0).toLocaleString("en")} د.ع
          </Text>
          <Text style={{ color: palette.muted, fontSize: 11, textAlign: "right", marginTop: 4 }}>
            هذا المبلغ مستحق لك من الشركة بعد إكمال الطلبات، ولا يدخل ضمن رصيد الكوبونات.
          </Text>
          {Number(providerPayables?.coupon_subsidy_iqd ?? 0) > 0 && (
            <Text style={{ color: palette.success, fontSize: 11, fontWeight: "800", textAlign: "right", marginTop: 6 }}>
              يتضمن دعم كوبونات مستحق: {Number(providerPayables?.coupon_subsidy_iqd ?? 0).toLocaleString("en")} د.ع
            </Text>
          )}
          <Text style={{ color: palette.muted, fontSize: 10, textAlign: "right", marginTop: 5 }}>
            إجمالي المستحق: {Number(providerPayables?.payable_iqd ?? 0).toLocaleString("en")} د.ع · المصروف: {Number(providerPayables?.settled_iqd ?? 0).toLocaleString("en")} د.ع
          </Text>
        </View>
        </>
      ) : (
        <View style={[styles.walletCard, styles.customerWalletCard]}>
          {accountWalletOffline && <View style={styles.walletOfflineNotice}><Text style={styles.walletOfflineText}>تعذر تحديث الرصيد من الخادم حالياً.</Text></View>}
          <Text style={styles.walletTitle}>💳 محفظتي</Text>
          <Text style={styles.compactWalletBalance}>{(accountWallet?.balance_iqd || 0).toLocaleString("en")} د.ع</Text>
          <TouchableOpacity style={styles.compactDetailsButton} onPress={chooseWalletTopup} disabled={walletTopupLoading}>
            <Text style={styles.walletDetailsButtonText}>{walletTopupLoading ? "جارٍ التجهيز..." : "شحن المحفظة عبر زين كاش"}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.compactDetailsButton} onPress={() => setShowRecentTransactions((v) => !v)}>
            <Text style={styles.walletDetailsButtonText}>{showRecentTransactions ? "إخفاء سجل الحركات" : "سجل حركات المحفظة"}</Text>
          </TouchableOpacity>
          {showRecentTransactions && (
            <View style={styles.walletDetails}>
              {accountWalletTransactions.length === 0 ? <Text style={styles.emptyTransactions}>لا توجد حركات مالية حالياً</Text> : accountWalletTransactions.map((txn) => (
                <View key={txn.id} style={styles.txnCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.txnType}>{txn.type === "zaincash_topup" || txn.type === "topup" ? "شحن رصيد" : txn.type === "payment" ? "دفع من المحفظة" : txn.type === "deduction" ? "استقطاع" : txn.type === "refund" ? "استرجاع مبلغ" : txn.type}</Text>
                    <Text style={styles.txnDate}>{new Date(txn.created_at).toLocaleString("ar-IQ")}</Text>
                  </View>
                  <Text style={[styles.txnAmount, { color: Number(txn.amount_iqd) >= 0 ? "#16a34a" : "#dc2626" }]}>{Number(txn.amount_iqd) >= 0 ? "+" : "-"}{Math.abs(Number(txn.amount_iqd) || 0).toLocaleString("en")} د.ع</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      )}

      {activeRole === "customer" && <TouchableOpacity style={styles.menuItem} onPress={() => router.push("/coupons")}><Text style={styles.menuItemText}>{profileUi.coupons}</Text><Text style={styles.menuArrow}>←</Text></TouchableOpacity>}
      <TouchableOpacity style={styles.menuItem} onPress={() => router.push("/support")}><Text style={styles.menuItemText}>{profileUi.support}</Text><Text style={styles.menuArrow}>←</Text></TouchableOpacity>
      <TouchableOpacity style={styles.menuItem} onPress={() => router.push("/privacy")}><Text style={styles.menuItemText}>{profileUi.privacy}</Text><Text style={styles.menuArrow}>←</Text></TouchableOpacity>
      <TouchableOpacity style={styles.menuItem} onPress={() => router.push("/terms")}><Text style={styles.menuItemText}>{profileUi.terms}</Text><Text style={styles.menuArrow}>←</Text></TouchableOpacity>
      <TouchableOpacity style={styles.menuItem} onPress={() => router.push("/account-settings")}>
        <Text style={styles.menuItemText}>{profileUi.settings}</Text>
        <Text style={styles.menuArrow}>←</Text>
      </TouchableOpacity>
      {(roles.some((role) => ["super_admin", "admin", "support", "finance", "moderator"].includes(role)) || hasStaffRank) && (
        <TouchableOpacity style={styles.menuItem} onPress={() => router.push("/admin/staff" as any)}>
          <Text style={styles.menuItemText}>{profileUi.adminCenter}</Text>
          <Text style={styles.menuArrow}>←</Text>
        </TouchableOpacity>
      )}
      {isGeneralManager && (
        <TouchableOpacity style={styles.menuItem} onPress={() => router.push("/support-chat" as any)}>
          <Text style={styles.menuItemText}>{profileUi.complaints}</Text>
          <Text style={styles.menuArrow}>←</Text>
        </TouchableOpacity>
      )}
      <MyPartnerOrders customerId={user?.id ?? null} />
    </ScrollView>
    <Modal visible={showWalletTopup} transparent animationType="fade" onRequestClose={() => setShowWalletTopup(false)}>
      <View style={{ flex: 1, backgroundColor: "rgba(3,12,24,0.68)", justifyContent: "center", padding: 22 }}>
        <View style={{ backgroundColor: palette.surface, borderRadius: 24, padding: 20, borderWidth: 1, borderColor: palette.line }}>
          <Text style={{ color: palette.ink, fontSize: 19, fontWeight: "900", textAlign: "right" }}>{profileUi.topupTitle}</Text>
          <Text style={{ color: palette.muted, fontSize: 12, textAlign: "right", marginTop: 6 }}>{profileUi.amountHint}</Text>
          <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8, marginTop: 16 }}>
            {[5000, 10000, 15000, 25000].map((amount) => (
              <TouchableOpacity key={amount} onPress={() => setWalletTopupAmount(String(amount))} style={{ borderRadius: 12, borderWidth: 1, borderColor: walletTopupAmount === String(amount) ? palette.gold : palette.line, backgroundColor: walletTopupAmount === String(amount) ? palette.goldSoft : palette.pageCanvas, paddingVertical: 10, paddingHorizontal: 12 }}>
                <Text style={{ color: palette.ink, fontSize: 12, fontWeight: "900" }}>{amount.toLocaleString("en")} د.ع</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={{ color: palette.ink, fontSize: 12, fontWeight: "800", textAlign: "right", marginTop: 18, marginBottom: 7 }}>{profileUi.amount}</Text>
          <TextInput value={walletTopupAmount} onChangeText={setWalletTopupAmount} keyboardType="number-pad" placeholder={profileUi.amountPlaceholder} placeholderTextColor={palette.muted} textAlign="right" style={{ borderWidth: 1, borderColor: palette.line, borderRadius: 13, paddingHorizontal: 14, paddingVertical: 13, color: palette.ink, fontSize: 18, fontWeight: "800" }} />
          <Text style={{ color: palette.muted, fontSize: 10, textAlign: "right", marginTop: 7 }}>{profileUi.minMax}</Text>
          <View style={{ flexDirection: "row-reverse", gap: 10, marginTop: 18 }}>
            <TouchableOpacity onPress={submitWalletTopup} style={{ flex: 1, backgroundColor: palette.brand, borderRadius: 13, padding: 13, alignItems: "center" }}><Text style={{ color: palette.white, fontWeight: "900" }}>{profileUi.pay}</Text></TouchableOpacity>
            <TouchableOpacity onPress={() => setShowWalletTopup(false)} style={{ paddingHorizontal: 18, borderRadius: 13, backgroundColor: palette.pageCanvas, justifyContent: "center" }}><Text style={{ color: palette.ink, fontWeight: "800" }}>{profileUi.cancel}</Text></TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
    {showLogout ? <View pointerEvents="box-none" style={styles.logoutFooter}>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="تسجيل الخروج"
        activeOpacity={0.72}
        disabled={signingOut}
        style={[styles.logoutButton, signingOut && { opacity: 0.65 }]}
        onPress={handleSignOut}
      >
        <Text style={styles.logoutButtonText}>{signingOut ? profileUi.logoutProgress : profileUi.logout}</Text>
        <Text style={styles.logoutButtonIcon}>{signingOut ? "…" : "↪"}</Text>
      </TouchableOpacity>
    </View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.pageCanvas },
  container: { flex: 1, backgroundColor: palette.pageCanvas, paddingHorizontal: space.xl, paddingTop: 54 },
  logoutFooter: { position: "absolute", left: 20, right: 20, bottom: 102, zIndex: 40, elevation: 8 },
  logoutButton: { minHeight: 54, borderRadius: radius.xl, borderWidth: 1, borderColor: "#dc262655", backgroundColor: palette.surface, paddingHorizontal: 18, flexDirection: "row", alignItems: "center", justifyContent: "space-between", shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: 3 } },
  logoutButtonText: { color: "#dc2626", fontSize: 14, fontWeight: "900" },
  logoutButtonIcon: { color: "#dc2626", fontSize: 22, fontWeight: "900" },
  header: { alignItems: "center", marginBottom: 20, backgroundColor: palette.surface, borderRadius: radius.xl, padding: space.xl, borderWidth: 1, borderColor: palette.line },
  avatar: { width: 84, height: 84, borderRadius: 28, backgroundColor: palette.brand, borderWidth: 1, borderColor: palette.gold, alignItems: "center", justifyContent: "center", marginBottom: 12, overflow: "hidden" },
  avatarText: { fontSize: 32, fontWeight: "900", color: palette.white },
  avatarImage: { width: "100%", height: "100%", borderRadius: 27 },
  avatarButton: { backgroundColor: palette.brandSoft, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 10, marginBottom: 12, minWidth: 190, alignItems: "center" },
  avatarButtonText: { color: palette.brand, fontSize: 12, fontWeight: "900" },
  name: { fontSize: 22, fontWeight: "900", color: palette.ink },
  nameRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", flexWrap: "wrap", gap: 8 },
  adminVerifiedBadge: { backgroundColor: palette.goldSoft, borderColor: palette.gold, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 5 },
  adminVerifiedBadgeText: { color: palette.brandDeep, fontSize: 10, fontWeight: "900" },
  phone: { fontSize: 13, color: palette.muted, marginTop: 5 },
  rolesRow: { flexDirection: "row", gap: 8, justifyContent: "center", flexWrap: "wrap", marginBottom: 20 },
  roleBadge: { backgroundColor: palette.brandSoft, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 7 },
  roleBadgeText: { fontSize: 11, fontWeight: "900", color: palette.brand },
  roleBadgeActive: { backgroundColor: palette.brand, borderWidth: 1, borderColor: palette.gold },
  roleBadgeTextActive: { color: palette.white },
  walletOfflineNotice: { padding: 9, borderRadius: 10, backgroundColor: palette.goldSoft, marginBottom: 10 },
  walletOfflineText: { color: palette.ink, fontSize: 10, fontWeight: "700", textAlign: "right" },
  walletEarningsRow: { flexDirection: "row-reverse", gap: 10, marginBottom: 18, alignItems: "flex-start" },
  walletCard: { backgroundColor: palette.brand, borderRadius: radius.xl, padding: 22, marginBottom: 22, borderWidth: 1, borderColor: palette.gold },
  compactWalletCard: { flex: 1, minWidth: 0, padding: 13, marginBottom: 0 },
  compactEarningsCard: { flex: 1, minWidth: 0, padding: 13, marginBottom: 0, backgroundColor: "#176B57" },
  customerWalletCard: { padding: 16, marginBottom: 18 },
  walletTitle: { fontSize: 11, color: "rgba(255,255,255,0.78)", fontWeight: "800" },
  walletBalance: { fontSize: 32, fontWeight: "900", color: palette.white, marginTop: 6 },
  compactWalletBalance: { fontSize: 20, lineHeight: 27, fontWeight: "900", color: palette.white, marginTop: 6, textAlign: "right" },
  compactDetailsButton: { marginTop: 10, paddingVertical: 9, paddingHorizontal: 8, borderRadius: radius.md, backgroundColor: "rgba(255,255,255,0.14)", flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  earningsDetails: { marginTop: 10, gap: 8 },
  earningsPeriod: { backgroundColor: "rgba(255,255,255,0.12)", borderRadius: 10, padding: 8 },
  earningsPeriodLabel: { color: "rgba(255,255,255,0.75)", fontSize: 10, fontWeight: "700", textAlign: "right" },
  earningsPeriodValue: { color: palette.white, fontSize: 13, fontWeight: "900", textAlign: "right", marginTop: 3 },
  walletPendingNotice: { color: "rgba(255,255,255,0.75)", fontSize: 10, lineHeight: 16, textAlign: "right", marginTop: 8 },
  walletStats: { flexDirection: "row", gap: 16, marginTop: 18, paddingTop: 14, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.18)" },
  walletDetailsButton: { marginTop: 18, paddingVertical: 12, paddingHorizontal: 14, borderRadius: radius.md, backgroundColor: "rgba(255,255,255,0.14)", flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  walletDetailsButtonText: { color: palette.white, fontSize: 13, fontWeight: "900" },
  walletDetailsArrow: { color: palette.white, fontSize: 18, fontWeight: "900" },
  walletDetails: { marginTop: 10 },
  recentTransactionsButton: { marginTop: 16, paddingVertical: 12, paddingHorizontal: 14, borderRadius: radius.md, backgroundColor: "rgba(255,255,255,0.14)", flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  recentTransactionsText: { color: palette.white, fontSize: 12, fontWeight: "900" },
  recentTransactionsList: { marginTop: 10, gap: 8 },
  emptyTransactions: { color: "rgba(255,255,255,0.8)", fontSize: 12, textAlign: "center", paddingVertical: 14 },
  walletStatLabel: { fontSize: 11, color: "rgba(255,255,255,0.72)" },
  walletStatValue: { fontSize: 15, fontWeight: "900", color: palette.white, marginTop: 4 },
  sectionTitle: { fontSize: 17, fontWeight: "900", color: palette.ink, marginBottom: 12 },
  txnCard: { flexDirection: "row", alignItems: "center", backgroundColor: palette.surface, borderRadius: radius.md, padding: 15, marginBottom: 9, borderWidth: 1, borderColor: palette.line },
  txnType: { fontSize: 13, fontWeight: "900", color: palette.ink },
  txnDate: { fontSize: 11, color: palette.muted, marginTop: 4 },
  txnAmount: { fontSize: 14, fontWeight: "900" },
  menuItem: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, borderRadius: radius.md, padding: 17, marginBottom: 9 },
  menuItemText: { fontSize: 14, fontWeight: "800", color: palette.ink },
  menuArrow: { fontSize: 20, color: palette.gold },
});
