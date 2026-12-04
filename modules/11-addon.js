/* ═══════════════════ addon — API على أي موقع + Gemini (يُلصق قبل كتلة "بدء التشغيل") ═══════════════════ */
(function () {
    'use strict';
    const LS = window.__BSKY_LS;
    const NS = window.__BSKY;
    if (!NS) { console.error('❌ addon'); return; }

    NS.tabId = Math.random().toString(36).slice(2, 10);
    NS.IS_PANEL_SITE = /(^|\.)(bsky\.app|facebook\.com|tumblr\.com|mastodon\.social)$/.test(location.hostname);

    /* ───────── الإعدادات الافتراضية لـ Gemini ───────── */
    const GEM_DEFAULTS = {
        gemEnabled: false, gemEveryMin: 180, gemLast: 0, gemFails: 0, gemIdx: 0,
        gemTextModel: 'gemini-2.5-flash',
        gemImageModel: 'gemini-2.5-flash-image',
        gemTopics: 'حقيقة علمية مثيرة للاهتمام\nنصيحة قصيرة لزيادة الإنتاجية\nفكرة تحفيزية لبداية يوم جديد',
        gemTextPrompt: 'أنت كاتب محتوى لحساب على Bluesky. اكتب منشوراً واحداً فقط بالعربية المبسطة، أقل من 250 حرفاً، جذاباً وطبيعياً، بدون عنوان وبدون شرح وبدون علامات اقتباس. يمكنك استخدام إيموجي واحد أو اثنين. لا تضف هاشتاجات.',
        gemImageEnabled: true, gemRequireImage: false,
        gemImagePrompt: 'Create a beautiful, high-quality image that visually illustrates this social media post. Do not include any text, letters, logos or watermarks in the image.\nTopic: {topic}\nPost: {post}',
        gemAccountIdx: -1, gemHistory: [],
        /* مزوّد الصور الأساسي (غير Gemini) — وGemini يبقى احتياطياً إذا فشل/انتهى الحد */
        imgProvider: 'huggingface', imgProviderModel: 'black-forest-labs/FLUX.1-schnell', imgFallbackGemini: true,
        /* نمط الصورة: ai = صورة بالذكاء الاصطناعي | card = بطاقة نص بإطار مزدوج واسم الحساب أعلاها */
        gemImageMode: 'ai', gemCardTitle: '',
        gemCardStyle: 'rotate', gemCardIdx: 0, gemCardTashkeel: true,
        gemCrossTG: false, gemCrossMast: false, gemCrossNoCaption: false
    };
    const IMG_PROVIDERS = {
        none:        { label: 'بدون (Gemini فقط)', model: '', needKey: false },
        huggingface: { label: 'Hugging Face (FLUX)', model: 'black-forest-labs/FLUX.1-schnell', needKey: true },
        openai:      { label: 'OpenAI (gpt-image-1)', model: 'gpt-image-1', needKey: true },
        pollinations:{ label: 'Pollinations (مجاني)', model: 'flux', needKey: false }
    };
    Object.keys(GEM_DEFAULTS).forEach(k => {
        NS.defaultState[k] = JSON.parse(JSON.stringify(GEM_DEFAULTS[k]));
        if (!(k in NS.state)) NS.state[k] = JSON.parse(JSON.stringify(GEM_DEFAULTS[k]));
    });
    if (!Array.isArray(NS.state.gemHistory)) NS.state.gemHistory = [];

    /* ───────── منفّذ واحد فقط (Leader) بين كل التبويبات ─────────
       بدونه كل تبويب مفتوح كان سينفّذ نفس المهام فتتكرر الإعجابات والمنشورات */
    const LOCK_KEY = 'bsky_api_leader_v1', LOCK_STALE = 150000;
    const gmGet = k => (typeof GM_getValue === 'function') ? GM_getValue(k, null) : LS.getItem(k);
    const gmSet = (k, v) => { if (typeof GM_setValue === 'function') GM_setValue(k, v); else LS.setItem(k, v); };
    NS.getLeaderInfo = function () { try { return JSON.parse(gmGet(LOCK_KEY) || 'null'); } catch (e) { return null; } };
    NS.isLeader = function () {
        try {
            const now = Date.now(), cur = NS.getLeaderInfo();
            if (!cur || cur.id === NS.tabId || now - cur.ts > LOCK_STALE) {
                gmSet(LOCK_KEY, JSON.stringify({ id: NS.tabId, ts: now }));
                return true;
            }
            return false;
        } catch (e) { return true; }
    };

    /* ───────── مزامنة الإعدادات بين التبويبات (دمج لكل مفتاح) ───────── */
    const SKEY = NS.STORAGE_KEY;
    const LOCAL = new Set(['collapsed', 'panelSize', 'theme', '_savedAt', '_savedBy']);
    const BLOCK = new Set(['__proto__', 'constructor', 'prototype']);
    const snap = Object.create(null);
    const take = () => { for (const k of Object.keys(NS.state)) if (!LOCAL.has(k)) snap[k] = JSON.stringify(NS.state[k]); };
    take();
    let lastMerge = 0;
    NS.mergeFromStorage = function (force) {
        const now = Date.now();
        if (!force && now - lastMerge < 1500) return;
        lastMerge = now;
        let saved;
        try { saved = JSON.parse(LS.getItem(SKEY) || 'null'); } catch (e) { return; }
        if (!saved || typeof saved !== 'object' || saved._savedBy === NS.tabId) return;
        let pausedChanged = false, logChanged = false;
        for (const k of Object.keys(saved)) {
            if (BLOCK.has(k) || LOCAL.has(k)) continue;
            const sv = JSON.stringify(saved[k]), mine = JSON.stringify(NS.state[k]);
            if (sv === mine) { snap[k] = sv; continue; }
            if (mine === snap[k]) { // لم أعدّله أنا ← أتبنّى تعديل التبويب الآخر
                NS.state[k] = saved[k]; snap[k] = sv;
                if (k === 'paused') pausedChanged = true;
                if (k === 'activityLog') logChanged = true;
            }
        }
        if (pausedChanged && NS.updateToggleButton) NS.updateToggleButton();
        if (logChanged && NS.renderLog) NS.renderLog();
    };
    const origSave = NS.forceSaveSettings;
    NS.forceSaveSettings = function () {
        NS.mergeFromStorage(true);
        if (Array.isArray(NS.state.gemHistory)) NS.state.gemHistory = NS.state.gemHistory.slice(-20);
        NS.state._savedAt = Date.now(); NS.state._savedBy = NS.tabId;
        origSave();
        take();
    };
    const origDC = NS.dailyCheck;
    NS.dailyCheck = function (k) { NS.mergeFromStorage(false); return origDC(k); };
    const origDI = NS.dailyIncrement;
    NS.dailyIncrement = function (k, i) { NS.mergeFromStorage(true); return origDI(k, i); };
    const origBump = NS.bumpStat;
    NS.bumpStat = function (k, i) {
        try {
            const sv = JSON.parse(LS.getItem(NS.STATS_KEY) || 'null');
            if (sv && typeof sv === 'object') { NS.safeAssign(NS.stats, sv); if (!Array.isArray(NS.stats.history)) NS.stats.history = []; }
        } catch (e) {}
        origBump(k, i);
    };

    /* ───────── المنشورات المجدولة / التقويم / الدوري: المنفّذ فقط ───────── */
    NS.checkScheduledPosts = function () {
        const now = Date.now();
        NS.state.scheduledPosts.slice().forEach(p => {
            if (p.posted || p.time > now || NS._publishingIds.has(p.id)) return;
            if ((p.retryAt || 0) > now) return;
            const ownsBlob = !!(p.hasMedia && NS.mediaBlobs.has(p.id));
            if (p.hasMedia && !ownsBlob) return;      // المرفق موجود فقط في التبويب الذي رفعه
            if (!ownsBlob && !NS.isLeader()) return;  // منشور نصي: المنفّذ فقط
            NS._publishingIds.add(p.id);
            NS.publishScheduledPost(p).then(ok => {
                NS._publishingIds.delete(p.id);
                const cur = NS.state.scheduledPosts.find(x => x.id === p.id);
                if (cur) { if (ok) cur.posted = true; else cur.retryAt = Date.now() + 10 * 60000; }
                NS.forceSaveSettings();
                NS.renderScheduledPosts();
            }).catch(() => { NS._publishingIds.delete(p.id); });
        });
    };
    ['checkContentCalendar', 'checkRecurringPosts'].forEach(n => {
        const f = NS[n];
        NS[n] = function () { if (!NS.isLeader()) return; return f.apply(this, arguments); };
    });

    /* ───────── apiTick: منفّذ واحد + منع التداخل + Gemini ───────── */
    const origApiTick = NS.apiTick;
    NS.apiTick = async function (myGen) {
        if (NS._apiTickBusy || !NS.isLeader()) return 0;
        NS._apiTickBusy = true;
        try {
            let n = await origApiTick(myGen);
            if (myGen !== NS.loopGeneration || NS.state.paused) return n;
            n += await NS.gemTick(myGen);
            return n;
        } finally { NS._apiTickBusy = false; }
    };

    /* ───────── حلقة API تعمل على أي موقع (مؤقّتها داخل Worker فلا تتباطأ في الخلفية) ───────── */
    let tickW = null;
    const waiters = new Set();
    try {
        const u = URL.createObjectURL(new Blob(['setInterval(()=>postMessage(1),1000)'], { type: 'text/javascript' }));
        tickW = new Worker(u);
        tickW.onmessage = () => waiters.forEach(f => f());
        tickW.onerror = () => { tickW = null; };
    } catch (e) { tickW = null; }
    NS.bgSleep = ms => new Promise(res => {
        let done = false;
        const fin = () => { if (done) return; done = true; waiters.delete(f); res(); };
        const end = Date.now() + ms;
        const f = () => { if (Date.now() >= end) fin(); };
        if (tickW) waiters.add(f);
        setTimeout(fin, tickW ? ms + 8000 : ms);
    });

    const canApi = () => (NS.hasAppPassword() && !!NS.state.myHandle) ||
        (NS.profiles || []).some(p => p && (p.appPassword || (p.settings && p.settings.blueskyAppPassword)));

    NS._apiLoopOn = false;
    NS.startApiLoop = async function () {
        if (NS._apiLoopOn) return;
        NS._apiLoopOn = true;
        await NS.bgSleep(NS.rand(1500, 4000));
        for (;;) {
            try {
                NS.mergeFromStorage(true);
                const s = NS.state;
                if (!s.paused && canApi() && NS.isWithinSchedule() && Date.now() >= (Number(s.safetyPauseUntil) || 0)) {
                    const myGen = NS.loopGeneration;
                    NS.checkScheduledPosts(); NS.checkContentCalendar(); NS.checkRecurringPosts();
                    await NS.apiTick(myGen);
                }
            } catch (e) { NS.captureError(e, 'apiLoop'); }
            await NS.bgSleep(NS.rand(4000, 7000));
        }
    };

    const origStart = NS.startBot;
    NS.startBot = function () {
        origStart();
        if (!NS.IS_BSKY) NS.setFooter('⚡ مهام API و Gemini تعمل من هذه الصفحة');
    };

    /* ═══════════════════ Gemini ═══════════════════ */
    const glen = t => (typeof Intl !== 'undefined' && Intl.Segmenter) ? [...new Intl.Segmenter().segment(t)].length : [...t].length;

    function clip(text, max) {
        if (glen(text) <= max) return text;
        const segs = (typeof Intl !== 'undefined' && Intl.Segmenter)
            ? [...new Intl.Segmenter().segment(text)].map(x => x.segment) : [...text];
        const cut = segs.slice(0, max - 1).join('');
        const i = Math.max(cut.lastIndexOf('.'), cut.lastIndexOf('!'), cut.lastIndexOf('؟'), cut.lastIndexOf('?'), cut.lastIndexOf('\n'));
        if (i > cut.length * 0.5) return cut.slice(0, i + 1).trim();
        return cut.replace(/\s+\S*$/, '').trim() + '…';
    }
    function cleanPost(t) {
        t = String(t || '').replace(/```[a-z]*\n?|```/gi, '').replace(/\*\*/g, '').trim();
        t = t.replace(/^["“«'`]+|["”»'`]+$/g, '').trim();
        t = t.replace(/^(المنشور|النص|Post)\s*[:：]\s*/i, '').trim();
        return t;
    }
    function partsText(j) {
        const c = j && j.candidates && j.candidates[0];
        if (!c || !c.content) {
            const br = j && j.promptFeedback && j.promptFeedback.blockReason;
            throw new Error(br ? 'تم حجب الطلب: ' + br : 'لا توجد استجابة من Gemini' + (c && c.finishReason ? ' (' + c.finishReason + ')' : ''));
        }
        return (c.content.parts || []).filter(p => p.text && !p.thought).map(p => p.text).join('').trim();
    }
    // مهلة سخيّة: توليد الصور (وموديلات "التفكير") قد يستغرق دقيقتين أو أكثر
    async function gemCall(model, key, method, body, timeoutMs) {
        if (!/^[\w.\-]+$/.test(String(model || ''))) throw new Error('اسم الموديل غير صالح');
        const isImg = /image|imagen/i.test(model) || method === 'predict';
        const timeout = timeoutMs || (isImg ? 240000 : 120000);
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:${method}`;
        const send = () => NS.http(url, {
            method: 'POST', timeout,
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
            body: JSON.stringify(body)
        });
        let r;
        try { r = await send(); }
        catch (e) {
            // انقطاع شبكة عابر: محاولة ثانية للنص فقط (الصور مكلفة فلا نكرّرها)
            if (isImg || !/شبكة|مهلة/.test(e.message)) throw (/مهلة/.test(e.message) ? new Error(`انتهت مهلة Gemini (${Math.round(timeout / 1000)}ث) للموديل ${model} — جرّب موديلاً أسرع أو أعد المحاولة`) : e);
            await NS.sleep(2500);
            try { r = await send(); }
            catch (e2) { throw new Error(/مهلة/.test(e2.message) ? `انتهت مهلة Gemini (${Math.round(timeout / 1000)}ث) للموديل ${model} — جرّب موديلاً أسرع` : e2.message); }
        }
        const t = await r.text();
        if (!r.ok) { const e = new Error(`Gemini ${r.status}: ${t.slice(0, 180)}`); e.status = r.status; throw e; }
        try { return JSON.parse(t); } catch (e) { throw new Error('استجابة Gemini غير صالحة'); }
    }

    // بلو سكاي يرفض الصور > ~1MB، وصور Gemini PNG أكبر عادةً ← نحوّلها JPEG ونصغّرها
    async function shrink(blob, maxBytes) {
        maxBytes = maxBytes || 900000;
        if (blob.size <= maxBytes && /^image\/(jpeg|png|webp)$/.test(blob.type)) return blob;
        const bmp = await createImageBitmap(blob);
        let scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
        for (let pass = 0; pass < 5; pass++) {
            const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
            const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
            const ctx = cv.getContext('2d');
            ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(bmp, 0, 0, w, h);
            for (const q of [0.9, 0.8, 0.7, 0.6, 0.5]) {
                const out = await new Promise(r => cv.toBlob(r, 'image/jpeg', q));
                if (out && out.size <= maxBytes) { try { bmp.close(); } catch (e) {} return out; }
            }
            scale *= 0.8;
        }
        throw new Error('تعذّر تصغير الصورة إلى أقل من 1MB');
    }

    // تصدير أدوات Gemini لوحدات أخرى (المخطّط)
    NS.gemCall = gemCall; NS.gemPartsText = partsText; NS.gemShrink = shrink;
    NS.gemClip = clip; NS.gemClean = cleanPost; NS.glen = glen;

    NS.gemMakeText = async function (topic) {
        const s = NS.state;
        const key = await NS.getSecret('gemTextKey');
        if (!key) throw new Error('مفتاح Gemini للنص غير محفوظ');
        const hist = (s.gemHistory || []).slice(-8);
        let user = 'الموضوع: ' + topic;
        if (hist.length) user += '\n\nمنشورات سابقة (لا تكرر أفكارها أو صياغتها):\n' + hist.map((h, i) => `${i + 1}. ${h}`).join('\n');
        user += '\n\nاكتب المنشور الآن.';
        const j = await gemCall(s.gemTextModel, key, 'generateContent', {
            systemInstruction: { parts: [{ text: String(s.gemTextPrompt || '') }] },
            contents: [{ role: 'user', parts: [{ text: user }] }],
            generationConfig: { temperature: 1, maxOutputTokens: 2048 }
        });
        const text = cleanPost(partsText(j));
        if (!text) throw new Error('رد فارغ من Gemini');
        return clip(text, 280);
    };

    NS.gemMakeImageGemini = async function (topic, post) {
        const s = NS.state;
        const key = (await NS.getSecret('gemImageKey')) || (await NS.getSecret('gemTextKey'));
        if (!key) throw new Error('مفتاح Gemini للصورة غير محفوظ');
        const prompt = String(s.gemImagePrompt || '').replace(/\{topic\}/g, topic).replace(/\{post\}/g, post);
        const model = String(s.gemImageModel || '').trim();
        let b64, mime;
        if (/^imagen/i.test(model)) {
            const j = await gemCall(model, key, 'predict', { instances: [{ prompt }], parameters: { sampleCount: 1, aspectRatio: '1:1' } });
            const p = j.predictions && j.predictions[0];
            if (!p || !p.bytesBase64Encoded) throw new Error('لم تُرجَع صورة');
            b64 = p.bytesBase64Encoded; mime = p.mimeType || 'image/png';
        } else {
            const j = await gemCall(model, key, 'generateContent', {
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: { responseModalities: ['TEXT', 'IMAGE'] }
            });
            const parts = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
            const ip = parts.find(p => p.inlineData || p.inline_data);
            if (!ip) throw new Error('لم تُرجَع صورة' + (j.promptFeedback && j.promptFeedback.blockReason ? ' (' + j.promptFeedback.blockReason + ')' : ''));
            const d = ip.inlineData || ip.inline_data;
            b64 = d.data; mime = d.mimeType || d.mime_type || 'image/png';
        }
        const bin = atob(b64), u8 = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        return shrink(new Blob([u8], { type: mime }));
    };

    /* ═══════════════════ مزوّدو الصور (غير Gemini) + احتياطي Gemini ═══════════════════ */
    // طلب يرجع Blob (NS.http يرجع نصاً فقط)
    function httpBlob(url, opts) {
        opts = opts || {};
        if (typeof GM_xmlhttpRequest !== 'function') {
            return fetch(url, { method: opts.method || 'GET', headers: opts.headers, body: opts.body }).then(async r => ({ ok: r.ok, status: r.status, blob: await r.blob() }));
        }
        return new Promise((resolve, reject) => {
            try {
                GM_xmlhttpRequest({
                    method: opts.method || 'GET', url, headers: opts.headers || {}, data: opts.body,
                    responseType: 'blob', timeout: Number(opts.timeout) || 240000,
                    onload: r => resolve({ ok: r.status >= 200 && r.status < 300, status: r.status, blob: r.response }),
                    onerror: () => reject(new Error('خطأ في الشبكة')),
                    ontimeout: () => reject(new Error('انتهت مهلة الطلب'))
                });
            } catch (e) { reject(e); }
        });
    }
    function b64ToBlob(b64, mime) {
        const bin = atob(b64), u8 = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        return new Blob([u8], { type: mime || 'image/png' });
    }
    async function blobErr(name, r) {
        let t = ''; try { t = r.blob ? await r.blob.text() : ''; } catch (e) {}
        const e = new Error(`${name} ${r.status}: ${t.slice(0, 160)}`); e.status = r.status; return e;
    }

    async function imgFromProvider(provider, model, key, prompt) {
        if (provider === 'huggingface') {
            if (!/^[\w.\-]+\/[\w.\-]+$/.test(model)) throw new Error('اسم موديل Hugging Face غير صالح (مثال: black-forest-labs/FLUX.1-schnell)');
            const r = await httpBlob(`https://router.huggingface.co/hf-inference/models/${model}`, {
                method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key, 'Accept': 'image/png' },
                body: JSON.stringify({ inputs: prompt })
            });
            if (!r.ok) throw await blobErr('HuggingFace', r);
            if (!r.blob || !/^image\//.test(r.blob.type)) throw new Error('HuggingFace: الرد ليس صورة');
            return r.blob;
        }
        if (provider === 'openai') {
            if (!/^[\w.\-]+$/.test(model)) throw new Error('اسم موديل OpenAI غير صالح');
            const body = { model, prompt, n: 1, size: '1024x1024' };
            if (/^dall-e/i.test(model)) body.response_format = 'b64_json';
            const r = await NS.http('https://api.openai.com/v1/images/generations', {
                method: 'POST', timeout: 240000,
                headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key }, body: JSON.stringify(body)
            });
            const t = await r.text();
            if (!r.ok) { const e = new Error(`OpenAI ${r.status}: ${t.slice(0, 160)}`); e.status = r.status; throw e; }
            let j; try { j = JSON.parse(t); } catch (e) { throw new Error('استجابة OpenAI غير صالحة'); }
            const d = j.data && j.data[0];
            if (d && d.b64_json) return b64ToBlob(d.b64_json, 'image/png');
            if (d && d.url) { const x = await httpBlob(d.url); if (x.ok) return x.blob; }
            throw new Error('OpenAI: لم تُرجَع صورة');
        }
        if (provider === 'pollinations') {
            const q = new URLSearchParams({ width: '1024', height: '1024', nologo: 'true', model: model || 'flux', seed: String(Math.floor(Math.random() * 1e9)) });
            const headers = key ? { 'Authorization': 'Bearer ' + key } : {};
            const r = await httpBlob(`https://image.pollinations.ai/prompt/${encodeURIComponent(prompt.slice(0, 900))}?${q}`, { headers });
            if (!r.ok) throw await blobErr('Pollinations', r);
            if (!r.blob || !/^image\//.test(r.blob.type)) throw new Error('Pollinations: الرد ليس صورة');
            return r.blob;
        }
        throw new Error('مزوّد صور غير معروف: ' + provider);
    }

    /* ═══════════════════ بطاقة نص بإطار مزدوج (نفس ستايل الصورة المرجعية) ═══════════════════ */
    const CARD_STYLES = {
        classic: { label: 'كلاسيك (كريمي)', bg: '#f6f0e1', panel: '#fbfbfd', frame: '#3d3a35', line: '#b9a77a', title: '#111111', text: '#16161a' },
        dark:    { label: 'داكن',          bg: '#07070a', panel: '#15151b', frame: '#8d8d99', line: '#c9a95c', title: '#f2f2f2', text: '#f4f4f6' },
        green:   { label: 'أخضر',          bg: '#0c2b21', panel: '#11523f', frame: '#d9c27a', line: '#8fb9a5', title: '#f3ecd0', text: '#f7f3e3' },
        gold:    { label: 'ذهبي',          bg: '#2b1f08', panel: ['#f7e7a8', '#dcb55c'], frame: '#6b4e0f', line: '#8a6a1c', title: '#f5e3a0', text: '#2b1d03' },
        paper:   { label: 'ورقة قديمة',    bg: '#c9b183', panel: ['#f1e4c3', '#e4d1a2'], frame: '#5b4326', line: '#8c6c43', title: '#3b2a14', text: '#3b2a14' }
    };
    NS.gemCardStyles = CARD_STYLES;
    NS.gemPickCardStyle = function () {
        const s = NS.state, ids = Object.keys(CARD_STYLES), v = s.gemCardStyle;
        if (CARD_STYLES[v]) return v;
        if (v === 'random') return ids[Math.floor(Math.random() * ids.length)];
        const i = (Number(s.gemCardIdx) || 0) % ids.length;   // rotate
        s.gemCardIdx = i + 1;
        return ids[i];
    };

    NS.gemMakeFrameCard = async function (text, title, styleId) {
        const W = 1080, H = 1350, st = CARD_STYLES[styleId] || CARD_STYLES.classic;
        const FONT = "'Cairo','Tajawal','Noto Naskh Arabic','Noto Sans Arabic','Segoe UI',Tahoma,Arial,sans-serif";
        const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
        const g = cv.getContext('2d');
        g.fillStyle = st.bg; g.fillRect(0, 0, W, H);
        const frame = (x, y, w, h, r) => {
            g.beginPath();
            g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.arc(x + w, y, r, Math.PI, Math.PI / 2, true);
            g.lineTo(x + w, y + h - r); g.arc(x + w, y + h, r, -Math.PI / 2, Math.PI, true);
            g.lineTo(x + r, y + h); g.arc(x, y + h, r, 0, -Math.PI / 2, true);
            g.lineTo(x, y + r); g.arc(x, y, r, Math.PI / 2, 0, true);
            g.closePath();
        };
        frame(44, 44, W - 88, H - 88, 34);
        if (Array.isArray(st.panel)) {
            const lg = g.createLinearGradient(0, 0, W, H); lg.addColorStop(0, st.panel[0]); lg.addColorStop(1, st.panel[1]); g.fillStyle = lg;
        } else g.fillStyle = st.panel;
        g.fill(); g.strokeStyle = st.frame; g.lineWidth = 7; g.stroke();
        frame(70, 70, W - 140, H - 140, 20);
        g.strokeStyle = st.line; g.lineWidth = 2.5; g.stroke();

        g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle';
        title = String(title || '').trim();
        if (title) {
            let ts = 60; g.font = `800 ${ts}px ${FONT}`;
            while (g.measureText(title).width > W - 300 && ts > 28) { ts -= 2; g.font = `800 ${ts}px ${FONT}`; }
            const tw = g.measureText(title).width;
            g.fillStyle = st.bg; g.fillRect(W / 2 - tw / 2 - 26, 44 - ts * 0.75, tw + 52, ts * 1.5);
            g.fillStyle = st.title; g.fillText(title, W / 2, 48);
        }
        const maxW = W - 320, maxH = H - 420;
        const wrap = (t, fs) => {
            g.font = `700 ${fs}px ${FONT}`;
            const lines = [];
            String(t).split(/\n/).forEach(par => {
                let cur = '';
                par.split(/\s+/).filter(Boolean).forEach(w => {
                    const test = cur ? cur + ' ' + w : w;
                    if (g.measureText(test).width > maxW && cur) { lines.push(cur); cur = w; } else cur = test;
                });
                lines.push(cur);
            });
            return lines;
        };
        // تشكيل كامل يزيد ارتفاع السطر قليلاً
        const lhk = /[ً-ْ]/.test(text) ? 2.05 : 1.8;
        let fs = 62, lines = wrap(text, fs);
        while (lines.length * fs * lhk > maxH && fs > 28) { fs -= 3; lines = wrap(text, fs); }
        const lh = fs * lhk, y0 = H / 2 - (lines.length * lh) / 2 + lh / 2;
        g.font = `700 ${fs}px ${FONT}`; g.fillStyle = st.text;
        lines.forEach((ln, i) => g.fillText(ln, W / 2, y0 + i * lh));
        return new Promise(r => cv.toBlob(r, 'image/png'));
    };

    /* ───────── تشكيل تلقائي بـ Gemini (مع تحقق أن الكلمات لم تتغيّر) ───────── */
    const DIAC = /[ً-ْٰـ]/g;
    NS.gemTashkeel = async function (text) {
        const key = await NS.getSecret('gemTextKey');
        if (!key) throw new Error('مفتاح Gemini للنص غير محفوظ');
        const j = await gemCall(NS.state.gemTextModel, key, 'generateContent', {
            systemInstruction: { parts: [{ text: 'أنت مدقق لغوي عربي. أضف التشكيل الكامل (الفتحة والضمة والكسرة والسكون والشدة والتنوين) إلى النص العربي المعطى مع الحفاظ على الكلمات والترتيب وعلامات الترقيم والأرقام والإيموجي كما هي تماماً. لا تغيّر ولا تضف ولا تحذف أي حرف. أعد النص المشكّل فقط بدون أي شرح أو علامات اقتباس.' }] },
            contents: [{ role: 'user', parts: [{ text }] }],
            generationConfig: { temperature: 0.1, maxOutputTokens: 2048 }
        });
        const out = cleanPost(partsText(j));
        const norm = t => t.replace(DIAC, '').replace(/\s+/g, '');
        if (!out || norm(out) !== norm(text)) throw new Error('التشكيل غيّر النص — استُخدم الأصل');
        return out;
    };

    // الأساسي أولاً (غير Gemini) ← عند أي فشل (حد/حصة/شبكة/مفتاح) ينتقل تلقائياً إلى Gemini
    NS.gemMakeImage = async function (topic, post) {
        const s = NS.state;
        if (s.gemImageMode === 'card') {
            let title = String(s.gemCardTitle || '').trim();
            if (!title && s.myHandle) title = '@' + s.myHandle;
            let cardText = post;
            if (s.gemCardTashkeel !== false && /[\u0600-\u06FF]/.test(post)) {
                try { cardText = await NS.gemTashkeel(post); }
                catch (e) { NS.pushLog('gemini-fail', '⚠️ تعذّر التشكيل: ' + e.message); }
            }
            const styleId = NS.gemPickCardStyle();
            const raw = await NS.gemMakeFrameCard(cardText, title, styleId);
            NS._lastImgSource = 'بطاقة نص';
            NS.pushLog('gemini', `🪧 بطاقة نمط «${CARD_STYLES[styleId].label}»`);
            return shrink(raw);
        }
        const provider = String(s.imgProvider || 'none');
        const prompt = String(s.gemImagePrompt || '').replace(/\{topic\}/g, topic).replace(/\{post\}/g, post);
        let primaryErr = null;
        if (provider !== 'none' && IMG_PROVIDERS[provider]) {
            try {
                const meta = IMG_PROVIDERS[provider];
                const key = await NS.getSecret('imgProviderKey');
                if (meta.needKey && !key) throw new Error('مفتاح ' + meta.label + ' غير محفوظ');
                const model = String(s.imgProviderModel || '').trim() || meta.model;
                const raw = await imgFromProvider(provider, model, key || '', prompt);
                const blob = await shrink(raw);
                NS._lastImgSource = meta.label;
                NS.pushLog('gemini', `🖼️ صورة من ${meta.label}`);
                return blob;
            } catch (e) {
                primaryErr = e;
                if (s.imgFallbackGemini === false) throw e;
                NS.pushLog('gemini-fail', `⚠️ فشل ${IMG_PROVIDERS[provider].label}: ${e.message} — التحويل إلى Gemini`);
            }
        }
        try {
            const blob = await NS.gemMakeImageGemini(topic, post);
            NS._lastImgSource = 'Gemini';
            if (primaryErr) NS.pushLog('gemini', '🖼️ صورة من Gemini (احتياطي)');
            return blob;
        } catch (e2) {
            if (primaryErr) throw new Error(`فشل المزوّد الأساسي (${primaryErr.message}) وفشل Gemini (${e2.message})`);
            throw e2;
        }
    };

    NS._gemBusy = false;
    // opts.preview: يولّد فقط بدون نشر
    NS.gemRun = async function (opts) {
        opts = opts || {};
        if (NS._gemBusy) throw new Error('عملية توليد جارية الآن');
        NS._gemBusy = true;
        const s = NS.state;
        let id = null;
        try {
            if (!Array.isArray(s.gemHistory)) s.gemHistory = [];
            const topics = String(s.gemTopics || '').split('\n').map(x => x.trim()).filter(Boolean);
            const topic = topics.length ? topics[(Number(s.gemIdx) || 0) % topics.length] : 'موضوع عام';
            NS.pushLog('gemini', `✨ توليد منشور — «${topic}»`);
            const text = await NS.gemMakeText(topic);
            let blob = null;
            if (s.gemImageEnabled) {
                try { blob = await NS.gemMakeImage(topic, text); }
                catch (e) {
                    if (s.gemRequireImage) throw e;
                    NS.pushLog('gemini-fail', '⚠️ فشل توليد الصورة — سيُنشر النص فقط: ' + e.message);
                }
            }
            if (opts.preview) return { text, blob, topic };
            if (s.dryRun) {
                NS.pushLog('dry', `منشور Gemini: "${text.slice(0, 50)}"${blob ? ' 🖼️' : ''}`);
                s.gemIdx = (Number(s.gemIdx) || 0) + 1;
                return { text, blob, topic, dry: true };
            }
            id = 'gem_' + Date.now();
            if (blob) NS.mediaBlobs.set(id, blob);
            const ok = await NS.publishScheduledPost({
                id, text, hasMedia: !!blob, mediaType: 'image',
                mediaAlt: (NS._lastImgSource === 'بطاقة نص' ? text : 'صورة مولّدة بالذكاء الاصطناعي: ' + topic).slice(0, 300),
                accountIdx: Number.isInteger(s.gemAccountIdx) ? s.gemAccountIdx : -1,
                crossTargets: blob ? [s.gemCrossTG && 'Telegram', s.gemCrossMast && 'Mastodon'].filter(Boolean) : [],
                crossNoCaption: !!(s.gemCrossNoCaption && s.gemImageMode === 'card')
            });
            if (!ok) throw new Error('فشل النشر (راجع السجل)');
            s.gemIdx = (Number(s.gemIdx) || 0) + 1;
            s.gemHistory.push(text.slice(0, 140));
            NS.pushLog('gemini', `✅ نُشر: "${text.slice(0, 40)}"${blob ? ' 🖼️' : ''}`);
            return { text, blob, topic, posted: true };
        } finally {
            if (id) NS.mediaBlobs.delete(id);
            NS._gemBusy = false;
        }
    };

    NS.gemTick = async function (myGen) {
        const s = NS.state;
        if (!s.gemEnabled || NS._gemBusy) return 0;
        const every = Math.max(15, Number(s.gemEveryMin) || 180) * 60000;
        if (Date.now() - (Number(s.gemLast) || 0) < every) return 0;
        if (!NS.dailyCheck('posts')) {
            s.gemLast = Date.now() - every + 30 * 60000;
            NS.forceSaveSettings();
            NS.pushLog('limit', '⛔ حد المنشورات اليومي — تأجيل Gemini 30 د');
            return 0;
        }
        if (!NS.hasSecret('gemTextKey')) {
            s.gemLast = Date.now(); NS.forceSaveSettings();
            NS.pushLog('gemini-fail', '❌ مفتاح Gemini للنص غير محفوظ');
            return 0;
        }
        s.gemLast = Date.now(); NS.forceSaveSettings(); // حجز الموعد قبل التوليد
        try {
            const r = await NS.gemRun({});
            s.gemFails = 0;
            NS.forceSaveSettings(); NS.renderGemStatus();
            return r && r.posted ? 1 : 0;
        } catch (e) {
            s.gemFails = (s.gemFails || 0) + 1;
            const waitMin = e.status === 429 ? 60 : 15; // 429 = تجاوز الحصة
            s.gemLast = Date.now() - every + Math.min(every, waitMin * 60000);
            NS.pushLog('gemini-fail', '❌ ' + e.message);
            NS.captureError(e, 'gemini');
            if (s.gemFails >= 5) {
                s.gemEnabled = false;
                NS.pushLog('gemini-fail', '⛔ أُوقف النشر التلقائي بعد 5 إخفاقات متتالية');
                if (NS.notifyExternal && s.notifyErrors) NS.notifyExternal('⛔ بوت بلو سكاي: أُوقف توليد Gemini بعد 5 إخفاقات\n' + e.message);
            }
            NS.forceSaveSettings(); NS.renderGemStatus();
            return 0;
        }
    };

    /* ═══════════════════ الواجهة ═══════════════════ */
    const origHTML = NS.buildDashboardHTML;
    NS.buildDashboardHTML = function () {
        let h = origHTML();
        const s = NS.state, esc = NS.esc;
        const chk = (id, key, label) => `<label><input type="checkbox" id="${id}" ${s[key] ? 'checked' : ''}> ${label}</label>`;
        const hint = t => `<div style="font-size:9px;color:#94a3b8;">${t}</div>`;
        const gem = `
        <div class="b11-section" style="border-color:#8b5cf6;">
            <div class="b11-section-title" style="color:#a78bfa;">✨ Gemini — منشورات وصور تلقائية</div>
            ${chk('b11-gem-en', 'gemEnabled', 'تفعيل النشر التلقائي')}
            <label style="font-size:10px;">⏱️ انشر كل (دقيقة — الحد الأدنى 15):</label>
            <input type="number" id="b11-gem-every" value="${esc(s.gemEveryMin)}" min="15" max="10080">
            <label style="font-size:10px;">👤 الحساب الناشر:</label>
            <select id="b11-gem-acc" class="b11-textarea" style="padding:6px 8px;"><option value="-1">الحساب الحالي</option></select>
            <label style="font-size:10px;">📌 المواضيع (سطر لكل موضوع — تُدوَّر بالترتيب):</label>
            <textarea id="b11-gem-topics" rows="3" class="b11-textarea">${esc(s.gemTopics)}</textarea>
            <label style="font-size:10px;">✍️ تعليمات كتابة المنشور:</label>
            <textarea id="b11-gem-sys" rows="4" class="b11-textarea">${esc(s.gemTextPrompt)}</textarea>
            ${chk('b11-gem-img', 'gemImageEnabled', '🖼️ توليد صورة مع كل منشور')}
            ${chk('b11-gem-reqimg', 'gemRequireImage', 'لا تنشر إذا فشل توليد الصورة')}
            <label style="font-size:10px;">🎨 تعليمات الصورة ({topic} = الموضوع، {post} = نص المنشور):</label>
            <textarea id="b11-gem-imgp" rows="3" class="b11-textarea">${esc(s.gemImagePrompt)}</textarea>
            <label style="font-size:10px;">🖼️ نمط الصورة:</label>
            <select id="b11-gem-imode" class="b11-textarea" style="padding:6px 8px;">
                <option value="ai" ${s.gemImageMode !== 'card' ? 'selected' : ''}>🎨 صورة بالذكاء الاصطناعي</option>
                <option value="card" ${s.gemImageMode === 'card' ? 'selected' : ''}>🪧 بطاقة نص بإطار (النص مكتوب على الصورة)</option>
            </select>
            <label style="font-size:10px;">🎭 نمط البطاقة:</label>
            <select id="b11-gem-cstyle" class="b11-textarea" style="padding:6px 8px;">
                <option value="rotate" ${s.gemCardStyle === 'rotate' ? 'selected' : ''}>🔁 تدوير بالترتيب</option>
                <option value="random" ${s.gemCardStyle === 'random' ? 'selected' : ''}>🎲 عشوائي</option>
                ${Object.keys(CARD_STYLES).map(k => `<option value="${k}" ${s.gemCardStyle === k ? 'selected' : ''}>${CARD_STYLES[k].label}</option>`).join('')}
            </select>
            ${chk('b11-gem-tash', 'gemCardTashkeel', '✒️ تشكيل تلقائي للنص على البطاقة (يستهلك طلب Gemini إضافي)')}
            <div style="border:1px dashed #475569;border-radius:6px;padding:6px;margin:4px 0;">
                <div style="font-size:10px;color:#a78bfa;">📤 نشر نفس الصورة/البطاقة تلقائياً على:</div>
                ${chk('b11-gem-xtg', 'gemCrossTG', 'Telegram')}
                ${chk('b11-gem-xmast', 'gemCrossMast', 'Mastodon')}
                ${chk('b11-gem-xcap', 'gemCrossNoCaption', 'البطاقة فقط بدون نص مرفق (وضع البطاقة)')}
                ${hint('تُستخدم بيانات Telegram/Mastodon المحفوظة في إعدادات النشر المتقاطع، ولا يلزم تفعيل النشر المتقاطع العام.')}
            </div>
            <input type="text" id="b11-gem-ctitle" value="${esc(s.gemCardTitle)}" placeholder="اسم الحساب أعلى البطاقة (فارغ = @handle)">
            <div style="border:1px dashed #475569;border-radius:6px;padding:6px;margin:4px 0;">
                <div style="font-size:10px;color:#a78bfa;">🎨 مزوّد الصور الأساسي (Gemini يصبح احتياطياً)</div>
                <select id="b11-img-prov" class="b11-textarea" style="padding:6px 8px;">${Object.keys(IMG_PROVIDERS).map(k => `<option value="${k}" ${s.imgProvider === k ? 'selected' : ''}>${IMG_PROVIDERS[k].label}</option>`).join('')}</select>
                <input type="text" id="b11-img-pmodel" value="${esc(s.imgProviderModel)}" placeholder="موديل المزوّد" style="direction:ltr;">
                <input type="password" id="b11-img-pkey" placeholder="${NS.hasSecret('imgProviderKey') ? '•••••• مفتاح المزوّد محفوظ — اكتب جديداً للتغيير' : 'مفتاح المزوّد (HF: hf_… | OpenAI: sk-… | Pollinations: اختياري)'}" autocomplete="off">
                ${chk('b11-img-fb', 'imgFallbackGemini', '↩️ إذا فشل/انتهى الحد → استخدم Gemini تلقائياً')}
            </div>
            <div class="b11-btn-row">
                <input type="text" id="b11-gem-tmodel" value="${esc(s.gemTextModel)}" placeholder="موديل النص" style="direction:ltr;">
                <input type="text" id="b11-gem-imodel" value="${esc(s.gemImageModel)}" placeholder="موديل صورة Gemini (احتياطي)" style="direction:ltr;">
            </div>
            <input type="password" id="b11-gem-tkey" placeholder="${NS.hasSecret('gemTextKey') ? '•••••• مفتاح النص محفوظ — اكتب جديداً للتغيير' : 'مفتاح Gemini لكتابة المنشور (AIza…)'}" autocomplete="off">
            <input type="password" id="b11-gem-ikey" placeholder="${NS.hasSecret('gemImageKey') ? '•••••• مفتاح الصورة محفوظ — اكتب جديداً للتغيير' : 'مفتاح Gemini للصورة (فارغ = نفس مفتاح النص)'}" autocomplete="off">
            <button id="b11-gem-save" class="b11-btn blue">💾 حفظ المفاتيح مشفّرة</button>
            <div id="b11-gem-status" style="font-size:10px;background:#0a121e;padding:6px;border-radius:4px;margin:4px 0;"></div>
            <div class="b11-btn-row">
                <button id="b11-gem-preview" class="b11-btn gray">👁️ معاينة (بدون نشر)</button>
                <button id="b11-gem-now" class="b11-btn green">🚀 انشر الآن</button>
            </div>
            <div id="b11-gem-prev" style="font-size:11px;line-height:1.6;"></div>
            ${hint('المفاتيح من aistudio.google.com/apikey. توليد الصور قد يتطلب تفعيل الفوترة في حسابك. يحترم وضع التجربة والحد اليومي للمنشورات.')}
        </div>`;
        const leader = `<div id="b11-leader-status" style="font-size:10px;background:#0a121e;padding:6px;border-radius:4px;margin:4px 0;"></div>`;
        h = h.replace('<div class="b11-pane" data-p="content" style="display:none">', m => m + gem);
        h = h.replace('<div class="b11-pane" data-p="auto" style="display:none">', m => m + leader);
        return h;
    };

    NS.populateGemAccounts = function () {
        const sel = document.getElementById('b11-gem-acc');
        if (!sel) return;
        sel.innerHTML = '';
        const o0 = document.createElement('option');
        o0.value = '-1'; o0.textContent = `الحساب الحالي (${NS.state.myHandle || 'غير محدد'})`;
        sel.appendChild(o0);
        NS.profiles.forEach((p, i) => {
            const o = document.createElement('option');
            o.value = String(i);
            o.textContent = `${p.name} — ${p.handle || (p.settings && p.settings.myHandle) || '—'}`;
            sel.appendChild(o);
        });
        const cur = String(Number.isInteger(NS.state.gemAccountIdx) ? NS.state.gemAccountIdx : -1);
        if (Array.from(sel.options).some(o => o.value === cur)) sel.value = cur;
    };
    const origPop = NS.populatePostAccountSelect;
    NS.populatePostAccountSelect = function () { origPop(); NS.populateGemAccounts(); };

    NS.renderGemStatus = function () {
        const el = document.getElementById('b11-gem-status');
        if (!el) return;
        const s = NS.state;
        const hasT = NS.hasSecret('gemTextKey'), hasI = NS.hasSecret('gemImageKey');
        const every = Math.max(15, Number(s.gemEveryMin) || 180) * 60000;
        const next = s.gemEnabled ? new Date((Number(s.gemLast) || Date.now()) + every).toLocaleString('ar-EG') : '—';
        const pv = IMG_PROVIDERS[s.imgProvider], hasP = NS.hasSecret('imgProviderKey');
        el.innerHTML = `🔑 النص: ${hasT ? '✅' : '❌'} | صورة Gemini: ${hasI ? '✅' : (hasT ? '↩️ نفس مفتاح النص' : '❌')}<br>` +
            `🎨 الصور الأساسية: ${pv && s.imgProvider !== 'none' ? pv.label + ' ' + (pv.needKey ? (hasP ? '✅' : '❌ بلا مفتاح') : '✅') + (s.imgFallbackGemini !== false ? ' ← احتياطي Gemini' : '') : 'Gemini فقط'}` +
            (NS._lastImgSource ? ` | آخر صورة: ${NS.esc(NS._lastImgSource)}` : '') + `<br>` +
            `⏭️ المنشور القادم: ${next}` +
            (s.gemFails ? `<br><span style="color:#ef4444">إخفاقات متتالية: ${s.gemFails}</span>` : '');
    };

    NS.renderLeaderStatus = function () {
        const el = document.getElementById('b11-leader-status');
        if (!el) return;
        const cur = NS.getLeaderInfo(), age = cur ? Date.now() - cur.ts : Infinity;
        if (!cur || age > 150000) el.innerHTML = '⚪ لا يوجد منفّذ نشط لمهام API الآن';
        else if (cur.id === NS.tabId) el.innerHTML = '🟢 هذا التبويب هو المنفّذ لمهام API و Gemini';
        else el.innerHTML = `🟡 تبويب آخر ينفّذ مهام API الآن (آخر نبضة منذ ${Math.round(age / 1000)} ث)`;
    };

    NS.bindGemini = function () {
        const $ = id => document.getElementById(id);
        const chk = (id, key, cb) => { const el = $(id); if (!el) return; el.onchange = e => { NS.state[key] = e.target.checked; if (cb) cb(e.target.checked); NS.saveSettings(); }; };
        const txt = (id, key) => { const el = $(id); if (!el) return; el.oninput = e => { NS.state[key] = e.target.value; NS.saveSettings(); }; el.onblur = () => NS.forceSaveSettings(); };

        chk('b11-gem-en', 'gemEnabled', on => { if (on) { NS.state.gemLast = Date.now(); NS.state.gemFails = 0; } NS.renderGemStatus(); });
        chk('b11-gem-img', 'gemImageEnabled');
        chk('b11-gem-reqimg', 'gemRequireImage');
        chk('b11-img-fb', 'imgFallbackGemini');
        txt('b11-gem-ctitle', 'gemCardTitle');
        chk('b11-gem-tash', 'gemCardTashkeel'); chk('b11-gem-xtg', 'gemCrossTG'); chk('b11-gem-xmast', 'gemCrossMast'); chk('b11-gem-xcap', 'gemCrossNoCaption');
        const cst = $('b11-gem-cstyle');
        if (cst) cst.onchange = e => { NS.state.gemCardStyle = e.target.value; NS.saveSettings(); };
        const imode = $('b11-gem-imode');
        if (imode) imode.onchange = e => { NS.state.gemImageMode = e.target.value; NS.saveSettings(); };
        txt('b11-img-pmodel', 'imgProviderModel');
        const ipv = $('b11-img-prov');
        if (ipv) ipv.onchange = e => {
            NS.state.imgProvider = e.target.value;
            const m = $('b11-img-pmodel');
            if (m && IMG_PROVIDERS[e.target.value]) { m.value = IMG_PROVIDERS[e.target.value].model; NS.state.imgProviderModel = m.value; }
            NS.saveSettings(); NS.renderGemStatus();
        };
        txt('b11-gem-topics', 'gemTopics'); txt('b11-gem-sys', 'gemTextPrompt'); txt('b11-gem-imgp', 'gemImagePrompt');
        txt('b11-gem-tmodel', 'gemTextModel'); txt('b11-gem-imodel', 'gemImageModel');

        const ev = $('b11-gem-every');
        if (ev) {
            ev.oninput = e => { const v = parseFloat(e.target.value); if (!isNaN(v) && v >= 15) { NS.state.gemEveryMin = v; NS.saveSettings(); NS.renderGemStatus(); } };
            ev.onblur = () => NS.forceSaveSettings();
        }
        const acc = $('b11-gem-acc');
        if (acc) acc.onchange = e => { NS.state.gemAccountIdx = parseInt(e.target.value, 10); NS.saveSettings(); };
        NS.populateGemAccounts();

        const save = $('b11-gem-save');
        if (save) save.onclick = async () => {
            let n = 0;
            for (const [id, name] of [['b11-gem-tkey', 'gemTextKey'], ['b11-gem-ikey', 'gemImageKey'], ['b11-img-pkey', 'imgProviderKey']]) {
                const el = $(id);
                if (el && el.value.trim()) { await NS.setSecret(name, el.value.trim()); el.value = ''; el.placeholder = '•••••• محفوظ — اكتب جديداً للتغيير'; n++; }
            }
            NS.renderGemStatus();
            alert(n ? `✅ حُفظ ${n} مفتاح مشفّراً` : 'ℹ️ لا توجد مفاتيح جديدة');
        };

        let prevUrl = null;
        const showPrev = r => {
            const box = $('b11-gem-prev'); if (!box) return;
            if (prevUrl) { URL.revokeObjectURL(prevUrl); prevUrl = null; }
            box.innerHTML = `<div style="background:#0a121e;padding:8px;border-radius:8px;border:1px solid #1e293b;white-space:pre-wrap;">${NS.esc(r.text)}</div>`;
            if (r.blob) {
                prevUrl = URL.createObjectURL(r.blob);
                const img = document.createElement('img');
                img.src = prevUrl; img.style.cssText = 'max-width:100%;border-radius:8px;margin-top:6px;';
                box.appendChild(img);
            }
        };
        const prev = $('b11-gem-preview');
        if (prev) prev.onclick = async () => {
            prev.disabled = true; prev.innerText = '⏳ جاري التوليد...';
            try { showPrev(await NS.gemRun({ preview: true })); } catch (e) { alert('❌ ' + e.message); }
            prev.disabled = false; prev.innerText = '👁️ معاينة (بدون نشر)';
        };
        const now = $('b11-gem-now');
        if (now) now.onclick = async () => {
            if (NS.state.dryRun) { alert('🧪 وضع التجربة مفعّل — لن يُنشر شيء فعلياً. ألغِه من تبويب 🎯 تفاعل أولاً.'); return; }
            if (!confirm('سيتم توليد منشور ونشره الآن علنياً. متابعة؟')) return;
            now.disabled = true; now.innerText = '⏳ جاري...';
            try {
                const r = await NS.gemRun({});
                if (r.posted) { NS.state.gemLast = Date.now(); NS.forceSaveSettings(); }
                showPrev(r); NS.renderGemStatus();
            } catch (e) { alert('❌ ' + e.message); }
            now.disabled = false; now.innerText = '🚀 انشر الآن';
        };

        NS.renderGemStatus(); NS.renderLeaderStatus();
        setInterval(() => { NS.renderGemStatus(); NS.renderLeaderStatus(); }, 5000);
    };

    const origBind = NS.bindDashboardEvents;
    NS.bindDashboardEvents = function (panel, mini) { origBind(panel, mini); NS.bindGemini(); };

    console.log('📦 addon محمّل (API على أي موقع + Gemini)');
})();

