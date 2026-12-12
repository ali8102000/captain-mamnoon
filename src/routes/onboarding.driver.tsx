import { createFileRoute, useNavigate, Navigate } from "@tanstack/react-router";
import { useEffect, useState, useRef } from "react";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/lib/toast";
import {
  Loader2,
  ArrowLeft,
  Car,
  Check,
  Crown,
  Sparkles,
  Wallet,
  Camera,
  Upload,
  ShieldCheck,
  UserCheck,
  CheckCircle2,
  FileText,
  AlertCircle,
  Truck,
  CarFront,
} from "lucide-react";
import { grantProviderRole } from "@/lib/roles.functions";
import {
  type VerificationDocument,
  fileToCompressedDataUrl,
  saveProviderVerification,
  getProviderVerification,
  saveProviderVerificationRemote,
  uploadProviderChangeDocuments,
  uploadProviderVehicleVideo,
} from "@/lib/verification";

export const Route = createFileRoute("/onboarding/driver")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "تسجيل الكابتن وتأكيد الهوية | ممنون" },
      {
        name: "description",
        content: "سجل بيانات سيارتك وأكد هويتك للانضمام إلى كباتن ممنون المعتمدين.",
      },
      { property: "og:title", content: "تسجيل الكابتن وتأكيد الهوية | ممنون" },
      {
        property: "og:description",
        content: "سجل بيانات سيارتك وأكد هويتك للانضمام إلى كباتن ممنون المعتمدين.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: OnboardingDriver,
});

type VehicleCategory = "economy" | "premium" | "luxury" | "large";

const CATEGORY_META: Record<
  VehicleCategory,
  { label: string; emoji: string; gradient: string; desc: string }
> = {
  economy: {
    label: "ممنون اقتصادي",
    emoji: "🚗",
    gradient: "from-emerald-400 to-teal-500",
    desc: "سيارات موفرة وعملية للمشاوير اليومية",
  },
  premium: {
    label: "ممنون المتميز",
    emoji: "🚙",
    gradient: "from-sky-500 to-indigo-600",
    desc: "سيارات حديثة ومكيفة برحابة عالية",
  },
  luxury: {
    label: "ممنون فاخر",
    emoji: "🏎️",
    gradient: "from-amber-400 to-orange-500",
    desc: "أحدث الموديلات والفئات الراقية",
  },
  large: {
    label: "سيارات كبيرة: كيا حمل / كيا ركاب / باص",
    emoji: "🚚",
    gradient: "from-orange-500 to-amber-600",
    desc: "لأصحاب كيا الحمل وكيا الركاب — اختر نوع مركبتك بعد تحديد هذه الفئة",
  },
};

export function OnboardingDriver({ largeDriverMode = (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("provider") === "large_driver") }: { largeDriverMode?: boolean } = {}) {
  const { session, profile, loading, refresh } = useAuth();
  const navigate = useNavigate();
  const providerRole = largeDriverMode ? "large_driver" : "driver";
  const [companyName, setCompanyName] = useState("شركة ممنون");
  useEffect(() => {
    (supabase as any).from("company_settings").select("company_name").eq("id", 1).maybeSingle()
      .then(({ data }: any) => { if (data?.company_name) setCompanyName(data.company_name); });
  }, []);

  // Car State
  const [vehicleModels, setVehicleModels] = useState<Array<{id:string;make:string;model:string;category:VehicleCategory;min_year:number}>>([]);
  useEffect(() => {
    let active = true;
    (supabase as any).from("vehicle_models").select("id,make,model,category,min_year").order("make")
      .then(({ data, error }: any) => {
        if (!active) return;
        if (error) { toast.error("تعذر تحميل دليل السيارات"); return; }
        const rows = (data ?? []) as Array<{id:string;make:string;model:string;category:VehicleCategory;min_year:number}>;
        setVehicleModels(rows);
        if (rows.length && !largeDriverMode) {
          setMake(rows[0].make);
          setModelName(rows[0].model);
        }
      });
    return () => { active = false; };
  }, [largeDriverMode]);

  const [make, setMake] = useState<string>("Toyota");
  const [modelName, setModelName] = useState<string>("Corolla");
  const [category, setCategory] = useState<VehicleCategory>(largeDriverMode ? "large" : "economy");
  const [vehicleType, setVehicleType] = useState<"kia_cargo" | "kia_passenger" | "bus" | null>(null);
  const [vehicleArtwork, setVehicleArtwork] = useState<Record<string, any>>({});
  const [year, setYear] = useState<string>(String(new Date().getFullYear() - 2));
  const [plate, setPlate] = useState("");
  const [color, setColor] = useState("أبيض");

  useEffect(() => {
    if (largeDriverMode) {
      setCategory("large");
      return;
    }
    const catalogVehicle = vehicleModels.find((item) =>
      item.make.toLowerCase() === make.trim().toLowerCase() &&
      item.model.toLowerCase() === modelName.trim().toLowerCase()
    );
    setCategory(catalogVehicle?.category === "premium" || catalogVehicle?.category === "luxury" ? catalogVehicle.category : "economy");
  }, [make, modelName, vehicleModels, largeDriverMode]);

  useEffect(() => {
    let active = true;
    (supabase as any).from("app_ui_elements_public")
      .select("element_key,published_config,title,sort_order")
      .in("element_key", ["vehicle_kia_cargo", "vehicle_kia_passenger", "vehicle_bus"])
      .then(({ data, error }: any) => {
        if (!active || error) return;
        const next: Record<string, any> = {};
        for (const item of data ?? []) next[item.element_key] = { ...(item.published_config ?? {}), title: item.title, sort_order: item.sort_order };
        setVehicleArtwork(next);
      });
    return () => { active = false; };
  }, []);

  // Official Identity Verification State
  const [legalName, setLegalName] = useState(profile?.full_name || "");
  const [facePhoto, setFacePhoto] = useState<string | null>(profile?.avatar_url || null);
  const [idCardPhoto, setIdCardPhoto] = useState<string | null>(null);
  const [idCardBackPhoto, setIdCardBackPhoto] = useState<string | null>(null);
  const [vehicleDocumentPhoto, setVehicleDocumentPhoto] = useState<string | null>(null);
  const [vehicleVideoFile, setVehicleVideoFile] = useState<File | null>(null);
  const [vehicleVideoPath, setVehicleVideoPath] = useState<string | null>(null);
  const [vehicleVideoMaxDurationSeconds, setVehicleVideoMaxDurationSeconds] = useState(10);
  useEffect(() => {
    let active = true;
    (supabase as any).from("company_settings").select("driver_video_max_duration_seconds").eq("id", 1).maybeSingle()
      .then(({ data }: any) => { if (active && Number.isInteger(data?.driver_video_max_duration_seconds)) setVehicleVideoMaxDurationSeconds(Math.min(60, Math.max(1, data.driver_video_max_duration_seconds))); });
    return () => { active = false; };
  }, []);
  const [changedDocuments, setChangedDocuments] = useState<Record<string, boolean>>({});
  const [originalVehicle, setOriginalVehicle] = useState<Record<string, unknown>>({ make: largeDriverMode ? "كيا" : "تويوتا", model: largeDriverMode ? "" : "كورولا", year: String(new Date().getFullYear() - 2), plate: "", color: "أبيض", category: largeDriverMode ? "large" : "economy", vehicleType: null });
  const [documentType, setDocumentType] = useState<"national_id" | "driver_license">("national_id");
  const [idNumber, setIdNumber] = useState("");
  const [confirmedNameMatch, setConfirmedNameMatch] = useState(true);

  const [busy, setBusy] = useState(false);
  const [activeStep, setActiveStep] = useState<"car" | "identity">("car");

  const faceInputRef = useRef<HTMLInputElement>(null);
  const idCardInputRef = useRef<HTMLInputElement>(null);
  const idCardBackInputRef = useRef<HTMLInputElement>(null);
  const vehicleDocumentInputRef = useRef<HTMLInputElement>(null);
  const vehicleDocumentCameraInputRef = useRef<HTMLInputElement>(null);
  const vehicleVideoInputRef = useRef<HTMLInputElement>(null);

  const [existingDoc, setExistingDoc] = useState<any>(null);
  const [editingMode, setEditingMode] = useState(false);
  const [vehicleChangeMode, setVehicleChangeMode] = useState(false);
  const [pendingVehicleChange, setPendingVehicleChange] = useState(false);

  // Load existing verification if stored
  useEffect(() => {
    if (session?.user?.id) {
      const existing = getProviderVerification(session.user.id, providerRole) ?? (largeDriverMode ? getProviderVerification(session.user.id, "driver") : null);
      if (existing) {
        setExistingDoc(existing);
        if (existing.legalName) setLegalName(existing.legalName);
        if (existing.facePhotoUrl) setFacePhoto(existing.facePhotoUrl);
        if (existing.idCardPhotoUrl) setIdCardPhoto(existing.idCardPhotoUrl);
        if (existing.idCardBackPhotoUrl) setIdCardBackPhoto(existing.idCardBackPhotoUrl);
        if (existing.vehicleDocumentPhotoUrl) setVehicleDocumentPhoto(existing.vehicleDocumentPhotoUrl);
        if (existing.vehicleVideoPath) setVehicleVideoPath(existing.vehicleVideoPath);
        if (existing.idNumber) setIdNumber(existing.idNumber);
        if (existing.vehicleMake) setMake(existing.vehicleMake);
        if (existing.vehicleModel) setModelName(existing.vehicleModel);
        if (existing.vehicleYear) setYear(String(existing.vehicleYear));
        if (existing.vehiclePlate) setPlate(existing.vehiclePlate);
        if (existing.vehicleColor) setColor(existing.vehicleColor);
        if (existing.vehicleCategory) setCategory(existing.vehicleCategory as VehicleCategory);
        if (existing.vehicleType === "kia_cargo" || existing.vehicleType === "kia_passenger" || existing.vehicleType === "bus") setVehicleType(existing.vehicleType);
        setOriginalVehicle({ make: existing.vehicleMake ?? "تويوتا", model: existing.vehicleModel ?? "كورولا", year: String(existing.vehicleYear ?? new Date().getFullYear() - 2), plate: existing.vehiclePlate ?? "", color: existing.vehicleColor ?? "أبيض", category: existing.vehicleCategory ?? (largeDriverMode ? "large" : "economy"), vehicleType: existing.vehicleType ?? null });
      }
    }
  }, [session?.user?.id, providerRole, largeDriverMode]);

  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) return;
    let active = true;
    (supabase as any).from("provider_change_requests").select("id")
      .eq("user_id", userId).eq("provider_type", providerRole).eq("status", "pending").maybeSingle()
      .then((result: any) => { if (active) setPendingVehicleChange(!!result.data); });
    return () => { active = false; };
  }, [session?.user?.id, providerRole]);

  // Keep the review status and admin rejection reason synchronized from Supabase.
  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) return;
    let active = true;
    const applyReview = (row: any, savedProfile?: any) => {
      if (!active || !row) return;
      const metadata = row.metadata ?? {};
      const vehicleMake = savedProfile?.vehicle_make ?? metadata.vehicleMake;
      const vehicleModel = savedProfile?.vehicle_model ?? metadata.vehicleModel;
      const vehicleYear = savedProfile?.vehicle_year ?? metadata.vehicleYear;
      const vehiclePlate = savedProfile?.vehicle_plate ?? metadata.vehiclePlate;
      const vehicleColor = savedProfile?.vehicle_color ?? metadata.vehicleColor;
      const vehicleCategory = savedProfile?.vehicle_category ?? metadata.vehicleCategory;
      const vehicleType = savedProfile?.vehicle_type ?? metadata.vehicleType;
      setOriginalVehicle({ make: vehicleMake ?? (largeDriverMode ? "كيا" : "تويوتا"), model: vehicleModel ?? (largeDriverMode ? "" : "كورولا"), year: String(vehicleYear ?? new Date().getFullYear() - 2), plate: vehiclePlate ?? "", color: vehicleColor ?? "أبيض", category: vehicleCategory ?? (largeDriverMode ? "large" : "economy"), vehicleType: vehicleType ?? null });
      if (typeof vehicleMake === "string") setMake(vehicleMake);
      if (typeof vehicleModel === "string") setModelName(vehicleModel);
      if (vehicleYear != null) setYear(String(vehicleYear));
      if (typeof vehiclePlate === "string") setPlate(vehiclePlate);
      if (typeof vehicleColor === "string") setColor(vehicleColor);
      if (vehicleCategory === "economy" || vehicleCategory === "premium" || vehicleCategory === "luxury" || vehicleCategory === "large") setCategory(vehicleCategory);
      if (vehicleType === "kia_cargo" || vehicleType === "kia_passenger" || vehicleType === "bus") setVehicleType(vehicleType);
      setExistingDoc((current: any) => ({
        ...(current ?? {
          userId,
          role: providerRole,
          legalName: row.legal_name ?? profile?.full_name ?? "",
          facePhotoUrl: "",
          idCardPhotoUrl: "",
          documentType: row.document_type ?? "national_id",
          verifiedAt: row.updated_at ?? new Date().toISOString(),
        }),
        status: row.status,
        rejectionReason: row.rejection_reason ?? undefined,
        vehicleMake: vehicleMake ?? current?.vehicleMake,
        vehicleModel: vehicleModel ?? current?.vehicleModel,
        vehicleYear: vehicleYear ?? current?.vehicleYear,
        vehiclePlate: vehiclePlate ?? current?.vehiclePlate,
        vehicleColor: vehicleColor ?? current?.vehicleColor,
        vehicleCategory: vehicleCategory ?? current?.vehicleCategory,
        vehicleType: vehicleType ?? current?.vehicleType,
      }));
    };
    (async () => {
      const [driverProfile, verification] = await Promise.all([
        (supabase as any).from("driver_profiles")
          .select("vehicle_make,vehicle_model,vehicle_year,vehicle_plate,vehicle_color,vehicle_category,vehicle_type")
          .eq("user_id", userId).maybeSingle(),
        (supabase as any).from("provider_verifications")
          .select("status,rejection_reason,legal_name,document_type,metadata,updated_at")
          .eq("user_id", userId).eq("provider_type", providerRole).maybeSingle(),
      ]);
      let result = verification;
      if (!result.data && largeDriverMode) {
        result = await (supabase as any).from("provider_verifications")
          .select("status,rejection_reason,legal_name,document_type,metadata,updated_at")
          .eq("user_id", userId).eq("provider_type", "driver").maybeSingle();
      }
      if (!result.error && result.data) applyReview(result.data, driverProfile.data);
    })();
    const channel = supabase.channel(`driver-verification-${userId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "provider_verifications", filter: `user_id=eq.${userId}` },
        (payload: any) => { if (payload.new?.provider_type === providerRole || (largeDriverMode && payload.new?.provider_type === "driver")) applyReview(payload.new); })
      .subscribe();
    return () => { active = false; void supabase.removeChannel(channel); };
  }, [session?.user?.id, profile?.full_name, providerRole, largeDriverMode]);

  if (loading) return null;
  if (!session) return <Navigate to="/auth" />;

  const finalMake = category === "large" ? "كيا" : make;
  const identityName = (largeDriverMode ? (profile?.full_name || session?.user?.user_metadata?.full_name || legalName) : legalName).trim();

  // Handle Photo Uploads
  async function handleFacePhotoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await fileToCompressedDataUrl(file, 800, 800, 0.8);
      setFacePhoto(dataUrl);
      setChangedDocuments((current) => ({ ...current, face_photo: true }));
      toast.success("تم التقاط صورة الوجه بنجاح ✓");
    } catch {
      toast.error("تعذر معالجة الصورة، يرجى المحاولة بصورة أخرى");
    }
  }

  async function handleIdCardChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await fileToCompressedDataUrl(file, 1200, 1200, 0.8);
      setIdCardPhoto(dataUrl);
      setChangedDocuments((current) => ({ ...current, id_card: true }));
      toast.success("تم إرفاق صورة الهوية بنجاح ✓");
    } catch {
      toast.error("تعذر معالجة صورة الهوية");
    }
  }

  async function handleIdCardBackChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await fileToCompressedDataUrl(file, 1200, 1200, 0.8);
      setIdCardBackPhoto(dataUrl);
      setChangedDocuments((current) => ({ ...current, id_card_back: true }));
      toast.success("تم إرفاق الجهة الخلفية للبطاقة الوطنية ✓");
    } catch {
      toast.error("تعذر معالجة صورة الجهة الخلفية");
    }
  }

  async function handleVehicleDocumentChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await fileToCompressedDataUrl(file, 1600, 1600, 0.82);
      setVehicleDocumentPhoto(dataUrl);
      setChangedDocuments((current) => ({ ...current, vehicle_document: true }));
      toast.success("تم إرفاق صورة المستند الرسمي للسيارة ✓");
    } catch {
      toast.error("تعذر معالجة صورة مستند السيارة");
    }
  }

  async function handleVehicleVideoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["video/mp4", "video/quicktime", "video/webm"].includes(file.type)) { toast.error("صيغة الفيديو غير مدعومة. استخدم MP4 أو MOV أو WEBM."); e.target.value = ""; return; }
    if (file.size > 50 * 1024 * 1024) { toast.error("حجم فيديو السيارة يجب ألا يتجاوز 50 ميغابايت."); e.target.value = ""; return; }
    const previewUrl = URL.createObjectURL(file);
    const duration = await new Promise<number>((resolve, reject) => {
      const video = document.createElement("video");
      video.preload = "metadata";
      video.onloadedmetadata = () => resolve(video.duration);
      video.onerror = () => reject(new Error("تعذر قراءة مدة الفيديو"));
      video.src = previewUrl;
    }).finally(() => URL.revokeObjectURL(previewUrl)).catch(() => null);
    if (!Number.isFinite(duration) || duration === null) { toast.error("تعذر التأكد من مدة الفيديو. جرّب فيديو آخر."); e.target.value = ""; return; }
    if (duration > vehicleVideoMaxDurationSeconds) { toast.error(`مدة الفيديو يجب ألا تتجاوز ${vehicleVideoMaxDurationSeconds} ثوانٍ.`); e.target.value = ""; return; }
    setVehicleVideoFile(file);
    setVehicleVideoPath(null);
    setChangedDocuments((current) => ({ ...current, vehicle_video: true }));
    toast.success("تم إرفاق فيديو السيارة ✓");
  }

  async function submit() {
    if (vehicleChangeMode && existingDoc?.status === "approved") {
      setBusy(true);
      try {
        const candidateVehicle = {
          make: largeDriverMode ? (String(originalVehicle.make || "كيا")) : finalMake,
          model: largeDriverMode ? (vehicleType ? (vehicleType === "kia_cargo" ? "كيا حمل" : vehicleType === "kia_passenger" ? "كيا ركاب" : "باص") : String(originalVehicle.model || "")) : modelName.trim(),
          year: year.trim(),
          plate: plate.trim(),
          color: color.trim() || null,
          category,
          vehicleType: largeDriverMode ? vehicleType : null,
        };
        const changedVehicle: Record<string, unknown> = {};
        if (candidateVehicle.make !== originalVehicle.make) changedVehicle.vehicle_make = candidateVehicle.make;
        if (candidateVehicle.model !== originalVehicle.model) changedVehicle.vehicle_model = candidateVehicle.model;
        if (candidateVehicle.year !== originalVehicle.year) {
          if (candidateVehicle.year.length !== 4 || !Number.isInteger(Number(candidateVehicle.year)) || Number(candidateVehicle.year) < 1900 || Number(candidateVehicle.year) > new Date().getFullYear() + 1) {
            toast.error("أدخل سنة الصنع بشكل صحيح");
            setActiveStep("car");
            return;
          }
          changedVehicle.vehicle_year = Number(candidateVehicle.year);
        }
        if (candidateVehicle.plate !== originalVehicle.plate) {
          if (candidateVehicle.plate.length < 2) {
            toast.error("أدخل رقم اللوحة بشكل صحيح");
            setActiveStep("car");
            return;
          }
          changedVehicle.vehicle_plate = candidateVehicle.plate;
        }
        if (candidateVehicle.color !== originalVehicle.color) changedVehicle.vehicle_color = candidateVehicle.color;
        if (!largeDriverMode && candidateVehicle.category !== originalVehicle.category) changedVehicle.vehicle_category = candidateVehicle.category;
        if (largeDriverMode && candidateVehicle.vehicleType !== originalVehicle.vehicleType) changedVehicle.vehicle_type = candidateVehicle.vehicleType;
        if (Object.keys(changedVehicle).length && !largeDriverMode && (!candidateVehicle.make || !candidateVehicle.model)) {
          toast.error("اختر ماركة وموديل المركبة");
          setActiveStep("car");
          return;
        }
        if (Object.keys(changedVehicle).length && largeDriverMode && !candidateVehicle.vehicleType) {
          toast.error("يرجى اختيار نوع المركبة");
          setActiveStep("car");
          return;
        }
        const uid = session!.user.id;
        const documents = await uploadProviderChangeDocuments(uid, providerRole, {
          ...(changedDocuments.face_photo && facePhoto ? { face_photo: facePhoto } : {}),
          ...(changedDocuments.id_card && idCardPhoto ? { id_card: idCardPhoto } : {}),
          ...(changedDocuments.id_card_back && idCardBackPhoto ? { id_card_back: idCardBackPhoto } : {}),
          ...(changedDocuments.vehicle_document && vehicleDocumentPhoto ? { vehicle_document: vehicleDocumentPhoto } : {}),
        });
        if (changedDocuments.vehicle_video && vehicleVideoFile) {
          documents.vehicle_video = await uploadProviderVehicleVideo(uid, providerRole, vehicleVideoFile);
          setVehicleVideoPath(documents.vehicle_video);
        }
        if (!Object.keys(changedVehicle).length && !Object.keys(documents).length) {
          toast.error("ماكو تغييرات جديدة لإرسالها");
          return;
        }
        // Restore a missing role only after the database confirms this provider is approved.
        const { error: roleError } = await supabase.rpc("grant_provider_role_safe", { _role: providerRole as any });
        if (roleError) throw new Error(`تعذر التحقق من اعتماد حساب السائق: ${roleError.message}`);
        const { error } = await (supabase as any).rpc("submit_provider_change_request", {
          _provider_type: providerRole,
          _requested_data: {
            ...(Object.keys(changedVehicle).length ? { vehicle_update: changedVehicle } : {}),
            ...(Object.keys(documents).length ? { documents } : {}),
          },
        });
        if (error) throw error;
        setPendingVehicleChange(true);
        setChangedDocuments({});
        setVehicleChangeMode(false);
        setEditingMode(false);
        toast.success("وصل طلب تحديث بياناتك للإدارة. بياناتك الحالية تبقى فعالة لحين الموافقة.");
      } catch (error: any) {
        toast.error(error?.message || "تعذر إرسال طلب تغيير المركبة");
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!largeDriverMode && !finalMake) {
      toast.error("اختر أو اكتب الشركة المصنعة للسيارة");
      setActiveStep("car");
      return;
    }
    if (!largeDriverMode && !modelName.trim()) {
      toast.error("أدخل موديل السيارة");
      setActiveStep("car");
      return;
    }
    if (largeDriverMode && !vehicleType) {
      toast.error("يرجى اختيار كيا حمل أو كيا ركاب أو باص");
      setActiveStep("car");
      return;
    }
    if (!plate.trim()) {
      toast.error("أدخل رقم لوحة السيارة");
      setActiveStep("car");
      return;
    }
    if (!identityName || identityName.length < 5) {
      toast.error("يرجى كتابة الاسم الثلاثي الكامل المطابق للهوية الرسمية");
      setActiveStep("identity");
      return;
    }
    if (!facePhoto) {
      toast.error("يرجى إرفاق صورة شخصية حقيقية لوجهك");
      setActiveStep("identity");
      return;
    }
    if (!idCardPhoto || (documentType === "national_id" && !idCardBackPhoto)) {
      toast.error("يرجى إرفاق صورة الهوية؛ البطاقة الوطنية يجب تصوير جهتيها الأمامية والخلفية");
      setActiveStep("identity");
      return;
    }
    if (!vehicleDocumentPhoto) {
      toast.error("يرجى إرفاق صورة المستند الرسمي للسيارة الذي يظهر بيانات المركبة ورقم اللوحة");
      setActiveStep("car");
      return;
    }
    if (!vehicleVideoFile && !vehicleVideoPath) {
      toast.error("يرجى إرفاق فيديو تظهر فيه السيارة كاملة ورقم لوحتها بوضوح");
      setActiveStep("car");
      return;
    }
    if (!largeDriverMode && !confirmedNameMatch) {
      toast.error("يرجى تأكيد تطابق الاسم المكتوب مع الهوية المرفقة");
      return;
    }

    setBusy(true);
    try {
      const uid = session!.user.id;

      // 1. Save the profile and verify the write before continuing.
      const { error: profileError } = await supabase
        .from("profiles")
        .update({
          full_name: identityName,
          avatar_url: facePhoto,
        })
        .eq("id", uid);
      if (profileError) throw new Error(`تعذر تحديث الملف الشخصي: ${profileError.message}`);

      // 2. Create the driver profile first. The database trigger forces pending
      // status for non-admin registrations, and RLS permits only the owner's row.
      const { error: driverProfileError } = await supabase.from("driver_profiles").upsert({
        user_id: uid,
        vehicle_make: finalMake,
        vehicle_model: category === "large" ? (vehicleType === "kia_cargo" ? "كيا حمل" : vehicleType === "kia_passenger" ? "كيا ركاب" : "باص") : modelName.trim(),
        vehicle_year: Number(year) || null,
        vehicle_category: category as any,
        vehicle_type: category === "large" ? vehicleType : null,
        vehicle_plate: plate.trim(),
        vehicle_color: color.trim() || null,
        available: false,
        status: "pending",
      }, { onConflict: "user_id" });
      if (driverProfileError) {
        throw new Error(`تعذر إنشاء ملف السائق: ${driverProfileError.message}`);
      }

      // 3. Persist identity documents only after the driver profile exists.
      const uploadedVehicleVideoPath = vehicleVideoFile
        ? await uploadProviderVehicleVideo(uid, providerRole, vehicleVideoFile)
        : vehicleVideoPath ?? undefined;
      const verificationDoc: VerificationDocument = {
        userId: uid,
        role: providerRole,
        legalName: identityName,
        phone: profile?.phone || session!.user.phone || undefined,
        email: profile?.email || session!.user.email,
        facePhotoUrl: facePhoto,
        idCardPhotoUrl: idCardPhoto,
        ...(idCardBackPhoto ? { idCardBackPhotoUrl: idCardBackPhoto } : {}),
        vehicleDocumentPhotoUrl: vehicleDocumentPhoto,
        vehicleVideoPath: uploadedVehicleVideoPath,
        idNumber: idNumber.trim() || undefined,
        documentType,
        verifiedAt: new Date().toISOString(),
        status: "pending",
        vehicleMake: finalMake,
        vehicleModel: category === "large" ? (vehicleType === "kia_cargo" ? "كيا حمل" : vehicleType === "kia_passenger" ? "كيا ركاب" : "باص") : modelName.trim(),
        vehicleYear: Number(year) || undefined,
        vehiclePlate: plate.trim(),
        vehicleColor: color.trim() || undefined,
        vehicleCategory: category,
        vehicleType: category === "large" ? vehicleType ?? undefined : undefined,
      };
      await saveProviderVerificationRemote(verificationDoc);
      saveProviderVerification(verificationDoc);

      setExistingDoc(getProviderVerification(uid, providerRole));
      setEditingMode(false);
      await refresh();

      toast.success("تم إرسال طلبك بنجاح إلى إدارة " + companyName + " للمراجعة والتدقيق 📋");
    } catch (e: any) {
      toast.error(e.message || "حدث خطأ أثناء حفظ البيانات");
    } finally {
      setBusy(false);
    }
  }

  const catMeta = CATEGORY_META[category];

  // If already submitted and not in editing mode, show Status Card
  if (existingDoc && !editingMode) {
    const isPending = existingDoc.status === "pending";
    const isApproved = existingDoc.status === "approved";
    const isRejected = existingDoc.status === "rejected";

    return (
      <div className="min-h-screen px-5 pt-12 pb-24 max-w-lg mx-auto">
        <div
          className={`glass rounded-3xl p-6 text-center space-y-4 border-2 ${
            isApproved
              ? "border-emerald-500/30"
              : isRejected
                ? "border-red-500/30"
                : "border-amber-500/30"
          }`}
        >
          <div
            className={`h-16 w-16 mx-auto rounded-3xl grid place-items-center text-3xl shadow-lg ${
              isApproved
                ? "bg-emerald-100 text-emerald-600"
                : isRejected
                  ? "bg-red-100 text-red-600"
                  : "bg-amber-100 text-amber-600"
            }`}
          >
            {isApproved ? "✅" : isRejected ? "❌" : "⏳"}
          </div>

          <div>
            <h2 className="text-xl font-black text-foreground">
              {isApproved
                ? (largeDriverMode ? "تم اعتماد حسابك كسائق سيارات كبيرة! 🚚" : "تم قبول واعتماد حسابك ككابتن! 🚗")
                : isRejected
                  ? "تم رفض طلب التسجيل"
                  : "طلبك قيد المراجعة والتدقيق"}
            </h2>
            <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
              {isApproved
                ? (largeDriverMode ? "تم تفعيل حسابك كسائق سيارات كبيرة بعد تدقيق المستمسكات والمركبة." : "تم تفعيل حسابك كسائق تكسي بعد تدقيق مستمسكاتك وسيارتك. نرحب بك ضمن أسرة شركة ممنون الموثّقة ونتمنى لك التوفيق والنجاح.")
                : isRejected
                  ? existingDoc.rejectionReason ||
                    "تمت مراجعة طلبك ولم نتمكن من قبوله حالياً. سبب الرفض موضح أدناه، يرجى معالجة الملاحظة والمحاولة مرة أخرى. شركة ممنون الموثّقة."
                  : "تم استلام بيانات سيارتك وهويتك بنجاح، ووصلت إلى إدارة " + companyName + " للمراجعة والتحقق من صحتها."}
            </p>
          </div>

          <div className="bg-slate-50/80 rounded-2xl p-4 text-xs space-y-2 text-right font-medium">
            <div className="flex justify-between">
              <span className="text-muted-foreground">الاسم المعتمد:</span>
              <span className="font-bold">{existingDoc.legalName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">السيارة:</span>
              <span className="font-bold">
                {existingDoc.vehicleMake} {existingDoc.vehicleModel} (
                {existingDoc.vehicleYear || "—"})
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">رقم اللوحة:</span>
              <span className="font-bold">{existingDoc.vehiclePlate || "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">حالة الطلب:</span>
              <span
                className={`font-black ${
                  isApproved
                    ? "text-emerald-600"
                    : isRejected
                      ? "text-destructive"
                      : "text-amber-600"
                }`}
              >
                {isApproved
                  ? "مقبول ومعتمد ✓"
                  : isRejected
                    ? "مرفوض"
                    : "بانتظار قرار الإدارة ⏳"}
              </span>
            </div>
          </div>

          {isApproved && pendingVehicleChange && (
            <div className="rounded-xl bg-amber-50 text-amber-800 p-2 text-[11px] leading-5">
              طلب تحديث بيانات المركبة أو مستنداتها بانتظار موافقة الإدارة. بياناتك الحالية تبقى فعالة.
            </div>
          )}
          <div className="pt-2 space-y-2">
            {isApproved ? (
              <>
              <button
                onClick={async () => {
                  await grantProviderRole({ data: { role: providerRole } });
                  localStorage.setItem("mumnun-active-role", providerRole);
                  await refresh();
                  navigate({ to: "/home" });
                }}
                className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm btn-press shadow-lg"
              >
                الانتقال إلى واجهة الكابتن 🚗
              </button>
              {!pendingVehicleChange && (
                <button onClick={() => { setVehicleChangeMode(true); setEditingMode(true); setActiveStep("car"); }}
                  className="w-full py-3 rounded-2xl bg-primary/10 text-primary font-bold text-xs btn-press">
                  تحديث بيانات المركبة أو مستنداتها 🚚
                </button>
              )}
              </>
            ) : (
              <button
                onClick={() => setEditingMode(true)}
                className="w-full py-3 rounded-2xl bg-surface border border-border text-foreground font-bold text-xs btn-press"
              >
                تعديل البيانات أو إعادة الرفع ✏️
              </button>
            )}

            <button
              onClick={() => navigate({ to: "/support" })}
              className="w-full py-3 rounded-2xl bg-primary/10 text-primary font-bold text-xs text-center btn-press"
            >
              راسل الدعم (a7md0555666@gmail.com) 💬
            </button>

            <button
              onClick={() => navigate({ to: "/" })}
              className="w-full py-2.5 text-xs text-muted-foreground font-bold"
            >
              العودة للرئيسية
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen px-5 pt-10 pb-36 max-w-lg mx-auto">
      {/* Header */}
      <div className="flex items-center gap-3 mb-5">
        <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-600 grid place-items-center shadow-lg text-white">
          <Car className="h-6 w-6" />
        </div>
        <div>
          <h1 className="text-2xl font-black">{largeDriverMode ? "تسجيل سائق السيارات الكبيرة" : "تسجيل كابتن التكسي"}</h1>
          <p className="text-xs text-muted-foreground">{largeDriverMode ? "تسجيل مستقل لكيا الحمل وكيا الركاب" : "تحديد فئة سيارة التكسي وتأكيد الهوية الرسمية"}</p>
        </div>
      </div>

      {/* Step Switcher Tabs */}
      <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1.5 rounded-2xl mb-6">
        <button
          type="button"
          onClick={() => setActiveStep("car")}
          className={`py-2.5 px-3 rounded-xl text-xs font-black transition-all btn-press flex items-center justify-center gap-1.5 ${
            activeStep === "car"
              ? "bg-white text-primary shadow-md scale-[1.01]"
              : "text-muted-foreground hover:bg-slate-200/60"
          }`}
        >
          <Car className="h-4 w-4" />
          <span>١. بيانات السيارة</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveStep("identity")}
          className={`py-2.5 px-3 rounded-xl text-xs font-black transition-all btn-press flex items-center justify-center gap-1.5 ${
            activeStep === "identity"
              ? "bg-white text-emerald-700 shadow-md scale-[1.01]"
              : "text-muted-foreground hover:bg-slate-200/60"
          }`}
        >
          <ShieldCheck className="h-4 w-4" />
          <span>٢. تأكيد الهوية والوجه</span>
          {facePhoto && idCardPhoto && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />}
        </button>
      </div>

      {/* STEP 1: CAR DETAILS */}
      {activeStep === "car" && (
        <div className="space-y-5 animate-in fade-in duration-200">
          <div className="rounded-2xl border border-primary/15 bg-primary/5 p-3">
            <div className="font-black text-sm">تصنيف المركبة تلقائي</div>
            <p className="text-[11px] text-muted-foreground leading-5 mt-1">اختار الماركة والموديل أو اكتب اسم السيارة. فئة المركبة تُستخرج من دليل السيارات، ورتبة أدائك تُحسب لاحقاً من الرحلات والتقييمات الفعلية.</p>
            <div className="text-xs font-bold text-primary mt-2">فئة المركبة الحالية: {CATEGORY_META[category].label}</div>
          </div>

          {largeDriverMode && (
            <div className="space-y-2">
              <div className="text-sm font-black text-right">حدد نوع مركبتك — هذا يحدد الطلبات التي تصلك</div>
              <div className="grid grid-cols-3 gap-2" dir="rtl">
                {([
                  { key: "kia_cargo", label: "كيا حمل", fallback: "🚚" },
                  { key: "kia_passenger", label: "كيا ركاب", fallback: "🚐" },
                  { key: "bus", label: "باص", fallback: "🚌" },
                ] as const).map((item) => {
                  const visualKey = item.key === "kia_cargo" ? "vehicle_kia_cargo" : item.key === "kia_passenger" ? "vehicle_kia_passenger" : "vehicle_bus";
                  const visual = vehicleArtwork[visualKey];
                  return (
                    <button key={item.key} type="button" onClick={() => setVehicleType(item.key)}
                      className={`rounded-2xl border p-2.5 min-w-0 flex flex-col items-center gap-2 transition ${vehicleType === item.key ? "border-primary bg-primary/10 ring-2 ring-primary/25" : "border-border bg-card"}`}>
                      {visual?.image_url ? <img src={visual.image_url} alt={visual.title || item.label} className="object-contain rounded-xl" style={{ width: Number(visual.width_px) || 76, height: Number(visual.height_px) || 56, borderRadius: Number(visual.image_border_radius_px) || 10, objectFit: visual.image_fit === "cover" ? "cover" : "contain" }} /> : <span className="text-4xl" aria-hidden="true">{visual?.icon_name || item.fallback}</span>}
                      <span className="text-xs font-black text-center">{visual?.title || item.label}</span>
                      {vehicleType === item.key && <span className="text-[10px] font-black text-primary">تم الاختيار ✓</span>}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-muted-foreground text-right">تستلم فقط طلبات النوع المطابق لمركبتك وضمن نطاق التوصيل المحدد لمحافظتك.</p>
            </div>
          )}

          {!largeDriverMode && (
          <>
          {/* Quick Make Selection */}
          <div>
            <div className="text-xs font-bold text-muted-foreground mb-2">
              الشركة المصنعة (الماركة)
            </div>
            <div className="flex flex-wrap gap-2">
              {[...new Set(vehicleModels.map((item) => item.make))].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setMake(m);
                    const firstSuggestion = vehicleModels.find((item) => item.make === m)?.model;
                    if (firstSuggestion) setModelName(firstSuggestion);
                  }}
                  className={`px-3 py-2 rounded-xl text-xs font-bold btn-press transition ${
                    make === m
                      ? "bg-primary text-primary-foreground shadow"
                      : "bg-white border border-border/80 hover:bg-slate-50 text-foreground"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

          </div>

          {/* Model Name with Suggestions */}
          <div>
            <div className="text-xs font-bold text-muted-foreground mb-2">
              موديل السيارة (الاسم)
            </div>
            <input
              value={modelName}
              onChange={(e) => setModelName(e.target.value)}
              placeholder="مثال: كورولا، النترا، سوناتا، سيراتو..."
              className="w-full bg-white border border-border rounded-2xl px-4 py-3 text-sm font-bold outline-none focus:border-primary"
            />
            {vehicleModels.filter((item) => item.make === make).length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {vehicleModels.filter((item) => item.make === make).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setModelName(item.model)}
                    className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 font-medium text-foreground btn-press"
                  >
                    {item.model}
                  </button>
                ))}
              </div>
            )}
          </div>
          </>
          )}

          {!largeDriverMode && (
          <>
          {/* Year, Plate & Color */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="text-xs font-bold text-muted-foreground mb-1.5">سنة الصنع</div>
              <input
                value={year}
                onChange={(e) => setYear(e.target.value.replace(/[^0-9]/g, ""))}
                placeholder="2023"
                className="w-full bg-white border border-border rounded-2xl px-4 py-3 text-sm font-bold outline-none focus:border-primary"
              />
            </div>

            <div>
              <div className="text-xs font-bold text-muted-foreground mb-1.5">لون السيارة</div>
              <input
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="أبيض، رصاصي، أسود..."
                className="w-full bg-white border border-border rounded-2xl px-4 py-3 text-sm font-bold outline-none focus:border-primary"
              />
            </div>
          </div>
          </>
          )}

          <div>
            <div className="text-xs font-bold text-muted-foreground mb-1.5">
              رقم لوحة السيارة المركّبة والمحافظة *
            </div>
            <input
              value={plate}
              required
              onChange={(e) => setPlate(e.target.value)}
              placeholder="اكتب رقم لوحة الكيّة والمحافظة"
              className="w-full bg-white border border-border rounded-2xl px-4 py-3 text-sm font-bold outline-none focus:border-primary"
            />
          </div>

          <div className="p-4 rounded-2xl bg-white border border-border/80 shadow-sm space-y-3">
            <div className="font-black text-sm">مستند رسمي للسيارة *</div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              أرفق صورة واضحة وكاملة لمستند رسمي يثبت تسجيل السيارة، وتأكد أن بيانات المركبة ورقم اللوحة ظاهرة وواضحة. لا تقص أطراف المستند.
            </p>
            <div className="flex items-center gap-3">
              {vehicleDocumentPhoto ? (
                <img src={vehicleDocumentPhoto} alt="المستند الرسمي للسيارة" className="h-20 w-28 object-contain rounded-xl border bg-slate-50" />
              ) : (
                <div className="h-20 w-28 rounded-xl bg-slate-100 border border-dashed border-slate-300 grid place-items-center text-slate-400">📄</div>
              )}
              <div className="flex-1">
                <input ref={vehicleDocumentCameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleVehicleDocumentChange} />
                <input ref={vehicleDocumentInputRef} type="file" accept="image/*" className="hidden" onChange={handleVehicleDocumentChange} />
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => vehicleDocumentCameraInputRef.current?.click()} className="px-3.5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold btn-press flex items-center gap-1.5">
                    <Camera className="h-3.5 w-3.5" />
                    تصوير بالكاميرا
                  </button>
                  <button type="button" onClick={() => vehicleDocumentInputRef.current?.click()} className="px-3.5 py-2 rounded-xl bg-slate-800 text-white text-xs font-bold btn-press flex items-center gap-1.5">
                    <Upload className="h-3.5 w-3.5" />
                    اختيار من المعرض
                  </button>
                </div>
                {vehicleDocumentPhoto && <p className="text-[11px] font-bold text-emerald-600 mt-2">تم إرفاق المستند ✓</p>}
              </div>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-border/80 shadow-sm space-y-3">
            <div className="font-black text-sm">فيديو السيارة *</div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              أرفق فيديو واضحاً للسيارة من الخارج بحيث تظهر كاملة من الأمام والخلف والجوانب، ويكون رقم اللوحة واضحاً ومقروءاً. مدة الفيديو لا تتجاوز {vehicleVideoMaxDurationSeconds} ثوانٍ.
            </p>
            <input ref={vehicleVideoInputRef} type="file" accept="video/mp4,video/quicktime,video/webm" className="hidden" onChange={handleVehicleVideoChange} />
            <div className="flex items-center gap-3">
              <div className="flex-1 min-w-0 text-xs text-muted-foreground">
                {vehicleVideoFile?.name || (vehicleVideoPath ? "يوجد فيديو محفوظ مرفق سابقاً ✓" : "لم يتم إرفاق فيديو السيارة بعد")}
              </div>
              <button type="button" onClick={() => vehicleVideoInputRef.current?.click()} className="px-4 py-3 rounded-xl bg-primary text-primary-foreground text-xs font-bold btn-press">
                {vehicleVideoFile || vehicleVideoPath ? "تغيير الفيديو" : "إرفاق فيديو"}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (!plate.trim() && !vehicleChangeMode) {
                toast.error("يرجى كتابة رقم اللوحة");
                return;
              }
              setActiveStep("identity");
            }}
            className="w-full py-4 rounded-2xl bg-gradient-to-r from-primary to-primary-glow text-white font-black text-sm shadow-lg btn-press flex items-center justify-center gap-2"
          >
            <span>المتابعة لتأكيد الهوية والصورة</span>
            <ArrowLeft className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* STEP 2: OFFICIAL IDENTITY & FACE PHOTO VERIFICATION */}
      {activeStep === "identity" && (
        <div className="space-y-5 animate-in fade-in duration-200">
          <div className="p-3.5 rounded-2xl bg-sky-50 border border-sky-200 text-sky-900 text-xs flex items-start gap-2.5">
            <ShieldCheck className="h-5 w-5 text-sky-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-black text-sm">توثيق هوية الكابتن المعتمد</div>
              <div className="mt-0.5 leading-relaxed text-[11px] text-sky-800">
                لضمان أمان وسلامة الركاب، يجب أن يتطابق اسمك الكامل المكتوب مع اسمك في الهوية
                الرسمية، مع صورة واضحة لوجهك.
              </div>
            </div>
          </div>

          {!largeDriverMode && (
          <>
          {/* Legal Full Name */}
          <div>
            <div className="text-xs font-bold text-muted-foreground mb-1.5">
              الاسم الكامل (مطابق للهوية الرسمية تماماً) *
            </div>
            <input
              value={legalName}
              onChange={(e) => setLegalName(e.target.value)}
              placeholder="الاسم الثلاثي واللقب كما في الهوية..."
              className="w-full bg-white border border-border rounded-2xl px-4 py-3.5 text-sm font-black outline-none focus:border-primary shadow-sm"
            />
          </div>
          </>
          )}

          {/* Real Face Photo Capture */}
          <div className="p-4 rounded-2xl bg-white border border-border/80 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserCheck className="h-5 w-5 text-primary" />
                <span className="font-black text-sm">صورة الوجه الشخصية (تصوير حقيقي) *</span>
              </div>
              {facePhoto && (
                <span className="text-[11px] font-bold text-emerald-600">تم الإرفاق ✓</span>
              )}
            </div>

            <div className="flex items-center gap-4">
              {facePhoto ? (
                <div className="relative h-20 w-20 rounded-2xl overflow-hidden border-2 border-primary shadow-md shrink-0">
                  <img src={facePhoto} alt="صورة الوجه" className="h-full w-full object-cover" />
                </div>
              ) : (
                <div className="h-20 w-20 rounded-2xl bg-slate-100 border border-dashed border-slate-300 grid place-items-center text-slate-400 shrink-0">
                  <Camera className="h-7 w-7" />
                </div>
              )}

              <div className="flex-1 space-y-2">
                <p className="text-[11px] text-muted-foreground leading-tight">
                  التقط صورة واضحة ومباشرة لوجهك بدون نظارات شمسية أو أقنعة
                </p>
                <div className="flex gap-2">
                  <input
                    ref={faceInputRef}
                    type="file"
                    accept="image/*"
                    capture="user"
                    className="hidden"
                    onChange={handleFacePhotoChange}
                  />
                  <button
                    type="button"
                    onClick={() => faceInputRef.current?.click()}
                    className="px-3.5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold btn-press flex items-center gap-1.5 shadow"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    <span>{facePhoto ? "تغيير الصورة" : "التقاط صورة للوجه"}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Official ID Card Photo */}
          <div className="p-4 rounded-2xl bg-white border border-border/80 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="h-5 w-5 text-primary" />
                <span className="font-black text-sm">صورة الهوية الأصلية / إجازة السوق *</span>
              </div>
              {idCardPhoto && (
                <span className="text-[11px] font-bold text-emerald-600">تم الإرفاق ✓</span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDocumentType("national_id")}
                className={`py-2 px-2.5 rounded-xl text-xs font-bold transition btn-press border ${
                  documentType === "national_id"
                    ? "bg-sky-50 border-sky-400 text-sky-800"
                    : "bg-slate-50 border-border/60 text-muted-foreground"
                }`}
              >
                البطاقة الوطنية الموحدة
              </button>
              <button
                type="button"
                onClick={() => setDocumentType("driver_license")}
                className={`py-2 px-2.5 rounded-xl text-xs font-bold transition btn-press border ${
                  documentType === "driver_license"
                    ? "bg-sky-50 border-sky-400 text-sky-800"
                    : "bg-slate-50 border-border/60 text-muted-foreground"
                }`}
              >
                إجازة السوق الأصلية
              </button>
            </div>

            <div className="space-y-3 pt-1">
              <div className="rounded-xl border border-border p-3">
                <div className="text-xs font-bold mb-2">{documentType === "national_id" ? "الجهة الأمامية للبطاقة الوطنية *" : "صورة إجازة السوق *"}</div>
                {idCardPhoto && <img src={idCardPhoto} alt="الجهة الأمامية للمستمسك" className="w-full max-h-48 object-contain rounded-xl bg-slate-50 mb-2" />}
                <input ref={idCardInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleIdCardChange} />
                <button type="button" onClick={() => idCardInputRef.current?.click()} className="px-3.5 py-2 rounded-xl bg-slate-800 text-white text-xs font-bold btn-press">
                  {idCardPhoto ? "تغيير صورة الوجه الأمامي" : "إرفاق الوجه الأمامي"}
                </button>
              </div>
              {documentType === "national_id" && <div className="rounded-xl border border-border p-3">
                <div className="text-xs font-bold mb-2">الجهة الخلفية للبطاقة الوطنية *</div>
                {idCardBackPhoto && <img src={idCardBackPhoto} alt="الجهة الخلفية للبطاقة الوطنية" className="w-full max-h-48 object-contain rounded-xl bg-slate-50 mb-2" />}
                <input ref={idCardBackInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleIdCardBackChange} />
                <button type="button" onClick={() => idCardBackInputRef.current?.click()} className="px-3.5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold btn-press">
                  {idCardBackPhoto ? "تغيير صورة الوجه الخلفي" : "إرفاق الوجه الخلفي"}
                </button>
              </div>}
            </div>
          </div>

          {!largeDriverMode && (
          <>
          {/* Name Confirmation Checklist */}
          <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-2 text-xs">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={confirmedNameMatch}
                onChange={(e) => setConfirmedNameMatch(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-emerald-600"
              />
              <span className="font-bold text-emerald-950 leading-relaxed">
                أؤكد بأن الاسم المكتوب أعلاه (
                <span className="text-primary">{legalName || "..."}</span>) يطابق تماماً الاسم في
                الهوية الأصلية المرفقة، وتتحمل كامل المسؤولية القانونية.
              </span>
            </label>
          </div>
          </>
          )}
        </div>
      )}

      {/* Floating Bottom Action */}
      <div className="fixed bottom-0 inset-x-0 p-4 bg-white/95 backdrop-blur-md border-t border-border z-30">
        <button
          type="button"
          disabled={busy}
          onClick={activeStep === "car" ? () => setActiveStep("identity") : submit}
          className="w-full max-w-md mx-auto py-4 rounded-2xl bg-gradient-to-r from-primary to-primary-glow text-white font-black text-base shadow-xl btn-press glow-primary disabled:opacity-50 flex items-center justify-center gap-2"
        >
          {busy ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : activeStep === "car" ? (
            <>
              <span>المتابعة لتأكيد الهوية والصورة</span>
              <ArrowLeft className="h-5 w-5" />
            </>
          ) : (
            <>
              <Check className="h-5 w-5" />
              <span>تأكيد الهوية وتفعيل ملف الكابتن</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
