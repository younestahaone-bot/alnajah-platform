# High Achievers — Single-Teacher EdTech Platform (منصة المعلم الخاصة)

منصة تعليمية متكاملة مخصصة للمعلم الفردي (Single-Teacher EdTech SaaS Template) مبنية بـ **Next.js 14 (App Router) + TypeScript + Supabase + Tailwind CSS** ومنشورة على **Vercel**. مصممة لتعمل بسلاسة على **الهاتف والتابلت واللابتوب** مع دعم كامل للغة العربية (RTL) والأرقام العربية والإنجليزية.

**Live Demo:** https://high-achievers-center.vercel.app

---

## المميزات الأساسية (Key Features)

- **لوحتان معزولتان بالكامل (Teacher & Student Portals):**
  - **لوحة المعلم:** إدارة المجموعات والصفوف، تسجيل الطلاب، إعادة تعيين كلمات المرور، نشر المحتوى، إنشاء الامتحانات، مراجعة طلبات الدفع، ومراقبة الامتحانات لايف.
  - **شاشة الطالب:** معزولة تماماً، تعرض فقط الدروس والمجموعات والامتحانات المخصصة له مع تحديث لحظي.
- **حماية وتسجيل دخول عبر السيرفر (Server-Side Auth & Middleware):**
  - مسار `/api/login` يتحقق من بيانات المعلم والطالب على السيرفر باستخدام `SUPABASE_SERVICE_ROLE_KEY` ويصدر كوكي جلسة موقّع بـ **HMAC-SHA256 (`HttpOnly`, `Secure`, `SameSite=Lax`)**.
  - `middleware.ts` متوافق مع **Edge Runtime** (Web Crypto API) لحماية مسارات `/teacher` و `/student` ومنع الوصول غير المصرح به.
  - ميزة **نسيت الرقم السري** عبر `/api/reset-password` (كود استرداد سري للمعلم عبر متغير بيئة على السيرفر + طلب فوري لصندوق رسائل المعلم للطلاب).
- **محتوى تعليمي موحّد ورفع مباشر (Unified Content Hub):**
  - يدعم: فيديو شرح (`MP4`)، صوت (`MP3`)، كتب وملازم (`PDF`)، بث مباشر (`Live`)، وصور/سبورة.
  - رفع مباشر للملفات عبر **Supabase Storage (`platform-media`)** مع سياسات تمنع الحذف العشوائي وتحدد الامتدادات التعليمية المسموحة.
  - استهداف مرن حسب **الصف** أو **المجموعة** أو **طالب محدد**، مع خيار مجاني أو مدفوع.
- **نظام الدفع بالتحويل الإلكتروني (`طلبات الدفع`):**
  - دعم **فودافون كاش / إنستاباي / المحافظ الإلكترونية** مع رفع صورة الإيصال ورقم العملية.
  - مراجعة فورية من لوحة المعلم مع زر **تفعيل الكورس** أو **رفض** وتحديث لحظي عند الطالب.
- **بث مباشر تفاعلي بشاشتين (Live Classroom):**
  - شاشة مزدوجة للطالب (**شاشة المعلم الكبيرة + معاينة كاميرته الصغيرة**).
  - عدّاد لحظي للمتصلين داخل الغرفة باستخدام **Supabase Realtime Presence** مع إمكانية عرض كاميرا أي طالب محدد على الشاشة الثانية للمعلم.
- **محرك الامتحانات والأكواد الفردية:**
  - خلط عشوائي للأسئلة والاختيارات (**Fisher-Yates Shuffle**).
  - أكواد دخول فردية تُحرق بعد الاستخدام، ومراقبة لحظية للامتحان مع تسجيل تحذيرات الخروج من التبويب (`tab_warnings`).
- **تحكم لحظي كامل (7 Live Toggles):**
  - تفعيل/إخفاء الفيديوهات المجانية والمدفوعة، اللايف، الكتب، الامتحانات، الرسائل المباشرة، والمكالمات لحظياً عبر **Supabase Realtime**.
- **دعم الأرقام العربية والإنجليزية (`٠-٩` / `0-9`):**
  - توحيد تلقائي لكل المدخلات في تسجيل الدخول، الأكواد، الدفع، والأسعار.

---

## التقنيات المستخدمة (Tech Stack)

- **Frontend:** Next.js 14 (App Router), React, TypeScript, Tailwind CSS, Lucide Icons
- **Backend & Database:** Supabase (PostgreSQL, Realtime Subscriptions & Presence, Storage), Next.js Route Handlers
- **Security:** HMAC-SHA256 Signed `HttpOnly` Cookies, Edge Middleware (Web Crypto API), Server-only Service Keys, Storage Extension Policies
- **Deployment:** GitHub + Vercel

---

## تشغيل نسخة جديدة لأي مدرس (Deploy Checklist)

1. أنشئ مشروع **Supabase** جديد ونفّذ ملفات قاعدة البيانات:
   - `supabase_schema.sql`
   - `upgrade_v2.sql`
   - `storage_and_indexes.sql`
2. اربط المستودع بمشروع **Vercel** جديد وأضف متغيرات البيئة التالية على `Production`:
   - `NEXT_PUBLIC_SUPABASE_URL` (`Config`)
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` (`Config` — Publishable / Anon key)
   - `SUPABASE_SERVICE_ROLE_KEY` (`Secret` — Service / Secret key)
   - `SESSION_SECRET` (`Secret` — نص عشوائي من 32+ حرف)
   - `TEACHER_RECOVERY_CODE` (`Secret` — كود استرداد خاص بالمعلم)
3. اعمل **Deploy** ثم سجّل الدخول إلى لوحة المعلم لإدخال اسم المدرس والمادة ورقم التحويل الإلكتروني والرقم السري الخاص به.
