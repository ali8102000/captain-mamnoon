# تقرير تدقيق وتحسين الأداء — Captain Mamnoon

التاريخ: 2026-12-15

## النتيجة التنفيذية

أُنجزت تحسينات الأداء داخل `captain-mamnoon` مع الحفاظ على تغييرات أيقونة التطبيق الموجودة في الفرع `feat/custom-original-app-icons-20261213`. شملت المعالجة أكثر المسارات تأثيراً على زمن تحميل القوائم وحجم الصور واستعمال الذاكرة، من دون تعديل إعدادات التوقيع أو مفاتيح JKS أو قاعدة البيانات خارج migration الفهارس الجديدة.

التقييم بعد التنفيذ: **8.0/10** ضمن المحاور المطلوبة. سبب عدم الوصول إلى 10/10 هو بقاء بعض شاشات الإدارة والتقارير التي تستخدم RPC أو جلباً واسعاً، وعدم إضافة طبقة TanStack Query موحدة لكل البيانات شبه الثابتة، إضافة إلى أن بناء APK الفعلي يحتاج بيئة Android/EAS وليس جزءاً من فحوصات هذا المستودع الحالية.

## Before / After

| المحور | Before | After |
|---|---|---|
| الرسائل | `ScrollView` و`map`، جلب غير محدود للمحادثات، وحالة تحميل نصية | `FlatList`، جلب على دفعات 20، `onEndReached`، `ChatListSkeleton`، وتخزين SecureStore الموجود |
| سجل الطلبات | `limit(1000)`، معالجة محلية حتى 500 صف، صور React Native Image بلا cache | Pagination بحجم 20، `RequestListSkeleton`، و`expo-image` بسياسة `memory-disk` |
| الصور المرفوعة | رفع الملف الأصلي أو الامتداد القادم من picker | تصغير الأبعاد وتحويل WebP وضغط الصورة قبل الرفع |
| avatar | رفع bytes الأصلية | `optimizeImageForUpload` بحد أقصى 1024px وضغط 0.8 وامتداد WebP |
| صور المناطق والفئات | `SELECT *` ورفع الصورة الخام | أعمدة محددة، وتحويل WebP قبل الرفع |
| SQL القوائم | استعلامات بلا فهارس مركبة مناسبة لمسارات provider/customer | فهارس مركبة آمنة بـ`IF NOT EXISTS` حسب filter/order المستخدم فعلياً |
| التحميل البصري | مؤشرات عامة أو شاشة فارغة في الرسائل والسجل | Skeleton يحاكي بطاقات القوائم |

## الملفات المعدلة

- `expo-app/app/messages.tsx`: Pagination بحجم 20، FlatList، footer skeleton، واستعلام أعمدة محددة.
- `expo-app/app/history.tsx`: Pagination بحجم 20، Skeleton، `expo-image` مع `cachePolicy="memory-disk"`، ومنع جلب 1000 صف دفعة واحدة.
- `expo-app/app/profile.tsx`: ضغط وتحويل avatar إلى WebP قبل التخزين مع الحفاظ على إضافات captain الخاصة بالمحفظة وتسجيل الخروج.
- `expo-app/app/admin/regions.tsx`: إزالة `SELECT *` وتحويل صورة التنويه إلى WebP.
- `expo-app/app/admin/business-categories.tsx`: إزالة `SELECT *` وضغط صور الفئات الجديدة والمحدثة بصيغة WebP.
- `expo-app/src/components/skeleton.tsx`: `ChatListSkeleton` و`RequestListSkeleton`.
- `expo-app/src/lib/optimize-image.ts`: مساعد مركزي لتصغير الصور وتحويلها إلى WebP.
- `expo-app/package.json` و`expo-app/yarn.lock`: إضافة `expo-image-manipulator@14.0.8` المتوافق مع Expo SDK 54.
- `drizzle/migrations/0077_performance_indexes.sql`: migration الفهارس الجديدة.

## SQL الكامل

```sql
-- Performance indexes for the most frequent mobile list queries.
-- Safe to run repeatedly and intentionally limited to verified filters/orderings.
CREATE INDEX IF NOT EXISTS idx_request_offers_provider_status_expiry
  ON public.request_offers (provider_id, status, expires_at DESC);

CREATE INDEX IF NOT EXISTS idx_service_requests_provider_status_created
  ON public.service_requests (provider_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_service_requests_customer_status_created
  ON public.service_requests (customer_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_transactions_user_type_created
  ON public.transactions (user_id, type, created_at DESC);
```

تمت مراجعة migrations الموجودة حتى `0076_provider_presence_all_roles.sql` قبل اختيار الرقم `0077`. لم تُنشأ فهارس مكررة؛ جميع الفهارس تستخدم `CREATE INDEX IF NOT EXISTS`.

## فحص N+1 والاستعلامات الواسعة

تمت مراجعة `driver-offer-popup.tsx` و`support-chat.tsx` وملفات الإدارة. لم تُغيّر استعلامات RPC الحساسة أو سياسات RLS. الحلقات التي تظهر في شاشات الإدارة هي في الغالب معالجة عرض محلي أو `Promise.all` مصمم لطلبات صلاحيات مستقلة، وليست استعلاماً متسلسلاً داخل `map` في المسارات التي عولجت. بقيت بعض استعمالات `SELECT *` في أدوات إدارة متقدمة مثل `visual-builder` خارج نطاق القوائم الأساسية التي تم تحسينها، ويُفضل ترحيلها لاحقاً بعد تثبيت contract الحقول المستخدمة.

## الفحوصات

| الفحص | النتيجة |
|---|---|
| `yarn tsc --noEmit` داخل `expo-app` | ناجح |
| `yarn test:parity` | ناجح، `failures: []` |
| `bun run typecheck` | ناجح |
| `bun run test` | ناجح: 11 ملفات، 49 اختباراً |
| `bun run build` | ناجح |
| ESLint للملفات المعدلة | ناجح بلا أخطاء أو تحذيرات |
| `git diff --check` | ناجح |

لم يُنفذ `expo export --platform web` لأنه ليس فحصاً ضرورياً لتطبيق Native، كما أن وجود `react-native-web` ليس شرطاً لمسار Android المستهدف. لم يُنشأ APK من داخل هذه الدورة لأن إعدادات البناء الفعلية تعتمد على بيئة Android/EAS، ولأن المطلوب هنا كان تدقيق الأداء دون تغيير التوقيع.

## Git وحالة الدمج

تم الحفاظ على commit الأيقونة `7073960 feat: use original role-specific Android app icon` وعدم استبداله. التغييرات الحالية جاهزة في commit أداء مستقل على الفرع الحالي. قبل الدفع يجب تنفيذ `git fetch origin` ثم مراجعة `git log HEAD...origin/main` ودمج fast-forward أو merge عادي فقط عند الحاجة؛ لا يوجد أي استخدام لـ`force-push` ولا تعديل لمفاتيح التوقيع.
