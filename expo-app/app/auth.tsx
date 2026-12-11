import { useEffect, useRef, useState } from "react";
import { router } from "expo-router";
import {
  View, Text, StyleSheet, ScrollView, Alert, Pressable, Image,
  KeyboardAvoidingView, Platform, Modal,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { supabase } from "@/lib/supabase";
import { normalizePhone, isValidPhone, toEnglishDigits } from "@/lib/phone";
import { useAuth } from "@/lib/auth-context";
import { Button, RealInput } from "@/components/ui";
import { premiumScreenPalette as palette, space } from "@/styles/theme";
import { useCompanyBranding } from "@/lib/company-branding";
import { APP_VARIANT } from "@/lib/app-variant";
import { useLanguage } from "@/lib/language-preference";

type AuthStep = "phone" | "otp";

export default function AuthScreen() {
  const [step, setStep] = useState<AuthStep>("phone");
  const [phoneInput, setPhoneInput] = useState("");
  const [otp, setOtp] = useState("");
  const [resendSeconds, setResendSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  const [adminVisible, setAdminVisible] = useState(false);
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [adminBusy, setAdminBusy] = useState(false);
  const tapCount = useRef(0);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { refresh } = useAuth();
  const { companyName, logoUrl, welcomeMessage } = useCompanyBranding();
  const { language, setLanguage } = useLanguage();
  const copy = language === "en" ? {
    phoneTitle: "Sign in with phone number", otpTitle: "Verify phone number",
    phoneDescription: "Enter your number and we will send you a verification code by SMS.",
    otpDescription: "Enter the verification code sent to your phone.", otpLabel: "Verification code",
    phone: "Phone number", phoneHint: "Your number will be converted to international format +964 when sent.",
    changePhone: "Change phone number", working: "Please wait...", sendCode: "Send verification code",
    verifyEnter: "Verify code and sign in", resend: "Resend code", resendIn: (seconds: number) => `Resend in ${seconds}s`,
    adminTitle: "Admin sign in", adminDescription: "This area is only for authorized administrator accounts.",
    email: "Email address", password: "Password", adminButton: "Open admin dashboard", cancel: "Cancel",
  } : language === "ku" ? {
    phoneTitle: "چوونەژوورەوە بە ژمارەی تەلەفۆن", otpTitle: "پشتڕاستکردنەوەی ژمارەی تەلەفۆن",
    phoneDescription: "ژمارەکەت بنووسە، کۆدی پشتڕاستکردنەوە بە نامەی کورت بۆت دەنێرین.",
    otpDescription: "کۆدی پشتڕاستکردنەوەی گەیشتووە بە ژمارەکەت بنووسە.", otpLabel: "کۆدی پشتڕاستکردنەوە",
    phone: "ژمارەی تەلەفۆن", phoneHint: "لە کاتی ناردندا ژمارەکە بە شێوەی نێودەوڵەتی +964 دەگۆڕدرێت.",
    changePhone: "گۆڕینی ژمارەی تەلەفۆن", working: "تکایە چاوەڕێ بکە...", sendCode: "ناردنی کۆدی پشتڕاستکردنەوە",
    verifyEnter: "پشتڕاستکردنەوە و چوونەژوورەوە", resend: "دووبارە ناردنەوەی کۆد", resendIn: (seconds: number) => `${seconds} چرکە دواییدا دووبارە بنێرەوە`,
    adminTitle: "چوونەژوورەوەی بەڕێوەبەر", adminDescription: "ئەم بەشە تەنها بۆ هەژماری بەڕێوەبەری ڕێگەپێدراوە.",
    email: "ئیمەیڵ", password: "وشەی نهێنی", adminButton: "کردنەوەی داشبۆردی بەڕێوەبەر", cancel: "پاشگەزبوونەوە",
  } : {
    phoneTitle: "تسجيل الدخول برقم الهاتف", otpTitle: "تأكيد رقم الهاتف",
    phoneDescription: "أدخل رقمك وسنرسل لك رمز تحقق برسالة نصية.",
    otpDescription: "أدخل رمز التحقق الذي وصل برسالة نصية إلى رقمك.", otpLabel: "رمز التحقق",
    phone: "رقم الهاتف", phoneHint: "سيُحوّل الرقم تلقائياً إلى الصيغة الدولية +964 عند الإرسال",
    changePhone: "تغيير رقم الهاتف", working: "جارٍ المتابعة...", sendCode: "إرسال رمز التحقق",
    verifyEnter: "تأكيد الرمز والدخول", resend: "إعادة إرسال الرمز", resendIn: (seconds: number) => `إعادة الإرسال بعد ${seconds} ثانية`,
    adminTitle: "دخول الإدارة", adminDescription: "هذه الواجهة مخصصة لحسابات الإدارة المصرّح بها فقط.",
    email: "البريد الإلكتروني", password: "كلمة المرور", adminButton: "دخول لوحة الإدارة", cancel: "إلغاء",
  };

  useEffect(() => () => {
    if (tapTimer.current) clearTimeout(tapTimer.current);
  }, []);

  useEffect(() => {
    if (step !== "otp" || resendSeconds <= 0) return;
    const timer = setTimeout(() => setResendSeconds((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => clearTimeout(timer);
  }, [step, resendSeconds]);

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
      setResendSeconds(30);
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
        .eq("role", "admin")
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

  const brandMark = logoUrl
    ? <Image source={{ uri: logoUrl }} style={styles.companyLogo} resizeMode="contain" />
    : <LinearGradient colors={[palette.brand, palette.brandGlow]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.brandMark}><Text style={styles.brandLetter}>م</Text></LinearGradient>;

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.brandTop}>
            <Pressable onPress={handleLogoTap} accessibilityRole="image" accessibilityLabel="شعار ممنون">
              {brandMark}
            </Pressable>
            <Text style={styles.brandName}>{companyName}</Text>
            <Text style={styles.brandCaption}>{welcomeMessage}</Text>
            <View style={{ flexDirection: "row", justifyContent: "center", gap: 10, marginTop: 14 }}>
              {([{ key: "ar", label: "العربية" }, { key: "ku", label: "کوردی" }, { key: "en", label: "English" }] as const).map((item) => (
                <Pressable key={item.key} onPress={() => { void setLanguage(item.key); }} accessibilityRole="button" accessibilityState={{ selected: language === item.key }} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: language === item.key ? palette.brand : palette.line, backgroundColor: language === item.key ? palette.brandSoft : palette.surface }}>
                  <Text style={{ color: palette.ink, fontSize: 12, fontWeight: "800" }}>{item.label}{language === item.key ? " ✓" : ""}</Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={styles.form}>
            <Text style={styles.heading}>{step === "phone" ? copy.phoneTitle : copy.otpTitle}</Text>
            <Text style={styles.description}>{step === "phone"
              ? copy.phoneDescription
              : copy.otpDescription}</Text>

            {step === "phone" ? (
              <View style={styles.field}>
                <Text style={styles.fieldLabel}>{copy.phone}</Text>
                <View style={styles.inputWrap}>
                  <View style={styles.countryPrefix}><Text style={styles.countryFlag}>🇮🇶</Text><Text style={styles.countryCode}>+964</Text></View>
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
                <Text style={styles.hint}>{copy.phoneHint}</Text>
              </View>
            ) : (
              <>
                <View style={styles.field}>
                  <Text style={styles.fieldLabel}>{copy.phone}</Text>
                  <Text style={styles.phoneValue}>{normalizePhone(phoneInput)}</Text>
                </View>
                <View style={styles.field}>
                  <Text style={styles.fieldLabel}>{copy.otpLabel}</Text>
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
                  <Text style={styles.textActionLabel}>{copy.changePhone}</Text>
                </Pressable>
              </>
            )}

            <Button
              title={busy ? copy.working : step === "phone" ? copy.sendCode : copy.verifyEnter}
              onPress={step === "phone" ? sendOtp : verifyOtp}
              loading={busy}
              style={styles.submit}
            />
            {step === "otp" ? (
              <Pressable onPress={sendOtp} disabled={busy || resendSeconds > 0} style={styles.resend}>
                <Text style={[styles.textActionLabel, resendSeconds > 0 && { opacity: 0.55 }]}>{resendSeconds > 0 ? copy.resendIn(resendSeconds) : copy.resend}</Text>
              </Pressable>
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {APP_VARIANT === "customer" ? (
        <Modal visible={adminVisible} transparent animationType="fade" onRequestClose={() => setAdminVisible(false)}>
          <View style={styles.modalBackdrop}>
            <View style={styles.adminCard}>
              <Text style={styles.adminTitle}>{copy.adminTitle}</Text>
              <Text style={styles.adminDescription}>{copy.adminDescription}</Text>
              <RealInput value={adminEmail} onChangeText={setAdminEmail} placeholder={copy.email} keyboardType="email-address" autoCapitalize="none" autoComplete="email" style={styles.input} />
              <RealInput value={adminPassword} onChangeText={setAdminPassword} placeholder={copy.password} secureTextEntry autoCapitalize="none" style={styles.adminPassword} />
              <Button title={copy.adminButton} onPress={signInAdmin} loading={adminBusy} style={styles.submit} />
              <Pressable onPress={() => { setAdminVisible(false); setAdminPassword(""); }} style={styles.cancelAdmin}>
                <Text style={styles.textActionLabel}>{copy.cancel}</Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.pageCanvas },
  flex: { flex: 1 },
  content: { flexGrow: 1, width: "100%", maxWidth: 480, alignSelf: "center", paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: space.xxl },
  brandTop: { alignItems: "center", paddingBottom: 28 },
  companyLogo: { width: 88, height: 88, borderRadius: 24, backgroundColor: "#FFFFFF", marginBottom: 6 },
  brandMark: { width: 80, height: 80, borderRadius: 24, alignItems: "center", justifyContent: "center", shadowColor: palette.brand, shadowOpacity: 0.2, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 5 },
  brandLetter: { color: palette.white, fontSize: 34, fontWeight: "900" },
  brandName: { color: palette.ink, fontSize: 36, fontWeight: "900", marginTop: 12, letterSpacing: -0.5, width: "100%", maxWidth: 320, textAlign: "center", lineHeight: 44, flexShrink: 1 },
  brandCaption: { color: palette.muted, fontSize: 13, fontWeight: "600", marginTop: 7, width: "100%", maxWidth: 320, textAlign: "center", lineHeight: 24, flexShrink: 1 },
  form: { flex: 1 },
  heading: { color: palette.ink, fontSize: 20, fontWeight: "900", textAlign: "center", marginBottom: 8 },
  description: { color: palette.muted, fontSize: 13, fontWeight: "600", lineHeight: 23, textAlign: "center", marginBottom: 24 },
  field: { marginBottom: 18 },
  fieldLabel: { color: palette.ink, fontSize: 14, fontWeight: "800", marginBottom: 10 },
  inputWrap: { position: "relative", flexDirection: "row", alignItems: "center", gap: 8 },
  countryPrefix: { minHeight: 62, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: palette.line, backgroundColor: palette.surface, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 5 },
  countryFlag: { fontSize: 18 },
  countryCode: { color: palette.ink, fontSize: 14, fontWeight: "900" },
  input: { flex: 1, minHeight: 62, borderRadius: 12, paddingHorizontal: 16, textAlign: "left", fontSize: 17, borderColor: palette.line, backgroundColor: palette.surfaceSoft },
  otpInput: { minHeight: 62, borderRadius: 12, paddingHorizontal: 16, textAlign: "center", fontSize: 22, letterSpacing: 10, fontWeight: "900", borderColor: palette.line, backgroundColor: palette.surfaceSoft },
  phoneValue: { color: palette.ink, fontSize: 17, fontWeight: "800", textAlign: "center", paddingVertical: 14, backgroundColor: palette.surfaceSoft, borderRadius: 12 },
  hint: { color: palette.muted, fontSize: 11, fontWeight: "600", marginTop: 8, lineHeight: 18 },
  submit: { width: "100%", minHeight: 56, borderRadius: 12, marginTop: 8 },
  textAction: { alignSelf: "flex-start", paddingVertical: 8, marginTop: -8, marginBottom: 6 },
  textActionLabel: { color: palette.brand, fontSize: 13, fontWeight: "800" },
  resend: { alignSelf: "center", padding: 14 },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "center", padding: 24 },
  adminCard: { width: "100%", maxWidth: 420, alignSelf: "center", backgroundColor: palette.surface, borderRadius: 18, padding: 22, borderWidth: 1, borderColor: palette.line },
  adminTitle: { color: palette.ink, fontSize: 20, fontWeight: "900", textAlign: "center", marginBottom: 8 },
  adminDescription: { color: palette.muted, fontSize: 12, lineHeight: 20, textAlign: "center", marginBottom: 18 },
  adminPassword: { minHeight: 62, borderRadius: 12, paddingHorizontal: 16, textAlign: "left", fontSize: 17, borderColor: palette.line, backgroundColor: palette.surfaceSoft, marginTop: 12 },
  cancelAdmin: { alignSelf: "center", padding: 12 },
});
