# كابتن ممنون (Mamnoon Captain)

التطبيق المستقل المخصص لكباتن النقل ضمن منصة ممنون العراقية. يتيح للكابتن إدارة التوفر واستلام طلبات النقل وقبولها ومتابعة الرحلات والموقع وفق صلاحيات دور الكابتن.

هذا المستودع جزء من منظومة ممنون، ويشترك مع تطبيقات الزبون والأسطة والناقل في خدمات Supabase الخلفية، مع هوية Android وExpo مستقلة.

## مكونات المستودع

- تطبيق الويب وPWA في جذر المستودع.
- تطبيق الهاتف الأصلي داخل `expo-app/` باستخدام Expo SDK 54 وExpo Router.
- ترحيلات Drizzle في `drizzle/migrations/` وإعدادات Supabase في `supabase/`.

## المتطلبات

- تطبيق الهاتف: Bun وNode.js 22.14.0 أو أحدث وفق إعداد Expo.
- الويب والجذر: Node.js 26 أو أحدث وفق `package.json`.
- حساب Supabase الخاص بمنظومة ممنون.
- إعداد Firebase الخاص بحزمة الكابتن عند بناء Android.
- مفتاح Google Maps المستخدم في خدمات الخرائط.

## تشغيل الويب محلياً

من جذر المستودع:

```bash
git clone https://github.com/ali8102000/captain-mamnoon.git
cd captain-mamnoon
bun install
bun run dev
```

جهّز متغيرات البيئة محلياً وفق `.env.example` وإعدادات المشروع. لا ترفع ملف `.env` أو مفاتيح الخدمة إلى GitHub.

## تشغيل تطبيق الهاتف

```bash
cd expo-app
yarn install --frozen-lockfile
bunx expo start
```

## هوية تطبيق الهاتف

القيم الفعلية المعتمدة في `expo-app/app.json`:

| الحقل | القيمة |
|---|---|
| اسم العرض | كابتن ممنون |
| Expo slug | `captain-mamnoon` |
| Android package | `com.mamnoon.captain` |
| Deep-link scheme | `captain-mamnoon` |
| EAS project ID | `11b798cd-87b9-473f-b39c-eb22f069e212` |
| appVariant | `driver` |
| Android versionCode الحالي | `2` |

لا تغيّر package أو slug أو scheme أو EAS project ID لمجرد توحيدها مع تطبيق آخر؛ لكل تطبيق هوية مستقلة، وأي تغيير يتطلب خطة ترحيل واختبار.

## بناء Android للإنتاج

مسار البناء المعتمد في المستودع هو GitHub Actions:

- ملف سير العمل: `.github/workflows/build-android-aab.yml`.
- ينتج Android App Bundle بصيغة `.aab` موقّعاً بمفتاح الرفع المحفوظ في GitHub Actions Secrets.
- يتحقق سير العمل من package وappVariant، ومن وجود إعداد Firebase المطابق للحزمة ومشروع Firebase `mamnoon-bbc0f`، ثم يتحقق من توقيع ملف AAB ويرفعه كـ workflow artifact.
- يحتاج سير العمل إلى أسرار توقيع Android وإعداد Firebase الخاص بالكابتن ومفتاح Google Maps. لا تُدرج قيم هذه الأسرار في README أو ملفات المصدر.
- لا يحتاج سير عمل GitHub Actions الحالي إلى `EXPO_TOKEN` أو تنفيذ `eas init`؛ فهو ينفذ Gradle مباشرة بعد `expo prebuild`.
- يحتوي `expo-app/eas.json` أيضاً على إعداد EAS production يستخدم بيانات اعتماد EAS البعيدة عند اختيار البناء عبر EAS CLI؛ وهذا مسار منفصل عن GitHub Actions.

نجاح البناء لا يعني أن الملف رُفع تلقائياً إلى Google Play؛ راجع الـ artifact وبيانات الإصدار وشهادة الرفع قبل استخدامه في Play Console.

## فحوصات الجودة

من جذر المستودع:

```bash
bun run lint
bun run typecheck
bun run test
bun run build
```

وتوجد فحوصات مستقلة لتطبيق Expo، منها فحوصات توافق المسارات والشاشات. راجع scripts في `expo-app/package.json` وسير عمل GitHub Actions لمعرفة الفحوصات الفعلية.

## قاعدة البيانات والترحيلات

تستخدم تطبيقات ممنون الأربعة مشروع Supabase مشتركاً. لا تنشئ قاعدة مستقلة للكابتن ولا تغيّر مشروع الإنتاج أو مفاتيحه.

قبل تنفيذ أي ترحيل:

1. راجع ملفات SQL والترحيل وتأثيرها على التطبيقات الأربعة.
2. تحقق من سياسات RLS وعزل أدوار الزبون والكابتن والأسطة والناقل.
3. اختبر التغيير في بيئة غير إنتاجية متى توفرت.
4. لا تنفّذ ترحيلاً على قاعدة الإنتاج دون موافقة صريحة وخطة تراجع.

إذا استخدمت Drizzle، اضبط `SUPABASE_DB_URL` في بيئة محلية آمنة فقط، ثم نفّذ `bun run db:migrate` بعد مراجعة الترحيلات. لا تضع رابط قاعدة البيانات في المستودع أو في متغير عام يبدأ بـ `VITE_`.

## الأمان والاختبار قبل الإطلاق

- لا ترفع ملفات `.env` أو مفاتيح Supabase السرية أو Firebase أو Google أو ملفات JKS وكلمات مرورها إلى Git.
- حافظ على عزل دور الكابتن؛ لا تسمح بتحويل الحساب تلقائياً إلى دور آخر.
- اختبر تسجيل الدخول، استقبال الطلبات، القبول والرفض، تحديث حالة الرحلة، GPS في الخلفية، الإشعارات، وانقطاع الشبكة والعودة منها على جهاز Android حقيقي.
- اختبر أن أزرار الواجهة لا تتداخل مع شريط التنقل السفلي في Android، وأن الشاشات تراعي Safe Area.
- نجاح TypeScript أو CI أو إنشاء AAB لا يغني عن الاختبار الميداني قبل النشر.

## قائمة الإطلاق

راجع [قائمة التدقيق](docs/DEPLOYMENT_CHECKLIST_AR.md)؛ هويتها الآن مطابقة لكابتن ممنون (`com.mamnoon.captain`، slug `captain-mamnoon`). يبقى `expo-app/app.json` وسير عمل البناء المصدر المعتمد لأي رقم هوية قبل الإطلاق.
