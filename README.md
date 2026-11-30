# 🦋 بوت إدارة بلو سكاي — Bluesky Bot Manager

سكربت (Userscript) احترافي لإدارة حساب Bluesky: تفاعل تلقائي، جدولة، وضع API، حماية تلقائية، تحليلات، **ونشر متعدد** على Telegram و Mastodon و Tumblr و Facebook.

## التثبيت
1. ثبّت إضافة [Tampermonkey](https://www.tampermonkey.net/).
2. افتح رابط التثبيت:
   **https://raw.githubusercontent.com/HeroMax7411/bluesky-bot/main/bsky-bot.user.js**
3. اضغط Install ثم افتح https://bsky.app (الاختصار `Shift+B` للوحة التحكم).

## هيكل المشروع
```
bsky-bot.user.js     الملف الرئيسي (الهيدر + @require + بدء التشغيل)
src/01-core.js        الإعدادات والحالة والأدوات
src/02-vault.js       التشفير (AES-GCM) والجلسات
src/03-dom.js         أدوات DOM
src/04-actions.js     الإجراءات التلقائية
src/05-ui.js          اللوحة
src/06-extras.js      API / حماية / محتوى / تحليلات
src/07-theme.js       الثيم الليلي
src/08-crosspost.js   النشر المتعدد
src/09-update.js      فحص التحديثات
src/10-navigator.js   التنقل الآلي
```

## النشر المتعدد (v1.0.26)
كل منشور ينجح على بلو سكاي يُنشر أيضاً على المنصات المفعّلة (تبويب 📡 محتوى):
| المنصة | المطلوب |
|---|---|
| Telegram | Bot Token + قناة (البوت مشرف فيها) |
| Mastodon | Access Token (`write:statuses` `write:media`) + رابط الـ instance |
| Tumblr | OAuth2 Access Token + اسم المدونة |
| Facebook | Page Access Token + Page ID (الصفحات فقط) |

التوكنات تُحفظ مشفّرة في المتصفح ولا تُصدَّر مع الإعدادات.

## للمطوّر
بعد تعديل أي ملف في `src/` ارفع رقم الإصدار في `@version` وفي روابط `?v=` داخل `bsky-bot.user.js`، حتى يعيد Tampermonkey تحميل الوحدات.

## الترخيص
للاستخدام الشخصي. استخدم البوت بمسؤوليتك ولا تخالف شروط Bluesky.
