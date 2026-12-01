# Vilon Stream Hub

الموقع الرسمي لـ Vilon لمتابعة البث المباشر والمقاطع وحسابات التواصل.

## التشغيل محلياً

يتطلب Node.js 20 أو أحدث.

```bash
npm ci
npm run dev
```

## النشر على Vercel

اربط المستودع `https://github.com/hsg117/vilon` بمشروع Vercel. إعدادات `vercel.json` تضبط البناء ومجلد `dist` تلقائياً.

لبناء نسخة الإنتاج محلياً:

```bash
npm ci
npm run build
```

### متغيرات البيئة الاختيارية

للوصول إلى بيانات Supabase الديناميكية، أضف المتغيرين التاليين من **Project Settings → Environment Variables** في Vercel:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

يمكن تشغيل الموقع من دونها باستخدام المحتوى الافتراضي. لا ترفع ملف `.env` إلى GitHub.

## التقنية

- React وTypeScript وVite
- دوال Vercel في مجلد `api/`
- الصور والملفات العامة في `public/`
