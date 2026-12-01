/* ═══════════════════ core ═══════════════════ */
(function () {
    'use strict';
    const LS = window.__BSKY_LS;

    if (window.__BSKY && window.__BSKY.version === '1.0.28') return;

    const NS = window.__BSKY = window.__BSKY || {};

    NS.version = '1.0.28';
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

    // ✅ الأتمتة (النقر على الصفحة) تعمل على bsky.app فقط؛ على المواقع الأخرى تظهر اللوحة فقط
    NS.IS_BSKY = location.hostname === 'bsky.app';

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
                    responseType: 'text', timeout: Number(opts.timeout) || 30000,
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
        errorLog = JSON.parse(LS.getItem(NS.ERROR_LOG_KEY) || '[]');
        if (!Array.isArray(errorLog)) errorLog = [];
    } catch (e) { errorLog = []; }
    NS.errorLog = errorLog;

    NS.saveErrorLog = function () {
        try {
            NS.errorLog = NS.errorLog.slice(-50);
            LS.setItem(NS.ERROR_LOG_KEY, JSON.stringify(NS.errorLog));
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

        // ── v1.0.26: النشر المتقاطع ──
        crossPostEnabled: false,
        crossPostTelegram: false,
        crossPostMastodon: false,
        crossPostTumblr: false,
        crossPostFacebook: false,
        mastodonInstance: 'https://mastodon.social',
        tumblrBlogName: '',
        facebookPageId: '',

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
    try { savedRaw = LS.getItem(NS.STORAGE_KEY); } catch (e) {}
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
    try { savedStats = JSON.parse(LS.getItem(NS.STATS_KEY) || 'null'); } catch (e) { savedStats = null; }
    NS.stats = savedStats || {
        likes: 0, follows: 0, unfollows: 0, replies: 0, followBacks: 0,
        commentLikes: 0, notifReplies: 0, messageReplies: 0, posts: 0,
        reposts: 0, engagerFollows: 0, history: []
    };
    if (!Array.isArray(NS.stats.history)) NS.stats.history = [];

    try { NS.profiles = JSON.parse(LS.getItem(NS.PROFILES_KEY) || '[]'); } catch (e) { NS.profiles = []; }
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
        try { LS.setItem(NS.STORAGE_KEY, JSON.stringify(NS.state)); } catch (e) {}
    };

    NS.saveStats = function () {
        NS.stats.history = NS.stats.history.slice(-90);
        try { LS.setItem(NS.STATS_KEY, JSON.stringify(NS.stats)); } catch (e) {}
    };

    NS.saveProfiles = function () {
        try { LS.setItem(NS.PROFILES_KEY, JSON.stringify(NS.profiles)); } catch (e) {}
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

