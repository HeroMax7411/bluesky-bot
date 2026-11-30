// ==UserScript==
// @name         بوت إدارة بلو سكاي v1.0.25 PRO
// @name:en      Bluesky Bot Manager v1.0.25 PRO
// @namespace    https://github.com/HeroMax7411/bluesky-bot
// @version      1.0.25
// @description  بوت إدارة بلو سكاي الاحترافي - رد تلقائي + 30 ميزة
// @description:en Professional Bluesky bot - auto reply + 30 features
// @author       Sayed Alhlwani
// @homepageURL  https://sayedalhlwani.blogspot.com/
// @supportURL   https://github.com/HeroMax7411/bluesky-bot/issues
// @updateURL    https://raw.githubusercontent.com/HeroMax7411/bluesky-bot/main/bsky-bot.user.js
// @downloadURL  https://raw.githubusercontent.com/HeroMax7411/bluesky-bot/main/bsky-bot.user.js
// @match        https://bsky.app/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=bsky.app
// @grant        GM_setClipboard
// @grant        GM_notification
// @grant        GM_xmlhttpRequest
// @connect      api.open-meteo.com
// @connect      bsky.social
// @connect      api.github.com
// @connect      raw.githubusercontent.com
// @connect      api.telegram.org
// @connect      discord.com
// @connect      discordapp.com
// @run-at       document-end
// @noframes
// @connect      graph.facebook.com
// @connect      api.tumblr.com
// @connect      mastodon.social
// ==/UserScript==

/* ══════════════════════════════════════════════════════════════════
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

/* ═══════════════════ core ═══════════════════ */
(function () {
    'use strict';

    if (window.__BSKY && window.__BSKY.version === '1.0.25') return;

    const NS = window.__BSKY = window.__BSKY || {};

    NS.version = '1.0.25';
    NS.GITHUB_REPO = 'HeroMax7411/bluesky-bot';
    NS.GITHUB_ISSUES_URL = `https://github.com/${NS.GITHUB_REPO}/issues/new`;
    NS.DEV_URL = 'https://sayedalhlwani.blogspot.com/';
    NS.DONATE_URL = 'https://ko-fi.com/heromax7411';
    NS.APP_PASSWORD_URL = 'https://bsky.app/settings/app-passwords';

    NS.STORAGE_KEY = 'bsky_bot_v75_settings';
    NS.STATS_KEY = 'bsky_bot_v75_stats';
    NS.PROFILES_KEY = 'bsky_bot_v75_profiles';
    NS.ERROR_LOG_KEY = 'bsky_bot_error_log_v1';
    NS.PANEL_ID = 'bsky-bot-v75';
    NS.SECURITY_MODE = 'hardened';

    NS.mediaBlobs = new Map();
    NS.MAX_MEDIA_BLOBS = 10;

    NS.sleep = ms => new Promise(r => setTimeout(r, ms));
    NS.rand = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;
    NS.todayStr = () => new Date().toISOString().slice(0, 10);
    NS.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g,
        c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

    // حماية من Prototype Pollution
    const BLOCKED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
    NS.safeAssign = function (target, ...sources) {
        if (!target || typeof target !== 'object') target = {};
        for (const src of sources) {
            if (!src || typeof src !== 'object') continue;
            for (const key of Object.keys(src)) {
                if (BLOCKED_KEYS.has(key)) continue;
                try { target[key] = src[key]; } catch (e) {}
            }
        }
        return target;
    };

    NS.notify = function (title, text) {
        try {
            if (typeof GM_notification === 'function') {
                GM_notification({ title, text, timeout: 4000 });
            }
        } catch (e) {}
    };

    // ✅ طلبات الشبكة عبر GM_xmlhttpRequest (تتجاوز CSP/CORS الخاصة بالصفحة) مع بديل fetch
    NS.http = function (url, opts) {
        opts = opts || {};
        if (typeof GM_xmlhttpRequest !== 'function') return fetch(url, opts);
        return new Promise((resolve, reject) => {
            try {
                GM_xmlhttpRequest({
                    method: opts.method || 'GET', url,
                    headers: opts.headers || {},
                    data: opts.body,
                    responseType: 'text', timeout: 30000,
                    onload: r => resolve({
                        ok: r.status >= 200 && r.status < 300, status: r.status,
                        text: async () => r.responseText || '',
                        json: async () => JSON.parse(r.responseText || 'null')
                    }),
                    onerror: () => reject(new Error('خطأ في الشبكة')),
                    ontimeout: () => reject(new Error('انتهت مهلة الطلب'))
                });
            } catch (e) { reject(e); }
        });
    };

    // ✅ Facets للروابط والهاشتاجات (بدونها تُنشر كنص عادي غير قابل للنقر)
    NS.buildFacets = function (text) {
        const enc = new TextEncoder(), facets = [];
        const bi = i => enc.encode(text.slice(0, i)).length;
        let m;
        const urlRx = /https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]}،؛]/g;
        while ((m = urlRx.exec(text))) {
            facets.push({ index: { byteStart: bi(m.index), byteEnd: bi(m.index + m[0].length) },
                features: [{ $type: 'app.bsky.richtext.facet#link', uri: m[0] }] });
        }
        const tagRx = /(^|\s)(#[^\s#.,;:!?'"()\[\]{}،؛]+)/g;
        while ((m = tagRx.exec(text))) {
            const start = m.index + m[1].length, tag = m[2].slice(1);
            if (!tag || tag.length > 64) continue;
            facets.push({ index: { byteStart: bi(start), byteEnd: bi(start + m[2].length) },
                features: [{ $type: 'app.bsky.richtext.facet#tag', tag }] });
        }
        return facets;
    };

    let errorLog = [];
    try {
        errorLog = JSON.parse(localStorage.getItem(NS.ERROR_LOG_KEY) || '[]');
        if (!Array.isArray(errorLog)) errorLog = [];
    } catch (e) { errorLog = []; }
    NS.errorLog = errorLog;

    NS.saveErrorLog = function () {
        try {
            NS.errorLog = NS.errorLog.slice(-50);
            localStorage.setItem(NS.ERROR_LOG_KEY, JSON.stringify(NS.errorLog));
        } catch (e) {}
    };

    NS.captureError = function (err, context) {
        try {
            const entry = {
                t: Date.now(), version: NS.version,
                message: 'Unknown', stack: '',
                context: String(context || '').slice(0, 200),
                handle: ''
            };
            if (err) {
                try { entry.message = String(err.message || err).slice(0, 500); } catch (e) {}
                try { entry.stack = String(err.stack || '').slice(0, 1500); } catch (e) {}
            }
            NS.errorLog.push(entry);
            NS.saveErrorLog();
            if (NS.notifyError) NS.notifyError(entry.message);
            console.error('🔴 خطأ:', entry);
        } catch (f) {}
    };

    // أُزيل 'is not a function' و 'Cannot read properties of undefined' حتى لا تُخفى أخطاء حقيقية
    const IGNORED_ERRORS = [
        'Script error', 'ResizeObserver loop', 'Non-Error promise rejection',
        'Load failed', 'NetworkError', 'Failed to fetch', 'AbortError',
        'Extension context invalidated', 'message channel closed',
        'A listener indicated an asynchronous response'
    ];

    const isIgnoredError = msg => !msg ? false : IGNORED_ERRORS.some(ig => String(msg).includes(ig));

    const isFromOurScript = err => {
        try {
            const stack = String((err && err.stack) || '');
            if (!stack) return false;
            return /__BSKY|bsky-bot|userscript|at NS\./.test(stack);
        } catch (e) { return false; }
    };

    window.addEventListener('error', ev => {
        try {
            let errObj = ev && ev.error ? ev.error : (ev && ev.message ? new Error(String(ev.message)) : null);
            if (!errObj) return;
            const msg = String(errObj.message || errObj);
            if (isIgnoredError(msg) || !isFromOurScript(errObj)) return;
            NS.captureError(errObj, 'global error');
        } catch (e) {}
    }, true);

    window.addEventListener('unhandledrejection', ev => {
        try {
            if (!ev || !ev.reason) return;
            const msg = String((ev.reason && ev.reason.message) || ev.reason);
            if (isIgnoredError(msg) || !isFromOurScript(ev.reason)) return;
            NS.captureError(ev.reason, 'unhandled rejection');
        } catch (e) {}
    }, true);

    NS.renderErrorTab = function () {
        const c = document.getElementById('b11-error-count');
        if (c) c.innerHTML = `📊 عدد الأخطاء: <b style="color:#ef4444">${NS.errorLog.length}</b>`;
        const l = document.getElementById('b11-error-list');
        if (!l) return;
        if (!NS.errorLog.length) {
            l.innerHTML = '<div style="color:#22c55e;text-align:center;padding:10px;">✅ لا توجد أخطاء</div>';
            return;
        }
        l.innerHTML = NS.errorLog.slice(-20).reverse().map(e => `
            <div style="background:#1a0f0f;padding:6px;border-radius:4px;margin:4px 0;border-right:3px solid #ef4444;">
                <div style="color:#fbbf24;font-size:10px;">${new Date(e.t).toLocaleTimeString('ar-EG')}</div>
                <div style="color:#fca5a5;margin:3px 0;word-break:break-all;font-size:10px;">${NS.esc(e.message.slice(0, 120))}</div>
            </div>
        `).join('');
    };

    NS.reportErrorToGitHub = function () {
        const errors = NS.errorLog.slice(-5);
        if (!errors.length) { alert('✅ لا توجد أخطاء'); return; }
        const title = encodeURIComponent(`[Bug] v${NS.version} - ${errors[0].message.slice(0, 60)}`);
        const body = encodeURIComponent(
            `## 🐛 تقرير خطأ\n\n**الإصدار:** v${NS.version}\n**التاريخ:** ${new Date().toLocaleString('ar-EG')}\n\n` +
            `> ⚠️ تم إزالة معرّف الحساب تلقائياً لأسباب أمنية. راجع البيانات قبل النشر.\n\n---\n\n` +
            errors.map((e, i) => `### خطأ #${i + 1}\n- **الرسالة:** \`${e.message}\`\n- **السياق:** ${e.context}\n${e.stack ? `- **Stack:**\n\`\`\`\n${e.stack}\n\`\`\`` : ''}`).join('\n\n')
        );
        window.open(`${NS.GITHUB_ISSUES_URL}?title=${title}&body=${body}&labels=bug`, '_blank');
    };

    NS.exportErrorLog = function () {
        const blob = new Blob([JSON.stringify(NS.errorLog, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `bsky-errors-${NS.todayStr()}.json`;
        a.click();
    };

    NS.clearErrorLog = function () {
        if (!confirm('مسح جميع الأخطاء؟')) return;
        NS.errorLog = [];
        NS.saveErrorLog();
        NS.renderErrorTab();
    };

    NS.defaultState = {
        autoLike: false, autoFollow: false, autoUnfollow: false, autoReply: false,
        autoFollowBack: false, autoLikeCommenters: false, autoReplyNotifications: false,
        autoReplyMessages: false, autoRepost: false,

        navEnabled: true,
        navPages: ['/', '/notifications', '/messages'],
        navStayMin: 3, navStayMax: 6,

        messageReplyText: "شكراً على رسالتك! سأرد عليك قريباً 🙏\nأهلاً بك! كيف يمكنني مساعدتك؟",
        customReplyText: "منشور رائع! ✨\nتفاعل جميل 🌟\nشكراً على المشاركة 🙏",
        replyTextOnly: "منشور رائع! ✨\nكلام جميل 🌟\nGreat post! 👍",
        replyWithImage: "صورة جميلة! 📸\nإبداع رائع! 🎨\nNice shot! 📷",
        repostKeywords: "",

        blacklistWords: "spam\ncrypto\nnft\nاعلانات",
        keywordFilter: "",
        useKeywordFilter: false,
        skipNoAvatar: false,
        onlyArabic: false,
        languageFilter: "",

        scheduleEnabled: false,
        scheduleStart: 9, scheduleEnd: 23,

        dailyLimitsEnabled: true,
        dailyLimitLikes: 300, dailyLimitFollows: 100, dailyLimitReplies: 100,
        dailyLimitMessages: 50, dailyLimitPosts: 10, dailyLimitReposts: 50,
        dailyLimitFollows21: 50,
        dailyCounters: {},

        humanBreakEnabled: true,
        humanBreakEveryMin: 15, humanBreakEveryMax: 25,
        breakDurationMin: 3, breakDurationMax: 7,
        actionCounter: 0,

        scheduledPosts: [],
        blueskyAppPassword: '',
        encryptPasswords: true,

        useTemplateVars: false,
        calendarEnabled: false,
        calendar: { sun: "", mon: "", tue: "", wed: "", thu: "", fri: "", sat: "" },
        sentimentAnalysis: false,
        trackUnfollowers: true,
        knownFollowers: [],
        followEngagers: false,
        engagerQueue: [],
        engagerAttempts: {},
        weatherPosts: false, weatherCity: "Cairo",
        lastWeatherCheck: 0,
        weatherLat: 30.0444, weatherLon: 31.2357,
        abTesting: false, replyPerf: {},
        autoHashtags: false,
        hashtagMap: "تصوير:photography,art\nبرمجة:javascript,coding\nرياضة:sports",
        defaultHashtags: "",
        worldEvents: false,
        mlPreferences: false, actionPerf: {},

        // ── v1.0.25: API / أتمتة / محتوى / حماية ──
        apiMode: false,
        apiFeedUri: 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.generator/whats-hot',
        apiPerRunLikes: 5,
        kwEnabled: false, kwQueries: '', kwLike: true, kwFollow: false, kwMaxPerRun: 5, kwEveryMin: 10, kwIdx: 0,
        apiUnfollow: false, apiUnfollowMax: 10, apiUnfollowGraceDays: 3, whitelist: '', dailyLimitUnfollows: 50,
        autoSafety: true, rampUp: true, botStartedAt: 0, safetyPauseUntil: 0, safetyReason: '',
        bestRepostEnabled: false, bestRepostEveryDays: 7, bestRepostMinDays: 30, bestRepostLast: 0, bestReposted: [],
        modEnabled: false, modKeywords: '', modNoAvatar: false, modMinAgeDays: 7, modAction: 'mute', modMaxPerRun: 5, modDone: [],
        recurring: [],
        rssEnabled: false, rssUrl: '', rssIntervalMin: 60, rssTemplate: '{title}\n\n{link}', rssSeen: [], rssInit: false,
        notifyEnabled: false, notifyMentions: true, notifyFollows: false, notifyErrors: true, notifySeenAt: '', secrets: {},
        growth: [], trackGrowth: true,

        autoUpdateCheck: true,

        likeRatio: 100, followRatio: 100,
        dryRun: true,
        rateLimitPerMin: 8,
        paused: false,
        processedLikes: [], processedFollows: [], processedFollowBacks: [],
        processedCommentLikes: [], processedNotifReplies: [], processedMessages: [],
        processedReposts: [], processedPosts: [],
        unfollowedUsers: [], activityLog: [],
        theme: 'dark', autoScroll: true,
        resetMemoryEveryMin: 60,
        stuckThreshold: 3,
        fastCycleMs: 4000,
        lastClickResult: '',
        myHandle: '',
        panelSize: { w: 400, h: 600 },
        collapsed: false,
    };

    let savedRaw = null;
    try { savedRaw = localStorage.getItem(NS.STORAGE_KEY); } catch (e) {}
    let savedObj = {};
    try { savedObj = JSON.parse(savedRaw || '{}') || {}; } catch (e) {}

    // نسخة عميقة من الافتراضي حتى لا تتشارك الكائنات المتداخلة مع defaultState
    NS.state = NS.safeAssign({}, JSON.parse(JSON.stringify(NS.defaultState)), savedObj);

    if (savedRaw === null) NS.state.collapsed = false;

    ['unfollowedUsers','processedLikes','processedFollows','processedFollowBacks',
     'processedCommentLikes','processedNotifReplies','processedMessages','processedReposts',
     'processedPosts','activityLog','scheduledPosts','knownFollowers','engagerQueue','bestReposted','modDone','recurring','rssSeen','growth']
        .forEach(k => { if (!Array.isArray(NS.state[k])) NS.state[k] = []; });

    ['dailyCounters','replyPerf','actionPerf','engagerAttempts','calendar','panelSize','secrets']
        .forEach(k => { if (!NS.state[k] || typeof NS.state[k] !== 'object') NS.state[k] = k === 'calendar' ? Object.assign({}, NS.defaultState.calendar) : (k === 'panelSize' ? { w: 400, h: 600 } : {}); });

    let savedStats = null;
    try { savedStats = JSON.parse(localStorage.getItem(NS.STATS_KEY) || 'null'); } catch (e) { savedStats = null; }
    NS.stats = savedStats || {
        likes: 0, follows: 0, unfollows: 0, replies: 0, followBacks: 0,
        commentLikes: 0, notifReplies: 0, messageReplies: 0, posts: 0,
        reposts: 0, engagerFollows: 0, history: []
    };
    if (!Array.isArray(NS.stats.history)) NS.stats.history = [];

    try { NS.profiles = JSON.parse(localStorage.getItem(NS.PROFILES_KEY) || '[]'); } catch (e) { NS.profiles = []; }
    if (!Array.isArray(NS.profiles)) NS.profiles = [];
    NS.profiles = NS.profiles.filter(p => p && typeof p === 'object' && typeof (p.handle || (p.settings && p.settings.myHandle) || '') === 'string');
    NS.activeProfileIdx = NS.profiles.findIndex(p =>
        !!NS.state.myHandle && String(p.handle || (p.settings && p.settings.myHandle) || '').toLowerCase() === String(NS.state.myHandle).toLowerCase());

    NS.loopGeneration = 0;
    NS.activeLoopId = null;
    NS.lastMemoryReset = Date.now();
    NS.cyclesWithoutAction = 0;
    NS.actionTimestamps = [];
    NS.scrollCache = { el: null, ts: 0, path: '' };
    NS.cachedWeather = null;
    NS.handleDetectionAttempts = 0;
    NS.pageArrivedAt = Date.now();

    let saveScheduled = false;

    NS.saveSettings = function () {
        if (saveScheduled) return;
        saveScheduled = true;
        setTimeout(NS.forceSaveSettings, 400);
    };

    NS.forceSaveSettings = function () {
        saveScheduled = false;
        ['processedLikes','processedFollows','processedFollowBacks','processedCommentLikes',
         'processedNotifReplies','processedMessages','processedReposts','processedPosts','engagerQueue']
            .forEach(k => { if (Array.isArray(NS.state[k])) NS.state[k] = NS.state[k].slice(-2000); });
        if (Array.isArray(NS.state.unfollowedUsers)) NS.state.unfollowedUsers = NS.state.unfollowedUsers.slice(-300);
        if (Array.isArray(NS.state.activityLog)) NS.state.activityLog = NS.state.activityLog.slice(-500);
        if (Array.isArray(NS.state.knownFollowers)) NS.state.knownFollowers = NS.state.knownFollowers.slice(-2000);
        if (Array.isArray(NS.state.rssSeen)) NS.state.rssSeen = NS.state.rssSeen.slice(-500);
        if (Array.isArray(NS.state.bestReposted)) NS.state.bestReposted = NS.state.bestReposted.slice(-200);
        if (Array.isArray(NS.state.modDone)) NS.state.modDone = NS.state.modDone.slice(-500);
        if (Array.isArray(NS.state.growth)) NS.state.growth = NS.state.growth.slice(-365);

        if (Array.isArray(NS.state.scheduledPosts)) {
            NS.state.scheduledPosts = NS.state.scheduledPosts.map(p => {
                const copy = {};
                for (const k in p) { if (k !== 'mediaBlob') copy[k] = p[k]; }
                return copy;
            }).slice(-100);
        }
        try { localStorage.setItem(NS.STORAGE_KEY, JSON.stringify(NS.state)); } catch (e) {}
    };

    NS.saveStats = function () {
        NS.stats.history = NS.stats.history.slice(-90);
        try { localStorage.setItem(NS.STATS_KEY, JSON.stringify(NS.stats)); } catch (e) {}
    };

    NS.saveProfiles = function () {
        try { localStorage.setItem(NS.PROFILES_KEY, JSON.stringify(NS.profiles)); } catch (e) {}
    };

    NS.bumpStat = function (key, inc) {
        inc = inc || 1;
        NS.stats[key] = (NS.stats[key] || 0) + inc;
        const t = NS.todayStr();
        let day = NS.stats.history.find(h => h.d === t);
        if (!day) {
            day = { d: t, likes: 0, follows: 0, unfollows: 0, replies: 0, followBacks: 0,
                    commentLikes: 0, notifReplies: 0, messageReplies: 0, posts: 0,
                    reposts: 0, engagerFollows: 0 };
            NS.stats.history.push(day);
        }
        day[key] = (day[key] || 0) + inc;
        NS.saveStats();
        NS.updateStatsUI();
        if (NS.state.mlPreferences) NS.trackActionPerf(key);
    };

    NS.trackActionPerf = function (key) {
        const hour = new Date().getHours();
        if (!NS.state.actionPerf[key]) NS.state.actionPerf[key] = {};
        NS.state.actionPerf[key][hour] = (NS.state.actionPerf[key][hour] || 0) + 1;
        NS.saveSettings();
    };

    NS.getBestHour = function () {
        const totals = {};
        Object.values(NS.state.actionPerf).forEach(hours => {
            Object.entries(hours).forEach(([h, c]) => { totals[h] = (totals[h] || 0) + c; });
        });
        let best = 0, bestCount = 0;
        for (let h = 0; h < 24; h++) {
            if ((totals[h] || 0) > bestCount) { bestCount = totals[h]; best = h; }
        }
        return { hour: best, count: bestCount };
    };

    let logDirty = false, logRenderScheduled = false;
    NS.pushLog = function (type, detail) {
        NS.state.activityLog.push({ t: Date.now(), type, detail });
        if (NS.safetyObserve) NS.safetyObserve(type);
        NS.saveSettings();
        logDirty = true;
        if (!logRenderScheduled) {
            logRenderScheduled = true;
            requestAnimationFrame(() => {
                logRenderScheduled = false;
                const pane = document.querySelector('.b11-pane[data-p="log"]');
                if (logDirty && pane && pane.style.display !== 'none') {
                    logDirty = false;
                    NS.renderLog();
                }
            });
        }
    };

    NS.rateCheck = function () {
        const now = Date.now();
        NS.actionTimestamps = NS.actionTimestamps.filter(t => now - t < 60000);
        const limit = Math.max(1, Math.min(60, Number(NS.state.rateLimitPerMin) || 1));
        return NS.actionTimestamps.length < limit;
    };

    NS.rateRecord = function () { NS.actionTimestamps.push(Date.now()); };

    NS.getDailyCounters = function () {
        const today = NS.todayStr();
        if (!NS.state.dailyCounters || NS.state.dailyCounters.date !== today) {
            NS.state.dailyCounters = {
                date: today, likes: 0, follows: 0, replies: 0, messages: 0,
                posts: 0, followBacks: 0, commentLikes: 0, notifReplies: 0,
                reposts: 0, engagerFollows: 0
            };
            NS.forceSaveSettings();
        }
        return NS.state.dailyCounters;
    };

    NS.dailyCheck = function (key) {
        if (!NS.state.dailyLimitsEnabled) return true;
        const c = NS.getDailyCounters();
        const limits = {
            likes: NS.state.dailyLimitLikes, follows: NS.state.dailyLimitFollows,
            replies: NS.state.dailyLimitReplies, messages: NS.state.dailyLimitMessages,
            posts: NS.state.dailyLimitPosts, reposts: NS.state.dailyLimitReposts,
            engagerFollows: NS.state.dailyLimitFollows21,
            unfollows: NS.state.dailyLimitUnfollows,
        };
        // مفاتيح بلا حد مخصص (followBacks / commentLikes / notifReplies) لا تُحجب
        if (!(key in limits)) return true;
        let limit = Number(limits[key]);
        if (!Number.isFinite(limit) || limit < 0) return false;
        // تسخين تدريجي (لا يشمل المنشورات)
        if (key !== 'posts' && NS.rampFactor) limit = Math.max(1, Math.floor(limit * NS.rampFactor()));
        return (Number(c[key]) || 0) < limit;
    };

    NS.dailyIncrement = function (key, inc) {
        const c = NS.getDailyCounters();
        c[key] = (c[key] || 0) + (inc || 1);
        NS.forceSaveSettings();
    };

    NS.isWithinSchedule = function () {
        if (!NS.state.scheduleEnabled) return true;
        const h = new Date().getHours();
        const s = Number(NS.state.scheduleStart) || 0;
        const e = Number(NS.state.scheduleEnd) || 24;
        return s <= e ? (h >= s && h < e) : (h >= s || h < e);
    };

    let keepAliveWorker = null, keepAliveURL = null;
    NS.startKeepAlive = function () {
        try {
            if (keepAliveWorker) return;
            const blob = new Blob(['setInterval(()=>postMessage("p"),30000)'], { type: 'text/javascript' });
            keepAliveURL = URL.createObjectURL(blob);
            keepAliveWorker = new Worker(keepAliveURL);
            keepAliveWorker.onmessage = () => {};
        } catch (e) {}
    };
    NS.stopKeepAlive = function () {
        try {
            if (keepAliveWorker) { keepAliveWorker.terminate(); keepAliveWorker = null; }
            if (keepAliveURL) { URL.revokeObjectURL(keepAliveURL); keepAliveURL = null; }
        } catch (e) {}
    };
    NS.startKeepAlive();

    NS.sleepGen = async function (ms, myGen) {
        const end = Date.now() + ms;
        while (Date.now() < end) {
            if (myGen !== undefined && myGen !== NS.loopGeneration) return false;
            await NS.sleep(Math.min(150, end - Date.now()));
        }
        return true;
    };

    console.log(`📦 core محمّل - v${NS.version}`);
})();

/* ═══════════════════ vault — التشفير وإدارة الجلسات ═══════════════════ */
(function () {
    'use strict';
    const NS = window.__BSKY;
    if (!NS) { console.error('❌ vault'); return; }

    const DEVICE_KEY_STORAGE = 'bsky_device_key_v2';
    const SALT_STORAGE = 'bsky_vault_salt_v2';
    const PBKDF2_ITER = 250000;
    const IV_LEN = 12;
    const SESSION_TTL_MS = 100 * 60 * 1000;

    let keyPromise = null;
    const memoryFallback = {};

    const u8ToB64 = u8 => {
        let bin = '';
        for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
        return btoa(bin);
    };
    const b64ToU8 = b64 => {
        const bin = atob(b64);
        const u8 = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        return u8;
    };

    function getOrCreate(name, len) {
        try {
            const v = localStorage.getItem(name);
            if (v) return b64ToU8(v);
            const arr = new Uint8Array(len);
            crypto.getRandomValues(arr);
            localStorage.setItem(name, u8ToB64(arr));
            return arr;
        } catch (e) {
            if (!memoryFallback[name]) {
                const arr = new Uint8Array(len);
                crypto.getRandomValues(arr);
                memoryFallback[name] = arr;
            }
            return memoryFallback[name];
        }
    }

    async function getKey() {
        if (!keyPromise) {
            keyPromise = (async () => {
                const deviceKey = getOrCreate(DEVICE_KEY_STORAGE, 32);
                const salt = getOrCreate(SALT_STORAGE, 16);
                const base = await crypto.subtle.importKey('raw', deviceKey, 'PBKDF2', false, ['deriveKey']);
                return crypto.subtle.deriveKey(
                    { name: 'PBKDF2', salt, iterations: PBKDF2_ITER, hash: 'SHA-256' },
                    base,
                    { name: 'AES-GCM', length: 256 },
                    false,
                    ['encrypt', 'decrypt']
                );
            })();
        }
        return keyPromise;
    }

    // فك تشفير قديم بصيغة XOR (للتوافق فقط — قراءة فقط)
    const LEGACY_XOR_KEY = 'bsky-v75-pro-key-2026';
    function legacyXorDecrypt(enc) {
        try {
            const bytes = b64ToU8(enc.slice(4));
            const keyBytes = new TextEncoder().encode(LEGACY_XOR_KEY);
            const out = new Uint8Array(bytes.length);
            for (let i = 0; i < bytes.length; i++) out[i] = bytes[i] ^ keyBytes[i % keyBytes.length];
            return new TextDecoder().decode(out);
        } catch (e) { return ''; }
    }

    async function encrypt(plain) {
        if (!plain) return '';
        const key = await getKey();
        const iv = crypto.getRandomValues(new Uint8Array(IV_LEN));
        const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(String(plain)));
        const combined = new Uint8Array(IV_LEN + ct.byteLength);
        combined.set(iv, 0);
        combined.set(new Uint8Array(ct), IV_LEN);
        return 'V2:' + u8ToB64(combined);
    }

    // دالة فك التشفير خاصة — لا تُعرَّض على NS
    const _decrypt = async function (enc) {
        if (!enc) return '';
        if (enc.startsWith('ENC:')) return legacyXorDecrypt(enc);
        if (!enc.startsWith('V2:')) return '';
        try {
            const key = await getKey();
            const combined = b64ToU8(enc.slice(3));
            const iv = combined.slice(0, IV_LEN);
            const ct = combined.slice(IV_LEN);
            const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
            return new TextDecoder().decode(pt);
        } catch (e) {
            console.error('فشل فك التشفير');
            return '';
        }
    };

    NS.encrypt = encrypt;

    // أسرار التنبيهات (Telegram/Discord) — تُشفَّر وفك تشفيرها يبقى داخل هذه الوحدة
    NS.hasSecret = name => !!(NS.state.secrets && NS.state.secrets[name]);
    NS.setSecret = async function (name, plain) {
        if (!NS.state.secrets || typeof NS.state.secrets !== 'object') NS.state.secrets = {};
        NS.state.secrets[name] = plain ? await encrypt(String(plain)) : '';
        NS.forceSaveSettings();
    };
    let notifyChain = Promise.resolve();
    NS.notifyExternal = function (text, force) {
        if (!force && !NS.state.notifyEnabled) return Promise.resolve(false);
        const job = notifyChain.then(async () => {
            let sent = false;
            try {
                const sec = NS.state.secrets || {};
                const tg = await _decrypt(sec.tgToken), chat = await _decrypt(sec.tgChat);
                if (tg && chat && /^[0-9]+:[A-Za-z0-9_-]+$/.test(tg)) {
                    const r = await NS.http(`https://api.telegram.org/bot${tg}/sendMessage`, {
                        method: 'POST', headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ chat_id: chat, text: String(text).slice(0, 3500) })
                    });
                    sent = sent || r.ok;
                }
                const dh = await _decrypt(sec.discord);
                if (dh && /^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(dh)) {
                    const r = await NS.http(dh, {
                        method: 'POST', headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ content: String(text).slice(0, 1900) })
                    });
                    sent = sent || r.ok;
                }
            } catch (e) {}
            await NS.sleep(1200);
            return sent;
        });
        notifyChain = job.catch(() => {});
        return job;
    };

    NS.hasAppPassword = function () {
        return !!(NS.state.blueskyAppPassword && String(NS.state.blueskyAppPassword).length > 0);
    };

    NS.setAppPassword = async function (plain) {
        plain = String(plain || '').trim();
        if (!plain) { NS.state.blueskyAppPassword = ''; NS.forceSaveSettings(); return; }
        NS.state.blueskyAppPassword = await encrypt(plain);
        NS.forceSaveSettings();
    };

    // ═══ الجلسات (خاصة) ═══
    const _accountSessions = Object.create(null);

    async function createSession(handle, pass) {
        if (!handle) throw new Error('اسم الحساب فارغ');
        if (!pass) throw new Error('كلمة المرور فارغة');
        const res = await NS.http('https://bsky.social/xrpc/com.atproto.server.createSession', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ identifier: handle, password: pass })
        });
        if (!res.ok) {
            const txt = await res.text().catch(() => '');
            throw new Error(`فشل تسجيل الدخول (${res.status}) ${txt.slice(0, 80)}`);
        }
        const s = await res.json();
        const session = {
            accessJwt: s.accessJwt, refreshJwt: s.refreshJwt, did: s.did,
            handle, expiresAt: Date.now() + SESSION_TTL_MS
        };
        _accountSessions[handle] = session;
        return session;
    }

    async function refreshSessionFor(handle) {
        const cached = _accountSessions[handle];
        if (!cached || !cached.refreshJwt) throw new Error('لا توجد جلسة');
        const res = await NS.http('https://bsky.social/xrpc/com.atproto.server.refreshSession', {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${cached.refreshJwt}` }
        });
        if (!res.ok) throw new Error('refresh failed ' + res.status);
        const s = await res.json();
        const session = {
            accessJwt: s.accessJwt, refreshJwt: s.refreshJwt, did: s.did,
            handle, expiresAt: Date.now() + SESSION_TTL_MS
        };
        _accountSessions[handle] = session;
        return session;
    }

    // ✅ كانت مفقودة وتُستدعى من actions عند 401
    NS.refreshSessionFor = refreshSessionFor;

    NS.getCurrentSession = async function () {
        const enc = NS.state.blueskyAppPassword || '';
        if (!enc) throw new Error('لا توجد كلمة مرور محفوظة');
        const handle = NS.state.myHandle;
        if (!handle) throw new Error('اسم الحساب غير محدد');
        const c = _accountSessions[handle];
        if (c && c.accessJwt && Date.now() < c.expiresAt) return c;
        const pass = await _decrypt(enc);
        if (!pass) throw new Error('فشل فك تشفير كلمة المرور');
        return createSession(handle, pass);
    };

    NS.getProfileSession = async function (profileIdx) {
        const p = NS.profiles[profileIdx];
        if (!p) throw new Error('حساب غير موجود');
        const handle = p.handle || (p.settings && p.settings.myHandle) || '';
        const enc = p.appPassword || (p.settings && p.settings.blueskyAppPassword) || '';
        if (!handle) throw new Error('اسم الحساب فارغ');
        if (!enc) throw new Error('كلمة المرور مفقودة');
        const c = _accountSessions[handle];
        if (c && c.accessJwt && Date.now() < c.expiresAt) return c;
        const pass = await _decrypt(enc);
        if (!pass) throw new Error('فشل فك تشفير كلمة المرور');
        return createSession(handle, pass);
    };

    NS.clearSessions = function () {
        for (const k of Object.keys(_accountSessions)) delete _accountSessions[k];
    };

    NS.uploadBlob = async function (accessJwt, file, handleForRefresh) {
        if (!file || !(file instanceof Blob)) throw new Error('ملف غير صالح');
        if (file.size <= 0) throw new Error('الملف فارغ');
        if (file.size > 100 * 1024 * 1024) throw new Error('الملف أكبر من 100 MB');
        if (file.type && !/^(image\/|video\/)/i.test(file.type)) throw new Error('نوع الوسائط غير مدعوم');
        const doUpload = async jwt => NS.http('https://bsky.social/xrpc/com.atproto.repo.uploadBlob', {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${jwt}`, 'Content-Type': file.type || 'application/octet-stream' },
            body: file
        });
        let res = await doUpload(accessJwt);
        if (res.status === 401 && handleForRefresh) {
            const s = await refreshSessionFor(handleForRefresh);
            res = await doUpload(s.accessJwt);
        }
        if (!res.ok) throw new Error('فشل رفع الملف: HTTP ' + res.status);
        const j = await res.json();
        if (!j.blob) throw new Error('استجابة غير صالحة');
        return j.blob;
    };

    console.log('📦 vault محمّل — AES-GCM 256 + PBKDF2');
})();


/* ═══════════════════ dom — أدوات DOM ═══════════════════ */
(function () {
    'use strict';
    const NS = window.__BSKY;
    if (!NS) { console.error('❌ dom'); return; }

    NS.isArabicText = function (text) {
        if (!text) return false;
        const arabic = (text.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g) || []).length;
        const total = text.replace(/[^a-zA-Z\u0600-\u06FF]/g, '').length;
        return total > 0 && (arabic / total) > 0.3;
    };

    NS.matchesLanguage = function (text) {
        const raw = String(NS.state.languageFilter || '').trim().toLowerCase();
        if (!raw) return true;
        const aliases = {
            ar: 'ar', arabic: 'ar', 'عربي': 'ar',
            en: 'en', english: 'en',
            fr: 'fr', french: 'fr',
            de: 'de', german: 'de',
            es: 'es', spanish: 'es',
            it: 'it', italian: 'it',
            pt: 'pt', portuguese: 'pt',
            tr: 'tr', turkish: 'tr',
            ru: 'ru', russian: 'ru'
        };
        const lang = aliases[raw] || raw;
        const t = String(text || '');
        if (!t.trim()) return false;
        if (lang === 'ar') return NS.isArabicText(t);
        const patterns = {
            en: /[A-Za-z]/,
            fr: /[A-Za-zÀ-ÿ]/,
            de: /[A-Za-zÄÖÜäöüß]/,
            es: /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/,
            it: /[A-Za-zÀ-ÖØ-öø-ÿ]/,
            pt: /[A-Za-zÀ-ÖØ-öø-ÿ]/,
            tr: /[A-Za-zÇĞİÖŞÜçğıöşü]/,
            ru: /[А-Яа-яЁё]/
        };
        const rx = patterns[lang];
        return rx ? rx.test(t) : true;
    };

    NS.parseList = s => String(s || '').split(/[\n,،]/).map(w => w.trim().toLowerCase()).filter(Boolean);

    NS.containsBlacklisted = function (text) {
        const list = NS.parseList(NS.state.blacklistWords);
        if (!list.length) return false;
        const low = String(text || '').toLowerCase();
        return list.some(w => low.includes(w));
    };

    NS.matchesKeywords = function (text) {
        if (!NS.state.useKeywordFilter) return true;
        const list = NS.parseList(NS.state.keywordFilter);
        if (!list.length) return true;
        const low = String(text || '').toLowerCase();
        return list.some(w => low.includes(w));
    };

    NS.hasAvatar = function (container) {
        if (!container) return false;
        for (const img of container.querySelectorAll('img')) {
            const src = img.getAttribute('src') || '';
            if (!src || src.includes('default-avatar') || src.includes('/default')) continue;
            if (/avatar/i.test(src)) return true;
        }
        return false;
    };

    NS.postHasImage = function (container) {
        if (!container) return false;
        return container.querySelectorAll('img[src*="cdn.bsky.app"], img[src*="bsky"]').length > 0;
    };

    NS.postHasVideo = function (container) {
        if (!container) return false;
        return container.querySelectorAll('video').length > 0;
    };

    const POSITIVE_WORDS = ['رائع','جميل','ممتاز','شكراً','شكرا','أحب','حب','سعيد','فرح','مبدع','إبداع','تحفة','Nice','great','love','amazing','awesome','happy','good'];
    const NEGATIVE_WORDS = ['سيء','حزين','غاضب','كره','مؤلم','فاشل','صعب','سيئة','terrible','sad','angry','hate','awful','bad'];

    NS.analyzeSentiment = function (text) {
        if (!text) return 'neutral';
        const low = text.toLowerCase();
        let pos = 0, neg = 0;
        POSITIVE_WORDS.forEach(w => { if (low.includes(w.toLowerCase())) pos++; });
        NEGATIVE_WORDS.forEach(w => { if (low.includes(w.toLowerCase())) neg++; });
        if (pos > neg) return 'positive';
        if (neg > pos) return 'negative';
        return 'neutral';
    };

    NS.applyTemplateVars = function (template, ctx) {
        if (!NS.state.useTemplateVars) return template;
        return template
            .replace(/\{name\}/g, ctx.name || 'صديقي')
            .replace(/\{handle\}/g, ctx.handle || '')
            .replace(/\{post\}/g, (ctx.post || '').slice(0, 60))
            .replace(/\{time\}/g, new Date().toLocaleTimeString('ar-EG'))
            .replace(/\{date\}/g, NS.todayStr());
    };

    NS.generateHashtags = function (text) {
        if (!NS.state.autoHashtags) return '';
        const found = new Set();

        String(NS.state.defaultHashtags || '')
            .split(/[\s,،]+/).map(t => t.trim().replace(/^#/, '')).filter(Boolean)
            .forEach(t => found.add(t));

        const map = {};
        String(NS.state.hashtagMap || '').split('\n').forEach(line => {
            const idx = line.indexOf(':');
            if (idx === -1) return;
            const kw = line.slice(0, idx).trim().toLowerCase();
            const tags = line.slice(idx + 1);
            if (kw && tags) map[kw] = tags.split(',').map(t => t.trim().replace(/^#/, '')).filter(Boolean);
        });
        const low = String(text || '').toLowerCase();
        for (const [kw, tags] of Object.entries(map)) {
            if (low.includes(kw)) tags.forEach(t => found.add(t));
        }
        return Array.from(found).slice(0, 10).map(t => '#' + t).join(' ');
    };

    NS.appendHashtags = function (text) {
        if (!NS.state.autoHashtags) return text;
        const tags = NS.generateHashtags(text);
        if (!tags) return text;
        const existing = (text.match(/#[\w\u0600-\u06FF]+/g) || []).map(t => t.toLowerCase());
        const toAdd = tags.split(' ').filter(t => t && !existing.includes(t.toLowerCase()));
        return toAdd.length ? text + ' ' + toAdd.join(' ') : text;
    };

    NS.getWorldEvent = function () {
        if (!NS.state.worldEvents) return '';
        const now = new Date();
        const m = now.getMonth() + 1, d = now.getDate();
        const events = {
            '1-1': '🎉 سنة جديدة سعيدة!', '3-21': '🌸 عيد الأم', '5-1': '👷 عيد العمال',
            '6-1': '👶 عيد الطفولة', '7-23': '🇪🇬 عيد ثورة يوليو',
            '10-6': '🎖️ ذكرى أكتوبر', '12-25': '🎄 عيد الميلاد',
        };
        return events[`${m}-${d}`] || '';
    };

    NS.fetchWeather = async function () {
        if (!NS.state.weatherPosts) return null;
        if (NS.cachedWeather && Date.now() - NS.state.lastWeatherCheck < 3600000) return NS.cachedWeather;
        try {
            const url = `https://api.open-meteo.com/v1/forecast?latitude=${NS.state.weatherLat}&longitude=${NS.state.weatherLon}&current=temperature_2m,weather_code`;
            const res = await NS.http(url);
            const data = await res.json();
            const temp = data.current && data.current.temperature_2m;
            const code = data.current && data.current.weather_code;
            NS.cachedWeather = { temp, code, desc: NS.weatherCodeToArabic(code) };
            NS.state.lastWeatherCheck = Date.now();
            NS.forceSaveSettings();
            return NS.cachedWeather;
        } catch (e) { return null; }
    };

    NS.weatherCodeToArabic = function (code) {
        const m = { 0:'صافٍ ☀️',1:'صافٍ جزئياً 🌤️',2:'غائم جزئياً ⛅',3:'غائم ☁️',45:'ضباب 🌫️',
            48:'ضباب متجمد 🌫️',51:'رذاذ 🌦️',61:'مطر 🌧️',63:'مطر متوسط 🌧️',65:'مطر غزير ⛈️',
            71:'ثلج 🌨️',80:'زخات 🌦️',95:'عاصفة رعدية ⛈️' };
        return m[code] || 'معتدل 🌡️';
    };

    NS.getPostKey = function (el) {
        const l = el && el.querySelector ? el.querySelector('a[href*="/post/"]') : null;
        return l ? l.getAttribute('href') : ((el && el.innerText) || '').slice(0, 80);
    };

    NS.getHandleFromContainer = function (c) {
        const l = c && c.querySelector ? c.querySelector('a[href^="/profile/"]') : null;
        if (!l) return null;
        return l.getAttribute('href').replace('/profile/', '').split('/')[0];
    };

    // ✅ هل الصفحة الحالية هي قائمة متابعين/متابَعين حسابي أنا؟
    NS.isOwnProfilePage = function (kinds) {
        const me = String(NS.state.myHandle || '').toLowerCase();
        if (!me) return false;
        const m = location.pathname.match(/^\/profile\/([^/]+)\/(followers|follows|following)\/?$/i);
        return !!m && m[1].toLowerCase() === me && kinds.includes(m[2].toLowerCase());
    };

    NS.isInsidePanel = function (el) {
        if (!el) return false;
        let cur = el;
        while (cur) {
            if (cur.id === NS.PANEL_ID || cur.id === NS.PANEL_ID + '-mini') return true;
            cur = cur.parentElement;
        }
        return false;
    };

    // ✅ ترتيب أحداث طبيعي (down → up → click) وبدون view
    NS.fire = function (btn) {
        if (!btn) return;
        const r = btn.getBoundingClientRect();
        const o = { bubbles: true, cancelable: true,
            clientX: r.left + r.width / 2, clientY: r.top + r.height / 2,
            button: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true };
        try { btn.dispatchEvent(new PointerEvent('pointerdown', Object.assign({ buttons: 1 }, o))); } catch (e) {}
        try { btn.dispatchEvent(new MouseEvent('mousedown', Object.assign({ buttons: 1 }, o))); } catch (e) {}
        try { btn.dispatchEvent(new PointerEvent('pointerup', o)); } catch (e) {}
        try { btn.dispatchEvent(new MouseEvent('mouseup', o)); } catch (e) {}
        try { btn.click(); } catch (e) {}
    };

    NS.findComposer = function () {
        // ✅ محرر bsky (TipTap) أولاً
        const tip = Array.from(document.querySelectorAll(
            '[data-testid="composerTextInput"] [contenteditable="true"], [data-testid="composerTextInput"] .ProseMirror'
        )).filter(el => !NS.isInsidePanel(el) && el.getBoundingClientRect().width > 0);
        if (tip.length) return tip[tip.length - 1];

        const cands = Array.from(document.querySelectorAll(
            'textarea:not([readonly]):not([disabled]), div[contenteditable="true"], [role="textbox"]'
        )).filter(el => {
            if (NS.isInsidePanel(el)) return false;
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
        });
        const tas = cands.filter(el => el.tagName === 'TEXTAREA');
        if (tas.length) return tas[tas.length - 1];
        return cands[cands.length - 1] || null;
    };

    NS.dismissComposer = async function (myGen) {
        try {
            for (let i = 0; i < 3; i++) {
                if (!NS.findComposer()) return;
                const ev = { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true };
                (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', ev));
                document.dispatchEvent(new KeyboardEvent('keydown', ev));
                await NS.sleepGen(600, myGen);
                const discard = Array.from(document.querySelectorAll('button, [role="button"]')).find(b => {
                    if (NS.isInsidePanel(b)) return false;
                    const t = (b.innerText || '').trim().toLowerCase();
                    return t === 'discard' || t === 'تجاهل' || t === 'تجاهل المسودة';
                });
                if (discard) { NS.fire(discard); await NS.sleepGen(500, myGen); }
            }
        } catch (e) {}
    };

    NS.waitForComposer = async function (myGen, timeoutMs) {
        timeoutMs = timeoutMs || 10000;
        const start = Date.now();
        while (Date.now() - start < timeoutMs) {
            if (myGen !== NS.loopGeneration) return null;
            if (NS.state.paused) return null;
            const ed = NS.findComposer();
            if (ed) return ed;
            await NS.sleep(300);
        }
        return null;
    };

    NS.findComposerSend = function () {
        const pub = document.querySelector('[data-testid="composerPublishBtn"]');
        if (pub && !NS.isInsidePanel(pub)) return pub;
        const btns = Array.from(document.querySelectorAll('button, [role="button"]'))
            .filter(b => !NS.isInsidePanel(b) && b.getBoundingClientRect().width > 0);
        const enabled = btns.filter(b => !b.disabled);
        const pool = enabled.length ? enabled : btns;
        return pool.find(b => {
            const t = (b.innerText || '').trim().toLowerCase();
            const l = (b.getAttribute('aria-label') || '').trim().toLowerCase();
            const tid = (b.getAttribute('data-testid') || '').toLowerCase();
            if (tid === 'composerpublishbtn' || tid === 'publishbutton' || tid === 'composerpublishbutton') return true;
            if (t === 'reply' || t === 'post' || t === 'رد' || t === 'نشر' || t === 'إرسال' || t === 'أرسل') return true;
            if (l === 'reply' || l === 'post' || l === 'send' || l === 'إرسال' || l === 'رد' || l === 'نشر' || l.startsWith('publish')) return true;
            return false;
        }) || null;
    };

    NS.setInputValue = function (el, value) {
        if (!el || value == null) return false;
        el.focus();

        const isEditable = el.getAttribute('contenteditable') === 'true' ||
                           el.getAttribute('role') === 'textbox';

        if (isEditable) {
            try {
                const sel = window.getSelection();
                const range = document.createRange();
                range.selectNodeContents(el);
                sel.removeAllRanges();
                sel.addRange(range);
                try { document.execCommand('delete', false, null); } catch (e) {}

                let inserted = false;
                try {
                    inserted = document.execCommand('insertText', false, value);
                } catch (e) { inserted = false; }

                const currentText = (el.innerText || el.textContent || '').trim();
                if (!inserted || !currentText) {
                    const lines = String(value).split('\n');
                    for (let i = 0; i < lines.length; i++) {
                        if (i > 0) {
                            try { document.execCommand('insertLineBreak', false, null); }
                            catch (e) {
                                try { document.execCommand('insertHTML', false, '<br>'); } catch (f) {}
                            }
                        }
                        try { document.execCommand('insertText', false, lines[i]); } catch (e) {}
                    }
                }

                el.dispatchEvent(new InputEvent('input', {
                    bubbles: true, cancelable: true, inputType: 'insertText', data: value
                }));
                el.dispatchEvent(new Event('change', { bubbles: true }));
            } catch (e) {
                try {
                    el.textContent = value;
                    el.dispatchEvent(new InputEvent('input', {
                        bubbles: true, cancelable: true, inputType: 'insertText', data: value
                    }));
                } catch (f) {}
            }
        } else {
            const proto = el.tagName === 'TEXTAREA'
                ? window.HTMLTextAreaElement.prototype
                : window.HTMLInputElement.prototype;
            const setter = Object.getOwnPropertyDescriptor(proto, 'value');
            if (setter && setter.set) setter.set.call(el, value);
            else el.value = value;
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
        }
        return true;
    };

    NS.findReplyButtons = function () {
        const out = [];
        const btns = document.querySelectorAll('button, [role="button"]');
        for (const b of btns) {
            if (NS.isInsidePanel(b)) continue;
            const r = b.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) continue;
            const tid = (b.getAttribute('data-testid') || '').toLowerCase();
            const aria = (b.getAttribute('aria-label') || '').toLowerCase().trim();
            const txt = (b.innerText || '').trim().toLowerCase();
            if (tid === 'likebtn' || tid === 'unlikebtn' || tid === 'repostbtn' || tid === 'unrepostbtn' ||
                aria.includes('like') || aria.includes('repost') || aria.includes('share') ||
                aria.includes('إعجاب') || aria.includes('إعادة') || aria.includes('مشاركة') ||
                aria.includes('bookmark') || aria.includes('more')) continue;
            const isReply =
                tid === 'replybtn' || tid === 'reply-button' || tid === 'replybutton' ||
                aria === 'reply' || aria.startsWith('reply ') ||
                aria === 'رد' || aria.startsWith('رد ') ||
                aria.includes('الرد على') || aria.includes('reply to') ||
                txt === 'reply' || txt === 'رد';
            if (isReply) out.push(b);
        }
        return out;
    };

    NS.isFollowButton = function (btn) {
        const tid = (btn.getAttribute('data-testid') || '').toLowerCase();
        if (tid === 'followbtn' || tid === 'follow-button') return true;
        if (tid === 'unfollowbtn' || tid === 'following-button') return false;
        const l = (btn.getAttribute('aria-label') || '').toLowerCase().trim();
        const t = (btn.innerText || '').trim().toLowerCase();
        const tClean = t.replace(/[^\u0600-\u06FFa-z]/gi, '').trim();
        const matchesFollow = t === 'follow' || t === 'follow back' || t.startsWith('follow ') ||
            tClean === 'follow' || tClean === 'followback' || t === 'متابعة' || t === 'متابعة بالمقابل' ||
            tClean === 'متابعة' || tClean === 'متابعةبالمقابل' || t.includes('follow back') ||
            l === 'follow' || l.startsWith('follow ') || l === 'متابعة' || l.includes('follow back');
        const matchesFollowing = t.includes('following') || t.includes('unfollow') ||
            t === 'متابَع' || t.includes('إلغاء المتابعة') ||
            tClean === 'following' || tClean === 'متابع' ||
            l.includes('following') || l.includes('unfollow');
        return matchesFollow && !matchesFollowing;
    };

    NS.isLikeButton = function (btn) {
        const tid = (btn.getAttribute('data-testid') || '').toLowerCase();
        if (tid === 'likebtn') return true;
        if (tid === 'unlikebtn') return false;
        const l = (btn.getAttribute('aria-label') || '').toLowerCase().trim();
        const t = (btn.innerText || '').trim().toLowerCase();
        const has = l === 'like' || l.startsWith('like ') || l.includes('إعجاب') ||
                    t === 'like' || t.includes('إعجاب');
        return has && !l.includes('unlike') && !l.includes('إلغاء');
    };

    NS.isAlreadyLiked = function (btn) {
        const tid = (btn.getAttribute('data-testid') || '').toLowerCase();
        if (tid === 'unlikebtn') return true;
        const l = (btn.getAttribute('aria-label') || '').toLowerCase();
        return l.includes('unlike') || l.includes('إلغاء الإعجاب');
    };

    NS.isAlreadyFollowing = function (btn) {
        const tid = (btn.getAttribute('data-testid') || '').toLowerCase();
        if (tid === 'unfollowbtn' || tid === 'following-button') return true;
        if (tid === 'followbtn' || tid === 'follow-button') return false;
        const l = (btn.getAttribute('aria-label') || '').toLowerCase();
        const t = (btn.innerText || '').trim().toLowerCase();
        const tClean = t.replace(/[^\u0600-\u06FFa-z]/gi, '').trim();
        const isFollowing = l.includes('following') || l.includes('unfollow') || l.includes('إلغاء المتابعة') ||
            t.includes('following') || t.includes('unfollow') || t.includes('إلغاء المتابعة') ||
            tClean === 'following' || tClean === 'متابع' || tClean === 'unfollow' ||
            t.includes('متابَع') || /^متابع/.test(tClean);
        const isFollowNotFollowing = tClean === 'follow' || tClean === 'متابعة' || tClean === 'followback' ||
            tClean === 'متابعةبالمقابل' ||
            (l.includes('follow') && !l.includes('following') && !l.includes('unfollow'));
        return isFollowing && !isFollowNotFollowing;
    };

    NS.isRepostButton = function (btn) {
        const tid = (btn.getAttribute('data-testid') || '').toLowerCase();
        if (tid === 'repostbtn') return true;
        if (tid === 'unrepostbtn') return false;
        const l = (btn.getAttribute('aria-label') || '').toLowerCase();
        return (l.includes('repost') && !l.includes('un')) || l.includes('إعادة نشر');
    };

    NS.collectAllFollowButtons = function () {
        const results = [], seen = new Set();
        const allBtns = document.querySelectorAll('button, [role="button"]');
        for (const btn of allBtns) {
            if (NS.isInsidePanel(btn) || !NS.isFollowButton(btn)) continue;
            let container = btn;
            for (let i = 0; i < 12 && container; i++) {
                if (container.querySelector('a[href^="/profile/"]')) break;
                container = container.parentElement;
            }
            if (!container) continue;
            const handle = NS.getHandleFromContainer(container);
            if (!handle || seen.has(handle) || handle === NS.state.myHandle) continue;
            if (NS.containsBlacklisted(handle)) continue;
            if (NS.state.skipNoAvatar && !NS.hasAvatar(container)) continue;
            if (NS.state.onlyArabic) {
                const bio = (container.innerText || '').slice(0, 500);
                if (bio.trim() && !NS.isArabicText(bio)) continue;
            }
            seen.add(handle);
            results.push({ btn, post: container, key: handle, handle });
        }
        return results;
    };

    NS.collectAllLikeButtons = function () {
        const results = [], seen = new Set();
        const allBtns = document.querySelectorAll('button, [role="button"]');
        for (const btn of allBtns) {
            if (NS.isInsidePanel(btn) || !NS.isLikeButton(btn) || NS.isAlreadyLiked(btn)) continue;
            let container = btn;
            for (let i = 0; i < 10 && container; i++) {
                if (container.querySelector('a[href*="/post/"]')) break;
                container = container.parentElement;
            }
            if (!container) continue;
            const key = NS.getPostKey(container);
            if (!key || seen.has(key)) continue;
            const postText = (container.innerText || '').slice(0, 800);
            if (NS.containsBlacklisted(postText) || !NS.matchesKeywords(postText)) continue;
            if (NS.state.onlyArabic && !NS.isArabicText(postText)) continue;
            if (NS.state.languageFilter && NS.state.languageFilter !== 'ar' && !NS.matchesLanguage(postText)) continue;
            seen.add(key);
            results.push({ btn, post: container, key });
        }
        return results;
    };

    NS.collectAllRepostButtons = function () {
        const results = [], seen = new Set();
        const allBtns = document.querySelectorAll('button, [role="button"]');
        for (const btn of allBtns) {
            if (NS.isInsidePanel(btn) || !NS.isRepostButton(btn)) continue;
            let container = btn;
            for (let i = 0; i < 10 && container; i++) {
                if (container.querySelector('a[href*="/post/"]')) break;
                container = container.parentElement;
            }
            if (!container) continue;
            const key = NS.getPostKey(container);
            if (!key || seen.has(key)) continue;
            const postText = (container.innerText || '').slice(0, 800);
            if (NS.containsBlacklisted(postText)) continue;
            if (NS.state.repostKeywords) {
                const kws = NS.parseList(NS.state.repostKeywords);
                const low = postText.toLowerCase();
                if (!kws.some(w => low.includes(w))) continue;
            }
            if (NS.state.onlyArabic && !NS.isArabicText(postText)) continue;
            seen.add(key);
            results.push({ btn, post: container, key });
        }
        return results;
    };

    NS.detectNotificationType = function (text) {
        const t = (text || '').toLowerCase();
        if (t.includes('followed you back') || t.includes('followed you') ||
            t.includes('تابعك') || t.includes('بدأ متابعتك') ||
            t.includes('أعاد متابعتك')) return 'follow';
        if (t.includes('replied to you') || t.includes('رد على') ||
            t.includes('أجاب على') || t.includes('رد عليك')) return 'reply';
        if (t.includes('liked your') || t.includes('أعجب بمنشورك') ||
            t.includes('أعجب')) return 'like';
        if (t.includes('mentioned you') || t.includes('أشار إليك') ||
            t.includes('mention')) return 'mention';
        if (t.includes('reposted') || t.includes('أعاد نشر') ||
            t.includes('quote')) return 'repost';
        return null;
    };

    console.log('📦 dom محمّل - v' + NS.version);
})();

/* ═══════════════════ actions — الإجراءات التلقائية ═══════════════════ */
(function () {
    'use strict';
    const NS = window.__BSKY;
    if (!NS) { console.error('❌ actions'); return; }

    NS.getSession = function () { return NS.getCurrentSession(); };

    NS.publishScheduledPost = async function (post) {
        const box = { s: null };
        let targetLabel = 'الحساب الحالي';
        try {
            if (typeof post.accountIdx === 'number' && post.accountIdx >= 0) {
                const p = NS.profiles[post.accountIdx];
                if (!p) { NS.pushLog('post-fail', '❌ الحساب محذوف'); return false; }
                targetLabel = p.name;
                box.s = await NS.getProfileSession(post.accountIdx);
            } else {
                box.s = await NS.getCurrentSession();
            }
        } catch (e) {
            NS.pushLog('post-fail', `❌ [${targetLabel}] ${e.message}`);
            NS.captureError(e, 'publishScheduledPost.session');
            return false;
        }

        // طلب موثّق مع تجديد الجلسة عند 401
        const authed = async (url, opts) => {
            opts = opts || {};
            const mk = () => Object.assign({}, opts, { headers: Object.assign({}, opts.headers, { Authorization: 'Bearer ' + box.s.accessJwt }) });
            let r = await NS.http(url, mk());
            if (r.status === 401) {
                try { box.s = await NS.refreshSessionFor(box.s.handle); } catch (e) { throw new Error('فشل تجديد الجلسة'); }
                r = await NS.http(url, mk());
            }
            if (NS.safetyObserveHttp) NS.safetyObserveHttp(r.status);
            return r;
        };
        const glen = t => (typeof Intl !== 'undefined' && Intl.Segmenter) ? [...new Intl.Segmenter().segment(t)].length : [...t].length;

        const resolveQuote = async url => {
            const m = String(url).match(/bsky\.app\/profile\/([^/\s]+)\/post\/([A-Za-z0-9]+)/);
            if (!m) throw new Error('رابط الاقتباس غير صالح');
            let did = decodeURIComponent(m[1]);
            if (!did.startsWith('did:')) {
                const r = await authed('https://bsky.social/xrpc/com.atproto.identity.resolveHandle?handle=' + encodeURIComponent(did));
                if (!r.ok) throw new Error('تعذّر حلّ حساب الاقتباس');
                did = (await r.json()).did;
            }
            const uri = `at://${did}/app.bsky.feed.post/${m[2]}`;
            const r2 = await authed('https://bsky.social/xrpc/app.bsky.feed.getPosts?uris=' + encodeURIComponent(uri));
            if (!r2.ok) throw new Error('تعذّر جلب المنشور المقتبس');
            const pp = ((await r2.json()).posts || [])[0];
            if (!pp) throw new Error('المنشور المقتبس غير موجود');
            return { uri: pp.uri, cid: pp.cid };
        };

        let root = null;
        try {
            // Thread: افصل المنشورات بسطر --- فقط
            const parts = String(post.text || '').split(/\n[ \t]*---[ \t]*\n/).map(t => t.trim()).filter(Boolean);
            if (!parts.length) parts.push('');
            if (NS.state.weatherPosts) {
                const w = await NS.fetchWeather();
                if (w) parts[0] += `\n\n🌤️ ${NS.state.weatherCity}: ${w.temp}°C ${w.desc}`;
            }
            if (NS.state.worldEvents) {
                const ev = NS.getWorldEvent();
                if (ev) parts[0] = ev + '\n\n' + parts[0];
            }
            parts[0] = NS.appendHashtags(parts[0]);
            parts.forEach((t, i) => { const l = glen(t); if (l > 300) throw new Error(`${parts.length > 1 ? 'الجزء ' + (i + 1) : 'النص'} أطول من 300 حرف (${l})`); });

            // وسائط
            let mediaEmbed = null;
            const mediaFile = post.hasMedia && post.id ? NS.mediaBlobs.get(post.id) : null;
            if (mediaFile) {
                try {
                    const blob = await NS.uploadBlob(box.s.accessJwt, mediaFile, box.s.handle);
                    if (post.mediaType === 'video') mediaEmbed = { $type: 'app.bsky.embed.video', video: blob };
                    else mediaEmbed = { $type: 'app.bsky.embed.images', images: [{ image: blob, alt: post.mediaAlt || '' }] };
                } catch (e) {
                    NS.pushLog('post-fail', '⚠️ فشل رفع المرفق: ' + e.message);
                }
            } else if (post.hasMedia) {
                NS.pushLog('post-fail', '⚠️ المرفق غير متاح');
            }

            // اقتباس / بطاقة رابط
            let embed = mediaEmbed;
            if (post.quoteUrl) {
                const ref = await resolveQuote(post.quoteUrl);
                const rec = { $type: 'app.bsky.embed.record', record: ref };
                embed = mediaEmbed ? { $type: 'app.bsky.embed.recordWithMedia', record: rec, media: mediaEmbed } : rec;
            } else if (!embed && post.external && post.external.uri) {
                embed = { $type: 'app.bsky.embed.external', external: {
                    uri: post.external.uri, title: String(post.external.title || post.external.uri).slice(0, 300),
                    description: String(post.external.description || '').slice(0, 1000) } };
            }

            const lang = /^[a-z]{2,3}$/i.test(NS.state.languageFilter || '') ? NS.state.languageFilter.toLowerCase() : 'ar';
            let parent = null;
            for (let i = 0; i < parts.length; i++) {
                const record = { $type: 'app.bsky.feed.post', text: parts[i], createdAt: new Date().toISOString(), langs: [lang] };
                const facets = NS.buildFacets(parts[i]);
                if (facets.length) record.facets = facets;
                if (i === 0 && embed) record.embed = embed;
                if (parent) record.reply = { root, parent };
                const res = await authed('https://bsky.social/xrpc/com.atproto.repo.createRecord', {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ repo: box.s.did, collection: 'app.bsky.feed.post', record })
                });
                if (!res.ok) {
                    const errTxt = await res.text().catch(() => '');
                    throw new Error('فشل النشر: HTTP ' + res.status + ' ' + errTxt.slice(0, 100));
                }
                const j = await res.json();
                const ref = { uri: j.uri, cid: j.cid };
                if (!root) root = ref;
                parent = ref;
                NS.bumpStat('posts');
                NS.dailyIncrement('posts');
                if (i < parts.length - 1) await NS.sleep(NS.rand(800, 1600));
            }

            NS.pushLog('post', `✅ [${targetLabel}] "${parts[0].slice(0, 40)}..."${parts.length > 1 ? ` (Thread × ${parts.length})` : ''}`);
            NS.notify('تم النشر', `${targetLabel}: ${parts[0].slice(0, 40)}`);
            if (post.id && NS.mediaBlobs.has(post.id)) NS.mediaBlobs.delete(post.id);
            return true;
        } catch (err) {
            NS.pushLog('post-fail', `❌ [${targetLabel}] ${err.message}`);
            NS.captureError(err, 'publishScheduledPost');
            if (NS.notifyError) NS.notifyError('فشل النشر: ' + err.message);
            // نُشر جزء من الـ Thread: لا نعيد المحاولة حتى لا يتكرر
            return !!root;
        }
    };

    // ✅ forceSaveSettings يستبدل المصفوفة بنسخ، لذا نحدّث المنشور الحالي بالمعرّف
    NS._publishingIds = NS._publishingIds || new Set();
    NS.checkScheduledPosts = function () {
        const now = Date.now();
        NS.state.scheduledPosts.slice().forEach(p => {
            if (p.posted || p.time > now || NS._publishingIds.has(p.id)) return;
            NS._publishingIds.add(p.id);
            NS.publishScheduledPost(p).then(ok => {
                NS._publishingIds.delete(p.id);
                if (ok) {
                    const cur = NS.state.scheduledPosts.find(x => x.id === p.id);
                    if (cur) cur.posted = true;
                    NS.forceSaveSettings();
                    NS.renderScheduledPosts();
                }
            }).catch(() => { NS._publishingIds.delete(p.id); });
        });
    };

    NS.checkContentCalendar = function () {
        if (!NS.state.calendarEnabled) return;
        const now = new Date(), hour = now.getHours();
        const dayNames = ['sun','mon','tue','wed','thu','fri','sat'];
        const dayKey = dayNames[now.getDay()];
        const content = NS.state.calendar[dayKey];
        if (!content) return;
        const todayKey = `${NS.todayStr()}_calendar_${dayKey}`;
        if (NS.state.processedPosts.includes(todayKey)) return;
        if (hour !== 10) return;
        if (NS._calendarBusy) return;
        NS._calendarBusy = true;
        NS.publishScheduledPost({ text: content }).then(ok => {
            NS._calendarBusy = false;
            if (ok) { NS.state.processedPosts.push(todayKey); NS.forceSaveSettings(); }
        }).catch(() => { NS._calendarBusy = false; });
    };

    // ✅ نجاح المتابعة: الزر نفسه أو وجود unfollowBtn داخل الحاوية
    const followDone = t => NS.isAlreadyFollowing(t.btn) || !!(t.post && t.post.querySelector('[data-testid="unfollowBtn"]'));
    const likeDone = t => NS.isAlreadyLiked(t.btn) || !!(t.post && t.post.querySelector('[data-testid="unlikeBtn"]'));

    // متابعة عبر API (بديل عندما لا يوجد زر Follow داخل إشعار "تابعك")
    NS.apiFollow = async function (actor) {
        let session = await NS.getCurrentSession();
        const call = async (url, opts) => {
            opts = opts || {};
            opts.headers = Object.assign({}, opts.headers, { 'Authorization': 'Bearer ' + session.accessJwt });
            let r = await NS.http(url, opts);
            if (r.status === 401) {
                session = await NS.refreshSessionFor(session.handle);
                opts.headers.Authorization = 'Bearer ' + session.accessJwt;
                r = await NS.http(url, opts);
            }
            return r;
        };
        const pr = await call('https://bsky.social/xrpc/app.bsky.actor.getProfile?actor=' + encodeURIComponent(actor));
        if (!pr.ok) throw new Error('getProfile HTTP ' + pr.status);
        const prof = await pr.json();
        if (prof && prof.viewer && prof.viewer.following) return 'already';
        const res = await call('https://bsky.social/xrpc/com.atproto.repo.createRecord', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ repo: session.did, collection: 'app.bsky.graph.follow',
                record: { $type: 'app.bsky.graph.follow', subject: prof.did, createdAt: new Date().toISOString() } })
        });
        if (!res.ok) throw new Error('follow HTTP ' + res.status);
        return 'followed';
    };

    NS.doFollowBack = async function (myGen) {
        if (!location.pathname.includes('/notifications')) return 0;
        const n = await NS.doFollowBackDom(myGen);
        if (n > 0 || !NS.hasAppPassword() || NS.state.dryRun) return n;
        if (!NS.dailyCheck('followBacks')) return 0;
        let count = 0;
        const items = Array.from(document.querySelectorAll('[data-testid^="feedItem-by-"]'));
        for (const it of items) {
            if (myGen !== NS.loopGeneration || NS.state.paused) return count;
            if (!NS.rateCheck() || !NS.dailyCheck('followBacks')) break;
            if (NS.detectNotificationType((it.innerText || '').slice(0, 300)) !== 'follow') continue;
            const h = NS.getHandleFromContainer(it);
            if (!h || h === NS.state.myHandle || NS.containsBlacklisted(h)) continue;
            if (NS.state.processedFollowBacks.includes(h)) continue;
            NS.state.processedFollowBacks.push(h);
            try {
                NS.rateRecord();
                const r = await NS.apiFollow(h);
                if (r === 'followed') {
                    NS.bumpStat('followBacks'); NS.dailyIncrement('followBacks'); count++;
                    NS.pushLog('follow-back', `🔄 (API) ${h}`);
                } else NS.pushLog('follow-back', `↩️ تتابعه مسبقاً: ${h}`);
            } catch (e) {
                NS.pushLog('follow-back-fail', `❌ ${h}: ${e.message}`);
            }
            if (!await NS.sleepGen(NS.rand(1500, 3000), myGen)) return count;
        }
        if (count) NS.saveSettings();
        return count;
    };

    NS.doFollowBackDom = async function (myGen) {
        if (!location.pathname.includes('/notifications')) return 0;
        if (!NS.dailyCheck('followBacks')) { NS.pushLog('limit', '⛔ حد رد المتابعة'); return 0; }
        const targets = NS.collectAllFollowButtons();
        NS.updateDebugInfo('follow', targets.length);
        let count = 0;
        for (const t of targets) {
            if (myGen !== NS.loopGeneration || NS.state.paused) return count;
            if (!NS.rateCheck()) break;
            if (NS.state.processedFollowBacks.includes(t.handle)) continue;
            if (NS.state.dryRun) { NS.pushLog('dry', `رد متابعة: ${t.handle}`); continue; }
            t.btn.scrollIntoView({ block: 'center', behavior: 'instant' });
            if (!await NS.sleepGen(NS.rand(700, 1500), myGen)) return count;
            NS.rateRecord();
            NS.fire(t.btn);
            if (!await NS.sleepGen(NS.rand(2000, 3000), myGen)) return count;
            if (followDone(t)) {
                NS.state.processedFollowBacks.push(t.handle);
                NS.bumpStat('followBacks');
                NS.dailyIncrement('followBacks');
                count++;
                NS.pushLog('follow-back', `🔄 ${t.handle}`);
                NS.notify('رد متابعة', `تابعت ${t.handle}`);
            } else {
                NS.state.processedFollowBacks.push(t.handle);
                NS.pushLog('follow-back-fail', `❌ ${t.handle}`);
            }
        }
        if (count) NS.saveSettings();
        return count;
    };

    NS.doLikeCommenters = async function (myGen) {
        const onN = location.pathname.includes('/notifications');
        const onP = /\/profile\/[^/]+/.test(location.pathname);
        if (!onN && !onP) return 0;
        if (!NS.dailyCheck('commentLikes')) return 0;
        const targets = NS.collectAllLikeButtons();
        NS.updateDebugInfo('like', targets.length);
        let count = 0;
        for (const t of targets) {
            if (myGen !== NS.loopGeneration || NS.state.paused) return count;
            if (!NS.rateCheck()) break;
            if (NS.state.processedCommentLikes.includes(t.key)) continue;
            if (NS.state.dryRun) { NS.pushLog('dry', `إعجاب معلّق`); continue; }
            t.btn.scrollIntoView({ block: 'center', behavior: 'instant' });
            if (!await NS.sleepGen(NS.rand(700, 1400), myGen)) return count;
            NS.rateRecord();
            NS.fire(t.btn);
            if (!await NS.sleepGen(NS.rand(1500, 2500), myGen)) return count;
            if (likeDone(t)) {
                NS.state.processedCommentLikes.push(t.key);
                NS.bumpStat('commentLikes');
                NS.dailyIncrement('commentLikes');
                count++;
                NS.pushLog('comment-like', `❤️ ${t.key.slice(0, 40)}`);
            } else {
                NS.state.processedCommentLikes.push(t.key);
                NS.pushLog('comment-like-fail', `❌ ${t.key.slice(0, 40)}`);
            }
        }
        if (count) NS.saveSettings();
        return count;
    };

    NS.doAutoLike = async function (myGen) {
        if (Math.random() * 100 > NS.state.likeRatio) return 0;
        if (!NS.dailyCheck('likes')) { NS.pushLog('limit', '⛔ حد الإعجاب'); return 0; }
        const targets = NS.collectAllLikeButtons();
        NS.updateDebugInfo('like', targets.length);
        let count = 0;
        for (const t of targets) {
            if (myGen !== NS.loopGeneration || NS.state.paused) return count;
            if (!NS.rateCheck()) break;
            if (NS.state.processedLikes.includes(t.key)) continue;
            t.btn.scrollIntoView({ block: 'center', behavior: 'instant' });
            if (!await NS.sleepGen(NS.rand(700, 1400), myGen)) return count;
            if (NS.state.dryRun) { NS.pushLog('dry', `إعجاب`); continue; }
            NS.rateRecord();
            NS.fire(t.btn);
            if (!await NS.sleepGen(NS.rand(1500, 2500), myGen)) return count;
            if (likeDone(t)) {
                NS.state.processedLikes.push(t.key);
                NS.bumpStat('likes');
                NS.dailyIncrement('likes');
                count++;
                NS.pushLog('like', `✅ ${t.key.slice(0, 50)}`);
                NS.state.lastClickResult = `✅ إعجاب`;
            } else {
                NS.state.processedLikes.push(t.key);
                NS.pushLog('like-fail', `❌ ${t.key.slice(0, 40)}`);
            }
        }
        if (count) NS.saveSettings();
        return count;
    };

    NS.doAutoFollow = async function (myGen) {
        if (Math.random() * 100 > NS.state.followRatio) return 0;
        if (!NS.dailyCheck('follows')) { NS.pushLog('limit', '⛔ حد المتابعة'); return 0; }
        const targets = NS.collectAllFollowButtons();
        NS.updateDebugInfo('follow', targets.length);
        let count = 0;
        for (const t of targets) {
            if (myGen !== NS.loopGeneration || NS.state.paused) return count;
            if (!NS.rateCheck()) break;
            if (NS.state.processedFollows.includes(t.handle)) continue;
            if (NS.state.autoFollowBack && location.pathname.includes('/notifications')) {
                if (NS.state.processedFollowBacks.includes(t.handle)) continue;
            }
            t.btn.scrollIntoView({ block: 'center', behavior: 'instant' });
            if (!await NS.sleepGen(NS.rand(700, 1400), myGen)) return count;
            if (NS.state.dryRun) { NS.pushLog('dry', `متابعة: ${t.handle}`); continue; }
            NS.rateRecord();
            NS.fire(t.btn);
            if (!await NS.sleepGen(NS.rand(2000, 3200), myGen)) return count;
            if (followDone(t)) {
                NS.state.processedFollows.push(t.handle);
                NS.bumpStat('follows');
                NS.dailyIncrement('follows');
                count++;
                NS.pushLog('follow', `✅ ${t.handle}`);
            } else {
                NS.state.processedFollows.push(t.handle);
                NS.pushLog('follow-fail', `❌ ${t.handle}`);
            }
        }
        if (count) NS.saveSettings();
        return count;
    };

    NS.doAutoRepost = async function (myGen) {
        if (!NS.state.autoRepost) return 0;
        if (!NS.dailyCheck('reposts')) { NS.pushLog('limit', '⛔ حد إعادة النشر'); return 0; }
        const targets = NS.collectAllRepostButtons();
        let count = 0;
        for (const t of targets.slice(0, 3)) {
            if (myGen !== NS.loopGeneration || NS.state.paused) return count;
            if (!NS.rateCheck()) break;
            if (NS.state.processedReposts.includes(t.key)) continue;
            if (NS.state.dryRun) { NS.pushLog('dry', `إعادة نشر`); continue; }
            t.btn.scrollIntoView({ block: 'center', behavior: 'instant' });
            if (!await NS.sleepGen(NS.rand(700, 1400), myGen)) return count;
            NS.rateRecord();
            NS.fire(t.btn);
            if (!await NS.sleepGen(NS.rand(2000, 3000), myGen)) return count;
            const confirm = Array.from(document.querySelectorAll('[role="menuitem"], button'))
                .find(b => { const txt = (b.innerText || '').trim().toLowerCase(); return txt === 'repost' || txt === 'إعادة نشر'; });
            if (confirm) { NS.fire(confirm); await NS.sleepGen(1500, myGen); }
            NS.state.processedReposts.push(t.key);
            NS.bumpStat('reposts');
            NS.dailyIncrement('reposts');
            count++;
            NS.pushLog('repost', `🔄 ${t.key.slice(0, 40)}`);
        }
        if (count) NS.saveSettings();
        return count;
    };

    NS.waitForConfirmModal = async function (maxWaitMs, myGen) {
        maxWaitMs = maxWaitMs || 5000;
        const start = Date.now();
        while (Date.now() - start < maxWaitMs) {
            if (myGen !== NS.loopGeneration) return null;
            if (NS.state.paused) return null;
            const confirm = Array.from(document.querySelectorAll('button, [role="button"], [role="menuitem"]'))
                .find(b => {
                    if (NS.isInsidePanel(b)) return false;
                    const t = (b.innerText || '').trim().toLowerCase();
                    const l = (b.getAttribute('aria-label') || '').toLowerCase();
                    return t === 'unfollow' || t === 'إلغاء المتابعة' || l.includes('unfollow') || l.includes('إلغاء المتابعة');
                });
            if (confirm) return confirm;
            await NS.sleep(200);
        }
        return null;
    };

    NS.doCleanupNonFollowers = async function (myGen) {
        if (!NS.isOwnProfilePage(['follows', 'following'])) return 0;
        if (!NS.state.autoUnfollow) return 0;
        if (NS.state.knownFollowers.length === 0) { NS.pushLog('cleanup', '⚠️ زُر /followers أولاً'); return 0; }
        const followers = new Set(NS.state.knownFollowers);
        const buttonsData = [], seen = new Set();
        const allBtns = document.querySelectorAll('button, [role="button"]');
        for (const btn of allBtns) {
            if (NS.isInsidePanel(btn) || !NS.isAlreadyFollowing(btn)) continue;
            let container = btn, found = false;
            for (let i = 0; i < 15 && container; i++) {
                if (container.querySelector && container.querySelector('a[href^="/profile/"]')) { found = true; break; }
                container = container.parentElement;
            }
            if (!found || !container) continue;
            const h = NS.getHandleFromContainer(container);
            if (!h || seen.has(h)) continue;
            seen.add(h);
            buttonsData.push({ btn, container, handle: h });
        }
        NS.pushLog('cleanup', `📋 ${buttonsData.length} زر متابَع`);
        if (!buttonsData.length) return 0;
        let n = 0, skipped = 0, failed = 0;
        for (const item of buttonsData) {
            if (myGen !== NS.loopGeneration || NS.state.paused) return n;
            if (!NS.rateCheck()) break;
            const h = item.handle;
            if (followers.has(h)) { skipped++; continue; }
            if (NS.state.unfollowedUsers.includes(h)) continue;
            if (NS.state.dryRun) { NS.pushLog('dry', `إلغاء: ${h}`); continue; }
            item.btn.scrollIntoView({ block: 'center', behavior: 'instant' });
            if (!await NS.sleepGen(NS.rand(500, 1000), myGen)) return n;
            NS.rateRecord();
            NS.fire(item.btn);

            // ✅ إما نافذة تأكيد، أو إلغاء مباشر (الزر يتحول إلى Follow)
            const flipped = () => !NS.isAlreadyFollowing(item.btn) ||
                !!item.container.querySelector('[data-testid="followBtn"]');
            let confirm = null, waitMs = 0;
            while (waitMs < 5000 && !confirm) {
                if (myGen !== NS.loopGeneration || NS.state.paused) return n;
                await NS.sleep(200);
                waitMs += 200;
                if (flipped()) break;
                confirm = await NS.waitForConfirmModal(100, myGen);
            }
            if (!confirm && flipped()) {
                NS.bumpStat('unfollows');
                NS.state.unfollowedUsers.push(h);
                NS.pushLog('cleanup-unfollow', `🧹 ${h}`);
                n++;
            } else if (confirm) {
                await NS.sleepGen(NS.rand(300, 600), myGen);
                NS.fire(confirm);
                await NS.sleepGen(NS.rand(1500, 2500), myGen);
                NS.bumpStat('unfollows');
                NS.state.unfollowedUsers.push(h);
                NS.pushLog('cleanup-unfollow', `🧹 ${h}`);
                n++;
            } else {
                failed++;
                NS.pushLog('cleanup-fail', `⚠️ ${h}`);
            }
            if (!await NS.sleepGen(NS.rand(1500, 3000), myGen)) return n;
        }
        NS.pushLog('cleanup', `📊 ألغيت ${n} | تخطّيت ${skipped} | فشل ${failed}`);
        if (n) NS.saveSettings();
        return n;
    };

    NS.doReplyToNotifications = async function (myGen) {
        if (!location.pathname.includes('/notifications')) return 0;
        if (!NS.dailyCheck('notifReplies')) return 0;

        const notifications = Array.from(document.querySelectorAll('[data-testid^="feedItem-by-"]'));
        if (!notifications.length) return 0;

        let count = 0;
        for (const n of notifications) {
            if (myGen !== NS.loopGeneration || NS.state.paused) return count;
            if (!NS.rateCheck()) break;

            const txt = (n.innerText || '').slice(0, 500);
            const type = NS.detectNotificationType(txt);
            if (type !== 'reply') continue;

            const key = txt.slice(0, 100);
            if (NS.state.processedNotifReplies.includes(key)) continue;
            if (NS.state.onlyArabic && !NS.isArabicText(txt)) continue;
            if (NS.containsBlacklisted(txt)) continue;

            let replyBtn = n.querySelector('[data-testid="replyBtn"], [data-testid="reply-button"], [data-testid="replyButton"]');
            if (!replyBtn) {
                replyBtn = Array.from(n.querySelectorAll('button, [role="button"]')).find(b => {
                    if (NS.isInsidePanel(b)) return false;
                    const aria = (b.getAttribute('aria-label') || '').toLowerCase().trim();
                    const txtBtn = (b.innerText || '').trim().toLowerCase();
                    const tid = (b.getAttribute('data-testid') || '').toLowerCase();
                    return tid.includes('reply') ||
                           aria === 'reply' || aria.startsWith('reply ') ||
                           aria === 'رد' || aria.startsWith('رد ') ||
                           txtBtn === 'reply' || txtBtn === 'رد';
                });
            }
            if (!replyBtn) continue;

            if (NS.state.dryRun) {
                NS.pushLog('dry', `رد إشعار: "${txt.slice(0, 40)}"`);
                NS.state.processedNotifReplies.push(key);
                continue;
            }

            if (NS.findComposer()) await NS.dismissComposer(myGen);
            replyBtn.scrollIntoView({ block: 'center', behavior: 'instant' });
            if (!await NS.sleepGen(NS.rand(800, 1500), myGen)) return count;

            NS.rateRecord();
            NS.fire(replyBtn);

            const editor = await NS.waitForComposer(myGen, 10000);
            if (!editor) {
                NS.pushLog('reply-fail', '❌ محرر رد الإشعار لم يظهر');
                NS.state.processedNotifReplies.push(key);
                try { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true })); } catch (e) {}
                await NS.sleepGen(800, myGen);
                continue;
            }
            await NS.sleepGen(NS.rand(800, 1500), myGen);

            let pool;
            if (NS.state.sentimentAnalysis) {
                const sent = NS.analyzeSentiment(txt);
                pool = sent === 'negative'
                    ? ["أتمنى لك الأفضل 💙", "الله يعينك 🙏"]
                    : String(NS.state.customReplyText || '').split('\n').map(s => s.trim()).filter(Boolean);
            } else {
                pool = String(NS.state.customReplyText || '').split('\n').map(s => s.trim()).filter(Boolean);
            }
            let selected = pool.length > 0 ? pool[NS.rand(0, pool.length - 1)] : "شكراً! 🙏";
            selected = NS.applyTemplateVars(selected, { name: 'صديقي', post: txt });
            selected = NS.appendHashtags(selected);

            NS.setInputValue(editor, selected);
            if (!await NS.sleepGen(NS.rand(1200, 2000), myGen)) return count;

            const written = (editor.value || editor.innerText || '').trim();
            if (!written) {
                NS.pushLog('reply-fail', '❌ النص لم يُكتب');
                NS.state.processedNotifReplies.push(key);
                continue;
            }

            const send = NS.findComposerSend();
            if (!send || send.disabled) {
                NS.pushLog('reply-fail', '❌ زر الإرسال غير متاح');
                NS.state.processedNotifReplies.push(key);
                continue;
            }
            NS.rateRecord();
            NS.fire(send);
            await NS.sleepGen(NS.rand(1500, 2500), myGen);

            NS.bumpStat('notifReplies');
            NS.dailyIncrement('notifReplies');
            count++;
            NS.state.processedNotifReplies.push(key);
            NS.pushLog('notif-reply', `✅ "${selected.slice(0, 30)}"`);
            NS.notify('رد إشعار', selected.slice(0, 40));
        }
        if (count) NS.saveSettings();
        return count;
    };

    NS.goBackToMessagesList = async function (myGen) {
        if (location.pathname === '/messages' || location.pathname.endsWith('/messages/')) return;
        const backBtn = document.querySelector('a[href="/messages"]')
                     || Array.from(document.querySelectorAll('button, [role="button"], a'))
                          .find(b => {
                              if (NS.isInsidePanel(b)) return false;
                              const aria = (b.getAttribute('aria-label') || '').toLowerCase();
                              return aria.includes('back') || aria.includes('رجوع') ||
                                     aria === 'العودة' || aria.includes('return');
                          });
        if (backBtn) { NS.fire(backBtn); await NS.sleepGen(NS.rand(1500, 2000), myGen); }
        else { history.back(); await NS.sleepGen(2000, myGen); }
    };

    // ✅ v1.0.25 — إعادة كتابة الرد على الرسائل:
    //  - إعادة جلب قائمة المحادثات في كل دورة (العناصر القديمة تُفصل من DOM بعد الرجوع)
    //  - فحص "You:/أنت:" يعمل حتى لو سبقه اسم المحادثة
    //  - مفتاح المحادثة = الرابط فقط + فترة تهدئة (لا يتأثر بتغيّر وقت "5m")
    //  - إرسال بزر Send أو بمفتاح Enter كبديل، ونجاح الإرسال يُتحقق منه بتفريغ الحقل
    const MSG_COOLDOWN_MS = 6 * 60 * 60 * 1000;
    const dryMsgSeen = new Set();

    const isMessagesList = () => /^\/messages\/?$/.test(location.pathname);

    const convoLinks = () => Array.from(document.querySelectorAll('a[href^="/messages/"]')).filter(a => {
        if (NS.isInsidePanel(a)) return false;
        const href = a.getAttribute('href') || '';
        if (!/^\/messages\/[^/?#]+/.test(href)) return false;
        if (/^\/messages\/(inbox|settings|requests)/.test(href)) return false;
        return true;
    });

    const convoName = a => {
        const label = (a.getAttribute('aria-label') || '').trim();
        if (label) return label;
        const first = (a.innerText || '').split('\n').map(x => x.trim()).filter(Boolean)[0];
        return first || 'محادثة';
    };

    NS.doReplyToMessages = async function (myGen) {
        if (!location.pathname.includes('/messages')) return 0;
        if (!isMessagesList()) {
            await NS.goBackToMessagesList(myGen);
            return 0;
        }
        if (!NS.dailyCheck('messages')) return 0;

        if (!NS.state.messageCooldown || typeof NS.state.messageCooldown !== 'object') NS.state.messageCooldown = {};
        const cd = NS.state.messageCooldown;
        const now0 = Date.now();
        Object.keys(cd).forEach(k => { if (now0 - cd[k] > MSG_COOLDOWN_MS * 2) delete cd[k]; });

        if (!convoLinks().length) { NS.pushLog('message-info', 'ℹ️ لا توجد محادثات (قد تكون الصفحة لم تكتمل)'); return 0; }

        let count = 0;
        const tried = new Set();

        for (let guard = 0; guard < 10; guard++) {
            if (myGen !== NS.loopGeneration || NS.state.paused) return count;
            if (!NS.rateCheck()) break;
            if (!NS.dailyCheck('messages')) break;

            if (!isMessagesList()) {
                await NS.goBackToMessagesList(myGen);
                if (!await NS.sleepGen(1200, myGen)) return count;
                if (!isMessagesList()) break;
            }

            // إعادة الجلب في كل دورة
            const c = convoLinks().find(a => {
                const href = a.getAttribute('href') || '';
                if (tried.has(href)) return false;
                const preview = (a.innerText || '').slice(0, 300);
                const name = convoName(a);
                if (name.toLowerCase().includes('deleted account')) { tried.add(href); return false; }
                // آخر رسالة منّي → لا نرد على أنفسنا
                if (/(^|\n)\s*(You|أنت)\s*[:：]/i.test(preview)) { tried.add(href); return false; }
                if (NS.containsBlacklisted(preview)) { tried.add(href); return false; }
                if (NS.state.onlyArabic && !NS.isArabicText(preview)) { tried.add(href); return false; }
                if (NS.state.dryRun) return !dryMsgSeen.has(href);
                return !(cd[href] && Date.now() - cd[href] < MSG_COOLDOWN_MS);
            });
            if (!c) break;

            const href = c.getAttribute('href') || '';
            const name = convoName(c);
            const previewText = (c.innerText || '').slice(0, 300);
            tried.add(href);

            if (NS.state.dryRun) {
                dryMsgSeen.add(href);
                NS.pushLog('dry', `رد رسالة: ${name}`);
                continue;
            }

            NS.fire(c);
            NS.pushLog('message-open', `📨 فتح: ${name}`);
            if (!await NS.sleepGen(NS.rand(2000, 3500), myGen)) return count;

            const editor = await NS.waitForComposer(myGen, 8000);
            if (!editor) {
                NS.pushLog('message-fail', `❌ محرر لم يظهر — ${name}`);
                cd[href] = Date.now();
                await NS.goBackToMessagesList(myGen);
                continue;
            }
            await NS.sleepGen(NS.rand(500, 900), myGen);

            const pool = String(NS.state.messageReplyText || '').split('\n').map(s => s.trim()).filter(Boolean);
            let selected = pool.length > 0 ? pool[NS.rand(0, pool.length - 1)] : "شكراً 🙏";
            selected = NS.applyTemplateVars(selected, { name, post: previewText });
            if (NS.state.autoHashtags) selected = NS.appendHashtags(selected);

            NS.setInputValue(editor, selected);
            if (!await NS.sleepGen(NS.rand(1200, 2000), myGen)) return count;

            const readEditor = () => (editor.value != null && editor.tagName === 'TEXTAREA'
                ? editor.value : (editor.innerText || editor.textContent || '')).trim();
            if (!readEditor()) {
                NS.pushLog('message-fail', `❌ النص لم يُكتب — ${name}`);
                cd[href] = Date.now();
                await NS.goBackToMessagesList(myGen);
                continue;
            }

            const send = Array.from(document.querySelectorAll('button, [role="button"]')).find(b => {
                if (NS.isInsidePanel(b) || b.disabled) return false;
                if (b.getAttribute('aria-disabled') === 'true') return false;
                const l = (b.getAttribute('aria-label') || '').toLowerCase().trim();
                const t = (b.innerText || '').trim().toLowerCase();
                const tid = (b.getAttribute('data-testid') || '').toLowerCase();
                return l === 'send' || l.includes('send message') || l === 'إرسال' || l.includes('إرسال رسالة') ||
                       t === 'send' || t === 'إرسال' || tid.includes('send');
            });

            NS.rateRecord();
            if (send) {
                NS.fire(send);
            } else {
                // بديل: Enter يرسل الرسالة في محادثات bsky
                editor.focus();
                const ev = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
                try { editor.dispatchEvent(new KeyboardEvent('keydown', ev)); } catch (e) {}
                try { editor.dispatchEvent(new KeyboardEvent('keypress', ev)); } catch (e) {}
                try { editor.dispatchEvent(new KeyboardEvent('keyup', ev)); } catch (e) {}
            }
            await NS.sleepGen(NS.rand(1800, 2800), myGen);

            // نجاح الإرسال = الحقل فُرّغ (أو اختفى)
            const stillThere = document.contains(editor) && readEditor() === selected.trim();
            cd[href] = Date.now();
            if (stillThere) {
                NS.pushLog('message-fail', `❌ لم يُرسَل — ${name}${send ? '' : ' (لا يوجد زر إرسال)'}`);
            } else {
                NS.bumpStat('messageReplies');
                NS.dailyIncrement('messages');
                count++;
                NS.pushLog('message-reply', `✅ رد على ${name}`);
                NS.notify('رد رسالة', name);
            }
            NS.forceSaveSettings();

            await NS.goBackToMessagesList(myGen);
            if (!await NS.sleepGen(NS.rand(1200, 2000), myGen)) return count;
        }
        return count;
    };

    NS.doAutoReply = async function (myGen) {
        if (!NS.state.autoReply) return 0;
        if (!NS.rateCheck()) return 0;
        if (!NS.dailyCheck('replies')) { NS.pushLog('limit', '⛔ حد الردود'); return 0; }

        const btns = NS.findReplyButtons();
        if (!btns.length) { NS.pushLog('reply-info', 'ℹ️ لا توجد أزرار رد'); return 0; }

        const btn = btns[NS.rand(0, btns.length - 1)];

        const c = btn.closest('[data-testid^="feedItem-by-"]')
               || btn.closest('[data-testid*="post"]')
               || btn.closest('[role="article"]')
               || btn.closest('[role="link"]')
               || btn.closest('article')
               || (function () {
                      let p = btn;
                      for (let i = 0; i < 12 && p; i++) {
                          if (p.querySelector && p.querySelector('a[href*="/post/"]')) return p;
                          p = p.parentElement;
                      }
                      return null;
                  })();

        if (c) {
            const postTextCheck = (c.innerText || '').slice(0, 800);
            if (NS.containsBlacklisted(postTextCheck)) { NS.pushLog('reply-skip', '⏭️ محظور'); return 0; }
            if (NS.state.useKeywordFilter && !NS.matchesKeywords(postTextCheck)) { NS.pushLog('reply-skip', '⏭️ كلمات مفتاحية'); return 0; }
            if (NS.state.onlyArabic && !NS.isArabicText(postTextCheck)) { NS.pushLog('reply-skip', '⏭️ ليس عربي'); return 0; }
        }

        let pool;
        if (c && (NS.postHasVideo(c) || NS.postHasImage(c))) {
            pool = String(NS.state.replyWithImage || '').split('\n').map(s => s.trim()).filter(Boolean);
        } else {
            pool = String(NS.state.replyTextOnly || '').split('\n').map(s => s.trim()).filter(Boolean);
        }
        if (!pool.length) pool = String(NS.state.customReplyText || '').split('\n').map(s => s.trim()).filter(Boolean);
        if (!pool.length) pool = ["منشور رائع! ✨", "Great post! 👍", "Nice! 👏"];

        let selected = pool[NS.rand(0, pool.length - 1)];
        const postText = c ? (c.innerText || '').slice(0, 200) : '';
        selected = NS.applyTemplateVars(selected, { post: postText });
        selected = NS.appendHashtags(selected);

        if (NS.state.dryRun) { NS.pushLog('dry', `رد: "${selected.slice(0, 40)}"`); return 0; }

        for (let attempt = 1; attempt <= 2; attempt++) {
            if (myGen !== NS.loopGeneration || NS.state.paused) return 0;
            try {
                if (NS.findComposer()) await NS.dismissComposer(myGen);
                btn.scrollIntoView({ block: 'center', behavior: 'instant' });
                if (!await NS.sleepGen(NS.rand(500, 900), myGen)) return 0;
                NS.rateRecord();
                NS.fire(btn);

                const editor = await NS.waitForComposer(myGen, 10000);
                if (!editor) {
                    NS.pushLog('reply-fail', `❌ محرر (محاولة ${attempt})`);
                    try { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true })); } catch (e) {}
                    await NS.sleepGen(800, myGen);
                    continue;
                }
                await NS.sleepGen(NS.rand(500, 900), myGen);
                NS.setInputValue(editor, selected);
                if (!await NS.sleepGen(NS.rand(1200, 1800), myGen)) return 0;

                const written = (editor.value || editor.innerText || '').trim();
                if (!written) { NS.pushLog('reply-fail', '❌ النص لم يُكتب'); continue; }

                const send = NS.findComposerSend();
                if (!send) { NS.pushLog('reply-fail', '❌ زر الإرسال'); continue; }
                if (send.disabled) {
                    await NS.sleepGen(800, myGen);
                    if (send.disabled) { NS.pushLog('reply-fail', '❌ معطّل'); continue; }
                }

                NS.rateRecord();
                NS.fire(send);
                await NS.sleepGen(NS.rand(1500, 2500), myGen);

                NS.bumpStat('replies');
                NS.dailyIncrement('replies');
                NS.pushLog('reply', `✅ "${selected.slice(0, 40)}"`);
                NS.state.lastClickResult = `✅ رد: ${selected.slice(0, 30)}`;
                NS.notify('رد تلقائي', selected.slice(0, 40));
                return 1;
            } catch (e) {
                NS.captureError(e, 'doAutoReply');
                await NS.sleepGen(1000, myGen);
            }
        }
        return 0;
    };

    NS.doFollowEngagers = async function (myGen) {
        if (!NS.state.followEngagers || !NS.dailyCheck('engagerFollows')) return 0;
        if (!NS.state.engagerQueue || NS.state.engagerQueue.length === 0) return 0;

        const handle = NS.state.engagerQueue[0];
        const targetPath = `/profile/${handle}`;

        if (location.pathname !== targetPath) {
            if (!NS.state.engagerAttempts) NS.state.engagerAttempts = {};
            NS.state.engagerAttempts[handle] = (NS.state.engagerAttempts[handle] || 0) + 1;
            if (NS.state.engagerAttempts[handle] > 3) {
                delete NS.state.engagerAttempts[handle];
                NS.state.engagerQueue.shift();
                NS.pushLog('engager-skip', `⏭️ فشل مرات: ${handle}`);
                NS.saveSettings();
                return 0;
            }
            NS.saveSettings();

            if (myGen !== NS.loopGeneration || NS.state.paused) return 0;
            await NS.sleepGen(1500, myGen);
            if (myGen !== NS.loopGeneration || NS.state.paused) return 0;

            NS.pushLog('engager-nav', `🧭 → ${targetPath}`);
            NS.forceSaveSettings();
            location.href = 'https://bsky.app' + targetPath;
            return 0;
        }

        if (NS.state.engagerAttempts && NS.state.engagerAttempts[handle]) {
            delete NS.state.engagerAttempts[handle];
        }
        NS.state.engagerQueue.shift();
        NS.saveSettings();

        const target = NS.collectAllFollowButtons().find(b => b.handle === handle);
        if (!target) {
            NS.pushLog('engager-skip', `⏭️ لا يوجد زر: ${handle}`);
            return 0;
        }

        if (NS.state.dryRun) {
            NS.pushLog('dry', `متابعة متفاعل: ${handle}`);
            return 0;
        }

        NS.rateRecord();
        NS.fire(target.btn);
        if (!await NS.sleepGen(2500, myGen)) return 0;

        if (followDone(target)) {
            NS.bumpStat('engagerFollows');
            NS.dailyIncrement('engagerFollows');
            NS.pushLog('engager', `✅ ${handle}`);
            return 1;
        }
        NS.pushLog('engager-fail', `❌ ${handle}`);
        return 0;
    };

    NS.collectEngagers = function () {
        if (!NS.state.followEngagers) return;
        if (!location.pathname.includes('/notifications')) return;
        const notifications = document.querySelectorAll('[data-testid^="feedItem-by-"]');
        for (const n of notifications) {
            const txt = (n.innerText || '').slice(0, 300);
            const type = NS.detectNotificationType(txt);
            if (type !== 'like' && type !== 'reply' && type !== 'repost') continue;
            const handle = NS.getHandleFromContainer(n);
            if (!handle || handle === NS.state.myHandle) continue;
            if (NS.containsBlacklisted(handle)) continue;
            if (NS.state.knownFollowers.includes(handle)) continue;
            if (!NS.state.engagerQueue.includes(handle)) {
                NS.state.engagerQueue.push(handle);
                if (NS.state.engagerQueue.length > 200) NS.state.engagerQueue.shift();
            }
        }
        NS.saveSettings();
    };

    NS.trackCurrentFollowers = function () {
        if (!NS.state.trackUnfollowers) return;
        if (!NS.isOwnProfilePage(['followers'])) return;
        const handles = new Set();
        document.querySelectorAll('a[href^="/profile/"]').forEach(a => {
            if (NS.isInsidePanel(a)) return;
            const h = a.getAttribute('href').replace('/profile/', '').split('/')[0];
            if (h && h !== NS.state.myHandle && !h.includes('?')) handles.add(h);
        });
        if (!handles.size) return;
        if (NS.state.knownFollowers.length === 0) {
            NS.state.knownFollowers = Array.from(handles).slice(-2000);
            NS.forceSaveSettings();
            NS.pushLog('tracker', `📥 حفظ ${handles.size} متابع`);
            return;
        }
        const prev = new Set(NS.state.knownFollowers);
        const lost = Array.from(prev).filter(h => !handles.has(h));
        if (lost.length > 0 && prev.size > 0 && handles.size >= prev.size * 0.9) {
            lost.slice(0, 5).forEach(h => NS.pushLog('unfollower', `👋 ألغى: ${h}`));
        }
        const merged = new Set([...NS.state.knownFollowers, ...handles]);
        NS.state.knownFollowers = Array.from(merged).slice(-2000);
        NS.forceSaveSettings();
    };

    console.log('📦 actions محمّل - v' + NS.version);
})();

/* ═══════════════════ ui ═══════════════════ */
(function () {
    'use strict';
    const NS = window.__BSKY;
    if (!NS) { console.error('❌ ui'); return; }

    NS.autoDetectMyHandle = function () {
        if (NS.state.myHandle) return;
        let link = document.querySelector('a[data-testid="AppTabBar_Profile_Link"]')
                || document.querySelector('nav a[aria-label="Profile"]')
                || document.querySelector('a[href^="/profile/"][aria-label*="rofile"]')
                || document.querySelector('a[aria-label="Profile"][role="link"]');
        if (link) {
            const m = (link.getAttribute('href') || '').match(/\/profile\/([^/]+)/);
            if (m && m[1]) {
                NS.state.myHandle = m[1];
                NS.forceSaveSettings();
                NS.notify('تم الاكتشاف', m[1]);
                return;
            }
        }
        const feedback = document.querySelector('a[href*="zendesk.com"][href*="="]');
        if (feedback) {
            const m = (feedback.getAttribute('href') || '').match(/=([a-z0-9.-]+\.bsky\.social)/i);
            if (m && m[1]) {
                NS.state.myHandle = m[1];
                NS.forceSaveSettings();
                NS.notify('تم الاكتشاف', m[1]);
            }
        }
    };

    NS.findScrollContainer = function () {
        const now = Date.now();
        if (NS.scrollCache.el && now - NS.scrollCache.ts < 10000 &&
            NS.scrollCache.path === location.pathname &&
            document.contains(NS.scrollCache.el) &&
            NS.scrollCache.el.scrollHeight > NS.scrollCache.el.clientHeight + 100) {
            return NS.scrollCache.el;
        }
        const de = document.scrollingElement || document.documentElement;
        if (de && de.scrollHeight > de.clientHeight + 300) {
            NS.scrollCache = { el: de, ts: now, path: location.pathname };
            return de;
        }
        let best = null, bestScore = 0;
        for (const el of document.querySelectorAll('main, main *')) {
            if (NS.isInsidePanel(el)) continue;
            const s = getComputedStyle(el);
            if (s.overflowY !== 'auto' && s.overflowY !== 'scroll') continue;
            const sc = el.scrollHeight - el.clientHeight;
            if (sc < 300) continue;
            let d = 0, p = el;
            while (p) { d++; p = p.parentElement; }
            const score = sc - d;
            if (score > bestScore) { bestScore = score; best = el; }
        }
        const result = best || de;
        NS.scrollCache = { el: result, ts: now, path: location.pathname };
        return result;
    };

    NS.autoScrollDown = async function (aggressive, myGen) {
        if (!NS.state.autoScroll) return;
        const c = NS.findScrollContainer();
        if (!c || NS.isInsidePanel(c)) return;
        const b = c.scrollTop;
        const step = aggressive ? c.clientHeight * 1.5 : c.clientHeight * 0.85;
        c.scrollTop = b + step;
        c.dispatchEvent(new Event('scroll', { bubbles: true }));
        await NS.sleepGen(aggressive ? NS.rand(2500, 4000) : NS.rand(1500, 3000), myGen);
    };

    NS.maybeResetMemory = function () {
        const e = (Date.now() - NS.lastMemoryReset) / 60000;
        if (e >= NS.state.resetMemoryEveryMin) {
            ['processedLikes','processedFollows','processedFollowBacks','processedCommentLikes',
             'processedNotifReplies','processedMessages','processedReposts','processedPosts']
                .forEach(k => NS.state[k] = NS.state[k].slice(-200));
            NS.lastMemoryReset = Date.now();
            NS.saveSettings();
        }
    };

    NS.updateToggleButton = function () {
        const btn = document.getElementById('b11-toggle');
        if (!btn) return;
        if (NS.state.paused) {
            btn.innerText = '▶️ تشغيل البوت';
            btn.className = 'b11-btn green';
        } else {
            btn.innerText = '⏸️ إيقاف البوت';
            btn.className = 'b11-btn red';
        }
    };

    NS.startBot = function () {
        NS.state.paused = false;
        NS.forceSaveSettings();
        NS.updateToggleButton();
        NS.setFooter('⏳ جاري التشغيل...');
        NS.pushLog('start', '▶️ تم تشغيل البوت يدوياً');
        setTimeout(() => { NS.botLoop(); }, 500);
    };

    NS.stopBot = function () {
        NS.state.paused = true;
        NS.forceSaveSettings();
        NS.loopGeneration++;
        NS.activeLoopId = null;
        NS.cyclesWithoutAction = 0;
        NS.updateToggleButton();
        NS.setFooter('⏸️ البوت موقوف — Shift+B');
        NS.notify('البوت موقوف', 'اضغط الزر مرة أخرى للتشغيل');
        NS.pushLog('stop', '⏸️ تم إيقاف البوت يدوياً');
    };

    NS.botLoop = async function () {
        const myGen = ++NS.loopGeneration;
        NS.activeLoopId = myGen;
        NS.cyclesWithoutAction = 0;
        if (!NS.state.myHandle && NS.handleDetectionAttempts < 5) {
            NS.autoDetectMyHandle();
            NS.handleDetectionAttempts++;
        }
        NS.pushLog('startup', `🚀 فحص الصفحة: ${location.pathname}`);
        console.log(`▶️ جيل ${myGen}`);
        await NS.waitForContent(myGen, 15000);

        while (NS.activeLoopId === myGen && myGen === NS.loopGeneration) {
            let actionCount = 0;
            try {
                if (NS.state.paused) {
                    NS.setFooter('⏸️ موقوف');
                    if (!await NS.sleepGen(2000, myGen)) break;
                    continue;
                }
                if (NS.state.scheduleEnabled && !NS.isWithinSchedule()) {
                    NS.setFooter('⏰ خارج الجدولة');
                    if (!await NS.sleepGen(60000, myGen)) break;
                    continue;
                }
                if (Date.now() < (Number(NS.state.safetyPauseUntil) || 0)) {
                    NS.setFooter('⛔ إيقاف مؤقت حتى ' + new Date(NS.state.safetyPauseUntil).toLocaleTimeString('ar-EG'));
                    if (!await NS.sleepGen(15000, myGen)) break;
                    continue;
                }
                {
                    NS.checkScheduledPosts();
                    NS.checkContentCalendar();
                    NS.checkRecurringPosts();
                    actionCount += await NS.apiTick(myGen);
                    if (myGen !== NS.loopGeneration || NS.state.paused) break;

                    const onN = location.pathname.includes('/notifications');
                    const onM = location.pathname.includes('/messages');
                    const onF = location.pathname.includes('/followers');

                    if (onF) NS.trackCurrentFollowers();
                    if (onN) NS.collectEngagers();

                    if (NS.state.paused) continue;
                    if (NS.state.autoReplyMessages && onM) actionCount += await NS.doReplyToMessages(myGen);
                    if (myGen !== NS.loopGeneration || NS.state.paused) break;

                    if (NS.state.autoFollowBack && onN) actionCount += await NS.doFollowBack(myGen);
                    if (myGen !== NS.loopGeneration || NS.state.paused) break;

                    if (NS.state.autoReplyNotifications && onN) actionCount += await NS.doReplyToNotifications(myGen);
                    if (myGen !== NS.loopGeneration || NS.state.paused) break;

                    if (NS.state.autoLikeCommenters && (onN || /\/profile\//.test(location.pathname)))
                        actionCount += await NS.doLikeCommenters(myGen);
                    if (myGen !== NS.loopGeneration || NS.state.paused) break;

                    if (NS.state.autoLike && !NS.apiModeOn()) actionCount += await NS.doAutoLike(myGen);
                    if (myGen !== NS.loopGeneration || NS.state.paused) break;

                    if (NS.state.autoRepost && !NS.apiModeOn()) actionCount += await NS.doAutoRepost(myGen);
                    if (myGen !== NS.loopGeneration || NS.state.paused) break;

                    if (NS.state.autoFollow && !NS.apiModeOn()) actionCount += await NS.doAutoFollow(myGen);
                    if (myGen !== NS.loopGeneration || NS.state.paused) break;

                    if (NS.state.autoUnfollow) actionCount += await NS.doCleanupNonFollowers(myGen);
                    if (myGen !== NS.loopGeneration || NS.state.paused) break;

                    if (NS.state.followEngagers) actionCount += await NS.doFollowEngagers(myGen);
                    if (myGen !== NS.loopGeneration || NS.state.paused) break;

                    if (NS.state.autoReply && !onN && !onM) actionCount += await NS.doAutoReply(myGen);
                    if (myGen !== NS.loopGeneration || NS.state.paused) break;

                    NS.maybeResetMemory();
                    await NS.maybeAutoNavigate(myGen);
                    if (myGen !== NS.loopGeneration || NS.state.paused) break;

                    if (actionCount === 0) {
                        NS.cyclesWithoutAction++;
                        NS.setFooter(`⚠️ لا جديد (${NS.cyclesWithoutAction}/${NS.state.stuckThreshold})`);
                        if (NS.cyclesWithoutAction >= NS.state.stuckThreshold) {
                            await NS.autoScrollDown(true, myGen);
                            NS.cyclesWithoutAction = 0;
                        } else {
                            await NS.autoScrollDown(false, myGen);
                        }
                    } else {
                        NS.cyclesWithoutAction = 0;
                        await NS.autoScrollDown(false, myGen);
                        if (NS.state.humanBreakEnabled) {
                            NS.state.actionCounter = (NS.state.actionCounter || 0) + actionCount;
                            const threshold = NS.rand(NS.state.humanBreakEveryMin, NS.state.humanBreakEveryMax);
                            if (NS.state.actionCounter >= threshold) {
                                const bm = NS.rand(NS.state.breakDurationMin, NS.state.breakDurationMax);
                                NS.pushLog('break', `☕ ${bm} د`);
                                NS.setFooter(`☕ استراحة ${bm} دقيقة...`);
                                NS.state.actionCounter = 0;
                                NS.forceSaveSettings();
                                if (!await NS.sleepGen(bm * 60000 + NS.rand(0, 30000), myGen)) break;
                            } else NS.forceSaveSettings();
                        }
                    }
                }
            } catch (err) {
                console.error('🔴 خطأ:', err);
                NS.captureError(err, 'botLoop');
                if (actionCount === 0) NS.cyclesWithoutAction++;
            }
            if (NS.state.paused) {
                NS.setFooter('⏸️ موقوف');
            } else {
                NS.setFooter(`⏱️ يعمل — ${actionCount} فعل`);
            }
            const wait = actionCount > 0 ? NS.state.fastCycleMs : NS.rand(4000, 7000);
            if (!await NS.sleepGen(wait, myGen)) break;
        }
        if (NS.activeLoopId === myGen) NS.activeLoopId = null;
        console.log(`🔚 خرج جيل ${myGen}`);
    };

    NS.setFooter = function (msg) {
        const el = document.getElementById('b11-footer');
        if (el) el.innerText = msg + ' • Shift+B';
    };

    NS.exportToSheets = function () {
        const rows = [['التاريخ','إعجابات','متابعات','إلغاء','ردود','رد متابعة','إعجاب معلق','رد إشعار','رد رسالة','منشورات','إعادة نشر']];
        NS.stats.history.forEach(h => rows.push([h.d, h.likes||0, h.follows||0, h.unfollows||0, h.replies||0,
            h.followBacks||0, h.commentLikes||0, h.notifReplies||0, h.messageReplies||0, h.posts||0, h.reposts||0]));
        const tsv = rows.map(r => r.join('\t')).join('\n');
        if (typeof GM_setClipboard === 'function') GM_setClipboard(tsv);
        else navigator.clipboard.writeText(tsv);
        alert('✅ تم النسخ');
    };

    // تصدير بدون كلمات المرور المشفّرة (المفتاح مرتبط بهذا الجهاز ولا يفيد في غيره)
    NS.exportSettings = function () {
        const state = Object.assign({}, NS.state);
        state.blueskyAppPassword = '';
        state.secrets = {};
        const profiles = NS.profiles.map(p => {
            const c = Object.assign({}, p);
            c.appPassword = '';
            if (c.settings) c.settings = Object.assign({}, c.settings, { blueskyAppPassword: '' });
            return c;
        });
        const data = { version: NS.version, exported: new Date().toISOString(),
            state, stats: NS.stats, profiles };
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `bsky-bot-${NS.todayStr()}.json`;
        a.click();
    };

    NS.importSettings = function (file) {
        const r = new FileReader();
        r.onload = e => {
            try {
                const d = JSON.parse(e.target.result);
                if (d.state) {
                    const keepPass = NS.state.blueskyAppPassword;
                    NS.safeAssign(NS.state, d.state);
                    if (!d.state.blueskyAppPassword) NS.state.blueskyAppPassword = keepPass;
                }
                if (d.stats) { NS.safeAssign(NS.stats, d.stats); NS.saveStats(); }
                if (d.profiles && Array.isArray(d.profiles)) {
                    // نحتفظ بكلمات مرور الحسابات الحالية إن كانت الملفات المستوردة بلا كلمة مرور
                    const old = NS.profiles;
                    NS.profiles = d.profiles.filter(p => p && typeof p === 'object').map(p => {
                        if (!p.appPassword) {
                            const m = old.find(o => o.handle && o.handle === p.handle);
                            if (m) p.appPassword = m.appPassword;
                        }
                        return p;
                    });
                    NS.saveProfiles();
                }
                NS.forceSaveSettings();
                alert('✅ تم الاستيراد');
                location.reload();
            } catch (err) { alert('❌ ملف غير صالح: ' + err.message); }
        };
        r.readAsText(file);
    };

    NS.saveCurrentAsProfile = function (name) {
        const cleanSettings = JSON.parse(JSON.stringify(NS.state));
        delete cleanSettings.processedLikes;
        delete cleanSettings.activityLog;
        NS.profiles.push({
            name: name,
            handle: NS.state.myHandle,
            appPassword: NS.state.blueskyAppPassword,
            did: null,
            settings: cleanSettings
        });
        NS.saveProfiles();
        alert(`✅ حُفظ: ${name}\n📛 ${NS.state.myHandle}\n🔑 ${NS.hasAppPassword() ? 'محفوظة' : '⚠️ فارغة'}`);
    };

    NS.addNewProfile = async function (handle, appPassword, displayName) {
        handle = String(handle || '').trim();
        appPassword = String(appPassword || '').trim();
        displayName = String(displayName || '').trim() || handle;
        if (!handle) { alert('⚠️ أدخل اسم الحساب'); return false; }
        if (!appPassword) { alert('⚠️ أدخل كلمة مرور التطبيق'); return false; }
        const exists = NS.profiles.some(p => {
            const h = p.handle || (p.settings && p.settings.myHandle) || '';
            return h.toLowerCase() === handle.toLowerCase();
        });
        if (exists) { alert(`⚠️ الحساب موجود: ${handle}`); return false; }

        // كلمة المرور تُشفَّر دائماً (لا نخزّنها كنص صريح)
        const encPass = await NS.encrypt(appPassword);
        NS.profiles.push({
            name: displayName,
            handle: handle,
            appPassword: encPass,
            did: null,
            settings: NS.safeAssign({}, JSON.parse(JSON.stringify(NS.defaultState)), {
                myHandle: handle,
                blueskyAppPassword: encPass
            })
        });
        NS.saveProfiles();
        alert(`✅ تمت الإضافة: ${displayName}`);
        NS.renderProfiles();
        NS.populatePostAccountSelect();
        return true;
    };

    NS.switchProfile = function (idx) {
        if (!NS.profiles[idx]) return;
        const curIdx = NS.profiles.findIndex(x =>
            !!NS.state.myHandle && String(x.handle || (x.settings && x.settings.myHandle) || '').toLowerCase() === String(NS.state.myHandle).toLowerCase());
        const current = curIdx >= 0 ? NS.profiles[curIdx] : null;
        if (current) {
            current.settings = JSON.parse(JSON.stringify(NS.state));
            current.handle = NS.state.myHandle;
            current.appPassword = NS.state.blueskyAppPassword;
        }
        const p = NS.profiles[idx];
        NS.state = NS.safeAssign({}, JSON.parse(JSON.stringify(NS.defaultState)), p.settings || {});
        if (p.handle) NS.state.myHandle = p.handle;
        if (p.appPassword) NS.state.blueskyAppPassword = p.appPassword;
        NS.clearSessions();
        ['unfollowedUsers','processedLikes','processedFollows','processedFollowBacks',
         'processedCommentLikes','processedNotifReplies','processedMessages','processedReposts',
         'processedPosts','activityLog','scheduledPosts','knownFollowers','engagerQueue','bestReposted','modDone','recurring','rssSeen','growth']
            .forEach(k => { if (!Array.isArray(NS.state[k])) NS.state[k] = []; });
        NS.activeProfileIdx = idx;
        NS.forceSaveSettings();
        NS.saveProfiles();
        NS.notify('تم التبديل', p.name + ' — بدّل الحساب في موقع bsky نفسه أيضاً');
        setTimeout(() => location.reload(), 800);
    };

    NS.deleteProfile = function (idx) {
        if (!confirm('حذف الحساب؟')) return;
        NS.profiles.splice(idx, 1);
        if (NS.activeProfileIdx === idx) NS.activeProfileIdx = -1;
        else if (NS.activeProfileIdx > idx) NS.activeProfileIdx--;
        NS.saveProfiles();
        NS.renderProfiles();
    };

    NS.populatePostAccountSelect = function () {
        const sel = document.getElementById('b11-post-account');
        if (!sel) return;
        const prevVal = sel.value;
        sel.innerHTML = '';
        const optCur = document.createElement('option');
        optCur.value = '-1';
        optCur.textContent = `الحساب الحالي (${NS.state.myHandle || 'غير محدد'})`;
        sel.appendChild(optCur);
        NS.profiles.forEach((p, i) => {
            const opt = document.createElement('option');
            opt.value = String(i);
            const h = p.handle || (p.settings && p.settings.myHandle) || '—';
            const hasPass = !!(p.appPassword || (p.settings && p.settings.blueskyAppPassword));
            opt.textContent = `${p.name} — ${h}${hasPass ? '' : ' ⚠️ بلا كلمة مرور'}`;
            sel.appendChild(opt);
        });
        if (prevVal && Array.from(sel.options).some(o => o.value === prevVal)) sel.value = prevVal;
    };

    NS.createDashboard = function () {
        if (document.getElementById(NS.PANEL_ID)) return;
        const s = NS.state;

        const mini = document.createElement('div');
        mini.id = NS.PANEL_ID + '-mini';
        mini.innerHTML = 'B';
        Object.assign(mini.style, {
            position: 'fixed', bottom: '20px', right: '20px', zIndex: '99998',
            width: '50px', height: '50px', borderRadius: '12px',
            background: 'linear-gradient(135deg, #0085ff, #0066cc)',
            color: '#fff', fontSize: '26px', fontWeight: '900',
            display: s.collapsed ? 'flex' : 'none',
            alignItems: 'center', justifyContent: 'center',
            cursor: 'pointer', boxShadow: '0 4px 16px rgba(0,133,255,0.5)',
            fontFamily: 'Arial, sans-serif', userSelect: 'none'
        });
        mini.onclick = () => {
            mini.style.display = 'none';
            const p = document.getElementById(NS.PANEL_ID);
            if (p) p.style.display = 'flex';
            NS.state.collapsed = false;
            NS.saveSettings();
        };
        document.body.appendChild(mini);

        const panel = document.createElement('div');
        panel.id = NS.PANEL_ID;
        panel.style.display = s.collapsed ? 'none' : 'flex';
        panel.innerHTML = NS.buildDashboardHTML();
        document.body.appendChild(panel);
        // لا نترك اختصارات bsky (j/k/n/…) تلتقط ما نكتبه داخل اللوحة
        ['keydown', 'keyup', 'keypress'].forEach(ev => panel.addEventListener(ev, e => e.stopPropagation()));

        NS.injectCSS();
        NS.bindDashboardEvents(panel, mini);
        NS.renderAll();
        NS.populatePostAccountSelect();
        NS.updateToggleButton();
    };

    NS.buildDashboardHTML = function () {
        const s = NS.state, esc = NS.esc;
        const passPlaceholder = NS.hasAppPassword()
            ? '✅ محفوظة — أدخل جديدة للتغيير'
            : 'xxxx-xxxx-xxxx-xxxx';
        return `
        <div id="b11-header">
            <div class="b11-brand">
                <div class="b11-logo">B</div>
                <div>
                    <div class="b11-title">بوت بلو سكاي</div>
                    <div class="b11-ver">v${NS.version} PRO</div>
                </div>
            </div>
            <div class="b11-controls">
                <button class="b11-icon" id="b11-theme">🌓</button>
                <button class="b11-icon" id="b11-collapse">➖</button>
                <button class="b11-icon" id="b11-close">✖</button>
            </div>
        </div>
        <div id="b11-tabs">
            <button class="b11-tab active" data-t="inter">🎯 تفاعل</button>
            <button class="b11-tab" data-t="schedule">⏰ نشر</button>
            <button class="b11-tab" data-t="filter">🛡️ فلاتر</button>
            <button class="b11-tab" data-t="advanced">🚀 متقدم</button>
            <button class="b11-tab" data-t="analytic">📊 تحليل</button>
            <button class="b11-tab" data-t="settings">⚙️ إعدادات</button>
            <button class="b11-tab" data-t="errors">🐛 أخطاء</button>
            <button class="b11-tab" data-t="log">📜 سجل</button>
        </div>
        <div id="b11-body">

        <div class="b11-pane" data-p="inter">
            <div class="b11-status">
                <span id="b11-dbg-like">❤️?</span>
                <span id="b11-dbg-follow">👤?</span>
                <span id="b11-dbg-loop">🔄0</span>
                <span id="b11-dbg-cycle">📊0</span>
                <span id="b11-dbg-break">☕0</span>
            </div>
            <div class="b11-last"><b>🎯 آخر نتيجة:</b> <span id="b11-last-result">—</span></div>
            <button id="b11-toggle" class="b11-btn ${s.paused ? 'green' : 'red'}">${s.paused ? '▶️ تشغيل البوت' : '⏸️ إيقاف البوت'}</button>
            <div class="b11-section">
                <div class="b11-section-title" style="color:#f59e0b;">🔄 من الإشعارات</div>
                <label><input type="checkbox" id="b11-fback" ${s.autoFollowBack?'checked':''}> رد المتابعة</label>
                <label><input type="checkbox" id="b11-clike" ${s.autoLikeCommenters?'checked':''}> إعجاب المعلّقين</label>
                <label><input type="checkbox" id="b11-notif-reply" ${s.autoReplyNotifications?'checked':''}> الرد على الإشعارات</label>
            </div>
            <div class="b11-section">
                <div class="b11-section-title" style="color:#a855f7;">📨 الرسائل</div>
                <label><input type="checkbox" id="b11-msg-reply" ${s.autoReplyMessages?'checked':''}> الرد على الرسائل</label>
                <textarea id="b11-msg-txt" rows="2" class="b11-textarea">${esc(s.messageReplyText)}</textarea>
            </div>
            <div class="b11-section">
                <div class="b11-section-title" style="color:#0085ff;">🎯 عام</div>
                <label><input type="checkbox" id="b11-like" ${s.autoLike?'checked':''}> إعجاب تلقائي</label>
                <label><input type="checkbox" id="b11-follow" ${s.autoFollow?'checked':''}> متابعة تلقائية</label>
                <label><input type="checkbox" id="b11-repost" ${s.autoRepost?'checked':''}> إعادة نشر</label>
                <label><input type="checkbox" id="b11-scroll-on" ${s.autoScroll?'checked':''}> تمرير تلقائي</label>
                <label><input type="checkbox" id="b11-nav" ${s.navEnabled?'checked':''}> 🧭 تنقّل آلي</label>
                <label><input type="checkbox" id="b11-unfollow" ${s.autoUnfollow?'checked':''}> 🧹 إلغاء متابعة</label>
                <label><input type="checkbox" id="b11-reply" ${s.autoReply?'checked':''}> رد تلقائي عام</label>
                <label style="background:#3b2a05;padding:4px 6px;border-radius:5px;border:1px solid #f59e0b;"><input type="checkbox" id="b11-dry" ${s.dryRun?'checked':''}> 🧪 وضع التجربة (لا ينفّذ فعلياً — ألغِه ليعمل البوت)</label>
            </div>
            <div class="b11-section">
                <div class="b11-section-title">💬 قوالب الردود</div>
                <label style="font-size:10px;">📝 نص فقط:</label>
                <textarea id="b11-reply-txt" rows="2" class="b11-textarea">${esc(s.replyTextOnly)}</textarea>
                <label style="font-size:10px;">🖼️ صور/فيديو:</label>
                <textarea id="b11-reply-img" rows="2" class="b11-textarea">${esc(s.replyWithImage)}</textarea>
                <label style="font-size:10px;">💬 عام:</label>
                <textarea id="b11-reply-general" rows="2" class="b11-textarea">${esc(s.customReplyText)}</textarea>
            </div>
            <div class="b11-section">
                <label>👤 اسم حسابك:</label>
                <input type="text" id="b11-myhandle" value="${esc(s.myHandle)}" placeholder="username.bsky.social">
            </div>
        </div>

        <div class="b11-pane" data-p="schedule" style="display:none">
            <div class="b11-section">
                <div class="b11-section-title" style="color:#3b82f6;">🔑 كلمة مرور التطبيق</div>
                <input type="password" id="b11-app-pass" value="" placeholder="${passPlaceholder}" autocomplete="off">
                <div style="font-size:9px;color:#94a3b8;">${NS.hasAppPassword() ? '✅ محفوظة — أدخل قيمة جديدة للتغيير' : 'أدخلها مرة واحدة'}</div>
                <label style="margin-top:6px;"><input type="checkbox" id="b11-encrypt" ${s.encryptPasswords?'checked':''}> 🔐 تشفير AES-GCM</label>
                <div class="b11-app-pass-hint">
                    ⚠️ من: <a href="${NS.APP_PASSWORD_URL}" target="_blank">${NS.APP_PASSWORD_URL}</a>
                </div>
            </div>
            <div class="b11-section">
                <div class="b11-section-title">📝 منشور جديد</div>
                <label style="font-size:10px;">👤 الحساب الناشر:</label>
                <select id="b11-post-account" class="b11-textarea" style="padding:6px 8px;">
                    <option value="-1">الحساب الحالي</option>
                </select>
                <textarea id="b11-post-text" rows="3" class="b11-textarea" placeholder="نص المنشور..."></textarea>
                <label style="font-size:10px;">🖼️ صورة/فيديو:</label>
                <input type="file" id="b11-post-media" accept="image/*,video/*">
                <label style="font-size:10px;">📝 Alt:</label>
                <input type="text" id="b11-post-alt" placeholder="وصف الصورة">
                <label style="font-size:10px;">⏰ وقت النشر:</label>
                <input type="datetime-local" id="b11-post-time">
                <button id="b11-add-post" class="b11-btn green">➕ إضافة منشور</button>
            </div>
            <div class="b11-section">
                <div class="b11-section-title">📋 المنشورات المجدولة</div>
                <div id="b11-post-list"></div>
                <button id="b11-clear-posts" class="b11-btn gray">🗑️ مسح المنشورات المنشورة</button>
            </div>
            <div class="b11-section">
                <div class="b11-section-title">🌤️ الطقس</div>
                <label><input type="checkbox" id="b11-weather-on" ${s.weatherPosts?'checked':''}> إضافة الطقس</label>
                <input type="text" id="b11-weather-city" value="${esc(s.weatherCity)}" placeholder="المدينة">
                <div class="b11-btn-row" style="grid-template-columns:1fr 1fr;">
                    <input type="number" id="b11-weather-lat" value="${s.weatherLat}" step="0.001">
                    <input type="number" id="b11-weather-lon" value="${s.weatherLon}" step="0.001">
                </div>
                <button id="b11-check-weather" class="b11-btn blue">🔍 فحص الطقس</button>
            </div>
            <div class="b11-section">
                <div class="b11-section-title">📅 تقويم المحتوى</div>
                <label><input type="checkbox" id="b11-cal-on" ${s.calendarEnabled?'checked':''}> تفعيل (10 ص)</label>
                ${['sun','mon','tue','wed','thu','fri','sat'].map(d =>
                  `<input type="text" id="b11-cal-${d}" value="${esc(s.calendar[d] || '')}" placeholder="${d}" class="b11-textarea" style="padding:4px;">`
                ).join('')}
            </div>
            <div class="b11-section">
                <div class="b11-section-title">🗓️ أحداث عالمية</div>
                <label><input type="checkbox" id="b11-events" ${s.worldEvents?'checked':''}> إضافة تحية</label>
            </div>
        </div>

        <div class="b11-pane" data-p="filter" style="display:none">
            <label style="background:#1e3a5f;padding:8px;border-radius:6px;display:block;margin:8px 0;border:1px solid #3b82f6;">
                <input type="checkbox" id="b11-only-arabic" ${s.onlyArabic?'checked':''}>
                <b style="color:#60a5fa;">🇸🇦 محتوى عربي فقط</b>
            </label>
            <label>🌍 رمز اللغة (فارغ = بدون قيد):</label>
            <input type="text" id="b11-lang-filter" value="${esc(s.languageFilter)}" placeholder="ar / en / fr">
            <div class="b11-section">
                <div class="b11-section-title" style="color:#ef4444;">🚫 كلمات محظورة</div>
                <textarea id="b11-blacklist" rows="4" class="b11-textarea">${esc(s.blacklistWords)}</textarea>
            </div>
            <div class="b11-section">
                <label><input type="checkbox" id="b11-kw-on" ${s.useKeywordFilter?'checked':''}> تفعيل كلمات مفتاحية</label>
                <textarea id="b11-keywords" rows="3" class="b11-textarea">${esc(s.keywordFilter)}</textarea>
            </div>
            <label><input type="checkbox" id="b11-noavatar" ${s.skipNoAvatar?'checked':''}> تجاهل بلا صورة</label>
            <button id="b11-clear-mem" class="b11-btn gray">🧠 مسح ذاكرة التفاعل</button>
        </div>

        <div class="b11-pane" data-p="advanced" style="display:none">
            <div class="b11-section">
                <div class="b11-section-title" style="color:#a855f7;">🤝 متابعة المتفاعلين</div>
                <label><input type="checkbox" id="b11-engagers" ${s.followEngagers?'checked':''}> متابعة من تفاعل</label>
                <div style="font-size:10px;color:#94a3b8;">الطابور: ${s.engagerQueue.length}</div>
            </div>
            <div class="b11-section">
                <div class="b11-section-title" style="color:#10b981;">🔍 تحليل المشاعر</div>
                <label><input type="checkbox" id="b11-sentiment" ${s.sentimentAnalysis?'checked':''}> تحليل قبل الرد</label>
            </div>
            <div class="b11-section">
                <div class="b11-section-title" style="color:#f59e0b;">🎯 متغيرات القوالب</div>
                <label><input type="checkbox" id="b11-tmpl-vars" ${s.useTemplateVars?'checked':''}> {name} {handle} {post} {time} {date}</label>
            </div>
            <div class="b11-section">
                <div class="b11-section-title" style="color:#3b82f6;">📝 هاشتاجات تلقائية</div>
                <label><input type="checkbox" id="b11-hashtags" ${s.autoHashtags?'checked':''}> إضافة هاشتاجات</label>
                <label style="font-size:10px;">🏷️ ثابتة (كل منشور):</label>
                <input type="text" id="b11-default-hashtags" value="${esc(s.defaultHashtags || '')}" placeholder="تصوير, فن">
                <label style="font-size:10px;">🔑 حسب الكلمة المفتاحية:</label>
                <textarea id="b11-hashtag-map" rows="3" class="b11-textarea">${esc(s.hashtagMap)}</textarea>
            </div>
            <div class="b11-section">
                <div class="b11-section-title" style="color:#ec4899;">📊 A/B Testing</div>
                <label><input type="checkbox" id="b11-ab" ${s.abTesting?'checked':''}> تتبع أداء القوالب</label>
                <div id="b11-ab-report" style="font-size:10px;background:#0f172a;padding:6px;border-radius:4px;"></div>
            </div>
            <div class="b11-section">
                <div class="b11-section-title" style="color:#22c55e;">🧠 تعلّم التفضيلات</div>
                <label><input type="checkbox" id="b11-ml" ${s.mlPreferences?'checked':''}> تتبع أفضل الأوقات</label>
                <div id="b11-ml-report" style="font-size:10px;background:#0f172a;padding:6px;border-radius:4px;"></div>
            </div>
            <div class="b11-section">
                <div class="b11-section-title" style="color:#06b6d4;">📈 تتبع إلغاء المتابعة</div>
                <label><input type="checkbox" id="b11-track-unf" ${s.trackUnfollowers?'checked':''}> تتبع من ألغى</label>
                <div style="font-size:10px;color:#94a3b8;">متابعون: ${s.knownFollowers.length}</div>
            </div>
        </div>

        <div class="b11-pane" data-p="analytic" style="display:none">
            <div class="b11-stats">
                <div>❤️ <b id="st-likes">0</b></div>
                <div>👤 <b id="st-follows">0</b></div>
                <div>🧹 <b id="st-unfollows">0</b></div>
            </div>
            <div class="b11-stats">
                <div>💬 <b id="st-replies">0</b></div>
                <div>🔄 <b id="st-followbacks">0</b></div>
                <div>❤️‍🔥 <b id="st-commentlikes">0</b></div>
            </div>
            <div class="b11-stats">
                <div>💬 <b id="st-notifreplies">0</b></div>
                <div>📨 <b id="st-msgreplies">0</b></div>
                <div>📝 <b id="st-posts">0</b></div>
            </div>
            <div class="b11-stats">
                <div>🔁 <b id="st-reposts">0</b></div>
                <div>🤝 <b id="st-engagerfollows">0</b></div>
                <div>—</div>
            </div>
            <div class="b11-section">
                <div class="b11-section-title">📊 العدادات اليومية</div>
                <div id="b11-daily" style="font-size:10px;background:#0f172a;padding:6px;border-radius:4px;"></div>
            </div>
            <div class="b11-section">
                <div class="b11-section-title">📈 رسم بياني (7 أيام)</div>
                <canvas id="b11-chart" width="340" height="120" style="background:#0f172a;border-radius:6px;"></canvas>
            </div>
            <div class="b11-btn-row">
                <button id="b11-export-csv" class="b11-btn gray">⬇️ CSV</button>
                <button id="b11-export-sheets" class="b11-btn green">📊 Sheets</button>
            </div>
            <button id="b11-reset-stats" class="b11-btn gray">🗑️ تصفير الإحصائيات</button>
        </div>

        <div class="b11-pane" data-p="settings" style="display:none">
            <div class="b11-section" style="border:1px solid #22c55e;">
                <div class="b11-section-title" style="color:#22c55e;">🔄 تحديثات البوت</div>
                <div style="font-size:11px;text-align:center;">v${NS.version}</div>
                <div id="b11-update-status" style="font-size:10px;text-align:center;">✅ فحص كل 24 ساعة</div>
                <button id="b11-check-update" class="b11-btn green">🔄 فحص التحديثات</button>
                <label style="font-size:10px;"><input type="checkbox" id="b11-auto-update" ${s.autoUpdateCheck !== false ? 'checked' : ''}> فحص تلقائي</label>
                <div id="b11-last-check" style="font-size:9px;text-align:center;"></div>
            </div>
            <div class="b11-section">
                <div class="b11-section-title">⏰ جدولة زمنية</div>
                <label><input type="checkbox" id="b11-sch-on" ${s.scheduleEnabled?'checked':''}> تفعيل</label>
                <div class="b11-btn-row">
                    <input type="number" id="b11-sch-start" value="${s.scheduleStart}" min="0" max="23">
                    <input type="number" id="b11-sch-end" value="${s.scheduleEnd}" min="0" max="24">
                </div>
            </div>
            <div class="b11-section">
                <div class="b11-section-title">🔢 حد يومي</div>
                <label><input type="checkbox" id="b11-dl-on" ${s.dailyLimitsEnabled?'checked':''}> تفعيل</label>
                <div class="b11-btn-row">
                    <input type="number" id="b11-dl-likes" value="${s.dailyLimitLikes}" placeholder="إعجابات">
                    <input type="number" id="b11-dl-follows" value="${s.dailyLimitFollows}" placeholder="متابعات">
                    <input type="number" id="b11-dl-replies" value="${s.dailyLimitReplies}" placeholder="ردود">
                    <input type="number" id="b11-dl-msgs" value="${s.dailyLimitMessages}" placeholder="رسائل">
                    <input type="number" id="b11-dl-posts" value="${s.dailyLimitPosts}" placeholder="منشورات">
                    <input type="number" id="b11-dl-reposts" value="${s.dailyLimitReposts}" placeholder="إعادة">
                </div>
            </div>
            <div class="b11-section">
                <div class="b11-section-title">⚙️ معدل</div>
                <input type="number" id="b11-rate" value="${s.rateLimitPerMin}" min="1" max="30">
            </div>
            <div class="b11-section">
                <div class="b11-section-title">☕ استراحة</div>
                <label><input type="checkbox" id="b11-hb-on" ${s.humanBreakEnabled?'checked':''}> تفعيل</label>
                <div class="b11-btn-row">
                    <input type="number" id="b11-hb-min" value="${s.humanBreakEveryMin}">
                    <input type="number" id="b11-hb-max" value="${s.humanBreakEveryMax}">
                    <input type="number" id="b11-br-min" value="${s.breakDurationMin}">
                    <input type="number" id="b11-br-max" value="${s.breakDurationMax}">
                </div>
            </div>
            <div class="b11-section">
                <div class="b11-section-title" style="color:#a855f7;">👥 الحسابات المتعددة</div>
                <div id="b11-profiles"></div>
                <button id="b11-add-profile" class="b11-btn green">➕ حفظ الحالي كحساب</button>
            </div>
            <div class="b11-section">
                <div class="b11-section-title">💾 الإعدادات</div>
                <button id="b11-export-settings" class="b11-btn blue">⬇️ تصدير</button>
                <button id="b11-import-settings" class="b11-btn green">⬆️ استيراد</button>
                <input type="file" id="b11-import-file" accept=".json" style="display:none;">
            </div>
            <div class="b11-section" style="border:1px solid #ff5e5b;">
                <div class="b11-section-title" style="color:#ff5e5b;">❤️ دعم المطوّر</div>
                <button id="b11-donate" class="b11-btn" style="background:linear-gradient(135deg,#ff5e5b,#d946ef);">☕ Ko-fi</button>
            </div>
            <div class="b11-section" style="border:1px solid #0085ff;">
                <div class="b11-section-title" style="color:#0085ff;">👨‍💻 المطوّر</div>
                <button id="b11-dev" class="b11-btn blue">🌐 الموقع</button>
                <button id="b11-github" class="b11-btn gray">🐙 GitHub</button>
            </div>
        </div>

        <div class="b11-pane" data-p="errors" style="display:none">
            <div class="b11-section">
                <div class="b11-section-title" style="color:#ef4444;">🐛 سجل الأخطاء</div>
                <div id="b11-error-count" style="font-size:11px;text-align:center;"></div>
                <button id="b11-report-error" class="b11-btn" style="background:linear-gradient(135deg,#ef4444,#dc2626);">📤 إرسال إلى GitHub</button>
                <div style="font-size:9px;color:#94a3b8;text-align:center;margin:3px 0;">⚠️ راجع البيانات قبل النشر — لا نُرسل معرّف الحساب</div>
                <div class="b11-btn-row">
                    <button id="b11-export-errors" class="b11-btn gray">⬇️ تصدير</button>
                    <button id="b11-clear-errors" class="b11-btn gray">🗑️ مسح</button>
                </div>
            </div>
            <div class="b11-section">
                <div class="b11-section-title">📋 آخر الأخطاء:</div>
                <div id="b11-error-list" style="font-size:10px;font-family:monospace;background:#0a121e;padding:8px;border-radius:6px;max-height:280px;overflow-y:auto;"></div>
            </div>
        </div>

        <div class="b11-pane" data-p="log" style="display:none">
            <button id="b11-log-clear" class="b11-btn gray">🗑️ مسح السجل</button>
            <div id="b11-log-box" class="b11-list"></div>
        </div>

        </div>
        <div id="b11-resize"></div>
        <div id="b11-footer">جاهز • Shift+B</div>
        `;
    };

    NS.injectCSS = function () {
        if (document.getElementById('b11-css')) return;
        const s = NS.state;
        const css = document.createElement('style');
        css.id = 'b11-css';
        css.textContent = `
            #${NS.PANEL_ID}{position:fixed;top:70px;right:20px;z-index:99999;width:${s.panelSize.w}px;height:${s.panelSize.h}px;background:linear-gradient(160deg,#0d1420 0%,#161e27 100%);color:#e2e8f0;border-radius:14px;border:1px solid #1e293b;box-shadow:0 12px 40px rgba(0,0,0,0.6);font-family:-apple-system,'Segoe UI',sans-serif;font-size:12px;flex-direction:column;overflow:hidden;}
            #b11-header{padding:12px 14px;background:linear-gradient(135deg,#1e293b,#0f172a);display:flex;justify-content:space-between;align-items:center;cursor:move;border-bottom:1px solid #1e293b;}
            .b11-brand{display:flex;align-items:center;gap:10px;}
            .b11-logo{width:34px;height:34px;border-radius:9px;background:linear-gradient(135deg,#0085ff,#0066cc);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:19px;}
            .b11-title{font-weight:700;font-size:13px;color:#fff;}
            .b11-ver{font-size:9px;color:#60a5fa;font-weight:600;}
            .b11-controls{display:flex;gap:4px;}
            .b11-icon{width:26px;height:26px;border:none;border-radius:6px;background:rgba(255,255,255,0.06);color:#cbd5e1;cursor:pointer;font-size:12px;}
            .b11-icon:hover{background:rgba(255,255,255,0.15);color:#fff;}
            #b11-tabs{display:flex;gap:2px;padding:6px;background:#0a121e;overflow-x:auto;flex-shrink:0;}
            .b11-tab{flex:1;min-width:44px;background:transparent;color:#64748b;border:none;padding:6px 2px;border-radius:6px;font-size:9px;cursor:pointer;font-weight:600;white-space:nowrap;}
            .b11-tab.active{background:linear-gradient(135deg,#0085ff,#0066cc);color:#fff;}
            #b11-body{flex:1;padding:12px;overflow-y:auto;overflow-x:hidden;}
            #b11-body::-webkit-scrollbar{width:6px;}
            #b11-body::-webkit-scrollbar-thumb{background:#334155;border-radius:3px;}
            .b11-section{background:rgba(15,23,42,0.5);border:1px solid #1e293b;border-radius:8px;padding:8px 10px;margin:6px 0;}
            .b11-section-title{font-weight:700;font-size:11px;margin-bottom:6px;color:#cbd5e1;}
            #${NS.PANEL_ID} label{display:flex;align-items:center;gap:6px;font-size:11px;margin:4px 0;cursor:pointer;color:#cbd5e1;}
            #${NS.PANEL_ID} input[type="checkbox"]{accent-color:#0085ff;}
            #${NS.PANEL_ID} input[type="text"],#${NS.PANEL_ID} input[type="number"],#${NS.PANEL_ID} input[type="password"],#${NS.PANEL_ID} input[type="datetime-local"],#${NS.PANEL_ID} input[type="file"]{width:100%;font-size:11px;padding:6px 8px;margin:3px 0;background:#0a121e;color:#e2e8f0;border:1px solid #1e293b;border-radius:6px;box-sizing:border-box;}
            #${NS.PANEL_ID} input:focus{outline:none;border-color:#0085ff;}
            #${NS.PANEL_ID} .b11-textarea{width:100%;font-size:11px;padding:6px 8px;margin:3px 0;background:#0a121e;color:#e2e8f0;border:1px solid #1e293b;border-radius:6px;box-sizing:border-box;font-family:'Consolas',monospace;resize:vertical;}
            #${NS.PANEL_ID} select{width:100%;font-size:11px;padding:6px 8px;margin:3px 0;background:#0a121e;color:#e2e8f0;border:1px solid #1e293b;border-radius:6px;box-sizing:border-box;cursor:pointer;}
            .b11-btn{width:100%;padding:8px;border:none;border-radius:6px;font-weight:700;font-size:11px;cursor:pointer;margin:3px 0;color:#fff;font-family:inherit;}
            .b11-btn:hover{filter:brightness(1.1);}
            .b11-btn.green{background:linear-gradient(135deg,#22c55e,#16a34a);}
            .b11-btn.blue{background:linear-gradient(135deg,#0085ff,#0066cc);}
            .b11-btn.gray{background:linear-gradient(135deg,#475569,#334155);}
            .b11-btn.purple{background:linear-gradient(135deg,#6366f1,#4f46e5);}
            .b11-btn.red{background:linear-gradient(135deg,#ef4444,#dc2626);}
            #b11-toggle{padding:12px;font-size:14px;font-weight:900;border-radius:8px;margin:8px 0;letter-spacing:0.5px;}
            .b11-btn-row{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:4px 0;}
            .b11-btn-row .b11-btn{margin:0;}
            .b11-status{display:flex;gap:8px;padding:8px;background:#0a121e;border:1px solid #1e293b;border-radius:8px;font-size:10px;margin-bottom:6px;justify-content:space-around;}
            .b11-last{background:#0a121e;padding:8px;border-radius:6px;font-size:10px;margin-bottom:6px;border:1px solid #1e293b;}
            #b11-log-box{background:#0a121e;padding:8px;border-radius:6px;font-size:10px;color:#cbd5e1;max-height:380px;overflow-y:auto;font-family:'Consolas',monospace;line-height:1.6;}
            .b11-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:8px;}
            .b11-stats div{background:#0a121e;padding:8px 4px;border-radius:6px;text-align:center;font-size:11px;border:1px solid #1e293b;font-weight:600;}
            #b11-resize{position:absolute;bottom:0;left:0;width:20px;height:20px;cursor:nwse-resize;background:linear-gradient(135deg,transparent 50%,#0085ff 50%,#0085ff 60%,transparent 60%,transparent 70%,#0085ff 70%,#0085ff 80%,transparent 80%);opacity:0.6;}
            #b11-footer{padding:6px 12px;font-size:10px;color:#10b981;background:#0a121e;border-top:1px solid #1e293b;text-align:center;border-bottom-left-radius:14px;border-bottom-right-radius:14px;}
            .b11-missing-media{cursor:help;color:#ef4444;font-weight:bold;}
            .b11-new-profile-form{background:#0f1a2e;border:1px dashed #3b82f6;border-radius:8px;padding:8px;margin:6px 0;}
            .b11-app-pass-hint{background:#1e3a5f;border-radius:6px;padding:6px 8px;font-size:9px;color:#93c5fd;margin:4px 0;}
            .b11-app-pass-hint a{color:#60a5fa;text-decoration:underline;word-break:break-all;}
        `;
        document.head.appendChild(css);
    };

    NS.bindDashboardEvents = function (panel, mini) {
        document.querySelectorAll('.b11-tab').forEach(tab => {
            tab.onclick = () => {
                document.querySelectorAll('.b11-tab').forEach(t => t.classList.remove('active'));
                document.querySelectorAll('.b11-pane').forEach(p => p.style.display = 'none');
                tab.classList.add('active');
                document.querySelector(`.b11-pane[data-p="${tab.dataset.t}"]`).style.display = 'block';
                if (tab.dataset.t === 'log') NS.renderLog();
                if (tab.dataset.t === 'analytic') { NS.renderChart(); NS.renderDailyStats(); }
                if (tab.dataset.t === 'advanced') { NS.renderABReport(); NS.renderMLReport(); }
                if (tab.dataset.t === 'errors') NS.renderErrorTab();
                if (tab.dataset.t === 'schedule') NS.populatePostAccountSelect();
            };
        });

        const bind = (id, key, isCheck) => {
            const el = document.getElementById(id);
            if (!el) return;
            el[isCheck ? 'onchange' : 'oninput'] = e => {
                NS.state[key] = isCheck ? e.target.checked : e.target.value;
                NS.saveSettings();
            };
            if (!isCheck) {
                el.onblur = () => NS.forceSaveSettings();
                el.onkeydown = e => { if (e.key === 'Enter' && el.tagName !== 'TEXTAREA') { NS.forceSaveSettings(); el.blur(); } };
            }
        };
        const bn = (id, key, min, max) => {
            min = min || 0; max = max || 100000;
            const el = document.getElementById(id);
            if (!el) return;
            el.oninput = e => {
                const v = parseFloat(e.target.value);
                if (!isNaN(v) && v >= min && v <= max) { NS.state[key] = v; NS.saveSettings(); }
            };
            el.onblur = () => NS.forceSaveSettings();
        };

        [['b11-like','autoLike'],['b11-follow','autoFollow'],['b11-unfollow','autoUnfollow'],
         ['b11-reply','autoReply'],['b11-scroll-on','autoScroll'],['b11-dry','dryRun'],
         ['b11-nav','navEnabled'],['b11-fback','autoFollowBack'],['b11-clike','autoLikeCommenters'],
         ['b11-notif-reply','autoReplyNotifications'],['b11-msg-reply','autoReplyMessages'],
         ['b11-repost','autoRepost']].forEach(([id, key]) => bind(id, key, true));

        bind('b11-myhandle','myHandle');
        bind('b11-reply-txt','replyTextOnly');
        bind('b11-reply-img','replyWithImage');
        bind('b11-reply-general','customReplyText');
        bind('b11-msg-txt','messageReplyText');
        bind('b11-blacklist','blacklistWords');
        bind('b11-keywords','keywordFilter');
        bind('b11-kw-on','useKeywordFilter',true);
        bind('b11-noavatar','skipNoAvatar',true);
        bind('b11-hb-on','humanBreakEnabled',true);
        bind('b11-only-arabic','onlyArabic',true);
        bind('b11-lang-filter','languageFilter');
        bind('b11-encrypt','encryptPasswords',true);
        bind('b11-sch-on','scheduleEnabled',true);
        bind('b11-dl-on','dailyLimitsEnabled',true);
        bind('b11-weather-on','weatherPosts',true);
        bind('b11-weather-city','weatherCity');
        bind('b11-cal-on','calendarEnabled',true);
        bind('b11-events','worldEvents',true);
        bind('b11-engagers','followEngagers',true);
        bind('b11-sentiment','sentimentAnalysis',true);
        bind('b11-tmpl-vars','useTemplateVars',true);
        bind('b11-hashtags','autoHashtags',true);
        bind('b11-default-hashtags','defaultHashtags');
        bind('b11-hashtag-map','hashtagMap');
        bind('b11-ab','abTesting',true);
        bind('b11-ml','mlPreferences',true);
        bind('b11-track-unf','trackUnfollowers',true);

        // حقل كلمة المرور — لا نستعيد القيمة، نحفظ الجديدة فقط
        const passEl = document.getElementById('b11-app-pass');
        if (passEl) {
            const savePass = async () => {
                const v = passEl.value.trim();
                if (!v) return;
                try {
                    await NS.setAppPassword(v);
                    NS.clearSessions();
                    passEl.value = '';
                    passEl.placeholder = '✅ محفوظة — أدخل جديدة للتغيير';
                    NS.notify('✅', 'كلمة المرور محفوظة');
                } catch (e) {
                    alert('فشل حفظ كلمة المرور: ' + e.message);
                }
            };
            passEl.onchange = savePass;
            passEl.onblur = savePass;
        }

        ['sun','mon','tue','wed','thu','fri','sat'].forEach(d => {
            const el = document.getElementById(`b11-cal-${d}`);
            if (el) {
                el.oninput = e => { NS.state.calendar[d] = e.target.value; NS.saveSettings(); };
                el.onblur = () => NS.forceSaveSettings();
            }
        });

        bn('b11-rate','rateLimitPerMin',1,30);
        bn('b11-hb-min','humanBreakEveryMin',5,100);
        bn('b11-hb-max','humanBreakEveryMax',5,200);
        bn('b11-br-min','breakDurationMin',1,30);
        bn('b11-br-max','breakDurationMax',1,60);
        bn('b11-sch-start','scheduleStart',0,23);
        bn('b11-sch-end','scheduleEnd',0,24);
        bn('b11-dl-likes','dailyLimitLikes',0,100000);
        bn('b11-dl-follows','dailyLimitFollows',0,100000);
        bn('b11-dl-replies','dailyLimitReplies',0,100000);
        bn('b11-dl-msgs','dailyLimitMessages',0,100000);
        bn('b11-dl-posts','dailyLimitPosts',0,1000);
        bn('b11-dl-reposts','dailyLimitReposts',0,10000);
        bn('b11-weather-lat','weatherLat',-90,90);
        bn('b11-weather-lon','weatherLon',-180,180);

        const toggleBtn = document.getElementById('b11-toggle');
        if (toggleBtn) {
            toggleBtn.onclick = () => {
                if (NS.state.paused) NS.startBot();
                else NS.stopBot();
            };
        }

        document.getElementById('b11-add-post').onclick = () => {
            const text = document.getElementById('b11-post-text').value.trim();
            const timeInput = document.getElementById('b11-post-time').value;
            const mediaInput = document.getElementById('b11-post-media');
            const alt = document.getElementById('b11-post-alt').value;
            const accountIdx = parseInt(document.getElementById('b11-post-account').value, 10);

            if (!text && !mediaInput.files[0]) { alert('أدخل نصاً أو وسائط'); return; }
            if (!timeInput) { alert('حدد الوقت'); return; }
            const time = new Date(timeInput).getTime();
            if (isNaN(time)) { alert('وقت غير صالح'); return; }

            let targetLabel = `الحساب الحالي (${NS.state.myHandle || 'غير محدد'})`;
            if (accountIdx >= 0) {
                const p = NS.profiles[accountIdx];
                if (!p) { alert('❌ الحساب غير موجود'); return; }
                const hasPass = !!(p.appPassword || (p.settings && p.settings.blueskyAppPassword));
                if (!hasPass) { alert(`⚠️ "${p.name}" بلا كلمة مرور`); return; }
                targetLabel = p.name;
            }

            const id = Date.now() + '_' + Math.random().toString(36).slice(2, 8);
            const file = mediaInput.files[0] || null;
            if (file) {
                NS.mediaBlobs.set(id, file);
                if (NS.mediaBlobs.size > NS.MAX_MEDIA_BLOBS) {
                    const firstKey = NS.mediaBlobs.keys().next().value;
                    NS.mediaBlobs.delete(firstKey);
                }
            }
            NS.state.scheduledPosts.push({
                id, text, time, posted: false,
                hasMedia: !!file, mediaAlt: alt,
                mediaType: file && file.type && file.type.startsWith('video') ? 'video' : 'image',
                accountIdx
            });
            NS.forceSaveSettings();
            document.getElementById('b11-post-text').value = '';
            document.getElementById('b11-post-time').value = '';
            document.getElementById('b11-post-alt').value = '';
            document.getElementById('b11-post-media').value = '';
            NS.renderScheduledPosts();
            NS.notify('تمت الإضافة', `سيُنشر من: ${targetLabel}`);
        };

        document.getElementById('b11-clear-posts').onclick = () => {
            NS.state.scheduledPosts = NS.state.scheduledPosts.filter(p => !p.posted);
            NS.forceSaveSettings();
            NS.renderScheduledPosts();
        };

        document.getElementById('b11-check-weather').onclick = async () => {
            const w = await NS.fetchWeather();
            if (w) alert(`🌤️ ${NS.state.weatherCity}: ${w.temp}°C ${w.desc}`);
            else alert('❌ فشل');
        };

        document.getElementById('b11-add-profile').onclick = () => {
            const name = prompt('اسم الحساب:');
            if (name) { NS.saveCurrentAsProfile(name); NS.renderProfiles(); }
        };

        document.getElementById('b11-donate').onclick = () => window.open(NS.DONATE_URL, '_blank');
        document.getElementById('b11-dev').onclick = () => window.open(NS.DEV_URL, '_blank');
        document.getElementById('b11-github').onclick = () => window.open(`https://github.com/${NS.GITHUB_REPO}`, '_blank');
        document.getElementById('b11-report-error').onclick = () => NS.reportErrorToGitHub();
        document.getElementById('b11-export-errors').onclick = NS.exportErrorLog;
        document.getElementById('b11-clear-errors').onclick = NS.clearErrorLog;

        document.getElementById('b11-export-settings').onclick = NS.exportSettings;
        document.getElementById('b11-import-settings').onclick = () => document.getElementById('b11-import-file').click();
        document.getElementById('b11-import-file').onchange = e => {
            if (e.target.files[0]) NS.importSettings(e.target.files[0]);
        };

        document.getElementById('b11-clear-mem').onclick = () => {
            if (confirm('مسح ذاكرة التفاعل؟')) {
                ['processedLikes','processedFollows','processedFollowBacks','processedCommentLikes',
                 'processedNotifReplies','processedMessages','processedReposts','processedPosts']
                    .forEach(k => NS.state[k] = []);
                NS.state.unfollowedUsers = [];
                NS.state.actionCounter = 0;
                NS.forceSaveSettings();
                NS.pushLog('info', '🧠 مسح الذاكرة');
            }
        };

        document.getElementById('b11-theme').onclick = () => {
            NS.state.theme = NS.state.theme === 'dark' ? 'light' : 'dark';
            panel.style.background = NS.state.theme === 'light' ? '#f1f5f9' : '#161e27';
            panel.style.color = NS.state.theme === 'light' ? '#0f172a' : '#e2e8f0';
            NS.saveSettings();
        };
        document.getElementById('b11-collapse').onclick = () => {
            panel.style.display = 'none';
            mini.style.display = 'flex';
            NS.state.collapsed = true;
            NS.saveSettings();
        };
        document.getElementById('b11-close').onclick = () => {
            panel.style.display = 'none';
            mini.style.display = 'flex';
            NS.state.collapsed = true;
            NS.saveSettings();
        };

        // ✅ Shift+B لا يعمل أثناء الكتابة في حقول الإدخال
        document.addEventListener('keydown', e => {
            const t = e.target;
            if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
            if (e.shiftKey && e.key.toLowerCase() === 'b') {
                const vis = panel.style.display !== 'none';
                panel.style.display = vis ? 'none' : 'flex';
                mini.style.display = vis ? 'flex' : 'none';
                NS.state.collapsed = vis;
                NS.saveSettings();
            }
        });

        const handle = document.getElementById('b11-header');
        let p1 = 0, p2 = 0, p3 = 0, p4 = 0;
        handle.onmousedown = e => {
            if (e.target.closest('.b11-icon')) return;
            e.preventDefault();
            p3 = e.clientX; p4 = e.clientY;
            document.onmouseup = () => { document.onmouseup = null; document.onmousemove = null; };
            document.onmousemove = ev => {
                ev.preventDefault();
                p1 = p3 - ev.clientX;
                p2 = p4 - ev.clientY;
                p3 = ev.clientX; p4 = ev.clientY;
                panel.style.top = (panel.offsetTop - p2) + "px";
                panel.style.left = (panel.offsetLeft - p1) + "px";
                panel.style.right = 'auto';
            };
        };

        const resizer = document.getElementById('b11-resize');
        let rw = 0, rh = 0, rx = 0, ry = 0;
        resizer.onmousedown = e => {
            e.preventDefault();
            rx = e.clientX; ry = e.clientY;
            rw = panel.offsetWidth; rh = panel.offsetHeight;
            document.onmouseup = () => { document.onmouseup = null; document.onmousemove = null; NS.forceSaveSettings(); };
            document.onmousemove = ev => {
                const w = Math.max(320, Math.min(900, rw + (rx - ev.clientX)));
                const h = Math.max(300, Math.min(900, rh + (ev.clientY - ry)));
                panel.style.width = w + 'px';
                panel.style.height = h + 'px';
                NS.state.panelSize = { w, h };
            };
        };

        document.getElementById('b11-export-csv').onclick = () => {
            const rows = [['date','likes','follows','unfollows','replies','followBacks',
                           'commentLikes','notifReplies','messageReplies','posts','reposts']];
            NS.stats.history.forEach(h => rows.push([
                h.d, h.likes||0, h.follows||0, h.unfollows||0, h.replies||0,
                h.followBacks||0, h.commentLikes||0, h.notifReplies||0,
                h.messageReplies||0, h.posts||0, h.reposts||0
            ]));
            const blob = new Blob([rows.map(r => r.join(',')).join('\n')], { type: 'text/csv' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = 'bsky-stats.csv';
            a.click();
        };
        document.getElementById('b11-export-sheets').onclick = NS.exportToSheets;
        document.getElementById('b11-reset-stats').onclick = () => {
            if (confirm('تصفير الإحصائيات؟')) {
                NS.stats = { likes: 0, follows: 0, unfollows: 0, replies: 0, followBacks: 0,
                    commentLikes: 0, notifReplies: 0, messageReplies: 0, posts: 0,
                    reposts: 0, engagerFollows: 0, history: [] };
                NS.saveStats();
                NS.updateStatsUI();
                NS.renderChart();
            }
        };
        document.getElementById('b11-log-clear').onclick = () => {
            if (confirm('مسح السجل؟')) {
                NS.state.activityLog = [];
                NS.forceSaveSettings();
                NS.renderLog();
            }
        };

        const checkUpdBtn = document.getElementById('b11-check-update');
        if (checkUpdBtn) {
            checkUpdBtn.onclick = async () => {
                const status = document.getElementById('b11-update-status');
                checkUpdBtn.disabled = true;
                checkUpdBtn.innerText = '⏳...';
                if (status) status.innerText = '⏳ GitHub...';
                const hasUpdate = await NS.checkForUpdate(false);
                checkUpdBtn.disabled = false;
                checkUpdBtn.innerText = '🔄 فحص التحديثات';
                if (status) status.innerText = hasUpdate ? '🆕 تحديث!' : '✅ أحدث نسخة';
                const lastEl = document.getElementById('b11-last-check');
                if (lastEl) lastEl.innerText = `آخر فحص: ${new Date().toLocaleString('ar-EG')}`;
            };
        }
        const autoUpdEl = document.getElementById('b11-auto-update');
        if (autoUpdEl) autoUpdEl.onchange = e => { NS.state.autoUpdateCheck = e.target.checked; NS.saveSettings(); };

        const lastCheckEl = document.getElementById('b11-last-check');
        if (lastCheckEl) {
            const last = parseInt(localStorage.getItem('bsky_bot_last_update_check') || '0', 10);
            if (last > 0) lastCheckEl.innerText = `آخر فحص: ${new Date(last).toLocaleString('ar-EG')}`;
        }
    };

    NS.renderAll = function () {
        NS.renderLog();
        NS.updateStatsUI();
        NS.renderScheduledPosts();
        NS.renderDailyStats();
        NS.renderProfiles();
        NS.renderChart();
        NS.renderABReport();
        NS.renderMLReport();
        NS.renderErrorTab();
    };

    NS.updateStatsUI = function () {
        const s = (id, v) => { const e = document.getElementById(id); if (e) e.innerText = v; };
        s('st-likes', NS.stats.likes); s('st-follows', NS.stats.follows);
        s('st-unfollows', NS.stats.unfollows); s('st-replies', NS.stats.replies);
        s('st-followbacks', NS.stats.followBacks || 0);
        s('st-commentlikes', NS.stats.commentLikes || 0);
        s('st-notifreplies', NS.stats.notifReplies || 0);
        s('st-msgreplies', NS.stats.messageReplies || 0);
        s('st-posts', NS.stats.posts || 0);
        s('st-reposts', NS.stats.reposts || 0);
        s('st-engagerfollows', NS.stats.engagerFollows || 0);
    };

    NS.updateDebugInfo = function (type, val) {
        const map = { like: 'b11-dbg-like', follow: 'b11-dbg-follow' };
        const icons = { like: '❤️', follow: '👤' };
        const el = document.getElementById(map[type]);
        if (!el) return;
        const c = val > 0 ? '#10b981' : '#ef4444';
        el.innerHTML = `${icons[type]}<b style="color:${c}">${val}</b>`;
    };

    NS.renderLog = function () {
        const el = document.getElementById('b11-log-box');
        if (!el) return;
        el.innerHTML = NS.state.activityLog.slice(-100).reverse().map(l => {
            const color = l.type.includes('fail') ? '#ef4444'
                : l.type.includes('break') ? '#a855f7'
                : l.type.includes('follow-back') ? '#f59e0b'
                : l.type.includes('comment-like') ? '#ec4899'
                : l.type.includes('notif-reply') ? '#3b82f6'
                : l.type.includes('message-reply') ? '#8b5cf6'
                : l.type.includes('post') ? '#22c55e'
                : l.type.includes('repost') ? '#06b6d4'
                : l.type.includes('engager') ? '#10b981'
                : l.type.includes('cleanup') ? '#f97316'
                : l.type.includes('unfollower') ? '#ef4444'
                : l.type.includes('startup') ? '#22c55e'
                : l.type.includes('start') ? '#22c55e'
                : l.type.includes('stop') ? '#ef4444'
                : l.type.includes('reply') ? '#06b6d4'
                : '#cbd5e1';
            return `<div style="color:${color}">${new Date(l.t).toLocaleTimeString()} • ${l.type} • ${NS.esc(l.detail)}</div>`;
        }).join('');
        const last = document.getElementById('b11-last-result');
        if (last && NS.state.lastClickResult) last.innerText = NS.state.lastClickResult;
    };

    NS.renderScheduledPosts = function () {
        const el = document.getElementById('b11-post-list');
        if (!el) return;
        if (!NS.state.scheduledPosts.length) {
            el.innerHTML = '<div style="color:#64748b;text-align:center;padding:6px;">لا توجد منشورات</div>';
            return;
        }
        el.innerHTML = NS.state.scheduledPosts.slice(-20).reverse().map(p => {
            const d = new Date(p.time);
            const st = p.posted ? '✅' : '⏳';
            let mediaIcon = '';
            if (p.hasMedia) {
                if (NS.mediaBlobs.has(p.id)) {
                    mediaIcon = `<span title="✅ المرفق جاهز" style="cursor:help;">📎</span>`;
                } else {
                    mediaIcon = `<span class="b11-missing-media" title="⚠️ الملف فقد — أعد رفعه">⚠️</span>`;
                }
            }
            let accLabel = `👤 الحالي`;
            if (typeof p.accountIdx === 'number' && p.accountIdx >= 0) {
                if (NS.profiles[p.accountIdx]) accLabel = `👤 ${NS.esc(NS.profiles[p.accountIdx].name)}`;
                else accLabel = `👤 <span style="color:#ef4444;" title="⚠️ الحساب محذوف">(محذوف)</span>`;
            }
            return `<div style="background:#0a121e;padding:6px 8px;border-radius:5px;margin:4px 0;font-size:10px;border:1px solid #1e293b;">
                <div style="display:flex;justify-content:space-between;gap:6px;">
                    <div style="overflow:hidden;flex:1;min-width:0;">
                        <div style="color:#cbd5e1;word-break:break-word;">${st} ${mediaIcon} ${NS.esc((p.text || '').slice(0, 45))}${(p.text || '').length > 45 ? '...' : ''}</div>
                        <div style="color:#60a5fa;margin-top:3px;">${accLabel}</div>
                        <div style="color:#94a3b8;font-size:9px;">⏰ ${d.toLocaleString('ar-EG')}</div>
                    </div>
                    <button data-del-post="${NS.esc(p.id)}" title="🗑️ حذف" style="background:linear-gradient(135deg,#ef4444,#dc2626);border:none;color:#fff;padding:5px 8px;border-radius:4px;cursor:pointer;font-size:12px;font-weight:bold;">🗑️</button>
                </div>
            </div>`;
        }).join('');
        el.querySelectorAll('[data-del-post]').forEach(b => {
            b.onclick = e => { e.stopPropagation(); NS.deleteScheduledPost(b.dataset.delPost); };
        });
    };

    NS.deleteScheduledPost = function (id) {
        const idx = NS.state.scheduledPosts.findIndex(p => p.id === id);
        if (idx === -1) return;
        const post = NS.state.scheduledPosts[idx];
        const preview = (post.text || '').slice(0, 40) || '(بدون نص)';
        if (!confirm(`🗑️ حذف المنشور؟\n\n"${preview}"`)) return;
        if (NS.mediaBlobs.has(id)) NS.mediaBlobs.delete(id);
        NS.state.scheduledPosts.splice(idx, 1);
        NS.forceSaveSettings();
        NS.renderScheduledPosts();
        NS.notify('✅', 'حُذف');
    };

    NS.renderDailyStats = function () {
        const el = document.getElementById('b11-daily');
        if (!el) return;
        const c = NS.getDailyCounters();
        el.innerHTML = `❤️ ${c.likes||0}/${NS.state.dailyLimitLikes} | 👤 ${c.follows||0}/${NS.state.dailyLimitFollows} |
            💬 ${c.replies||0}/${NS.state.dailyLimitReplies} | 📨 ${c.messages||0}/${NS.state.dailyLimitMessages} |
            📝 ${c.posts||0}/${NS.state.dailyLimitPosts} | 🔁 ${c.reposts||0}/${NS.state.dailyLimitReposts}`;
    };

    NS.renderProfiles = function () {
        const el = document.getElementById('b11-profiles');
        if (!el) return;
        let html = `
            <div class="b11-new-profile-form">
                <div class="b11-section-title">➕ إضافة حساب جديد</div>
                <input type="text" id="b11-new-profile-handle" placeholder="اسم الحساب (username.bsky.social)" style="margin-bottom:4px;" autocomplete="off">
                <input type="password" id="b11-new-profile-pass" placeholder="كلمة مرور التطبيق" style="margin-bottom:4px;" autocomplete="new-password">
                <input type="text" id="b11-new-profile-name" placeholder="اسم مستعار (اختياري)" style="margin-bottom:4px;" autocomplete="off">
                <div class="b11-app-pass-hint">
                    ⚠️ من: <a href="${NS.APP_PASSWORD_URL}" target="_blank">${NS.APP_PASSWORD_URL}</a>
                </div>
                <button id="b11-add-new-profile" class="b11-btn blue">💾 حفظ</button>
            </div>`;
        if (NS.profiles.length === 0) {
            html += '<div style="color:#64748b;font-size:10px;text-align:center;padding:4px;">لا توجد حسابات محفوظة</div>';
        } else {
            html += NS.profiles.map((p, i) => `
                <div style="display:flex;justify-content:space-between;align-items:center;background:#0a121e;padding:5px 8px;border-radius:5px;margin:3px 0;font-size:11px;">
                    <div style="overflow:hidden;flex:1;">
                        <div>${i === NS.activeProfileIdx ? '🟢' : '⚪'} ${NS.esc(p.name)}</div>
                        <div style="font-size:9px;color:#94a3b8;">📛 ${NS.esc(p.handle || '—')} | 🔑 ${p.appPassword ? 'محفوظة ✅' : '⚠️'}</div>
                    </div>
                    <div>
                        <button data-sw="${i}" style="background:#22c55e;border:none;color:#fff;padding:2px 6px;border-radius:3px;cursor:pointer;font-size:9px;margin-right:3px;">تبديل</button>
                        <button data-del="${i}" style="background:#ef4444;border:none;color:#fff;padding:2px 6px;border-radius:3px;cursor:pointer;font-size:9px;">حذف</button>
                    </div>
                </div>
            `).join('');
        }
        el.innerHTML = html;
        el.querySelectorAll('[data-sw]').forEach(b => b.onclick = () => NS.switchProfile(+b.dataset.sw));
        el.querySelectorAll('[data-del]').forEach(b => b.onclick = () => NS.deleteProfile(+b.dataset.del));
        const addBtn = document.getElementById('b11-add-new-profile');
        if (addBtn) {
            addBtn.onclick = async () => {
                const h = document.getElementById('b11-new-profile-handle');
                const p = document.getElementById('b11-new-profile-pass');
                const n = document.getElementById('b11-new-profile-name');
                const ok = await NS.addNewProfile(h.value, p.value, n.value);
                if (ok) { h.value = ''; p.value = ''; n.value = ''; }
            };
        }
        NS.populatePostAccountSelect();
    };

    NS.renderChart = function () {
        const cv = document.getElementById('b11-chart');
        if (!cv) return;
        const ctx = cv.getContext('2d');
        const W = cv.width, H = cv.height;
        ctx.clearRect(0, 0, W, H);
        const last7 = NS.stats.history.slice(-7);
        if (!last7.length) {
            ctx.fillStyle = '#64748b'; ctx.font = '12px sans-serif';
            ctx.fillText('لا توجد بيانات', 10, H / 2);
            return;
        }
        const max = Math.max(...last7.map(h => (h.likes||0) + (h.follows||0)), 10);
        const bw = W / last7.length;
        last7.forEach((h, i) => {
            const lh = ((h.likes||0) / max) * (H - 30);
            const fh = ((h.follows||0) / max) * (H - 30);
            const x = i * bw + 4;
            ctx.fillStyle = '#ef4444';
            ctx.fillRect(x, H - 20 - lh, bw / 2 - 2, lh);
            ctx.fillStyle = '#0085ff';
            ctx.fillRect(x + bw / 2, H - 20 - fh, bw / 2 - 2, fh);
            ctx.fillStyle = '#64748b'; ctx.font = '9px sans-serif';
            ctx.fillText(h.d.slice(5), x, H - 6);
        });
    };

    NS.renderABReport = function () {
        const el = document.getElementById('b11-ab-report');
        if (!el) return;
        const entries = Object.entries(NS.state.replyPerf || {}).sort((a, b) => b[1].uses - a[1].uses).slice(0, 5);
        if (!entries.length) { el.innerText = 'لا توجد بيانات'; return; }
        el.innerHTML = entries.map(([t, d]) => `<div>• "${NS.esc(t.slice(0, 20))}" — ${d.uses}</div>`).join('');
    };

    NS.renderMLReport = function () {
        const el = document.getElementById('b11-ml-report');
        if (!el) return;
        const best = NS.getBestHour();
        el.innerText = best.count > 0 ? `⏰ أفضل ساعة: ${best.hour}:00 (${best.count} فعل)` : 'لا توجد بيانات';
    };

    console.log('📦 ui محمّل - v' + NS.version);
})();

/* ═══════════════════ extras — API / حماية / محتوى / تحليل / تنبيهات (v1.0.25) ═══════════════════ */
(function () {
    'use strict';
    const NS = window.__BSKY;
    if (!NS) return;

    NS.apiLast = { unf: Date.now(), best: Date.now() };

    /* ───────── الحماية التلقائية ───────── */
    const recent = [];
    const OK_TYPES = new Set(['like','follow','follow-back','reply','repost','notif-reply','message-reply',
        'comment-like','cleanup-unfollow','engager','api-like','api-follow','api-repost','api-unfollow']);
    const BAD_TYPES = new Set(['like-fail','follow-fail','follow-back-fail','reply-fail','comment-like-fail',
        'message-fail','engager-fail','cleanup-fail','api-act-fail']);
    let consec403 = 0;

    NS.safetyObserve = function (type) {
        if (!NS.state.autoSafety) return;
        if (OK_TYPES.has(type)) recent.push(true);
        else if (BAD_TYPES.has(type)) recent.push(false);
        else return;
        if (recent.length > 12) recent.shift();
        if (recent.length >= 8) {
            const fails = recent.filter(x => !x).length;
            if (fails / recent.length >= 0.6) NS.safetyTrip('نسبة فشل عالية في الأفعال', 30);
        }
    };

    NS.safetyObserveHttp = function (status) {
        if (!NS.state.autoSafety) return;
        if (status === 429) NS.safetyTrip('HTTP 429 — تجاوز حد المعدل', 60);
        else if (status === 403) { if (++consec403 >= 3) NS.safetyTrip('HTTP 403 متكرر', 120); }
        else if (status >= 200 && status < 300) consec403 = 0;
    };

    NS.safetyTrip = function (reason, minutes) {
        const until = Date.now() + minutes * 60000;
        if ((Number(NS.state.safetyPauseUntil) || 0) > Date.now()) return; // موقوف بالفعل
        NS.state.safetyPauseUntil = until;
        NS.state.safetyReason = reason;
        recent.length = 0; consec403 = 0;
        NS.forceSaveSettings();
        NS.pushLog('safety', `⛔ إيقاف مؤقت ${minutes} د — ${reason}`);
        NS.notify('⛔ إيقاف مؤقت', reason);
        if (NS.state.notifyErrors && NS.notifyExternal) NS.notifyExternal(`⛔ بوت بلو سكاي: إيقاف مؤقت ${minutes} دقيقة\n${reason}`);
        NS.renderSafety();
    };

    NS.clearSafetyPause = function () {
        NS.state.safetyPauseUntil = 0; NS.state.safetyReason = '';
        recent.length = 0; consec403 = 0;
        NS.forceSaveSettings(); NS.renderSafety();
    };

    // تسخين تدريجي للحدود اليومية
    NS.rampFactor = function () {
        if (!NS.state.rampUp) return 1;
        const st = Number(NS.state.botStartedAt) || 0;
        if (!st) return 0.3;
        const d = (Date.now() - st) / 86400000;
        return d < 3 ? 0.3 : d < 7 ? 0.6 : 1;
    };

    let lastErrNotify = 0;
    NS.notifyError = function (msg) {
        if (!NS.state.notifyErrors || !NS.notifyExternal) return;
        if (Date.now() - lastErrNotify < 10 * 60000) return;
        lastErrNotify = Date.now();
        NS.notifyExternal('🐛 خطأ في بوت بلو سكاي:\n' + String(msg).slice(0, 300));
    };

    /* ───────── XRPC ───────── */
    NS.apiModeOn = () => !!(NS.state.apiMode && NS.hasAppPassword());

    NS.xrpc = async function (nsid, opts) {
        opts = opts || {};
        let session = await NS.getCurrentSession();
        const method = opts.method || (opts.body ? 'POST' : 'GET');
        let url = 'https://bsky.social/xrpc/' + nsid;
        if (opts.params) {
            const q = new URLSearchParams();
            Object.entries(opts.params).forEach(([k, v]) => {
                if (v == null || v === '') return;
                if (Array.isArray(v)) v.forEach(x => q.append(k, x)); else q.append(k, v);
            });
            const qs = q.toString();
            if (qs) url += '?' + qs;
        }
        const send = () => NS.http(url, {
            method,
            headers: Object.assign({ 'Authorization': 'Bearer ' + session.accessJwt },
                opts.body ? { 'Content-Type': 'application/json' } : {}),
            body: opts.body ? JSON.stringify(opts.body) : undefined
        });
        let r = await send();
        let txt = await r.text().catch(() => '');
        if (r.status === 401 || (r.status === 400 && /ExpiredToken/i.test(txt))) {
            try { session = await NS.refreshSessionFor(session.handle); }
            catch (e) { NS.clearSessions(); session = await NS.getCurrentSession(); }
            r = await send();
            txt = await r.text().catch(() => '');
        }
        NS.safetyObserveHttp(r.status);
        if (!r.ok) {
            const err = new Error(`${nsid}: HTTP ${r.status} ${txt.slice(0, 120)}`);
            err.status = r.status;
            throw err;
        }
        return txt ? JSON.parse(txt) : {};
    };

    NS.apiCreate = async function (collection, record) {
        const s = await NS.getCurrentSession();
        return NS.xrpc('com.atproto.repo.createRecord', { body: { repo: s.did, collection, record } });
    };
    NS.apiDelete = async function (collection, rkey) {
        const s = await NS.getCurrentSession();
        return NS.xrpc('com.atproto.repo.deleteRecord', { body: { repo: s.did, collection, rkey } });
    };

    const nowIso = () => new Date().toISOString();
    const shuffle = arr => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = NS.rand(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const guardOf = myGen => () => myGen !== NS.loopGeneration || NS.state.paused;

    /* ───────── فلترة المنشورات (API) ───────── */
    NS.apiPostOk = function (post) {
        if (!post || !post.uri || !post.cid) return false;
        const a = post.author || {};
        const me = String(NS.state.myHandle || '').toLowerCase();
        if ((a.handle || '').toLowerCase() === me) return false;
        const v = a.viewer || {};
        if (v.muted || v.blockedBy || v.blocking) return false;
        if (post.labels && post.labels.length) return false;
        const text = (post.record && post.record.text) || '';
        if (NS.containsBlacklisted(text + ' ' + (a.handle || ''))) return false;
        if (!NS.matchesKeywords(text)) return false;
        if (NS.state.onlyArabic && !NS.isArabicText(text)) return false;
        if (NS.state.languageFilter && NS.state.languageFilter !== 'ar' && !NS.matchesLanguage(text)) return false;
        if (NS.state.skipNoAvatar && !a.avatar) return false;
        return true;
    };

    NS.apiAct = async function (kind, post) {
        const a = post.author || {};
        try {
            if (kind === 'like') {
                await NS.apiCreate('app.bsky.feed.like', { $type: 'app.bsky.feed.like', subject: { uri: post.uri, cid: post.cid }, createdAt: nowIso() });
                NS.state.processedLikes.push(post.uri);
                NS.bumpStat('likes'); NS.dailyIncrement('likes');
                NS.pushLog('api-like', `❤️ @${a.handle}`);
                NS.state.lastClickResult = '✅ إعجاب (API)';
            } else if (kind === 'repost') {
                await NS.apiCreate('app.bsky.feed.repost', { $type: 'app.bsky.feed.repost', subject: { uri: post.uri, cid: post.cid }, createdAt: nowIso() });
                NS.state.processedReposts.push(post.uri);
                NS.bumpStat('reposts'); NS.dailyIncrement('reposts');
                NS.pushLog('api-repost', `🔁 @${a.handle}`);
            } else if (kind === 'follow') {
                await NS.apiCreate('app.bsky.graph.follow', { $type: 'app.bsky.graph.follow', subject: a.did, createdAt: nowIso() });
                NS.state.processedFollows.push(a.handle);
                NS.bumpStat('follows'); NS.dailyIncrement('follows');
                NS.pushLog('api-follow', `👤 @${a.handle}`);
            }
            NS.rateRecord();
            return true;
        } catch (e) {
            if (kind === 'like') NS.state.processedLikes.push(post.uri);
            if (kind === 'follow') NS.state.processedFollows.push(a.handle);
            NS.pushLog('api-act-fail', `❌ ${kind} @${a.handle}: ${e.message}`);
            return false;
        }
    };

    // معالجة قائمة منشورات: إعجاب/إعادة نشر/متابعة بحدود لكل دورة
    NS.apiProcess = async function (posts, o, myGen) {
        const s = NS.state, guard = guardOf(myGen);
        let n = 0, likes = 0, reposts = 0, follows = 0;
        const kws = NS.parseList(s.repostKeywords);
        for (const post of posts) {
            if (guard()) return n;
            if (!NS.apiPostOk(post)) continue;
            const a = post.author || {}, v = post.viewer || {}, av = a.viewer || {};
            const gap = () => NS.sleepGen(NS.rand(1500, 4000), myGen);

            if (o.like && likes < o.maxLike && !v.like && !s.processedLikes.includes(post.uri) &&
                Math.random() * 100 <= s.likeRatio && NS.dailyCheck('likes') && NS.rateCheck()) {
                likes++;
                if (s.dryRun) NS.pushLog('dry', `إعجاب (API) @${a.handle}`);
                else if (await NS.apiAct('like', post)) { n++; await gap(); }
            }
            if (guard()) return n;
            if (o.repost && reposts < o.maxRepost && !v.repost && !s.processedReposts.includes(post.uri) &&
                (!kws.length || kws.some(w => ((post.record && post.record.text) || '').toLowerCase().includes(w))) &&
                NS.dailyCheck('reposts') && NS.rateCheck()) {
                reposts++;
                if (s.dryRun) NS.pushLog('dry', `إعادة نشر (API) @${a.handle}`);
                else if (await NS.apiAct('repost', post)) { n++; await gap(); }
            }
            if (guard()) return n;
            if (o.follow && follows < o.maxFollow && !av.following && a.did &&
                !s.processedFollows.includes(a.handle) && Math.random() * 100 <= s.followRatio &&
                NS.dailyCheck('follows') && NS.rateCheck()) {
                follows++;
                if (s.dryRun) NS.pushLog('dry', `متابعة (API) @${a.handle}`);
                else if (await NS.apiAct('follow', post)) { n++; await gap(); }
            }
        }
        if (n) NS.saveSettings();
        return n;
    };

    /* (1) وضع API: الإعجاب/المتابعة/إعادة النشر من الـ Feed */
    NS.apiFeedActions = async function (myGen) {
        const s = NS.state;
        let items = null;
        const feed = String(s.apiFeedUri || '').trim();
        if (feed) {
            try { items = (await NS.xrpc('app.bsky.feed.getFeed', { params: { feed, limit: 30 } })).feed; }
            catch (e) { NS.pushLog('api-info', 'ℹ️ تعذّر قراءة الـ Feed — استخدام الخط الزمني'); }
        }
        if (!items) items = (await NS.xrpc('app.bsky.feed.getTimeline', { params: { limit: 30 } })).feed;
        const posts = shuffle((items || []).map(i => i && i.post).filter(Boolean));
        return NS.apiProcess(posts, {
            like: s.autoLike, repost: s.autoRepost, follow: s.autoFollow,
            maxLike: Math.max(1, Number(s.apiPerRunLikes) || 5), maxRepost: 1, maxFollow: 2
        }, myGen);
    };

    /* (2) تفاعل مستهدف بالكلمات المفتاحية */
    NS.apiKeywordTask = async function (myGen) {
        const s = NS.state;
        const qs = String(s.kwQueries || '').split('\n').map(x => x.trim()).filter(Boolean);
        if (!qs.length) return 0;
        const idx = (Number(s.kwIdx) || 0) % qs.length;
        s.kwIdx = idx + 1;
        const q = qs[idx];
        let lang = /^[a-z]{2,3}$/i.test(s.languageFilter || '') ? s.languageFilter.toLowerCase() : (s.onlyArabic ? 'ar' : '');
        const res = await NS.xrpc('app.bsky.feed.searchPosts', { params: { q, sort: 'latest', limit: 25, lang } });
        const posts = shuffle(res.posts || []);
        NS.pushLog('api-info', `🔎 «${q}» — ${posts.length} نتيجة`);
        const max = Math.max(1, Number(s.kwMaxPerRun) || 5);
        return NS.apiProcess(posts, { like: s.kwLike, follow: s.kwFollow, repost: false, maxLike: max, maxRepost: 0, maxFollow: Math.ceil(max / 2) }, myGen);
    };

    /* (3) إلغاء متابعة من لا يتابعك عبر API */
    NS.apiUnfollowTask = async function (myGen) {
        const s = NS.state, guard = guardOf(myGen);
        if (!NS.dailyCheck('unfollows')) return 0;
        const did = (await NS.getCurrentSession()).did;
        const wl = new Set(NS.parseList(s.whitelist).map(x => x.replace(/^@/, '')));
        let cursor, all = [];
        for (let i = 0; i < 10; i++) {
            const r = await NS.xrpc('app.bsky.graph.getFollows', { params: { actor: did, limit: 100, cursor } });
            all = all.concat(r.follows || []);
            cursor = r.cursor;
            if (!cursor) break;
            await NS.sleep(300);
        }
        const cand = all.filter(f => {
            const v = f.viewer || {};
            return v.following && !v.followedBy && !wl.has(String(f.handle || '').toLowerCase());
        }).reverse(); // الأقدم أولاً
        NS.pushLog('api-info', `🧹 ${all.length} متابَع — ${cand.length} لا يتابعونك`);
        const max = Math.max(1, Number(s.apiUnfollowMax) || 10);
        const grace = Math.max(0, Number(s.apiUnfollowGraceDays) || 0) * 86400000;
        let n = 0, checks = 0;
        for (const f of cand) {
            if (guard() || n >= max || !NS.dailyCheck('unfollows') || !NS.rateCheck()) break;
            const rkey = String(f.viewer.following).split('/').pop();
            if (grace > 0) {
                if (checks++ >= 40) break;
                try {
                    const rec = await NS.xrpc('com.atproto.repo.getRecord', { params: { repo: did, collection: 'app.bsky.graph.follow', rkey } });
                    const created = Date.parse(rec && rec.value && rec.value.createdAt);
                    if (created && Date.now() - created < grace) continue;
                } catch (e) { continue; }
            }
            if (s.dryRun) { NS.pushLog('dry', `إلغاء متابعة (API) @${f.handle}`); n++; continue; }
            try {
                await NS.apiDelete('app.bsky.graph.follow', rkey);
                NS.rateRecord();
                NS.bumpStat('unfollows'); NS.dailyIncrement('unfollows');
                NS.state.unfollowedUsers.push(f.handle);
                NS.pushLog('api-unfollow', `🧹 @${f.handle}`);
                n++;
            } catch (e) { NS.pushLog('api-act-fail', `❌ unfollow @${f.handle}: ${e.message}`); }
            if (!await NS.sleepGen(NS.rand(2000, 4500), myGen)) break;
        }
        if (n) NS.saveSettings();
        return s.dryRun ? 0 : n;
    };

    /* (12) إشراف + (13) تنبيهات: استطلاع الإشعارات */
    NS.modEvaluate = function (author) {
        const s = NS.state, v = author.viewer || {};
        if (v.following || v.followedBy) return null;
        const h = String(author.handle || '').toLowerCase();
        if (NS.parseList(s.whitelist).map(x => x.replace(/^@/, '')).includes(h)) return null;
        const hay = [author.handle, author.displayName, author.description].join(' ').toLowerCase();
        const kws = NS.parseList(s.modKeywords);
        if (kws.some(k => hay.includes(k))) return 'كلمة محظورة';
        if (s.modNoAvatar && !author.avatar) {
            const created = Date.parse(author.createdAt || author.indexedAt || '');
            if (created && Date.now() - created < (Number(s.modMinAgeDays) || 7) * 86400000) return 'بلا صورة وحساب جديد';
        }
        return null;
    };

    NS.apiNotifTask = async function (myGen) {
        const s = NS.state;
        const res = await NS.xrpc('app.bsky.notification.listNotifications', { params: { limit: 50 } });
        const list = res.notifications || [];
        if (!list.length) return 0;
        const seen = s.notifySeenAt ? Date.parse(s.notifySeenAt) : 0;
        const fresh = seen ? list.filter(n => Date.parse(n.indexedAt) > seen) : [];
        s.notifySeenAt = list[0].indexedAt;
        NS.saveSettings();
        if (!fresh.length) return 0;

        // تنبيهات
        if (s.notifyEnabled && NS.notifyExternal) {
            const wanted = fresh.filter(n => ['mention', 'reply', 'quote'].includes(n.reason) ? s.notifyMentions : (n.reason === 'follow' ? s.notifyFollows : false));
            const names = { mention: 'إشارة', reply: 'رد', quote: 'اقتباس', follow: 'متابعة جديدة' };
            wanted.slice(0, 5).forEach(n => {
                const a = n.author || {};
                const t = (n.record && n.record.text) ? ': ' + String(n.record.text).slice(0, 160) : '';
                NS.notifyExternal(`🔔 ${names[n.reason] || n.reason} من @${a.handle}${t}`);
            });
            if (wanted.length > 5) NS.notifyExternal(`🔔 …و ${wanted.length - 5} إشعارات أخرى`);
        }

        // إشراف
        let n = 0;
        if (s.modEnabled) {
            const done = new Set(s.modDone);
            const max = Math.max(1, Number(s.modMaxPerRun) || 5);
            for (const it of fresh) {
                if (n >= max || guardOf(myGen)()) break;
                const a = it.author;
                if (!a || !a.did || done.has(a.did)) continue;
                const why = NS.modEvaluate(a);
                if (!why) continue;
                done.add(a.did); s.modDone.push(a.did);
                if (s.dryRun) { NS.pushLog('dry', `إشراف (${s.modAction}) @${a.handle} — ${why}`); continue; }
                try {
                    if (s.modAction === 'block') await NS.apiCreate('app.bsky.graph.block', { $type: 'app.bsky.graph.block', subject: a.did, createdAt: nowIso() });
                    else await NS.xrpc('app.bsky.graph.muteActor', { body: { actor: a.did } });
                    NS.pushLog('mod', `🚫 ${s.modAction === 'block' ? 'حظر' : 'كتم'} @${a.handle} — ${why}`);
                    n++;
                } catch (e) { NS.pushLog('api-fail', `❌ إشراف @${a.handle}: ${e.message}`); }
                await NS.sleepGen(NS.rand(1000, 2500), myGen);
            }
            NS.saveSettings();
        }
        return 0;
    };

    /* (9)(10)(11) تحليلات */
    NS.apiSnapshot = async function () {
        const did = (await NS.getCurrentSession()).did;
        const p = await NS.xrpc('app.bsky.actor.getProfile', { params: { actor: did } });
        const d = NS.todayStr();
        const row = { d, f: p.followersCount || 0, g: p.followsCount || 0, p: p.postsCount || 0 };
        const g = NS.state.growth;
        const i = g.findIndex(x => x.d === d);
        if (i >= 0) g[i] = row; else g.push(row);
        NS.state.growth = g.slice(-365);
        NS.forceSaveSettings();
        NS.renderGrowth();
        return row;
    };

    NS.apiAuthorPosts = async function (maxPages) {
        const did = (await NS.getCurrentSession()).did;
        let cursor, out = [];
        for (let i = 0; i < (maxPages || 2); i++) {
            const r = await NS.xrpc('app.bsky.feed.getAuthorFeed', { params: { actor: did, limit: 50, filter: 'posts_no_replies', cursor } });
            (r.feed || []).forEach(it => { if (!it.reason && it.post) out.push(it.post); });
            cursor = r.cursor;
            if (!cursor) break;
            await NS.sleep(300);
        }
        return out;
    };
    const score = p => (p.likeCount || 0) + 2 * (p.repostCount || 0) + 3 * (p.replyCount || 0) + 2 * (p.quoteCount || 0);
    NS.postScore = score;

    NS.apiTopPosts = async function () {
        const posts = await NS.apiAuthorPosts(2);
        const top = posts.slice().sort((a, b) => score(b) - score(a)).slice(0, 5);
        const byHour = {};
        posts.forEach(p => {
            const t = Date.parse(p.record && p.record.createdAt);
            if (!t) return;
            const h = new Date(t).getHours();
            (byHour[h] = byHour[h] || { sum: 0, n: 0 });
            byHour[h].sum += score(p); byHour[h].n++;
        });
        const hours = Object.entries(byHour).map(([h, v]) => ({ h: +h, avg: v.sum / v.n, n: v.n }))
            .filter(x => x.n >= 2).sort((a, b) => b.avg - a.avg).slice(0, 3);
        NS.topPostsCache = { top, hours, total: posts.length };
        NS.renderTopPosts();
        return NS.topPostsCache;
    };

    /* (8) إعادة نشر أفضل منشوراتك القديمة */
    NS.apiBestRepost = async function () {
        const s = NS.state;
        if (Date.now() - (Number(s.bestRepostLast) || 0) < (Number(s.bestRepostEveryDays) || 7) * 86400000) return 0;
        if (!NS.dailyCheck('reposts')) return 0;
        const minAge = (Number(s.bestRepostMinDays) || 30) * 86400000;
        const posts = await NS.apiAuthorPosts(3);
        const pick = posts.filter(p => {
            const t = Date.parse(p.record && p.record.createdAt);
            return t && Date.now() - t > minAge && !(p.viewer && p.viewer.repost) && !s.bestReposted.includes(p.uri);
        }).sort((a, b) => score(b) - score(a))[0];
        s.bestRepostLast = Date.now();
        if (!pick) { NS.pushLog('api-info', 'ℹ️ لا يوجد منشور قديم مناسب لإعادة النشر'); NS.saveSettings(); return 0; }
        if (s.dryRun) { NS.pushLog('dry', `إعادة نشر أفضل منشور: "${String(pick.record.text).slice(0, 40)}"`); return 0; }
        await NS.apiCreate('app.bsky.feed.repost', { $type: 'app.bsky.feed.repost', subject: { uri: pick.uri, cid: pick.cid }, createdAt: nowIso() });
        s.bestReposted.push(pick.uri);
        NS.bumpStat('reposts'); NS.dailyIncrement('reposts');
        NS.pushLog('api-repost', `⭐ أفضل منشور قديم: "${String(pick.record.text).slice(0, 40)}"`);
        NS.forceSaveSettings();
        return 1;
    };

    /* (11) تصدير المتابعين/المتابَعين CSV */
    NS.exportGraphCsv = async function (kind, onProgress) {
        const did = (await NS.getCurrentSession()).did;
        const api = kind === 'followers' ? 'app.bsky.graph.getFollowers' : 'app.bsky.graph.getFollows';
        const rows = [['handle', 'did', 'displayName', 'followsMe', 'iFollow']];
        let cursor, pages = 0;
        do {
            const r = await NS.xrpc(api, { params: { actor: did, limit: 100, cursor } });
            (r[kind] || []).forEach(p => rows.push([p.handle, p.did, p.displayName || '',
                (kind === 'followers' || (p.viewer && p.viewer.followedBy)) ? '1' : '0',
                (kind === 'follows' || (p.viewer && p.viewer.following)) ? '1' : '0']));
            cursor = r.cursor; pages++;
            if (onProgress) onProgress(rows.length - 1);
            await NS.sleep(350);
        } while (cursor && pages < 60);
        const csv = '\ufeff' + rows.map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\n');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
        a.download = `bsky-${kind}-${NS.todayStr()}.csv`;
        a.click();
        return rows.length - 1;
    };

    /* (5) نشر دوري */
    NS.computeNextRun = function (item, from) {
        const d = new Date(from);
        d.setSeconds(0, 0); d.setMinutes(0); d.setHours(Number(item.hour) || 0);
        if (d.getTime() <= from) d.setDate(d.getDate() + 1);
        if (item.freq === 'weekly') {
            let g = 0;
            while (d.getDay() !== Number(item.dow) && g++ < 8) d.setDate(d.getDate() + 1);
        }
        return d.getTime();
    };

    NS.checkRecurringPosts = function () {
        const s = NS.state, now = Date.now();
        if (!Array.isArray(s.recurring)) return;
        s.recurring.forEach(item => {
            if (!item || !item.texts || !item.texts.length) return;
            if (!item.nextRun) item.nextRun = NS.computeNextRun(item, now);
            if (item.nextRun > now) return;
            const key = 'rec_' + item.id;
            if (NS._publishingIds.has(key)) return;
            // فات الموعد بأكثر من 6 ساعات (المتصفح كان مغلقاً) → نتخطّاه
            if (now - item.nextRun > 6 * 3600000) { item.nextRun = NS.computeNextRun(item, now); NS.saveSettings(); return; }
            if (!NS.dailyCheck('posts')) return;
            NS._publishingIds.add(key);
            const text = item.texts[(Number(item.idx) || 0) % item.texts.length];
            NS.publishScheduledPost({ id: key + '_' + now, text, accountIdx: item.accountIdx }).then(ok => {
                NS._publishingIds.delete(key);
                const cur = NS.state.recurring.find(x => x.id === item.id);
                if (!cur) return;
                if (ok) { cur.idx = (Number(cur.idx) || 0) + 1; cur.nextRun = NS.computeNextRun(cur, Date.now()); cur.fails = 0; }
                else { cur.fails = (cur.fails || 0) + 1; cur.nextRun = cur.fails >= 3 ? NS.computeNextRun(cur, Date.now()) : Date.now() + 30 * 60000; }
                NS.forceSaveSettings(); NS.renderRecurring();
            }).catch(() => NS._publishingIds.delete(key));
        });
    };

    /* (6) نشر من RSS */
    NS.rssCheck = async function () {
        const s = NS.state;
        if (!s.rssUrl) throw new Error('رابط RSS فارغ');
        const r = await NS.http(s.rssUrl, { headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*' } });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const xml = new DOMParser().parseFromString(await r.text(), 'text/xml');
        if (xml.querySelector('parsererror')) throw new Error('RSS غير صالح');
        const items = Array.from(xml.querySelectorAll('item, entry')).slice(0, 30).map(it => {
            const g = sel => { const e = it.querySelector(sel); return e ? (e.textContent || '').trim() : ''; };
            let link = g('link');
            const le = it.querySelector('link[href]');
            if (le) link = le.getAttribute('href') || link;
            const title = g('title');
            const guid = g('guid') || g('id') || link;
            const desc = (g('description') || g('summary') || g('content')).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
            return { title, link, guid, desc };
        }).filter(i => i.link && i.title);

        if (!s.rssInit) {
            items.forEach(i => s.rssSeen.push(i.guid));
            s.rssInit = true; s.rssSeen = s.rssSeen.slice(-500);
            NS.forceSaveSettings();
            NS.pushLog('rss', `📰 تم تسجيل ${items.length} مقال حالي كمقروء — الجديد فقط سيُنشر`);
            return 0;
        }
        const seen = new Set(s.rssSeen);
        const fresh = items.filter(i => !seen.has(i.guid)).reverse();
        if (!fresh.length) return 0;
        if (!NS.dailyCheck('posts')) { NS.pushLog('limit', '⛔ حد المنشورات'); return 0; }
        const it = fresh[0];
        const build = title => String(s.rssTemplate || '{title}\n\n{link}')
            .replace(/\{title\}/g, title).replace(/\{link\}/g, it.link).replace(/\{summary\}/g, it.desc);
        const glen = t => (typeof Intl !== 'undefined' && Intl.Segmenter) ? [...new Intl.Segmenter().segment(t)].length : [...t].length;
        let title = it.title, text = build(title);
        for (let g = 0; glen(text) > 300 && title.length > 10 && g < 50; g++) {
            title = title.slice(0, Math.max(10, title.length - (glen(text) - 298))).trim() + '…';
            text = build(title);
        }
        if (s.dryRun) { NS.pushLog('dry', `RSS: "${it.title.slice(0, 40)}"`); return 0; }
        const ok = await NS.publishScheduledPost({ id: 'rss_' + Date.now(), text,
            external: { uri: it.link, title: it.title.slice(0, 300), description: it.desc }, accountIdx: -1 });
        s.rssSeen.push(it.guid); // حتى لو فشل لا نكرر المحاولة بلا نهاية
        s.rssSeen = s.rssSeen.slice(-500);
        NS.forceSaveSettings();
        if (ok) NS.pushLog('rss', `📰 نُشر: ${it.title.slice(0, 40)}`);
        return ok ? 1 : 0;
    };

    /* ───────── المُجدول الرئيسي للمهام عبر API ───────── */
    NS.apiTick = async function (myGen) {
        if (!NS.hasAppPassword()) return 0;
        const s = NS.state, guard = guardOf(myGen);
        let n = 0;
        const due = (key, ms) => { const now = Date.now(); if (now - (NS.apiLast[key] || 0) < ms) return false; NS.apiLast[key] = now; return true; };
        const run = async (name, fn) => {
            try { return (await fn()) || 0; }
            catch (e) { NS.pushLog('api-fail', `❌ ${name}: ${e.message}`); NS.captureError(e, 'api.' + name); return 0; }
        };

        if (NS.apiModeOn() && (s.autoLike || s.autoFollow || s.autoRepost) && due('feed', 45000)) {
            n += await run('feed', () => NS.apiFeedActions(myGen)); if (guard()) return n;
        }
        if (s.kwEnabled && due('kw', Math.max(5, Number(s.kwEveryMin) || 10) * 60000)) {
            n += await run('kw', () => NS.apiKeywordTask(myGen)); if (guard()) return n;
        }
        if (s.apiUnfollow && due('unf', 30 * 60000)) {
            n += await run('unfollow', () => NS.apiUnfollowTask(myGen)); if (guard()) return n;
        }
        if (s.rssEnabled && s.rssUrl && due('rss', Math.max(10, Number(s.rssIntervalMin) || 60) * 60000)) {
            n += await run('rss', () => NS.rssCheck()); if (guard()) return n;
        }
        if ((s.notifyEnabled || s.modEnabled) && due('notif', 5 * 60000)) {
            n += await run('notif', () => NS.apiNotifTask(myGen)); if (guard()) return n;
        }
        if (s.trackGrowth !== false && due('snap', 6 * 3600000)) {
            await run('snapshot', () => NS.apiSnapshot());
        }
        if (s.bestRepostEnabled && due('best', 6 * 3600000)) {
            n += await run('best-repost', () => NS.apiBestRepost());
        }
        return n;
    };

    /* ═══════════════ الواجهة ═══════════════ */
    const origHTML = NS.buildDashboardHTML;
    NS.buildDashboardHTML = function () {
        let h = origHTML();
        const s = NS.state, esc = NS.esc;
        const chk = (id, key, label) => `<label><input type="checkbox" id="${id}" ${s[key] ? 'checked' : ''}> ${label}</label>`;
        const num = (id, key, ph, min, max) => `<input type="number" id="${id}" value="${esc(s[key])}" placeholder="${ph}" min="${min}" max="${max}">`;
        const txt = (id, key, ph) => `<input type="text" id="${id}" value="${esc(s[key])}" placeholder="${ph}">`;
        const area = (id, key, rows, ph) => `<textarea id="${id}" rows="${rows}" class="b11-textarea" placeholder="${ph || ''}">${esc(s[key])}</textarea>`;
        const sec = (title, color, body) => `<div class="b11-section"><div class="b11-section-title" style="color:${color};">${title}</div>${body}</div>`;
        const hint = t => `<div style="font-size:9px;color:#94a3b8;">${t}</div>`;

        const tabs = `<button class="b11-tab" data-t="auto">🤖 أتمتة</button><button class="b11-tab" data-t="content">📡 محتوى</button>`;

        const panes = `
        <div class="b11-pane" data-p="auto" style="display:none">
            ${sec('⚡ وضع API', '#22c55e',
                chk('b11-api-mode', 'apiMode', 'الإعجاب/المتابعة/إعادة النشر عبر API (أسرع وأثبت)') +
                hint('يحتاج كلمة مرور التطبيق (تبويب ⏰ نشر). يعمل بدون فتح صفحات أو تمرير، وتُحترم كل الفلاتر والحدود.') +
                txt('b11-api-feed', 'apiFeedUri', 'at://… رابط Feed (فارغ = الخط الزمني)') +
                num('b11-api-likes', 'apiPerRunLikes', 'إعجابات لكل دورة', 1, 20))}
            ${sec('🔎 تفاعل بالكلمات المفتاحية', '#0085ff',
                chk('b11-kw-en', 'kwEnabled', 'تفعيل') +
                area('b11-kw-q', 'kwQueries', 3, 'بحث في كل سطر، مثال:\n#تصوير\nبرمجة جافاسكربت') +
                chk('b11-kw-like', 'kwLike', 'إعجاب بالنتائج') + chk('b11-kw-follow', 'kwFollow', 'متابعة أصحابها') +
                `<div class="b11-btn-row">${num('b11-kw-max', 'kwMaxPerRun', 'حد لكل دورة', 1, 20)}${num('b11-kw-every', 'kwEveryMin', 'كل كم دقيقة', 5, 240)}</div>`)}
            ${sec('🧹 إلغاء متابعة عبر API', '#f97316',
                chk('b11-unf-api', 'apiUnfollow', 'إلغاء متابعة من لا يتابعك (الأقدم أولاً)') +
                `<div class="b11-btn-row">${num('b11-unf-max', 'apiUnfollowMax', 'حد لكل مرة', 1, 100)}${num('b11-unf-grace', 'apiUnfollowGraceDays', 'مهلة أيام', 0, 60)}</div>` +
                num('b11-unf-daily', 'dailyLimitUnfollows', 'حد يومي', 0, 1000) +
                `<label style="font-size:10px;">✅ قائمة بيضاء (لا يُلغى متابعتها، سطر لكل حساب):</label>` + area('b11-whitelist', 'whitelist', 3, 'friend.bsky.social'))}
            ${sec('🛡️ الحماية التلقائية', '#ef4444',
                chk('b11-safety', 'autoSafety', 'إيقاف مؤقت عند 429/403 أو ارتفاع نسبة الفشل') +
                chk('b11-ramp', 'rampUp', 'تسخين تدريجي للحدود (30٪ ثم 60٪ ثم 100٪ خلال أسبوع)') +
                `<div id="b11-safety-status" style="font-size:10px;background:#0a121e;padding:6px;border-radius:4px;margin:4px 0;"></div>` +
                `<button id="b11-safety-clear" class="b11-btn gray">▶️ إلغاء الإيقاف المؤقت الآن</button>`)}
            ${sec('🚫 إشراف تلقائي (من الإشعارات)', '#a855f7',
                chk('b11-mod-en', 'modEnabled', 'تفعيل (لا يمسّ من تتابعه أو يتابعك)') +
                area('b11-mod-kw', 'modKeywords', 3, 'كلمات في الاسم/الوصف تُكتم أو تُحظر') +
                chk('b11-mod-noav', 'modNoAvatar', 'بلا صورة + حساب جديد') +
                `<div class="b11-btn-row">${num('b11-mod-age', 'modMinAgeDays', 'عمر الحساب (أيام)', 1, 365)}${num('b11-mod-max', 'modMaxPerRun', 'حد لكل فحص', 1, 20)}</div>` +
                `<select id="b11-mod-action" class="b11-textarea" style="padding:6px 8px;"><option value="mute" ${s.modAction === 'mute' ? 'selected' : ''}>كتم</option><option value="block" ${s.modAction === 'block' ? 'selected' : ''}>حظر</option></select>`)}
            ${sec('⭐ إعادة نشر أفضل منشوراتك', '#eab308',
                chk('b11-best-en', 'bestRepostEnabled', 'إعادة نشر أفضل منشور قديم دورياً') +
                `<div class="b11-btn-row">${num('b11-best-every', 'bestRepostEveryDays', 'كل كم يوم', 1, 90)}${num('b11-best-min', 'bestRepostMinDays', 'أقدم من (يوم)', 1, 365)}</div>`)}
        </div>

        <div class="b11-pane" data-p="content" style="display:none">
            ${sec('🔄 نشر دوري', '#22c55e',
                area('b11-rec-texts', 'recText', 3, 'نص المنشور. لعدة نصوص تتناوب افصل بينها بسطر ===') +
                `<div class="b11-btn-row"><select id="b11-rec-freq" class="b11-textarea" style="padding:6px 8px;"><option value="daily">يومياً</option><option value="weekly">أسبوعياً</option></select>
                  <select id="b11-rec-dow" class="b11-textarea" style="padding:6px 8px;"><option value="6">السبت</option><option value="0">الأحد</option><option value="1">الاثنين</option><option value="2">الثلاثاء</option><option value="3">الأربعاء</option><option value="4">الخميس</option><option value="5">الجمعة</option></select></div>` +
                `<input type="number" id="b11-rec-hour" value="12" min="0" max="23" placeholder="الساعة (0-23)">` +
                `<button id="b11-rec-add" class="b11-btn green">➕ إضافة منشور دوري</button>` +
                hint('الحساب الناشر يُؤخذ من قائمة "الحساب الناشر" في تبويب ⏰ نشر. فاتت المواعيد أثناء إغلاق المتصفح تُتخطّى.') +
                `<div id="b11-rec-list"></div>`)}
            ${sec('📰 النشر من RSS', '#f59e0b',
                chk('b11-rss-en', 'rssEnabled', 'نشر المقالات الجديدة تلقائياً') +
                txt('b11-rss-url', 'rssUrl', 'https://example.com/feed.xml') +
                num('b11-rss-int', 'rssIntervalMin', 'فحص كل (دقيقة)', 10, 1440) +
                area('b11-rss-tpl', 'rssTemplate', 3, '{title} {link} {summary}') +
                `<button id="b11-rss-test" class="b11-btn blue">🔍 فحص الآن</button>` +
                hint('أول فحص يسجّل المقالات الحالية كمقروءة ولا ينشرها. عند طلب Tampermonkey السماح بنطاق الموقع اختر "Always allow".'))}
            ${sec('🔔 تنبيهات خارجية (Telegram / Discord)', '#06b6d4',
                chk('b11-nt-en', 'notifyEnabled', 'تفعيل التنبيهات') +
                chk('b11-nt-mention', 'notifyMentions', 'إشارات وردود واقتباسات') +
                chk('b11-nt-follow', 'notifyFollows', 'متابعون جدد') +
                chk('b11-nt-err', 'notifyErrors', 'الأخطاء والإيقاف المؤقت') +
                `<input type="password" id="b11-sec-tgtoken" placeholder="Telegram Bot Token" autocomplete="off">
                 <input type="password" id="b11-sec-tgchat" placeholder="Telegram Chat ID" autocomplete="off">
                 <input type="password" id="b11-sec-discord" placeholder="Discord Webhook URL" autocomplete="off">` +
                `<div id="b11-sec-status" style="font-size:10px;color:#94a3b8;"></div>` +
                `<div class="b11-btn-row"><button id="b11-sec-save" class="b11-btn blue">💾 حفظ مشفّراً</button><button id="b11-sec-test" class="b11-btn gray">🔔 اختبار</button></div>`)}
        </div>`;

        const analytics = `
            <div class="b11-section">
                <div class="b11-section-title">👥 نمو المتابعين</div>
                ${chk('b11-growth-en', 'trackGrowth', 'تسجيل يومي (API)')}
                <canvas id="b11-growth" width="340" height="110" style="background:#0f172a;border-radius:6px;"></canvas>
                <div id="b11-growth-info" style="font-size:10px;color:#94a3b8;"></div>
                <button id="b11-an-refresh" class="b11-btn blue">🔄 تحديث التحليلات</button>
                <div class="b11-section-title" style="margin-top:6px;">🏆 أفضل منشوراتك</div>
                <div id="b11-top-posts" style="font-size:10px;background:#0f172a;padding:6px;border-radius:4px;">اضغط تحديث</div>
                <div id="b11-best-hours" style="font-size:10px;color:#60a5fa;margin-top:4px;"></div>
                <div class="b11-btn-row">
                    <button id="b11-csv-followers" class="b11-btn gray">⬇️ متابعون CSV</button>
                    <button id="b11-csv-follows" class="b11-btn gray">⬇️ متابَعون CSV</button>
                </div>
                <div id="b11-csv-status" style="font-size:10px;color:#94a3b8;"></div>
            </div>`;

        const postExtra = `
                <label style="font-size:10px;">🔗 اقتباس منشور (رابط bsky.app اختياري):</label>
                <input type="text" id="b11-post-quote" placeholder="https://bsky.app/profile/…/post/…">
                <div id="b11-post-count" style="font-size:10px;color:#94a3b8;"></div>
                <div style="font-size:9px;color:#94a3b8;">💡 لسلسلة Thread افصل بين المنشورات بسطر يحتوي --- فقط</div>`;

        h = h.replace('<button class="b11-tab" data-t="errors">', () => tabs + '<button class="b11-tab" data-t="errors">');
        h = h.replace('<div class="b11-pane" data-p="errors"', () => panes + '<div class="b11-pane" data-p="errors"');
        h = h.replace('<button id="b11-reset-stats"', () => analytics + '<button id="b11-reset-stats"');
        h = h.replace('<button id="b11-add-post" class="b11-btn green">', () => postExtra + '<button id="b11-add-post" class="b11-btn green">');
        return h;
    };

    /* عرض */
    NS.renderSafety = function () {
        const el = document.getElementById('b11-safety-status');
        if (!el) return;
        const until = Number(NS.state.safetyPauseUntil) || 0;
        const f = NS.rampFactor();
        const days = NS.state.botStartedAt ? Math.floor((Date.now() - NS.state.botStartedAt) / 86400000) : 0;
        let html = until > Date.now()
            ? `<div style="color:#ef4444;">⛔ موقوف مؤقتاً حتى ${new Date(until).toLocaleTimeString('ar-EG')} — ${NS.esc(NS.state.safetyReason || '')}</div>`
            : `<div style="color:#22c55e;">✅ لا يوجد إيقاف مؤقت</div>`;
        html += `<div>📈 معامل الحدود الحالي: ×${f} ${NS.state.rampUp ? `(اليوم ${days} من التشغيل)` : '(التسخين معطّل)'}</div>`;
        el.innerHTML = html;
    };

    NS.renderRecurring = function () {
        const el = document.getElementById('b11-rec-list');
        if (!el) return;
        const list = NS.state.recurring || [];
        if (!list.length) { el.innerHTML = '<div style="color:#64748b;text-align:center;font-size:10px;">لا توجد منشورات دورية</div>'; return; }
        const days = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
        el.innerHTML = list.map(r => `
            <div style="background:#0a121e;padding:6px 8px;border-radius:5px;margin:4px 0;font-size:10px;border:1px solid #1e293b;display:flex;justify-content:space-between;gap:6px;">
                <div style="min-width:0;flex:1;">
                    <div style="color:#cbd5e1;word-break:break-word;">${NS.esc((r.texts[0] || '').slice(0, 45))}${r.texts.length > 1 ? ` (+${r.texts.length - 1} نص)` : ''}</div>
                    <div style="color:#94a3b8;font-size:9px;">${r.freq === 'weekly' ? 'أسبوعياً ' + days[r.dow] : 'يومياً'} ${r.hour}:00 • التالي: ${r.nextRun ? new Date(r.nextRun).toLocaleString('ar-EG') : '—'}</div>
                </div>
                <button data-del-rec="${NS.esc(r.id)}" style="background:#ef4444;border:none;color:#fff;border-radius:4px;cursor:pointer;padding:4px 8px;">🗑️</button>
            </div>`).join('');
        el.querySelectorAll('[data-del-rec]').forEach(b => b.onclick = () => {
            NS.state.recurring = NS.state.recurring.filter(x => x.id !== b.dataset.delRec);
            NS.forceSaveSettings(); NS.renderRecurring();
        });
    };

    NS.renderGrowth = function () {
        const cv = document.getElementById('b11-growth');
        if (!cv) return;
        const ctx = cv.getContext('2d'), W = cv.width, H = cv.height;
        ctx.clearRect(0, 0, W, H);
        const g = (NS.state.growth || []).slice(-30);
        const info = document.getElementById('b11-growth-info');
        if (g.length < 2) {
            ctx.fillStyle = '#64748b'; ctx.font = '11px sans-serif';
            ctx.fillText('تحتاج يومين من البيانات على الأقل', 10, H / 2);
            if (info && g.length) info.innerText = `المتابعون الآن: ${g[g.length - 1].f}`;
            return;
        }
        const vals = g.map(x => x.f), min = Math.min(...vals), max = Math.max(...vals), span = Math.max(1, max - min);
        ctx.strokeStyle = '#0085ff'; ctx.lineWidth = 2; ctx.beginPath();
        g.forEach((x, i) => {
            const px = 10 + i * ((W - 20) / (g.length - 1));
            const py = H - 20 - ((x.f - min) / span) * (H - 40);
            i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
        });
        ctx.stroke();
        ctx.fillStyle = '#64748b'; ctx.font = '9px sans-serif';
        ctx.fillText(g[0].d.slice(5), 6, H - 6); ctx.fillText(g[g.length - 1].d.slice(5), W - 34, H - 6);
        const diff = vals[vals.length - 1] - vals[0];
        if (info) info.innerText = `المتابعون: ${vals[vals.length - 1]} • التغيّر خلال ${g.length} يوم: ${diff >= 0 ? '+' : ''}${diff}`;
    };

    NS.renderTopPosts = function () {
        const el = document.getElementById('b11-top-posts'), hr = document.getElementById('b11-best-hours');
        const c = NS.topPostsCache;
        if (!el || !c) return;
        if (!c.top.length) { el.innerText = 'لا توجد منشورات'; return; }
        el.innerHTML = c.top.map(p => {
            const rkey = String(p.uri).split('/').pop();
            const link = `https://bsky.app/profile/${encodeURIComponent((p.author && p.author.handle) || '')}/post/${rkey}`;
            return `<div style="margin:3px 0;">⭐ ${NS.postScore(p)} (❤️${p.likeCount || 0} 🔁${p.repostCount || 0} 💬${p.replyCount || 0}) — <a href="${link}" target="_blank" style="color:#60a5fa;">${NS.esc(String((p.record && p.record.text) || '').slice(0, 40))}</a></div>`;
        }).join('');
        if (hr) hr.innerText = c.hours.length
            ? '⏰ أفضل أوقات نشر لك: ' + c.hours.map(x => `${x.h}:00 (متوسط ${x.avg.toFixed(1)})`).join(' | ')
            : `(تحليل ${c.total} منشوراً — لا بيانات كافية لتحديد أفضل ساعة بعد)`;
    };

    /* ربط الأحداث */
    const origBind = NS.bindDashboardEvents;
    NS.bindDashboardEvents = function (panel, mini) {
        origBind(panel, mini);
        NS.bindExtras(panel);
    };

    NS.bindExtras = function (panel) {
        const $ = id => document.getElementById(id);
        const bs = (id, key, kind) => {
            const el = $(id);
            if (!el) return;
            if (kind === 'check') el.onchange = e => { NS.state[key] = e.target.checked; NS.saveSettings(); if (key === 'rampUp') NS.renderSafety(); };
            else if (kind === 'num') el.oninput = e => { const v = parseFloat(e.target.value); if (!isNaN(v)) { NS.state[key] = v; NS.saveSettings(); } };
            else if (kind === 'select') el.onchange = e => { NS.state[key] = e.target.value; NS.saveSettings(); };
            else el.oninput = e => { NS.state[key] = e.target.value; NS.saveSettings(); };
            el.onblur = () => NS.forceSaveSettings();
        };
        [['b11-api-mode', 'apiMode'], ['b11-kw-en', 'kwEnabled'], ['b11-kw-like', 'kwLike'], ['b11-kw-follow', 'kwFollow'],
         ['b11-unf-api', 'apiUnfollow'], ['b11-safety', 'autoSafety'], ['b11-ramp', 'rampUp'], ['b11-mod-en', 'modEnabled'],
         ['b11-mod-noav', 'modNoAvatar'], ['b11-best-en', 'bestRepostEnabled'], ['b11-rss-en', 'rssEnabled'],
         ['b11-nt-en', 'notifyEnabled'], ['b11-nt-mention', 'notifyMentions'], ['b11-nt-follow', 'notifyFollows'],
         ['b11-nt-err', 'notifyErrors'], ['b11-growth-en', 'trackGrowth']].forEach(([id, k]) => bs(id, k, 'check'));
        [['b11-api-likes', 'apiPerRunLikes'], ['b11-kw-max', 'kwMaxPerRun'], ['b11-kw-every', 'kwEveryMin'],
         ['b11-unf-max', 'apiUnfollowMax'], ['b11-unf-grace', 'apiUnfollowGraceDays'], ['b11-unf-daily', 'dailyLimitUnfollows'],
         ['b11-mod-age', 'modMinAgeDays'], ['b11-mod-max', 'modMaxPerRun'], ['b11-best-every', 'bestRepostEveryDays'],
         ['b11-best-min', 'bestRepostMinDays'], ['b11-rss-int', 'rssIntervalMin']].forEach(([id, k]) => bs(id, k, 'num'));
        [['b11-api-feed', 'apiFeedUri'], ['b11-kw-q', 'kwQueries'], ['b11-whitelist', 'whitelist'], ['b11-mod-kw', 'modKeywords'],
         ['b11-rss-tpl', 'rssTemplate']].forEach(([id, k]) => bs(id, k, 'text'));
        bs('b11-mod-action', 'modAction', 'select');
        const rssUrl = $('b11-rss-url');
        if (rssUrl) rssUrl.oninput = e => { NS.state.rssUrl = e.target.value.trim(); NS.state.rssInit = false; NS.state.rssSeen = []; NS.saveSettings(); };

        // حماية
        const sc = $('b11-safety-clear'); if (sc) sc.onclick = () => NS.clearSafetyPause();

        // نشر دوري
        const recAdd = $('b11-rec-add');
        if (recAdd) recAdd.onclick = () => {
            const raw = ($('b11-rec-texts').value || '').trim();
            const texts = raw.split(/\n[ \t]*===[ \t]*\n/).map(t => t.trim()).filter(Boolean);
            if (!texts.length) { alert('أدخل نص المنشور'); return; }
            const acc = $('b11-post-account') ? parseInt($('b11-post-account').value, 10) : -1;
            const item = { id: Date.now() + '_' + Math.random().toString(36).slice(2, 6), texts,
                freq: $('b11-rec-freq').value, dow: parseInt($('b11-rec-dow').value, 10),
                hour: Math.min(23, Math.max(0, parseInt($('b11-rec-hour').value, 10) || 0)),
                idx: 0, accountIdx: isNaN(acc) ? -1 : acc };
            item.nextRun = NS.computeNextRun(item, Date.now());
            NS.state.recurring.push(item);
            NS.forceSaveSettings();
            $('b11-rec-texts').value = '';
            NS.renderRecurring();
        };

        // RSS
        const rssTest = $('b11-rss-test');
        if (rssTest) rssTest.onclick = async () => {
            rssTest.disabled = true; rssTest.innerText = '⏳...';
            try {
                const wasInit = NS.state.rssInit;
                const n = await NS.rssCheck();
                alert(wasInit ? (n ? '✅ تم نشر مقال جديد' : 'ℹ️ لا توجد مقالات جديدة') : '✅ تم تسجيل المقالات الحالية كمقروءة. الجديد فقط سيُنشر.');
            } catch (e) { alert('❌ ' + e.message); }
            rssTest.disabled = false; rssTest.innerText = '🔍 فحص الآن';
        };

        // أسرار التنبيهات
        const secStatus = () => {
            const el = $('b11-sec-status');
            if (el) el.innerText = `Telegram: ${NS.hasSecret('tgToken') && NS.hasSecret('tgChat') ? '✅' : '—'} | Discord: ${NS.hasSecret('discord') ? '✅' : '—'} (محفوظة مشفّرة)`;
        };
        secStatus();
        const secSave = $('b11-sec-save');
        if (secSave) secSave.onclick = async () => {
            const map = { 'b11-sec-tgtoken': 'tgToken', 'b11-sec-tgchat': 'tgChat', 'b11-sec-discord': 'discord' };
            for (const [id, name] of Object.entries(map)) {
                const el = $(id);
                if (el && el.value.trim()) {
                    if (name === 'discord' && !/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(el.value.trim())) { alert('رابط Discord Webhook غير صالح'); continue; }
                    await NS.setSecret(name, el.value.trim()); el.value = '';
                }
            }
            secStatus();
        };
        const secTest = $('b11-sec-test');
        if (secTest) secTest.onclick = async () => {
            const ok = await NS.notifyExternal('✅ اختبار تنبيه من بوت بلو سكاي', true);
            alert(ok ? '✅ أُرسل الاختبار' : '❌ فشل — تحقق من البيانات المحفوظة');
        };

        // تحليلات
        const anRefresh = $('b11-an-refresh');
        if (anRefresh) anRefresh.onclick = async () => {
            if (!NS.hasAppPassword()) { alert('احفظ كلمة مرور التطبيق أولاً (تبويب ⏰ نشر)'); return; }
            anRefresh.disabled = true; anRefresh.innerText = '⏳...';
            try { await NS.apiSnapshot(); await NS.apiTopPosts(); } catch (e) { alert('❌ ' + e.message); }
            anRefresh.disabled = false; anRefresh.innerText = '🔄 تحديث التحليلات';
        };
        ['followers', 'follows'].forEach(kind => {
            const b = $('b11-csv-' + kind);
            if (!b) return;
            b.onclick = async () => {
                if (!NS.hasAppPassword()) { alert('احفظ كلمة مرور التطبيق أولاً'); return; }
                b.disabled = true;
                try {
                    const n = await NS.exportGraphCsv(kind, c => { const st = $('b11-csv-status'); if (st) st.innerText = `⏳ ${c} حساب...`; });
                    const st = $('b11-csv-status'); if (st) st.innerText = `✅ تم تصدير ${n} حساب`;
                } catch (e) { alert('❌ ' + e.message); }
                b.disabled = false;
            };
        });

        // منشور جديد: اقتباس + عدّاد
        const txtEl = $('b11-post-text'), cntEl = $('b11-post-count');
        const updateCount = () => {
            if (!txtEl || !cntEl) return;
            const parts = txtEl.value.split(/\n[ \t]*---[ \t]*\n/).map(t => t.trim());
            const glen = t => (typeof Intl !== 'undefined' && Intl.Segmenter) ? [...new Intl.Segmenter().segment(t)].length : [...t].length;
            const f = NS.buildFacets(txtEl.value);
            cntEl.innerHTML = parts.map((p, i) => { const l = glen(p); return `<span style="color:${l > 300 ? '#ef4444' : '#94a3b8'}">${parts.length > 1 ? 'جزء ' + (i + 1) + ': ' : ''}${l}/300</span>`; }).join(' • ')
                + (f.length ? ` • 🔗 ${f.length} رابط/هاشتاج` : '');
        };
        if (txtEl) { txtEl.addEventListener('input', updateCount); updateCount(); }
        const addBtn = $('b11-add-post');
        if (addBtn) {
            const orig = addBtn.onclick;
            addBtn.onclick = () => {
                const before = NS.state.scheduledPosts.length;
                const q = ($('b11-post-quote').value || '').trim();
                orig();
                if (NS.state.scheduledPosts.length > before) {
                    if (q) { NS.state.scheduledPosts[NS.state.scheduledPosts.length - 1].quoteUrl = q; NS.forceSaveSettings(); }
                    $('b11-post-quote').value = '';
                    updateCount();
                }
            };
        }

        // تحديث العرض عند فتح التبويبات
        panel.querySelectorAll('.b11-tab').forEach(tab => {
            tab.addEventListener('click', () => {
                if (tab.dataset.t === 'auto') NS.renderSafety();
                if (tab.dataset.t === 'content') { NS.renderRecurring(); secStatus(); }
                if (tab.dataset.t === 'analytic') { NS.renderGrowth(); NS.renderTopPosts(); }
            });
        });
        NS.renderSafety(); NS.renderRecurring(); NS.renderGrowth();
    };

    console.log('📦 extras محمّل - v' + NS.version);
})();


/* ═══════════════════ theme — ثيم ليلي (v1.0.25) ═══════════════════ */
(function () {
    'use strict';
    const NS = window.__BSKY;
    if (!NS) return;

    // ثلاثة أنماط ليلية (كلها داكنة فتبقى ألوان العناصر الداخلية مقروءة)
    const THEMES = [['midnight', 'ليلي أزرق'], ['oled', 'أسود OLED'], ['aurora', 'أورورا بنفسجي']];

    NS.getTheme = () => {
        const t = NS.state.theme;
        return THEMES.some(x => x[0] === t) ? t : 'midnight'; // 'dark'/'light' القديمة → ليلي أزرق
    };

    NS.applyTheme = function () {
        const t = NS.getTheme();
        [document.getElementById(NS.PANEL_ID), document.getElementById(NS.PANEL_ID + '-mini')].forEach(el => {
            if (!el) return;
            THEMES.forEach(x => el.classList.remove('b11-t-' + x[0]));
            el.classList.add('b11-t-' + t);
        });
    };

    // حالة التشغيل تظهر كنقطة ملوّنة على الشعار
    NS.applyRunState = function () {
        const el = document.getElementById(NS.PANEL_ID);
        if (!el) return;
        const safety = (Number(NS.state.safetyPauseUntil) || 0) > Date.now();
        el.setAttribute('data-run', safety ? 'safety' : (NS.state.paused ? 'paused' : 'running'));
    };

    NS.injectCSS = function () {
        const old = document.getElementById('b11-css');
        if (old) old.remove();
        const s = NS.state, P = '#' + NS.PANEL_ID, M = P + '-mini';
        const w = (s.panelSize && s.panelSize.w) || 400, h = (s.panelSize && s.panelSize.h) || 600;
        const css = document.createElement('style');
        css.id = 'b11-css';
        css.textContent = `
/* ───── ألوان الأنماط ───── */
.b11-t-midnight{--bg0:#060a18;--bg1:#0d1530;--card:rgba(18,28,58,.62);--inset:#070c1e;--border:#233157;--text:#e8eeff;--muted:#8c9bc4;--accent:#4f8cff;--accent-d:#2f63d6;--accent2:#22d3ee;--glow:rgba(79,140,255,.45);--ring:rgba(79,140,255,.35);--track:#1a2548;--hdr1:#16224a;--hdr2:#0b1228;--aur1:rgba(79,140,255,.16);--aur2:rgba(34,211,238,.09);--gray1:#2f3d6b;--gray2:#222e55;}
.b11-t-oled{--bg0:#000;--bg1:#05060a;--card:rgba(255,255,255,.04);--inset:#000;--border:#1d2030;--text:#f4f6fb;--muted:#7f8aa3;--accent:#38bdf8;--accent-d:#0284c7;--accent2:#34d399;--glow:rgba(56,189,248,.42);--ring:rgba(56,189,248,.3);--track:#14161f;--hdr1:#0c0e16;--hdr2:#000;--aur1:rgba(56,189,248,.07);--aur2:rgba(52,211,153,.05);--gray1:#262a3a;--gray2:#1a1d2a;}
.b11-t-aurora{--bg0:#090514;--bg1:#160a30;--card:rgba(58,28,108,.38);--inset:#080413;--border:#3a2569;--text:#f5ecff;--muted:#b5a1dc;--accent:#a855f7;--accent-d:#7e22ce;--accent2:#f472b6;--glow:rgba(168,85,247,.5);--ring:rgba(168,85,247,.35);--track:#261549;--hdr1:#2a1260;--hdr2:#120726;--aur1:rgba(168,85,247,.2);--aur2:rgba(244,114,182,.1);--gray1:#44307a;--gray2:#31205a;}

@keyframes b11-fade{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@keyframes b11-pulse{0%,100%{box-shadow:0 0 0 1px rgba(255,255,255,.14),0 8px 22px var(--glow)}50%{box-shadow:0 0 0 1px rgba(255,255,255,.2),0 8px 34px var(--glow)}}
@keyframes b11-blink{0%,100%{opacity:1}50%{opacity:.35}}

/* ───── اللوحة ───── */
${P}{position:fixed;top:70px;right:20px;z-index:99999;width:${w}px;height:${h}px;max-width:calc(100vw - 20px);max-height:calc(100vh - 20px);
 color:var(--text);border-radius:18px;border:1px solid var(--border);
 background:
  radial-gradient(1px 1px at 12% 7%,rgba(255,255,255,.75),transparent),
  radial-gradient(1px 1px at 38% 20%,rgba(255,255,255,.5),transparent),
  radial-gradient(1.5px 1.5px at 72% 11%,rgba(255,255,255,.65),transparent),
  radial-gradient(1px 1px at 88% 30%,rgba(255,255,255,.4),transparent),
  radial-gradient(1px 1px at 55% 4%,rgba(255,255,255,.5),transparent),
  radial-gradient(120% 70% at 100% 0%,var(--aur1),transparent 55%),
  radial-gradient(90% 60% at 0% 100%,var(--aur2),transparent 60%),
  linear-gradient(165deg,var(--bg1),var(--bg0));
 box-shadow:0 24px 60px rgba(0,0,0,.65),0 0 0 1px rgba(255,255,255,.03),0 0 46px -12px var(--glow);
 font-family:'Segoe UI',Tahoma,'Noto Sans Arabic',system-ui,-apple-system,sans-serif;font-size:12px;
 flex-direction:column;overflow:hidden;direction:rtl;text-align:right;color-scheme:dark;box-sizing:border-box;}
${P} *{box-sizing:border-box;}

/* ───── الرأس ───── */
#b11-header{padding:12px 14px;background:linear-gradient(135deg,var(--hdr1),var(--hdr2));display:flex;justify-content:space-between;align-items:center;cursor:move;border-bottom:1px solid var(--border);user-select:none;}
.b11-brand{display:flex;align-items:center;gap:11px;}
.b11-logo{position:relative;width:36px;height:36px;border-radius:11px;background:linear-gradient(135deg,var(--accent),var(--accent2));color:#fff;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:20px;box-shadow:0 0 18px var(--glow),inset 0 1px 0 rgba(255,255,255,.35);}
.b11-logo::after{content:'';position:absolute;bottom:-3px;inset-inline-end:-3px;width:12px;height:12px;border-radius:50%;border:2px solid var(--bg0);background:#64748b;}
${P}[data-run="running"] .b11-logo::after{background:#22c55e;box-shadow:0 0 9px #22c55e;animation:b11-blink 1.8s infinite;}
${P}[data-run="paused"] .b11-logo::after{background:#f59e0b;box-shadow:0 0 8px #f59e0b;}
${P}[data-run="safety"] .b11-logo::after{background:#ef4444;box-shadow:0 0 9px #ef4444;animation:b11-blink 1s infinite;}
.b11-title{font-weight:800;font-size:14px;letter-spacing:.2px;background:linear-gradient(90deg,#fff,var(--accent2));-webkit-background-clip:text;background-clip:text;color:transparent;}
.b11-ver{font-size:9.5px;color:var(--accent2);font-weight:700;opacity:.9;}
.b11-controls{display:flex;gap:5px;}
.b11-icon{width:28px;height:28px;border:1px solid var(--border);border-radius:9px;background:rgba(255,255,255,.05);color:var(--muted);cursor:pointer;font-size:12px;transition:all .15s;}
.b11-icon:hover{background:var(--ring);color:#fff;border-color:var(--accent);}

/* ───── التبويبات (شبكة 5 × 2) ───── */
#b11-tabs{display:grid;grid-template-columns:repeat(5,1fr);gap:5px;padding:8px 10px;background:rgba(0,0,0,.2);border-bottom:1px solid var(--border);flex-shrink:0;}
.b11-tab{min-width:0;min-height:34px;display:flex;align-items:center;justify-content:center;text-align:center;line-height:1.25;padding:4px 2px;font-size:10px;font-weight:700;font-family:inherit;color:var(--muted);background:transparent;border:1px solid transparent;border-radius:9px;cursor:pointer;white-space:normal;transition:all .18s;}
.b11-tab:hover{color:var(--text);background:rgba(255,255,255,.06);}
.b11-tab.active{color:#fff;background:linear-gradient(135deg,var(--accent),var(--accent-d));border-color:rgba(255,255,255,.16);box-shadow:0 4px 14px var(--glow);}

/* ───── المحتوى ───── */
#b11-body{flex:1;padding:12px;overflow-y:auto;overflow-x:hidden;scrollbar-width:thin;scrollbar-color:var(--border) transparent;}
#b11-body::-webkit-scrollbar{width:7px;}
#b11-body::-webkit-scrollbar-thumb{background:var(--border);border-radius:4px;}
#b11-body::-webkit-scrollbar-thumb:hover{background:var(--accent);}
.b11-pane{animation:b11-fade .25s ease;}
.b11-section{background:var(--card);border:1px solid var(--border);border-radius:13px;padding:10px 12px;margin:9px 0;backdrop-filter:blur(6px);box-shadow:0 6px 18px rgba(0,0,0,.25),inset 0 1px 0 rgba(255,255,255,.045);}
.b11-section-title{display:flex;align-items:center;font-weight:800;font-size:11.5px;margin-bottom:8px;color:var(--text);}
.b11-section-title::before{content:'';display:inline-block;width:6px;height:6px;border-radius:50%;background:currentColor;margin-inline-end:7px;box-shadow:0 0 9px currentColor;flex:0 0 auto;}

/* ───── النماذج ───── */
${P} label{display:flex;align-items:center;gap:9px;font-size:11.5px;margin:6px 0;cursor:pointer;color:var(--text);line-height:1.45;}
${P} input[type="checkbox"]{appearance:none;-webkit-appearance:none;flex:0 0 auto;width:34px;height:19px;margin:0;border-radius:999px;cursor:pointer;
 border:1px solid var(--border);background-color:var(--track);
 background-image:radial-gradient(circle at center,#e8eeff 0,#e8eeff 6.5px,transparent 7px);background-size:19px 19px;background-repeat:no-repeat;background-position:0 center;
 transition:background-position .22s cubic-bezier(.4,0,.2,1),background-color .2s,box-shadow .2s;}
${P} input[type="checkbox"]:checked{background-color:var(--accent);background-position:100% center;box-shadow:0 0 11px var(--glow);}
${P} input[type="checkbox"]:focus-visible{outline:none;box-shadow:0 0 0 3px var(--ring);}
${P} input[type="text"],${P} input[type="number"],${P} input[type="password"],${P} input[type="datetime-local"],${P} input[type="file"],${P} select,${P} .b11-textarea{
 width:100%;font-size:11.5px;font-family:inherit;padding:8px 10px;margin:4px 0;background:var(--inset);color:var(--text);border:1px solid var(--border);border-radius:10px;transition:border-color .15s,box-shadow .15s;}
${P} input[type="text"],${P} input[type="password"],${P} .b11-textarea{unicode-bidi:plaintext;text-align:start;}
${P} input[type="password"]{direction:ltr;}
${P} .b11-textarea{line-height:1.55;resize:vertical;min-height:38px;}
${P} input::placeholder,${P} textarea::placeholder{color:var(--muted);opacity:.65;}
${P} input:focus,${P} select:focus,${P} textarea:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px var(--ring);}
${P} select{cursor:pointer;appearance:none;-webkit-appearance:none;padding-left:30px;
 background-image:linear-gradient(45deg,transparent 50%,var(--muted) 50%),linear-gradient(135deg,var(--muted) 50%,transparent 50%);
 background-position:15px calc(50% + 1px),20px calc(50% + 1px);background-size:5px 5px,5px 5px;background-repeat:no-repeat;}
${P} select option{background:var(--bg1);color:var(--text);}
${P} input[type="file"]{padding:6px 8px;cursor:pointer;}
${P} input[type="file"]::file-selector-button{margin-inline-end:8px;padding:4px 10px;border:none;border-radius:7px;background:var(--gray1);color:var(--text);cursor:pointer;font-family:inherit;}

/* ───── الأزرار ───── */
.b11-btn{width:100%;padding:9px 10px;border:1px solid rgba(255,255,255,.09);border-radius:11px;font-weight:700;font-size:11.5px;cursor:pointer;margin:4px 0;color:#fff;font-family:inherit;
 box-shadow:0 4px 14px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.13);transition:transform .12s,filter .15s,box-shadow .15s;}
.b11-btn:hover{transform:translateY(-1px);filter:brightness(1.13);}
.b11-btn:active{transform:translateY(0) scale(.99);}
.b11-btn:disabled{opacity:.55;cursor:wait;transform:none;}
.b11-btn.green{background:linear-gradient(135deg,#10b981,#047857);}
.b11-btn.blue{background:linear-gradient(135deg,var(--accent),var(--accent-d));}
.b11-btn.gray{background:linear-gradient(135deg,var(--gray1),var(--gray2));}
.b11-btn.purple{background:linear-gradient(135deg,#8b5cf6,#6d28d9);}
.b11-btn.red{background:linear-gradient(135deg,#f43f5e,#be123c);}
#b11-toggle{padding:13px;font-size:14px;font-weight:900;border-radius:13px;margin:10px 0;letter-spacing:.4px;}
#b11-toggle.green{box-shadow:0 6px 22px rgba(16,185,129,.4),inset 0 1px 0 rgba(255,255,255,.18);}
#b11-toggle.red{box-shadow:0 6px 22px rgba(244,63,94,.4),inset 0 1px 0 rgba(255,255,255,.18);}
.b11-btn-row{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin:5px 0;}
.b11-btn-row > *{min-width:0;}
.b11-btn-row .b11-btn{margin:0;}

/* ───── الحالة والأرقام ───── */
.b11-status{display:flex;flex-wrap:wrap;gap:6px;padding:9px;background:var(--inset);border:1px solid var(--border);border-radius:12px;font-size:10.5px;margin-bottom:8px;justify-content:space-around;}
.b11-status span{padding:3px 9px;border-radius:999px;background:rgba(255,255,255,.05);border:1px solid var(--border);}
.b11-last{background:var(--card);padding:9px 11px;border-radius:11px;font-size:10.5px;margin-bottom:8px;border:1px solid var(--border);color:var(--muted);}
.b11-last b{color:var(--text);}
.b11-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-bottom:8px;}
.b11-stats div{background:var(--card);padding:10px 4px;border-radius:11px;text-align:center;font-size:11px;border:1px solid var(--border);font-weight:600;box-shadow:inset 0 1px 0 rgba(255,255,255,.04);}
.b11-stats b{display:block;font-size:15px;margin-top:2px;color:var(--accent2);text-shadow:0 0 12px var(--glow);}
#b11-log-box,.b11-list{background:var(--inset);padding:10px;border-radius:11px;font-size:10.5px;color:var(--text);max-height:380px;overflow-y:auto;font-family:'Cascadia Code',Consolas,'Segoe UI',monospace;line-height:1.7;border:1px solid var(--border);direction:ltr;text-align:left;unicode-bidi:plaintext;}
.b11-missing-media{cursor:help;color:#ef4444;font-weight:bold;}
.b11-new-profile-form{background:rgba(255,255,255,.03);border:1px dashed var(--accent);border-radius:11px;padding:9px;margin:7px 0;}
.b11-app-pass-hint{background:var(--ring);border-radius:9px;padding:7px 9px;font-size:9.5px;color:var(--text);margin:5px 0;line-height:1.5;}
.b11-app-pass-hint a{color:var(--accent2);text-decoration:underline;word-break:break-all;}
${P} a{color:var(--accent2);}

/* ───── تذييل ومقبض التحجيم ───── */
#b11-footer{padding:7px 12px;font-size:10px;color:var(--accent2);background:rgba(0,0,0,.25);border-top:1px solid var(--border);text-align:center;}
#b11-footer::before{content:'●';margin-inline-end:6px;font-size:8px;vertical-align:1px;}
#b11-resize{position:absolute;bottom:0;left:0;width:22px;height:22px;cursor:nwse-resize;background:linear-gradient(135deg,transparent 50%,var(--accent) 50%,var(--accent) 60%,transparent 60%,transparent 70%,var(--accent) 70%,var(--accent) 80%,transparent 80%);opacity:.55;border-bottom-left-radius:18px;}
#b11-resize:hover{opacity:1;}

/* ───── عناصر بألوان مضمّنة قديمة → تتبع الثيم ───── */
${P} [style*="#0a121e"],${P} [style*="#0f172a"]{background:var(--inset) !important;}
${P} [style*="#1e293b"]{border-color:var(--border) !important;}
${P} [style*="#1e3a5f"]{background:linear-gradient(135deg,var(--ring),transparent) !important;border-color:var(--accent) !important;}
${P} [style*="#94a3b8"]{color:var(--muted) !important;}
${P} canvas{border:1px solid var(--border);border-radius:11px;max-width:100%;}

/* ───── الزر العائم (الملغّر) ───── */
${M}{background:linear-gradient(135deg,var(--accent),var(--accent2)) !important;border-radius:16px !important;width:52px !important;height:52px !important;
 box-shadow:0 0 0 1px rgba(255,255,255,.14),0 8px 24px var(--glow) !important;animation:b11-pulse 3s ease-in-out infinite;transition:transform .15s;}
${M}:hover{transform:scale(1.08);}
`;
        document.head.appendChild(css);
    };

    // نقطة حالة التشغيل
    const origToggle = NS.updateToggleButton;
    NS.updateToggleButton = function () { origToggle(); NS.applyRunState(); };
    const origSafety = NS.renderSafety;
    NS.renderSafety = function () { if (origSafety) origSafety(); NS.applyRunState(); };

    // ربط زر الثيم (يتنقّل بين الأنماط الليلية الثلاثة)
    const origBind = NS.bindDashboardEvents;
    NS.bindDashboardEvents = function (panel, mini) {
        origBind(panel, mini);
        NS.applyTheme();
        NS.applyRunState();
        const tb = document.getElementById('b11-theme');
        if (tb) {
            tb.innerText = '🎨';
            tb.title = 'تبديل الثيم';
            tb.onclick = () => {
                const i = THEMES.findIndex(x => x[0] === NS.getTheme());
                const nx = THEMES[(i + 1) % THEMES.length];
                NS.state.theme = nx[0];
                NS.saveSettings();
                NS.applyTheme();
                NS.setFooter('🎨 الثيم: ' + nx[1]);
            };
        }
    };

    console.log('📦 theme محمّل - v' + NS.version);
})();


/* ═══════════════════ update ═══════════════════ */
(function () {
    'use strict';
    const NS = window.__BSKY;
    if (!NS) return;

    const UPDATE_URL = `https://raw.githubusercontent.com/${NS.GITHUB_REPO}/main/bsky-bot.user.js`;
    const LAST_CHECK_KEY = 'bsky_bot_last_update_check';
    const AUTO_CHECK_INTERVAL = 24 * 60 * 60 * 1000;

    NS.compareVersions = function (a, b) {
        const pa = String(a).split('.').map(Number);
        const pb = String(b).split('.').map(Number);
        const len = Math.max(pa.length, pb.length);
        for (let i = 0; i < len; i++) {
            const na = pa[i] || 0, nb = pb[i] || 0;
            if (na > nb) return 1;
            if (na < nb) return -1;
        }
        return 0;
    };

    async function sha256Hex(text) {
        try {
            const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
            return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
        } catch (e) { return ''; }
    }

    NS.fetchLatestVersion = function () {
        return new Promise(resolve => {
            const url = UPDATE_URL + '?t=' + Date.now();
            const handle = async text => {
                try {
                    const m = text.match(/@version\s+([\d.]+)/);
                    if (!m) { resolve({ ok: false, error: 'لا يوجد إصدار' }); return; }
                    const hash = await sha256Hex(text);
                    resolve({ ok: true, version: m[1], hash, text });
                } catch (e) { resolve({ ok: false, error: e.message }); }
            };
            if (typeof GM_xmlhttpRequest === 'function') {
                try {
                    GM_xmlhttpRequest({
                        method: 'GET', url,
                        headers: { 'Cache-Control': 'no-cache' },
                        timeout: 15000,
                        onload: res => {
                            if (res.status !== 200) { resolve({ ok: false, error: 'HTTP ' + res.status }); return; }
                            handle(res.responseText || '');
                        },
                        onerror: () => resolve({ ok: false, error: 'فشل الاتصال' }),
                        ontimeout: () => resolve({ ok: false, error: 'انتهت المهلة' })
                    });
                } catch (e) { resolve({ ok: false, error: e.message }); }
            } else {
                fetch(url, { cache: 'no-cache' })
                    .then(r => r.text())
                    .then(handle)
                    .catch(e => resolve({ ok: false, error: e.message }));
            }
        });
    };

    NS.checkForUpdate = async function (silent) {
        silent = silent === true;
        if (!silent) NS.setFooter('🔄 فحص...');
        const result = await NS.fetchLatestVersion();
        if (!result.ok) {
            if (!silent) { NS.setFooter('❌ فشل'); alert(`❌ فشل: ${result.error}`); }
            return false;
        }
        const latest = result.version, current = NS.version;
        const cmp = NS.compareVersions(latest, current);
        try { localStorage.setItem(LAST_CHECK_KEY, Date.now().toString()); } catch (e) {}

        if (cmp > 0) {
            NS.pushLog('update', `🆕 v${latest}`);
            NS.setFooter(`🆕 v${latest}`);
            NS.notify('🆕 تحديث', `v${latest}`);
            const msg = `🆕 تحديث متوفر!\n\n` +
                `الحالي: v${current}\n` +
                `الجديد: v${latest}\n\n` +
                `🔐 SHA-256 للملف الجديد:\n${result.hash || '—'}\n\n` +
                `⚠️ تحقق من هذه التجزئة على GitHub قبل التثبيت.\n` +
                `إن اختلفت → لا تُثبّت!\n\n` +
                `تحديث الآن؟`;
            const should = confirm(msg);
            if (should) NS.installUpdate(result.text);
            return true;
        }
        if (cmp === 0 && !silent) {
            NS.setFooter(`✅ v${current}`);
            alert(`✅ أحدث نسخة: v${current}`);
        }
        return false;
    };

    NS.installUpdate = function (text) {
        try {
            const blob = new Blob([text], { type: 'text/javascript' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'bsky-bot.user.js';
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 10000);
            alert('✅ تم تنزيل الملف.\nراجعه ثم ثبّته من مدير السكربتات.');
        } catch (e) {
            window.open(UPDATE_URL, '_blank');
        }
    };

    NS.autoCheckUpdate = function () {
        if (NS.state.autoUpdateCheck === false) return;
        const lastCheck = parseInt(localStorage.getItem(LAST_CHECK_KEY) || '0', 10);
        if (Date.now() - lastCheck >= AUTO_CHECK_INTERVAL) setTimeout(() => NS.checkForUpdate(true), 30000);
        setInterval(() => {
            if (NS.state.autoUpdateCheck === false) return;
            const last = parseInt(localStorage.getItem(LAST_CHECK_KEY) || '0', 10);
            if (Date.now() - last >= AUTO_CHECK_INTERVAL) NS.checkForUpdate(true);
        }, 6 * 60 * 60 * 1000);
    };

    NS.checkUpdateOnInstall = function () {
        const last = parseInt(localStorage.getItem(LAST_CHECK_KEY) || '0', 10);
        if (last === 0) setTimeout(() => NS.checkForUpdate(true), 60000);
    };

    console.log('📦 update محمّل - v' + NS.version);
})();


/* ═══════════════════ navigator — التنقّل الآلي ═══════════════════ */
(function () {
    'use strict';
    const NS = window.__BSKY;
    if (!NS) return;
    NS.pageArrivedAt = Date.now();

    NS.pageHasWork = function (path) {
        const s = NS.state;
        if (path === '/messages') return !!s.autoReplyMessages;
        if (path === '/notifications') {
            return !!(s.autoFollowBack || s.autoReplyNotifications || s.autoLikeCommenters || s.followEngagers);
        }
        return !!(s.autoLike || s.autoFollow || s.autoReply || s.autoRepost || s.autoUnfollow);
    };

    NS.waitForContent = async function (myGen, timeoutMs) {
        timeoutMs = timeoutMs || 15000;
        const start = Date.now();
        while (Date.now() - start < timeoutMs) {
            if (myGen !== NS.loopGeneration) return false;
            if (NS.state.paused) return false;
            const onM = location.pathname.includes('/messages');
            if (onM) {
                const first = document.querySelector('a[href^="/messages/"]');
                if (first) {
                    const h = first.getAttribute('href') || '';
                    if (h && h !== '/messages' && h !== '/messages/' && h !== '/messages/inbox') return true;
                }
            } else {
                const l = NS.collectAllLikeButtons().length;
                const f = NS.collectAllFollowButtons().length;
                const n = document.querySelectorAll('[data-testid^="feedItem-by-"]').length;
                if (l + f + n > 0) return true;
            }
            await NS.sleep(500);
        }
        return false;
    };

    NS.maybeAutoNavigate = async function (myGen) {
        if (!NS.state.navEnabled) return;
        if (NS.state.paused) return;
        if (!NS.isWithinSchedule()) return;
        const stayMin = (Number(NS.state.navStayMin) || 3) * 60000;
        const stayMax = Math.max(stayMin, (Number(NS.state.navStayMax) || 6) * 60000);
        const stay = NS.rand(stayMin, stayMax);
        if (Date.now() - NS.pageArrivedAt < stay) return;
        const pages = (Array.isArray(NS.state.navPages) && NS.state.navPages.length)
            ? NS.state.navPages : ['/', '/notifications', '/messages'];
        const cur = location.pathname === '/' ? '/'
            : location.pathname.startsWith('/notifications') ? '/notifications'
            : location.pathname.startsWith('/messages') ? '/messages' : null;
        const idx = cur ? pages.indexOf(cur) : -1;
        for (let i = 1; i <= pages.length; i++) {
            const next = pages[(idx + i + pages.length) % pages.length];
            if (next === cur) continue;
            if (!NS.pageHasWork(next)) continue;
            if (myGen !== NS.loopGeneration || NS.state.paused) return;
            NS.pushLog('nav', '🧭 → ' + next);
            NS.setFooter('🧭 → ' + next);
            NS.forceSaveSettings();
            await NS.sleep(1200);
            location.href = 'https://bsky.app' + next;
            return;
        }
    };

    console.log('📦 navigator محمّل');
})();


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
        'populatePostAccountSelect', 'addNewProfile', 'doReplyToNotifications',
        'doReplyToMessages', 'collectEngagers', 'startBot', 'stopBot',
        'updateToggleButton', 'getCurrentSession', 'getProfileSession',
        'setAppPassword', 'hasAppPassword', 'safeAssign', 'refreshSessionFor', 'apiTick', 'checkRecurringPosts', 'xrpc'
    ];
    const missing = requiredFunctions.filter(fn => typeof NS[fn] !== 'function');
    if (missing.length) { console.error('❌ دوال مفقودة:', missing.join(', ')); return; }
    console.log('✅ كل وحدات البوت جاهزة');

    // ✅ لا ينتظر <main> ولا #splash — يكفي وجود #root ومحتوى تفاعلي
    NS.waitForReactApp = async function (timeoutMs) {
        timeoutMs = timeoutMs || 20000;
        const start = Date.now();
        while (Date.now() - start < timeoutMs) {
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
            NS.createDashboard();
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
