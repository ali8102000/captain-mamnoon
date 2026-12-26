import { useEffect, useRef, useState } from "react";
import { router } from "expo-router";
import {
  View, Text, StyleSheet, ScrollView, Alert, Pressable, Image,
  KeyboardAvoidingView, Platform, Modal,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { supabase } from "@/lib/supabase";
import { normalizePhone, isValidPhone, toEnglishDigits } from "@/lib/phone";
import { useAuth } from "@/lib/auth-context";
import { Button, RealInput } from "@/components/ui";
import { palette, space } from "@/styles/theme";
import { useCompanyBranding } from "@/lib/company-branding";
import { APP_VARIANT } from "@/lib/app-variant";
import { useLanguage } from "@/lib/language-preference";
import brandImage from "../assets/brand/mamnoon-brand.jpg";
import { BRAND_ROLE_LABEL } from "@/lib/brand-identity";

type AuthStep = "phone" | "otp";

export default function AuthScreen() {
  const insets = useSafeAreaInsets();
  const { language } = useLanguage();
  const ui = language === "en" ? { login: "Sign in with phone number", verify: "Verify phone number", enterPhone: "Enter your number and we will send a verification code by SMS.", enterCode: "Enter the verification code sent to your phone.", phone: "Phone number", hint: "Your number will automatically be converted to the international +964 format.", change: "Change phone number", sending: "Continuing...", send: "Send verification code", confirm: "Verify code and sign in", resend: "Resend code", admin: "Admin sign in", adminHint: "This area is restricted to authorized administrators.", email: "Email address", password: "Password", adminButton: "Open admin panel", cancel: "Cancel" } : language === "ku" ? { login: "چوونەژوورەوە بە ژمارەی تەلەفۆن", verify: "پشتڕاستکردنەوەی ژمارەی تەلەفۆن", enterPhone: "ژمارەکەت بنووسە، کۆدی پشتڕاستکردنەوە بە نامەی SMS بۆت دەنێرین.", enterCode: "کۆدی پشتڕاستکردنەوەی نێردراو بۆ تەلەفۆنەکەت بنووسە.", phone: "ژمارەی تەلەفۆن", hint: "ژمارەکەت بە شێوەی نێودەوڵەتی +964 دەگۆڕدرێت.", change: "گۆڕینی ژمارەی تەلەفۆن", sending: "چاوەڕوان بە...", send: "ناردنی کۆدی پشتڕاستکردنەوە", confirm: "پشتڕاستکردنەوە و چوونەژوورەوە", resend: "دووبارە ناردنەوەی کۆد", admin: "چوونەژوورەوەی بەڕێوەبەر", adminHint: "ئەم بەشە تەنها بۆ بەڕێوەبەرانی ڕێگەپێدراوە.", email: "ئیمەیڵ", password: "وشەی نهێنی", adminButton: "کردنەوەی پەڕەی بەڕێوەبەر", cancel: "هەڵوەشاندنەوە" } : { login: "تسجيل الدخول برقم الهاتف", verify: "تأكيد رقم الهاتف", enterPhone: "أدخل رقمك وسنرسل لك رمز تحقق برسالة نصية.", enterCode: "أدخل رمز التحقق الذي وصل برسالة نصية إلى رقمك.", phone: "رقم الهاتف", hint: "سيُحوّل الرقم تلقائياً إلى الصيغة الدولية ‎+964 عند الإرسال", change: "تغيير رقم الهاتف", sending: "جارٍ المتابعة...", send: "إرسال رمز التحقق", confirm: "تأكيد الرمز والدخول", resend: "إعادة إرسال الرمز", admin: "دخول الإدارة", adminHint: "هذه الواجهة مخصصة لحسابات الإدارة المصرّح بها فقط.", email: "البريد الإلكتروني", password: "كلمة المرور", adminButton: "دخول لوحة الإدارة", cancel: "إلغاء" };
  const [step, setStep] = useState<AuthStep>("phone");
  const [phoneInput, setPhoneInput] = useState("");
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [adminVisible, setAdminVisible] = useState(false);
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [adminBusy, setAdminBusy] = useState(false);
  const tapCount = useRef(0);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { refresh } = useAuth();
  const { companyName, logoUrl, welcomeMessage } = useCompanyBranding();

  useEffect(() => () => {
    if (tapTimer.current) clearTimeout(tapTimer.current);
  }, []);

  function handleLogoTap() {
    if (APP_VARIANT !== "customer") return;
    tapCount.current += 1;
    if (tapTimer.current) clearTimeout(tapTimer.current);
    if (tapCount.current >= 15) {
      tapCount.current = 0;
      tapTimer.current = null;
      setAdminVisible(true);
      return;
    }
    tapTimer.current = setTimeout(() => {
      tapCount.current = 0;
      tapTimer.current = null;
    }, 5000);
  }

  async function sendOtp() {
    if (busy) return;
    const normalized = normalizePhone(phoneInput);
    if (!isValidPhone(normalized)) {
      Alert.alert("رقم الهاتف غير صحيح", "أدخل رقم هاتف يبدأ بـ 07 ويتكوّن من 11 رقماً.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        phone: normalized,
        options: { shouldCreateUser: true, data: { phone: normalized } },
      });
      if (error) throw error;
      setPhoneInput(normalized);
      setStep("otp");
      Alert.alert("تم إرسال الرمز", "أرسلنا رمز التحقق إلى رقم هاتفك.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "تعذّر إرسال رمز التحقق.";
      Alert.alert("تعذّر إرسال الرمز", /sms|phone provider|not configured/i.test(message)
        ? "خدمة الرسائل النصية غير مهيأة في إعدادات Supabase. حاول لاحقاً أو تواصل مع الدعم."
        : message);
    } finally {
      setBusy(false);
    }
  }

  async function verifyOtp() {
    if (busy) return;
    const normalized = normalizePhone(phoneInput);
    const code = toEnglishDigits(otp).replace(/\D/g, "");
    if (!isValidPhone(normalized)) {
      setStep("phone");
      Alert.alert("رقم الهاتف غير صحيح", "أعد إدخال رقم هاتف صحيح.");
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      Alert.alert("رمز غير مكتمل", "أدخل رمز التحقق المكوّن من 6 أرقام.");
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        phone: normalized,
        token: code,
        type: "sms",
      });
      if (error) throw error;
      const userId = data.user?.id ?? data.session?.user.id;
      if (!userId) throw new Error("تم التحقق لكن تعذّر تحميل الحساب. حاول تسجيل الدخول مرة أخرى.");

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("id,full_name")
        .eq("id", userId)
        .maybeSingle();
      if (profileError) throw profileError;

      await refresh();
      if (!profile || !String(profile.full_name ?? "").trim()) {
        router.replace("/complete-profile");
      } else {
        router.replace("/");
      }
    } catch (error) {
      Alert.alert("فشل التحقق", error instanceof Error ? error.message : "رمز التحقق غير صحيح أو منتهي الصلاحية.");
    } finally {
      setBusy(false);
    }
  }

  async function signInAdmin() {
    if (adminBusy) return;
    const email = adminEmail.trim().toLowerCase();
    if (!email || !adminPassword) {
      Alert.alert("بيانات ناقصة", "أدخل بريد الإدارة وكلمة المرور.");
      return;
    }
    setAdminBusy(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password: adminPassword });
      if (error) throw error;
      const userId = data.user?.id;
      if (!userId) throw new Error("تعذّر تحديد حساب الإدارة.");

      const { data: adminRole, error: roleError } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", userId)
        .in("role", ["admin", "super_admin"])
        .maybeSingle();

      if (roleError || !adminRole) {
        await supabase.auth.signOut();
        throw new Error("هذا الحساب لا يملك صلاحية الإدارة. تم تسجيل الخروج.");
      }

      await refresh();
      setAdminVisible(false);
      setAdminPassword("");
      router.replace("/admin");
    } catch (error) {
      Alert.alert("تعذّر دخول الإدارة", error instanceof Error ? error.message : "بيانات الدخول غير صحيحة.");
    } finally {
      setAdminBusy(false);
    }
  }

  const brandMark = <Image source={brandImage} style={styles.companyLogo} resizeMode="cover" />;

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 24) + 48 }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.brandTop}>
            <Pressable onPress={handleLogoTap} accessibilityRole="image" accessibilityLabel="شعار ممنون">
              {brandMark}
            </Pressable>
            <Text style={styles.brandName} numberOfLines={1}>{companyName}</Text>
            <View style={styles.roleBadge}><Text style={styles.roleBadgeText}>{BRAND_ROLE_LABEL}</Text></View>
            <Text style={styles.brandCaption} numberOfLines={1}>{welcomeMessage}</Text>
          </View>

          <View style={styles.form}>
            <Text style={styles.heading}>{step === "phone" ? ui.login : ui.verify}</Text>
            <Text style={styles.description}>{step === "phone"
              ? ui.enterPhone
              : ui.enterCode}</Text>

            {step === "phone" ? (
              <View style={styles.field}>
                <Text style={styles.fieldLabel}>{ui.phone}</Text>
                <View style={styles.inputWrap}>
                  <RealInput
                    value={phoneInput}
                    onChangeText={(value) => setPhoneInput(toEnglishDigits(value))}
                    placeholder="07XXXXXXXXX"
                    keyboardType="phone-pad"
                    textContentType="telephoneNumber"
                    autoComplete="tel"
                    maxLength={18}
                    style={styles.input}
                  />
                </View>
                <Text style={styles.hint}>{ui.hint}</Text>
              </View>
            ) : (
              <>
                <View style={styles.field}>
                  <Text style={styles.fieldLabel}>رقم الهاتف</Text>
                  <Text style={styles.phoneValue}>{normalizePhone(phoneInput)}</Text>
                </View>
                <View style={styles.field}>
                  <Text style={styles.fieldLabel}>رمز التحقق</Text>
                  <RealInput
                    value={otp}
                    onChangeText={(value) => setOtp(toEnglishDigits(value).replace(/\D/g, "").slice(0, 6))}
                    placeholder="------"
                    keyboardType="number-pad"
                    textContentType="oneTimeCode"
                    autoComplete="sms-otp"
                    maxLength={6}
                    style={styles.otpInput}
                  />
                </View>
                <Pressable onPress={() => { setStep("phone"); setOtp(""); }} style={styles.textAction}>
                  <Text style={styles.textActionLabel}>{ui.change}</Text>
                </Pressable>
              </>
            )}

            <Button
              title={busy ? ui.sending : step === "phone" ? ui.send : ui.confirm}
              onPress={step === "phone" ? sendOtp : verifyOtp}
              loading={busy}
              style={styles.submit}
            />
            {step === "otp" ? (
              <Pressable onPress={sendOtp} disabled={busy} style={styles.resend}>
                <Text style={styles.textActionLabel}>{ui.resend}</Text>
              </Pressable>
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {APP_VARIANT === "customer" ? (
        <Modal visible={adminVisible} transparent animationType="fade" onRequestClose={() => setAdminVisible(false)}>
          <View style={styles.modalBackdrop}>
            <View style={styles.adminCard}>
              <Text style={styles.adminTitle}>{ui.admin}</Text>
              <Text style={styles.adminDescription}>{ui.adminHint}</Text>
              <RealInput value={adminEmail} onChangeText={setAdminEmail} placeholder={ui.email} keyboardType="email-address" autoCapitalize="none" autoComplete="email" style={styles.input} />
              <RealInput value={adminPassword} onChangeText={setAdminPassword} placeholder={ui.password} secureTextEntry autoCapitalize="none" style={styles.adminPassword} />
              <Button title={ui.adminButton} onPress={signInAdmin} loading={adminBusy} style={styles.submit} />
              <Pressable onPress={() => { setAdminVisible(false); setAdminPassword(""); }} style={styles.cancelAdmin}>
                <Text style={styles.textActionLabel}>{ui.cancel}</Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#0B1220" },
  flex: { flex: 1 },
  content: { flexGrow: 1, width: "100%", maxWidth: 480, alignSelf: "center", paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: space.xxl },
  brandTop: { alignItems: "center", height: 248, paddingBottom: 20 },
  companyLogo: { width: 88, height: 88, borderRadius: 24, backgroundColor: "#FFFFFF", marginBottom: 6 },
  brandMark: { width: 80, height: 80, borderRadius: 24, alignItems: "center", justifyContent: "center", shadowColor: palette.brand, shadowOpacity: 0.2, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 5 },
  brandLetter: { color: palette.white, fontSize: 34, fontWeight: "900" },
  brandName: { color: "#F8FAFC", fontSize: 36, fontWeight: "900", marginTop: 12, letterSpacing: -0.5, width: "100%", maxWidth: 320, textAlign: "center", lineHeight: 44, flexShrink: 1 },
  roleBadge: { borderWidth: 2, borderColor: "#FFFFFF", backgroundColor: "rgba(255,255,255,0.95)", borderRadius: 14, paddingHorizontal: 18, paddingVertical: 8, marginTop: 8 },
  roleBadgeText: { color: palette.brand, fontSize: 18, fontWeight: "900" },
  brandCaption: { color: "#94A3B8", fontSize: 13, fontWeight: "600", marginTop: 7, width: "100%", maxWidth: 320, textAlign: "center", lineHeight: 24, flexShrink: 1 },
  form: { flex: 1 },
  heading: { color: "#F8FAFC", fontSize: 20, fontWeight: "900", textAlign: "center", marginBottom: 8 },
  description: { color: "#CBD5E1", fontSize: 13, fontWeight: "600", lineHeight: 23, textAlign: "center", marginBottom: 24 },
  field: { marginBottom: 18 },
  fieldLabel: { color: "#E2E8F0", fontSize: 14, fontWeight: "800", marginBottom: 10 },
  inputWrap: { position: "relative", justifyContent: "center" },
  input: { minHeight: 62, borderRadius: 12, paddingHorizontal: 16, textAlign: "left", fontSize: 17, borderColor: "#475569", backgroundColor: "#1E293B", color: "#F8FAFC" },
  otpInput: { minHeight: 62, borderRadius: 12, paddingHorizontal: 16, textAlign: "center", fontSize: 22, letterSpacing: 10, fontWeight: "900", borderColor: "#475569", backgroundColor: "#1E293B", color: "#F8FAFC" },
  phoneValue: { color: "#F8FAFC", fontSize: 17, fontWeight: "800", textAlign: "center", paddingVertical: 14, backgroundColor: "#1E293B", borderRadius: 12 },
  hint: { color: "#94A3B8", fontSize: 11, fontWeight: "600", marginTop: 8, lineHeight: 18 },
  submit: { width: "100%", minHeight: 56, borderRadius: 12, marginTop: 8 },
  textAction: { alignSelf: "flex-start", paddingVertical: 8, marginTop: -8, marginBottom: 6 },
  textActionLabel: { color: palette.brand, fontSize: 13, fontWeight: "800" },
  resend: { alignSelf: "center", padding: 14 },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "center", padding: 24 },
  adminCard: { width: "100%", maxWidth: 420, alignSelf: "center", backgroundColor: "#111827", borderRadius: 18, padding: 22, borderWidth: 1, borderColor: "#334155" },
  adminTitle: { color: "#F8FAFC", fontSize: 20, fontWeight: "900", textAlign: "center", marginBottom: 8 },
  adminDescription: { color: "#94A3B8", fontSize: 12, lineHeight: 20, textAlign: "center", marginBottom: 18 },
  adminPassword: { minHeight: 62, borderRadius: 12, paddingHorizontal: 16, textAlign: "left", fontSize: 17, borderColor: "#475569", backgroundColor: "#1E293B", color: "#F8FAFC", marginTop: 12 },
  cancelAdmin: { alignSelf: "center", padding: 12 },
});
