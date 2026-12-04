// ==UserScript==
// @name         بوت إدارة بلو سكاي v1.0.28 PRO
// @name:en      Bluesky Bot Manager v1.0.28 PRO
// @namespace    https://github.com/HeroMax7411/bluesky-bot
// @version      1.0.28
// @description  بوت إدارة بلو سكاي الاحترافي - رد تلقائي + 30 ميزة + نشر متقاطع
// @description:en Professional Bluesky bot - auto reply + 30 features + cross-posting
// @author       Sayed Alhlwani
// @homepageURL  https://sayedalhlwani.blogspot.com/
// @supportURL   https://github.com/HeroMax7411/bluesky-bot/issues
// @updateURL    https://raw.githubusercontent.com/HeroMax7411/bluesky-bot/main/bsky-bot.user.js
// @downloadURL  https://raw.githubusercontent.com/HeroMax7411/bluesky-bot/main/bsky-bot.user.js
// @match        *://*/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=bsky.app
// @grant        GM_setClipboard
// @grant        GM_notification
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @connect      api.open-meteo.com
// @connect      bsky.social
// @connect      api.github.com
// @connect      raw.githubusercontent.com
// @connect      api.telegram.org
// @connect      discord.com
// @connect      discordapp.com
// @connect      generativelanguage.googleapis.com
// @connect      router.huggingface.co
// @connect      api.openai.com
// @connect      image.pollinations.ai
// @connect      graph.facebook.com
// @connect      api.tumblr.com
// @connect      mastodon.social
// @connect      is.gd
// @connect      *
// @require      https://raw.githubusercontent.com/HeroMax7411/bluesky-bot/main/modules/00-ls.js?v=1.0.28
// @require      https://raw.githubusercontent.com/HeroMax7411/bluesky-bot/main/modules/01-core.js?v=1.0.28
// @require      https://raw.githubusercontent.com/HeroMax7411/bluesky-bot/main/modules/02-vault.js?v=1.0.28
// @require      https://raw.githubusercontent.com/HeroMax7411/bluesky-bot/main/modules/03-dom.js?v=1.0.28
// @require      https://raw.githubusercontent.com/HeroMax7411/bluesky-bot/main/modules/04-actions.js?v=1.0.28
// @require      https://raw.githubusercontent.com/HeroMax7411/bluesky-bot/main/modules/05-ui.js?v=1.0.28
// @require      https://raw.githubusercontent.com/HeroMax7411/bluesky-bot/main/modules/06-extras.js?v=1.0.28
// @require      https://raw.githubusercontent.com/HeroMax7411/bluesky-bot/main/modules/07-theme.js?v=1.0.28
// @require      https://raw.githubusercontent.com/HeroMax7411/bluesky-bot/main/modules/08-update.js?v=1.0.28
// @require      https://raw.githubusercontent.com/HeroMax7411/bluesky-bot/main/modules/09-navigator.js?v=1.0.28
// @require      https://raw.githubusercontent.com/HeroMax7411/bluesky-bot/main/modules/10-crosspost.js?v=1.0.28
// @require      https://raw.githubusercontent.com/HeroMax7411/bluesky-bot/main/modules/11-addon.js?v=1.0.28
// @require      https://raw.githubusercontent.com/HeroMax7411/bluesky-bot/main/modules/12-planner.js?v=1.0.28
// @run-at       document-end
// @noframes
// ==/UserScript==

/* ══════════════════════════════════════════════════════════════════
   v1.0.28 — مخطّط المحتوى (تبويب 🗓️): تقويم بسحب وإفلات، دفعة أسبوعية بـ Gemini، قوالب وأفكار، Thread من رابط، أفضل وقت، صياغة لكل منصة، إعادة تدوير الناجح، UTM/اختصار، بطاقات صور، ALT تلقائي، فحص قبل النشر، ردود ذكية، تقرير أسبوعي
   v1.0.27 — وضع API يعمل على أي موقع (منفّذ واحد بين التبويبات + مزامنة الإعدادات)، وتوليد منشورات وصور تلقائياً عبر Gemini بمفتاحين ومدة نشر محددة
   v1.0.26 — النشر المتقاطع (Telegram / Mastodon / Tumblr / Facebook): قسم مستقل داخل تبويب 📡 محتوى، دعم الفيديو،
             إصلاح البنية (وحدة crosspost مستقلة، وواجهتها لم تعد تظهر كنص داخل اللوحة)
             + ظهور اللوحة على Facebook / Tumblr / Mastodon (الإعدادات مشتركة عبر GM_getValue، والأتمتة تعمل على bsky.app فقط)
   v1.0.25 — ثيم ليلي جديد: ثلاثة أنماط (ليلي أزرق / OLED / أورورا)، تبويبات شبكية، مفاتيح تبديل، بطاقات زجاجية، نقطة حالة التشغيل، واجهة RTL
   v1.0.24 — API/أتمتة/محتوى: وضع API، تفاعل بالكلمات، إلغاء متابعة API، حماية تلقائية وتسخين، إشراف، Thread/اقتباس/RSS/نشر دوري، نمو المتابعين وأفضل المنشورات، تنبيهات Telegram/Discord
   v1.0.23 — مراجعة شاملة: طلبات الشبكة عبر GM_xmlhttpRequest، زر النشر الصحيح في المحرر، رد متابعة عبر API،
             facets للهاشتاجات والروابط، تتبّع/إلغاء متابعة لحسابي فقط، إصلاح تبديل الحسابات، إغلاق المحرر العالق
   v1.0.22 — إعادة كتابة الرد على الرسائل (قائمة محادثات حيّة، منع الرد على النفس، تهدئة 6 ساعات، Enter كبديل)
   v1.0.21 — إصلاحات التوافق مع bsky.app:
   - الحدود اليومية لم تعد تحجب رد المتابعة/إعجاب المعلّقين/ردود الإشعارات
   - إضافة NS.refreshSessionFor (كانت مفقودة وتكسر تجديد الجلسة)
   - Shift+B لا يعمل أثناء الكتابة في الحقول
   - NS.fire بترتيب أحداث طبيعي وبدون view
   - التحقق من نجاح الإعجاب/المتابعة عبر الحاوية
   - إلغاء المتابعة المباشر بدون نافذة تأكيد
   - إيجاد صندوق الكتابة composerTextInput بدقة
   - تشغيل أسرع (لا ينتظر main/splash)
   ══════════════════════════════════════════════════════════════════ */

/* ════════════════ بدء التشغيل ════════════════ */
(function () {
    'use strict';
    const NS = window.__BSKY;
    if (!NS) { console.error('❌ فشل تهيئة البوت'); return; }

    const requiredFunctions = [
        'createDashboard', 'botLoop', 'autoCheckUpdate', 'checkForUpdate',
        'doCleanupNonFollowers', 'doFollowBack', 'doAutoLike', 'doAutoFollow',
        'doAutoReply', 'findReplyButtons', 'findComposer', 'findComposerSend',
        'setInputValue', 'waitForComposer', 'appendHashtags', 'generateHashtags',
        'populatePostAccountSelect', 'plTick', 'plCheck', 'plSlots', 'plGenerateBatch', 'buildPlannerPane', 'addNewProfile', 'doReplyToNotifications',
        'doReplyToMessages', 'collectEngagers', 'startBot', 'stopBot',
        'updateToggleButton', 'getCurrentSession', 'getProfileSession',
        'setAppPassword', 'hasAppPassword', 'safeAssign', 'refreshSessionFor', 'apiTick', 'checkRecurringPosts', 'xrpc', 'crossPost'
    ];
    const missing = requiredFunctions.filter(fn => typeof NS[fn] !== 'function');
    if (missing.length) { console.error('❌ دوال مفقودة:', missing.join(', ')); return; }
    console.log('✅ كل وحدات البوت جاهزة');

    // ✅ لا ينتظر <main> ولا #splash — يكفي وجود #root ومحتوى تفاعلي
    NS.waitForReactApp = async function (timeoutMs) {
        timeoutMs = timeoutMs || 20000;
        const start = Date.now();
        while (Date.now() - start < timeoutMs) {
            // على المواقع الأخرى (Facebook / Tumblr / Mastodon) يكفي وجود document.body
            if (!NS.IS_BSKY) {
                if (document.body) { await NS.sleep(1500); return true; }
                await NS.sleep(300);
                continue;
            }
            const root = document.getElementById('root');
            if (root && root.children.length > 0) {
                const hasContent =
                    document.querySelectorAll('button, [role="button"]').length > 5 ||
                    document.querySelectorAll('[data-testid^="feed-item"], [data-testid^="feedItem-by-"]').length > 0 ||
                    document.querySelectorAll('a[href^="/messages/"]').length > 0;
                if (hasContent) {
                    await NS.sleep(1500);
                    return true;
                }
            }
            await NS.sleep(300);
        }
        console.warn('⚠️ انتهت المهلة — سيتم التشغيل على أي حال');
        return false;
    };

    (async function startup() {
        try {
            await NS.waitForReactApp(20000);
            if (!NS.state.botStartedAt) { NS.state.botStartedAt = Date.now(); NS.forceSaveSettings(); }
            if (NS.IS_PANEL_SITE) NS.createDashboard();   // باقي المواقع: تشغيل صامت بدون لوحة
            NS.startApiLoop();                            // مهام API + Gemini من أي تبويب

            if (!NS.IS_BSKY) {
                if (NS.IS_PANEL_SITE) NS.setFooter('⚡ مهام API و Gemini تعمل من هذه الصفحة');
                console.log(`🧩 بوت بلو سكاي v${NS.version}: وضع API على ${location.hostname}`);
                return;
            }

            if (NS.state.paused) {
                NS.setFooter('⏸️ البوت موقوف — اضغط "تشغيل"');
                console.log('⏸️ البوت موقوف (محفوظ سابقاً)');
            } else {
                NS.botLoop();
            }
            NS.autoCheckUpdate();
            NS.checkUpdateOnInstall();
            if (NS.state.dryRun) {
                console.log('🧪 وضع التجربة مفعّل — لن ينفّذ البوت أي إجراء فعلي. ألغِه من تبويب 🎯 تفاعل.');
            }
            console.log(`🚀 بوت بلو سكاي v${NS.version} يعمل`);
            console.log('💡 Shift+B للوحة');
        } catch (e) {
            console.error('❌ فشل بدء التشغيل:', e);
            NS.captureError(e, 'startup');
        }
    })();

    window.addEventListener('beforeunload', () => {
        try { NS.loopGeneration++; NS.stopKeepAlive(); NS.clearSessions(); } catch (e) {}
    });
})();