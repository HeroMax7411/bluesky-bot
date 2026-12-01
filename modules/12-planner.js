/* ═══════════════════ planner — مخطّط المحتوى والنشر (v1.0.28) ═══════════════════
   تقويم • دفعة أسبوعية بـ Gemini • قوالب وأفكار • Thread من رابط • أفضل وقت • صياغة لكل منصة
   إعادة تدوير الناجح • UTM/اختصار روابط • بطاقات صور • ALT تلقائي • فحص قبل النشر
   ردود ذكية • تقرير أسبوعي
   يعتمد على: 01-core (الحالة) 04-actions (النشر) 06-extras (xrpc) 10-crosspost 11-addon (Gemini) */
(function () {
    'use strict';
    const NS = window.__BSKY;
    if (!NS) { console.error('❌ planner'); return; }
    const esc = NS.esc;
    const DAY = 86400000;
    const S = () => NS.state;

    /* ───────────────────────── الإعدادات الافتراضية ───────────────────────── */
    const DEF_TEMPLATES = [
        'سؤال تفاعلي | اكتب سؤالاً مفتوحاً يثير النقاش حول الموضوع وينتهي بدعوة للرد.',
        'نصيحة سريعة | اكتب نصيحة عملية واحدة قابلة للتطبيق اليوم.',
        'قائمة | اكتب قائمة مرقمة من 3 إلى 5 نقاط قصيرة جداً عن الموضوع.',
        'تحدٍّ | اكتب تحدياً بسيطاً يدعو المتابعين للمشاركة بنتيجتهم.',
        'قصة قصيرة | اكتب قصة أو موقفاً قصيراً من 3 جمل ينتهي بعبرة.',
        'معلومة مدهشة | اكتب معلومة قد لا يعرفها أغلب الناس مع سبب إدهاشها.',
        'رأي جريء | اكتب رأياً واضحاً ومحترماً يخالف الشائع، وانهِه بسؤال.'
    ].join('\n');

    const PL = {
        plTopics: '', plIdeas: '', plTemplatesText: DEF_TEMPLATES, plTone: 'ودّي، مباشر، بدون مبالغة',
        plCount: 7, plHours: '9,13,20', plUseBest: true, plAccount: -1,
        plDrafts: [], plAdapt: false,
        plUtm: false, plUtmCampaign: 'bluesky', plShorten: false, plLinks: [],
        plAutoAlt: true,
        plCardBg1: '#0ea5e9', plCardBg2: '#6366f1', plCardFg: '#ffffff', plCardBrand: '',
        plRecycleEn: false, plRecycleEveryDays: 7, plRecycleMinDays: 30, plRecycleLast: 0, plRecycled: [],
        plSmartMode: 'off', plSmartPersona: 'أنت صاحب الحساب. ردّ بود واختصار وبنفس لغة المعلّق.',
        plSmartEveryMin: 15, plSmartMax: 3, plSmartLast: 0, plSmartSince: 0, plRepliedUris: [], plReplyQueue: [],
        plReportEn: false, plReportLast: 0, plReport: null
    };
    Object.keys(PL).forEach(k => { if (S()[k] === undefined) S()[k] = JSON.parse(JSON.stringify(PL[k])); });
    ['plDrafts', 'plLinks', 'plRecycled', 'plRepliedUris', 'plReplyQueue'].forEach(k => { if (!Array.isArray(S()[k])) S()[k] = []; });

    /* ───────────────────────── أدوات مساعدة ───────────────────────── */
    const glen = t => NS.glen ? NS.glen(t) : [...String(t)].length;
    const clip = (t, n) => NS.gemClip ? NS.gemClip(t, n) : String(t).slice(0, n);
    const lines = t => String(t || '').split('\n').map(x => x.trim()).filter(Boolean);
    const pad = n => String(n).padStart(2, '0');
    const dkey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const splitParts = t => String(t || '').split(/\n[ \t]*---[ \t]*\n/).map(x => x.trim()).filter(Boolean);
    const URL_RE = /https?:\/\/[^\s)\]»"'<>]+/g;
    const trimUrl = u => u.replace(/[.,;:!؟،…]+$/, '');
    const words = t => String(t).toLowerCase().replace(/https?:\/\/\S+/g, ' ').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(w => w.length > 1);
    const jaccard = (a, b) => {
        const A = new Set(words(a)), B = new Set(words(b));
        if (!A.size || !B.size) return 0;
        let i = 0; A.forEach(w => { if (B.has(w)) i++; });
        return i / (A.size + B.size - i);
    };
    const log = (type, msg) => { try { NS.pushLog(type, msg); } catch (e) {} };
    const draftBlobs = new Map();   // id مسودة → Blob (بطاقة صورة)

    function parseJSON(t) {
        t = String(t || '').replace(/```(?:json)?/gi, '').trim();
        const i = t.search(/[\[{]/);
        if (i < 0) throw new Error('رد غير صالح من Gemini');
        const open = t[i], close = open === '[' ? ']' : '}';
        const j = t.lastIndexOf(close);
        return JSON.parse(t.slice(i, j + 1));
    }

    /* ───────────────────────── Gemini ───────────────────────── */
    NS.plGen = async function (system, user, opts) {
        opts = opts || {};
        const key = await NS.getSecret('gemTextKey');
        if (!key) throw new Error('مفتاح Gemini غير محفوظ (تبويب 📡 محتوى)');
        const gc = { temperature: opts.temp == null ? 1 : opts.temp, maxOutputTokens: opts.maxTokens || 4096 };
        if (opts.json) gc.responseMimeType = 'application/json';
        const parts = [];
        if (opts.image) parts.push({ inlineData: { mimeType: opts.image.mime, data: opts.image.b64 } });
        parts.push({ text: user });
        const j = await NS.gemCall(S().gemTextModel, key, 'generateContent', {
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: 'user', parts }],
            generationConfig: gc
        });
        return NS.gemPartsText(j);
    };
    const persona = () => String(S().gemTextPrompt || 'أنت كاتب محتوى لحساب على Bluesky.') + '\nالنبرة: ' + (S().plTone || '');

    /* ───────────────────────── القوالب والأفكار ───────────────────────── */
    NS.plTemplates = function () {
        const out = lines(S().plTemplatesText).map(l => {
            const i = l.indexOf('|');
            return i < 0 ? { name: l, prompt: l } : { name: l.slice(0, i).trim(), prompt: l.slice(i + 1).trim() };
        }).filter(t => t.name);
        return out.length ? out : lines(DEF_TEMPLATES).map(l => ({ name: l.split('|')[0].trim(), prompt: l.split('|')[1].trim() }));
    };

    NS.plSuggestIdeas = async function () {
        const topics = lines(S().plTopics).concat(lines(S().gemTopics)).slice(0, 10).join('، ') || 'مجال حسابي';
        const have = lines(S().plIdeas).slice(-30).join('\n');
        const t = await NS.plGen(persona(), `اقترح 10 أفكار منشورات جديدة ومتنوعة حول: ${topics}.` +
            (have ? `\nلا تكرر هذه الأفكار:\n${have}` : '') + '\nأعد JSON فقط: مصفوفة من 10 نصوص قصيرة (فكرة في جملة واحدة).', { json: true, temp: 1 });
        const arr = parseJSON(t).map(x => String(x && x.idea || x).trim()).filter(Boolean);
        S().plIdeas = (lines(S().plIdeas).concat(arr)).slice(-100).join('\n');
        NS.forceSaveSettings();
        return arr.length;
    };

    /* ───────────────────────── فحص قبل النشر ───────────────────────── */
    NS.plCheck = function (text, selfId) {
        const issues = [];
        const parts = splitParts(text);
        if (!parts.length) return [{ level: 'error', msg: 'النص فارغ' }];
        parts.forEach((p, i) => {
            const l = glen(p);
            if (l > 300) issues.push({ level: 'error', msg: `${parts.length > 1 ? 'الجزء ' + (i + 1) : 'النص'} ${l} حرفاً (الحد 300)` });
        });
        const tags = (text.match(/#[\p{L}\p{N}_]+/gu) || []).length;
        if (tags > 5) issues.push({ level: 'warn', msg: `${tags} هاشتاجات (كثيرة)` });
        const pool = (S().scheduledPosts || []).filter(p => p.id !== selfId).map(p => p.text)
            .concat(S().gemHistory || [], (S().plDrafts || []).filter(d => d.id !== selfId).map(d => d.text));
        let worst = 0;
        pool.forEach(p => { if (p) worst = Math.max(worst, jaccard(text, p)); });
        if (worst >= 0.95) issues.push({ level: 'error', msg: 'مكرر تقريباً لمنشور سابق/مجدول' });
        else if (worst >= 0.6) issues.push({ level: 'warn', msg: `يشبه منشوراً سابقاً (${Math.round(worst * 100)}٪)` });
        return issues;
    };

    NS.plCheckLinks = async function (text) {
        const urls = [...new Set((String(text).match(URL_RE) || []).map(trimUrl))].slice(0, 5);
        const bad = [];
        for (const u of urls) {
            try {
                const r = await NS.http(u, { method: 'GET' });
                if (r.status >= 400) bad.push(`${u} (HTTP ${r.status})`);
            } catch (e) { bad.push(`${u} (${e.message})`); }
        }
        return bad;
    };

    /* ───────────────────────── أفضل وقت + الفتحات ───────────────────────── */
    NS.plBestHours = function () {
        const c = NS.topPostsCache;
        const h = c && c.hours && c.hours.map(x => x.h);
        return h && h.length ? h : null;
    };
    NS.plHours = function () {
        let h = S().plUseBest ? NS.plBestHours() : null;
        if (!h) h = String(S().plHours || '').split(/[,،\s]+/).map(Number).filter(x => Number.isInteger(x) && x >= 0 && x <= 23);
        if (!h.length) h = [9, 13, 20];
        return [...new Set(h)].sort((a, b) => a - b);
    };
    // يعيد n توقيتاً متباعداً، يتجنب المجدول أصلاً (±40 دقيقة)
    NS.plSlots = function (n) {
        const hours = NS.plHours();
        const taken = (S().scheduledPosts || []).filter(p => !p.posted).map(p => p.time);
        const out = [], now = Date.now();
        const day = new Date(); day.setHours(0, 0, 0, 0);
        for (let d = 0; d < 120 && out.length < n; d++) {
            for (const h of hours) {
                if (out.length >= n) break;
                const t = new Date(day.getTime() + d * DAY);
                t.setHours(h, NS.rand(0, 25), 0, 0);
                const ts = t.getTime();
                if (ts < now + 10 * 60000) continue;
                if (taken.some(x => Math.abs(x - ts) < 40 * 60000)) continue;
                out.push(ts); taken.push(ts);
            }
        }
        return out;
    };

    /* ───────────────────────── دفعة أسبوعية ───────────────────────── */
    NS.plGenerateBatch = async function () {
        const s = S();
        const count = Math.max(1, Math.min(21, parseInt(s.plCount) || 7));
        const topics = lines(s.plTopics);
        const ideas = lines(s.plIdeas);
        if (!topics.length && !ideas.length) throw new Error('أضف مواضيع أو أفكاراً أولاً');
        const tpls = NS.plTemplates();
        const off = NS.rand(0, tpls.length - 1);
        const plan = [];
        for (let i = 0; i < count; i++) {
            const idea = ideas.length && (!topics.length || i % 2 === 1) ? ideas[(i * 7 + off) % ideas.length] : '';
            const topic = idea || topics[i % topics.length];
            plan.push({ topic, tpl: tpls[(i + off) % tpls.length] });
        }
        const hist = (s.gemHistory || []).slice(-8);
        const user = `ولّد ${count} منشورات مختلفة تماماً. لكل عنصر موضوعه وقالبه:\n` +
            plan.map((p, i) => `${i + 1}) الموضوع: ${p.topic} | القالب «${p.tpl.name}»: ${p.tpl.prompt}`).join('\n') +
            (hist.length ? `\n\nمنشورات سابقة لا تكرر صياغتها:\n${hist.join('\n')}` : '') +
            `\n\nكل منشور أقل من 270 حرفاً، جاهز للنشر بلا عناوين ولا شرح.\nأعد JSON فقط: مصفوفة من ${count} نصوص بنفس الترتيب.`;
        const t = await NS.plGen(persona(), user, { json: true, maxTokens: 8192 });
        const arr = parseJSON(t);
        if (!Array.isArray(arr) || !arr.length) throw new Error('لم تُرجَع منشورات');
        let n = 0;
        arr.slice(0, count).forEach((x, i) => {
            const text = clip(NS.gemClean(String(x && x.text || x)), 290);
            if (!text) return;
            s.plDrafts.push({ id: uid('d'), text, tpl: plan[i].tpl.name, topic: plan[i].topic, sel: true });
            n++;
        });
        s.plDrafts = s.plDrafts.slice(-60);
        NS.forceSaveSettings();
        return n;
    };

    /* ───────────────────────── Thread من رابط ───────────────────────── */
    NS.plThreadFromUrl = async function (url, nParts) {
        url = String(url || '').trim();
        if (!/^https?:\/\//i.test(url)) throw new Error('رابط غير صالح');
        nParts = Math.max(2, Math.min(8, parseInt(nParts) || 4));
        const r = await NS.http(url, { method: 'GET' });
        if (!r.ok) throw new Error('تعذّر فتح الرابط (HTTP ' + r.status + ')');
        const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
        const meta = p => { const m = doc.querySelector(`meta[property="${p}"],meta[name="${p}"]`); return m ? m.getAttribute('content') : ''; };
        const title = meta('og:title') || (doc.title || '').trim();
        doc.querySelectorAll('script,style,nav,footer,header,aside,form,noscript,iframe').forEach(e => e.remove());
        const node = doc.querySelector('article') || doc.querySelector('main') || doc.body;
        const body = (node ? node.textContent : '').replace(/\s+/g, ' ').trim().slice(0, 9000);
        if (body.length < 200) throw new Error('لم أجد نصاً كافياً في الصفحة');
        const room = 280 - glen(url) - 2;
        const t = await NS.plGen(persona(),
            `حوّل هذا المقال إلى سلسلة منشورات (Thread) من ${nParts} أجزاء.\nالعنوان: ${title}\n` +
            `الجزء الأول خطّاف قوي يشدّ القارئ، والأجزاء الوسطى أهم الأفكار، والأخير خلاصة ودعوة لقراءة المقال.\n` +
            `كل جزء أقل من 260 حرفاً (الأخير أقل من ${Math.max(60, room)} حرفاً لأننا سنضيف الرابط). لا تكتب الرابط بنفسك.\n` +
            `أعد JSON فقط: مصفوفة من ${nParts} نصوص.\n\nنص المقال:\n${body}`, { json: true, maxTokens: 4096 });
        const arr = parseJSON(t).map(x => NS.gemClean(String(x && x.text || x))).filter(Boolean).slice(0, nParts);
        if (arr.length < 2) throw new Error('لم تُرجَع سلسلة');
        arr[arr.length - 1] = clip(arr[arr.length - 1], Math.max(60, room)) + '\n' + url;
        for (let i = 0; i < arr.length - 1; i++) arr[i] = clip(arr[i], 285);
        S().plDrafts.push({ id: uid('d'), text: arr.join('\n---\n'), tpl: 'Thread', topic: title || url, sel: true });
        S().plDrafts = S().plDrafts.slice(-60);
        NS.forceSaveSettings();
        return arr.length;
    };

    /* ───────────────────────── بطاقة صورة بقالب ───────────────────────── */
    NS.plMakeCard = async function (text) {
        const s = S(), W = 1080, H = 1080;
        const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
        const ctx = cv.getContext('2d');
        const g = ctx.createLinearGradient(0, 0, W, H);
        g.addColorStop(0, s.plCardBg1 || '#0ea5e9'); g.addColorStop(1, s.plCardBg2 || '#6366f1');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = 'rgba(255,255,255,0.10)';
        ctx.beginPath(); ctx.arc(W - 120, 140, 260, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(120, H - 160, 200, 0, Math.PI * 2); ctx.fill();

        const clean = splitParts(text)[0] ? splitParts(text)[0].replace(URL_RE, '').replace(/#[\p{L}\p{N}_]+/gu, '').replace(/\s+\n/g, '\n').trim() : '';
        const body = clean.length > 260 ? clean.slice(0, 257).replace(/\s+\S*$/, '') + '…' : clean;
        const rtl = NS.isArabicText ? NS.isArabicText(body) : /[؀-ۿ]/.test(body);
        ctx.direction = rtl ? 'rtl' : 'ltr';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = s.plCardFg || '#fff';
        const maxW = W - 220;
        const wrap = size => {
            ctx.font = `700 ${size}px "Segoe UI", Tahoma, "Noto Naskh Arabic", Arial, sans-serif`;
            const out = [];
            body.split('\n').forEach(par => {
                let cur = '';
                par.split(/\s+/).filter(Boolean).forEach(w => {
                    const test = cur ? cur + ' ' + w : w;
                    if (ctx.measureText(test).width > maxW && cur) { out.push(cur); cur = w; } else cur = test;
                });
                if (cur) out.push(cur);
            });
            return out;
        };
        let size = 76, ls = wrap(size);
        while (size > 30 && ls.length * size * 1.45 > 720) { size -= 4; ls = wrap(size); }
        const lh = size * 1.45, y0 = H / 2 - (ls.length * lh) / 2 + lh / 2 - 20;
        ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 8;
        ls.forEach((l, i) => ctx.fillText(l, W / 2, y0 + i * lh));
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 0.9; ctx.font = '600 34px "Segoe UI", Tahoma, Arial, sans-serif';
        ctx.fillText(s.plCardBrand || (s.myHandle ? '@' + s.myHandle : ''), W / 2, H - 80);
        ctx.globalAlpha = 1;
        const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.9));
        if (!blob) throw new Error('تعذّر إنشاء الصورة');
        return blob;
    };

    /* ───────────────────────── جدولة المسودات ───────────────────────── */
    NS.plScheduleDrafts = function (ids, force) {
        const s = S();
        const drafts = s.plDrafts.filter(d => ids.includes(d.id));
        if (!drafts.length) throw new Error('لم تُحدَّد مسودات');
        const blocked = [];
        const ok = drafts.filter(d => {
            const err = NS.plCheck(d.text, d.id).filter(i => i.level === 'error');
            if (err.length && !force) { blocked.push(`«${d.text.slice(0, 20)}…»: ${err[0].msg}`); return false; }
            return true;
        });
        const slots = NS.plSlots(ok.length);
        const acc = Number.isInteger(s.plAccount) ? s.plAccount : -1;
        ok.forEach((d, i) => {
            const id = uid('pl_');
            const blob = draftBlobs.get(d.id);
            if (blob) { NS.mediaBlobs.set(id, blob); draftBlobs.delete(d.id); }
            s.scheduledPosts.push({
                id, text: d.text, time: slots[i], posted: false,
                hasMedia: !!blob, mediaType: 'image',
                mediaAlt: blob ? (d.text.replace(URL_RE, '').slice(0, 280)) : '', accountIdx: acc
            });
        });
        const done = new Set(ok.map(d => d.id));
        s.plDrafts = s.plDrafts.filter(d => !done.has(d.id));
        NS.forceSaveSettings();
        return { scheduled: ok.length, blocked };
    };

    /* ───────────────────────── ما قبل النشر: UTM + اختصار + ALT ───────────────────────── */
    const shortCache = new Map();
    async function shorten(u) {
        if (shortCache.has(u)) return shortCache.get(u);
        const r = await NS.http('https://is.gd/create.php?format=simple&url=' + encodeURIComponent(u), { method: 'GET' });
        const t = (await r.text()).trim();
        if (!r.ok || !/^https?:\/\/is\.gd\//.test(t)) throw new Error('فشل الاختصار');
        shortCache.set(u, t);
        const L = S().plLinks; L.push({ short: t, long: u, t: Date.now() });
        S().plLinks = L.slice(-100);
        return t;
    }
    function addUtm(u) {
        try {
            const x = new URL(u);
            if (/(^|\.)bsky\.app$/.test(x.hostname) || x.searchParams.has('utm_source')) return u;
            x.searchParams.set('utm_source', 'bluesky');
            x.searchParams.set('utm_medium', 'social');
            const c = String(S().plUtmCampaign || '').trim();
            if (c) x.searchParams.set('utm_campaign', c);
            return x.toString();
        } catch (e) { return u; }
    }
    async function rewriteLinks(text) {
        const s = S();
        if (!s.plUtm && !s.plShorten) return text;
        const urls = [...new Set((text.match(URL_RE) || []).map(trimUrl))];
        for (const u of urls) {
            let v = u;
            if (s.plUtm) v = addUtm(v);
            if (s.plShorten && !/is\.gd\//.test(v)) { try { v = await shorten(v); } catch (e) { log('post-fail', '⚠️ اختصار الرابط: ' + e.message); } }
            if (v !== u) text = text.split(u).join(v);
        }
        return text;
    }
    // الاختصار/UTM قد يطيل النص؛ إن تجاوز الحد نعود للنص الأصلي حتى لا يفشل النشر
    async function safeRewrite(text) {
        const out = await rewriteLinks(text);
        return splitParts(out).some(p => glen(p) > 295) && !splitParts(text).some(p => glen(p) > 295) ? text : out;
    }
    async function autoAlt(blob) {
        if (!blob || !/^image\//.test(blob.type || '')) return '';
        const b64 = await new Promise((res, rej) => {
            const fr = new FileReader();
            fr.onload = () => res(String(fr.result).split(',')[1]);
            fr.onerror = () => rej(new Error('قراءة الصورة'));
            fr.readAsDataURL(blob);
        });
        const t = await NS.plGen('أنت تكتب نصاً بديلاً (ALT) للصور لذوي الإعاقة البصرية.',
            'صف هذه الصورة بجملة واحدة موضوعية أقل من 200 حرف، بنفس لغة حساب المنشور (العربية)، بلا مقدمات.',
            { image: { mime: blob.type, b64 }, temp: 0.3, maxTokens: 512 });
        return NS.gemClean(t).slice(0, 300);
    }

    const origPublish = NS.publishScheduledPost;
    NS.publishScheduledPost = async function (post) {
        try {
            post = Object.assign({}, post);
            if (post.text) post.text = await safeRewrite(String(post.text));
            if (post.hasMedia && !post.mediaAlt && S().plAutoAlt && NS.hasSecret('gemTextKey') && post.id) {
                const f = NS.mediaBlobs.get(post.id);
                if (f && post.mediaType !== 'video') {
                    try { const a = await autoAlt(f); if (a) { post.mediaAlt = a; log('post', '♿ ALT تلقائي: ' + a.slice(0, 40)); } }
                    catch (e) { log('post-fail', '⚠️ تعذّر ALT: ' + e.message); }
                }
            }
        } catch (e) { NS.captureError && NS.captureError(e, 'planner.prepare'); }
        return origPublish.call(this, post);
    };

    /* ───────────────────────── صياغة لكل منصة ───────────────────────── */
    const PLATFORM_STYLE = {
        Telegram: 'قناة تيليجرام: حتى 600 حرف، فقرات قصيرة، إيموجي مناسبة بلا إفراط',
        Mastodon: 'ماستودون: حتى 450 حرفاً، نبرة مجتمعية، 2-3 هاشتاجات في النهاية',
        Tumblr: 'تمبلر: نبرة تدوينة شخصية، حتى 700 حرف',
        Facebook: 'فيسبوك: أسلوب ودي أطول (حتى 800 حرف) وينتهي بسؤال يدعو للتعليق'
    };
    const PLATFORM_MAX = { Telegram: 900, Mastodon: 480, Tumblr: 1500, Facebook: 1500 };
    const origCross = NS.crossPost;
    NS.crossPost = async function (opts) {
        const s = S();
        try {
            if (s.plAdapt && s.crossPostEnabled && NS.hasSecret('gemTextKey') && opts && opts.text) {
                const src = splitParts(opts.text)[0] || '';
                const plats = Object.keys(PLATFORM_STYLE).filter(k => s['crossPost' + k]);
                if (plats.length && src) {
                    const t = await NS.plGen(persona(),
                        `أعد صياغة هذا المنشور لكل منصة بأسلوبها دون تغيير المعنى. احتفظ بأي رابط كما هو حرفياً.\n` +
                        plats.map(k => `- ${k}: ${PLATFORM_STYLE[k]}`).join('\n') +
                        `\n\nالمنشور الأصلي:\n${src}\n\nأعد JSON فقط: كائن مفاتيحه أسماء المنصات (${plats.join(', ')}) وقيمه النصوص.`,
                        { json: true, temp: 0.8 });
                    const o = parseJSON(t), texts = {};
                    plats.forEach(k => { if (o[k]) texts[k] = clip(NS.gemClean(String(o[k])), PLATFORM_MAX[k]); });
                    opts = Object.assign({}, opts, { texts });
                }
            }
        } catch (e) { log('crosspost-fail', '⚠️ تعذّرت صياغة المنصات، سيُنشر النص الأصلي: ' + e.message); }
        return origCross.call(this, opts);
    };

    /* ───────────────────────── إعادة تدوير الناجح ───────────────────────── */
    NS.plRecycleRun = async function () {
        const s = S();
        s.plRecycleLast = Date.now(); NS.forceSaveSettings();
        const posts = await NS.apiAuthorPosts(3);
        const minAge = Math.max(1, Number(s.plRecycleMinDays) || 30) * DAY;
        const cand = posts.filter(p => {
            const t = Date.parse(p.record && p.record.createdAt);
            return t && Date.now() - t > minAge && !s.plRecycled.includes(p.uri) && p.record && p.record.text && glen(p.record.text) > 30;
        }).sort((a, b) => NS.postScore(b) - NS.postScore(a));
        if (!cand.length) { log('post', '♻️ لا منشور مناسب لإعادة التدوير الآن'); return false; }
        const pick = cand[0];
        const t = await NS.plGen(persona(),
            `هذا منشور ناجح قديم. أعد كتابته بصياغة وزاوية جديدة تحافظ على فكرته وبدون نسخ العبارات، أقل من 270 حرفاً، بلا شرح:\n\n${pick.record.text}`,
            { temp: 1, maxTokens: 1024 });
        const text = clip(NS.gemClean(t), 285);
        if (!text) throw new Error('رد فارغ');
        s.plRecycled = s.plRecycled.concat(pick.uri).slice(-200);
        if (s.dryRun) { log('dry', '♻️ (تجربة) إعادة تدوير: ' + text.slice(0, 50)); NS.forceSaveSettings(); return true; }
        if (!NS.dailyCheck('posts')) { log('limit', '⛔ حد المنشورات اليومي — أُجّلت إعادة التدوير'); s.plRecycleLast = 0; return false; }
        const ok = await NS.publishScheduledPost({ id: uid('rec_'), text, accountIdx: Number.isInteger(s.plAccount) ? s.plAccount : -1 });
        log('post', ok ? '♻️ أُعيد تدوير منشور ناجح: ' + text.slice(0, 40) : '❌ فشل نشر المعاد تدويره');
        NS.forceSaveSettings();
        return ok;
    };

    /* ───────────────────────── الردود الذكية ───────────────────────── */
    async function postReply(it) {
        const s = S();
        const rec = {
            $type: 'app.bsky.feed.post', text: it.reply, createdAt: new Date().toISOString(), langs: [NS.isArabicText && NS.isArabicText(it.reply) ? 'ar' : 'en'],
            reply: { root: { uri: it.rootUri, cid: it.rootCid }, parent: { uri: it.uri, cid: it.cid } }
        };
        const f = NS.buildFacets ? NS.buildFacets(it.reply) : [];
        if (f && f.length) rec.facets = f;
        await NS.apiCreate('app.bsky.feed.post', rec);
        NS.bumpStat('replies'); NS.dailyIncrement('replies');
        log('reply', `💬 رد ذكي على @${it.handle}: ${it.reply.slice(0, 40)}`);
        return true;
    }
    NS.plApproveReply = async function (id) {
        const s = S(), i = s.plReplyQueue.findIndex(x => x.id === id);
        if (i < 0) return;
        const it = s.plReplyQueue[i];
        if (!NS.dailyCheck('replies')) throw new Error('بلغت حد الردود اليومي');
        if (!s.dryRun) await postReply(it); else log('dry', '💬 (تجربة) رد: ' + it.reply.slice(0, 40));
        s.plReplyQueue.splice(i, 1); NS.forceSaveSettings();
    };

    NS.plSmartRun = async function () {
        const s = S();
        if (s.plSmartMode === 'off') return 0;
        if (!s.plSmartSince) s.plSmartSince = Date.now();   // لا نردّ على ما قبل التفعيل
        s.plSmartLast = Date.now(); NS.forceSaveSettings();
        const me = await NS.getCurrentSession();
        const res = await NS.xrpc('app.bsky.notification.listNotifications', { params: { limit: 40 } });
        const black = lines(s.blacklistWords).map(x => x.toLowerCase());
        const todo = (res.notifications || []).filter(n => {
            if (n.reason !== 'reply' && n.reason !== 'mention') return false;
            if (!n.author || n.author.did === me.did) return false;
            if (s.plRepliedUris.includes(n.uri) || s.plReplyQueue.some(q => q.uri === n.uri)) return false;
            const t = Date.parse(n.indexedAt || (n.record && n.record.createdAt));
            if (!t || t < s.plSmartSince || Date.now() - t > 3 * DAY) return false;
            const txt = String((n.record && n.record.text) || '').toLowerCase();
            return txt.length > 1 && !black.some(w => txt.includes(w));
        }).slice(0, Math.max(1, Number(s.plSmartMax) || 3));
        let made = 0;
        for (const n of todo) {
            const their = String(n.record.text);
            let ctxText = '';
            try {
                const pu = n.record.reply && n.record.reply.parent && n.record.reply.parent.uri;
                if (pu) {
                    const g = await NS.xrpc('app.bsky.feed.getPosts', { params: { uris: [pu] } });
                    ctxText = g.posts && g.posts[0] && g.posts[0].record ? String(g.posts[0].record.text || '') : '';
                }
            } catch (e) {}
            let reply;
            try {
                reply = NS.gemClean(await NS.plGen(String(s.plSmartPersona) +
                    '\nقواعد: جملة أو جملتان، أقل من 200 حرف، بنفس لغة المعلّق، بلا هاشتاجات، لا تختلق معلومات أو وعوداً. ' +
                    'إن كان التعليق مسيئاً أو لا يستدعي رداً أو لا يمكنك الرد عليه بأمان فأجب بكلمة SKIP فقط.',
                    (ctxText ? `منشورك: ${ctxText}\n` : '') + `تعليق @${n.author.handle}: ${their}\n\nاكتب ردّك:`, { temp: 0.8, maxTokens: 512 }));
            } catch (e) { log('gemini-fail', '❌ رد ذكي: ' + e.message); break; }
            s.plRepliedUris = s.plRepliedUris.concat(n.uri).slice(-300);
            if (!reply || /^SKIP\b/i.test(reply)) continue;
            reply = clip(reply, 290);
            const rootRef = n.record.reply && n.record.reply.root ? n.record.reply.root : { uri: n.uri, cid: n.cid };
            const it = { id: uid('r'), uri: n.uri, cid: n.cid, rootUri: rootRef.uri, rootCid: rootRef.cid, handle: n.author.handle, their: their.slice(0, 200), reply };
            if (s.plSmartMode === 'auto') {
                if (!NS.dailyCheck('replies')) { log('limit', '⛔ حد الردود اليومي'); break; }
                if (s.dryRun) log('dry', `💬 (تجربة) رد على @${it.handle}: ${reply.slice(0, 40)}`);
                else { try { await postReply(it); } catch (e) { log('post-fail', '❌ ' + e.message); } }
                await NS.sleep(NS.rand(3000, 9000));
            } else s.plReplyQueue.push(it);
            made++;
        }
        s.plReplyQueue = s.plReplyQueue.slice(-30);
        NS.forceSaveSettings();
        if (NS.renderPlanner) NS.renderPlanner();
        return made;
    };

    /* ───────────────────────── التقرير الأسبوعي ───────────────────────── */
    NS.plBuildReport = async function () {
        const s = S();
        const posts = await NS.apiAuthorPosts(4);
        const now = Date.now();
        const ts = p => Date.parse(p.record && p.record.createdAt) || 0;
        const wk = posts.filter(p => now - ts(p) <= 7 * DAY), prev = posts.filter(p => now - ts(p) > 7 * DAY && now - ts(p) <= 14 * DAY);
        const sum = a => a.reduce((r, p) => ({ l: r.l + (p.likeCount || 0), r: r.r + (p.repostCount || 0), c: r.c + (p.replyCount || 0), sc: r.sc + NS.postScore(p) }), { l: 0, r: 0, c: 0, sc: 0 });
        const A = sum(wk), B = sum(prev);
        const avg = (x, n) => n ? (x.sc / n).toFixed(1) : '0';
        const sorted = wk.slice().sort((a, b) => NS.postScore(b) - NS.postScore(a));
        const byHour = {};
        wk.forEach(p => { const h = new Date(ts(p)).getHours(); (byHour[h] = byHour[h] || { s: 0, n: 0 }); byHour[h].s += NS.postScore(p); byHour[h].n++; });
        const hrs = Object.entries(byHour).map(([h, v]) => ({ h: +h, a: v.s / v.n })).sort((a, b) => b.a - a.a).slice(0, 3);
        const g = (s.growth || []).slice(-8);
        const gd = g.length > 1 ? g[g.length - 1].f - g[0].f : null;
        const L = [];
        L.push(`📊 تقرير آخر 7 أيام`);
        L.push(`المنشورات: ${wk.length}${prev.length || B.sc ? ` (الأسبوع السابق ${prev.length})` : ''}`);
        L.push(`❤️ ${A.l}  🔁 ${A.r}  💬 ${A.c}`);
        L.push(`متوسط التفاعل للمنشور: ${avg(A, wk.length)}${prev.length ? ` (السابق ${avg(B, prev.length)})` : ''}`);
        if (gd !== null) L.push(`المتابعون: ${g[g.length - 1].f} (${gd >= 0 ? '+' : ''}${gd})`);
        if (hrs.length) L.push('أفضل ساعات: ' + hrs.map(x => `${x.h}:00`).join('، '));
        if (sorted.length) {
            L.push('\n🏆 الأفضل:');
            sorted.slice(0, 3).forEach(p => L.push(`• (${NS.postScore(p)}) ${String(p.record.text).replace(/\s+/g, ' ').slice(0, 70)}`));
            if (sorted.length > 5) {
                L.push('\n📉 الأضعف:');
                sorted.slice(-2).forEach(p => L.push(`• (${NS.postScore(p)}) ${String(p.record.text).replace(/\s+/g, ' ').slice(0, 70)}`));
            }
        } else L.push('\nلا منشورات في هذا الأسبوع.');
        if (NS.hasSecret('gemTextKey') && sorted.length >= 3) {
            try {
                const adv = await NS.plGen('أنت محلل محتوى لحسابات التواصل. أجب بالعربية باختصار شديد.',
                    'هذه منشورات الأسبوع مرتبة من الأفضل للأضعف مع درجة تفاعلها:\n' +
                    sorted.map(p => `(${NS.postScore(p)}) ${String(p.record.text).replace(/\s+/g, ' ').slice(0, 120)}`).join('\n') +
                    '\n\nفي 3 نقاط قصيرة: ما الذي يميّز الأفضل؟ ثم اقترح 3 مواضيع للأسبوع القادم.', { temp: 0.6, maxTokens: 1024 });
                L.push('\n💡 اقتراحات:\n' + NS.gemClean(adv));
            } catch (e) { L.push('\n(تعذّرت الاقتراحات: ' + e.message + ')'); }
        }
        const text = L.join('\n');
        s.plReport = { t: now, text }; s.plReportLast = now;
        NS.forceSaveSettings();
        return text;
    };

    /* ───────────────────────── المنفّذ الدوري (داخل حلقة API) ───────────────────────── */
    let busy = false;
    NS.plTick = async function () {
        const s = S();
        if (busy || !NS.isLeader()) return 0;
        busy = true; let n = 0;
        try {
            const now = Date.now();
            if (s.plSmartMode !== 'off' && now - (Number(s.plSmartLast) || 0) >= Math.max(5, Number(s.plSmartEveryMin) || 15) * 60000) {
                try { n += await NS.plSmartRun(); } catch (e) { NS.captureError && NS.captureError(e, 'planner.smart'); log('gemini-fail', '❌ ردود ذكية: ' + e.message); }
            }
            if (s.plRecycleEn && now - (Number(s.plRecycleLast) || 0) >= Math.max(1, Number(s.plRecycleEveryDays) || 7) * DAY) {
                try { if (await NS.plRecycleRun()) n++; } catch (e) { NS.captureError && NS.captureError(e, 'planner.recycle'); log('gemini-fail', '❌ إعادة تدوير: ' + e.message); s.plRecycleLast = Date.now(); }
            }
            if (s.plReportEn && now - (Number(s.plReportLast) || 0) >= 7 * DAY) {
                try {
                    s.plReportLast = Date.now();
                    const txt = await NS.plBuildReport();
                    if (NS.notifyExternal) NS.notifyExternal(txt);
                    if (NS.renderPlanner) NS.renderPlanner();
                } catch (e) { NS.captureError && NS.captureError(e, 'planner.report'); }
            }
        } finally { busy = false; }
        return n;
    };
    const origTick = NS.apiTick;
    NS.apiTick = async function (myGen) {
        let n = await origTick.call(this, myGen);
        if (myGen !== NS.loopGeneration || S().paused) return n;
        return n + (await NS.plTick());
    };

    /* ═══════════════════════════ الواجهة ═══════════════════════════ */
    const WD = ['سبت', 'أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة'];
    let calMonth = new Date(); calMonth.setDate(1); calMonth.setHours(0, 0, 0, 0);
    let selDay = dkey(new Date());
    const root = () => document.querySelector('.b11-pane[data-p="planner"]');
    const $ = sel => { const r = root(); return r ? r.querySelector(sel) : null; };

    const sec = (title, color, inner, id) => `<div class="b11-section" style="border-color:${color};"><div class="b11-section-title" style="color:${color};">${title}</div>${inner}</div>`;
    const chk = (k, label) => `<label><input type="checkbox" data-k="${k}" data-kind="check" ${S()[k] ? 'checked' : ''}> ${label}</label>`;
    const num = (k, label, min, max) => `<label style="display:block;font-size:10px;">${label}<input type="number" data-k="${k}" data-kind="num" value="${esc(S()[k])}" min="${min}" max="${max}"></label>`;
    const txt = (k, label, ph) => `<label style="display:block;font-size:10px;">${label}<input type="text" data-k="${k}" data-kind="text" value="${esc(S()[k])}" placeholder="${esc(ph || '')}"></label>`;
    const area = (k, label, rows, ph) => `<label style="display:block;font-size:10px;">${label}</label><textarea class="b11-textarea" data-k="${k}" data-kind="text" rows="${rows}" placeholder="${esc(ph || '')}" style="font-family:inherit;">${esc(S()[k])}</textarea>`;
    const btn = (act, label, cls) => `<button class="b11-btn ${cls || 'gray'}" data-act="${act}">${label}</button>`;
    const hint = t => `<div style="font-size:9px;color:#94a3b8;line-height:1.5;">${t}</div>`;
    const box = id => `<div id="${id}" style="font-size:10px;background:#0a121e;padding:6px;border-radius:4px;margin:4px 0;line-height:1.6;white-space:pre-wrap;word-break:break-word;"></div>`;

    NS.buildPlannerPane = function () {
        const s = S();
        return `<div class="b11-pane" data-p="planner" style="display:none">
        ${sec('🗓️ تقويم المحتوى', '#0ea5e9', `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
                <button class="b11-btn gray" data-act="cal-next" style="width:auto;padding:4px 10px;">‹</button>
                <b id="pl-cal-title" style="font-size:12px;"></b>
                <button class="b11-btn gray" data-act="cal-prev" style="width:auto;padding:4px 10px;">›</button>
            </div>
            <div id="pl-cal"></div>
            ${hint('اسحب أي منشور مجدول (⏳) وأفلته على يوم آخر لنقله. انقر اليوم لعرض منشوراته.')}
            <div id="pl-day"></div>`)}
        ${sec('✨ دفعة أسبوعية (Gemini)', '#8b5cf6', `
            ${area('plTopics', '📌 المواضيع (سطر لكل موضوع):', 3, 'تصوير\nبرمجة\nإنتاجية')}
            <div class="b11-btn-row">${num('plCount', 'عدد المنشورات', 1, 21)}<label style="display:block;font-size:10px;">👤 الحساب<select data-k="plAccount" data-kind="int" id="pl-acc"></select></label></div>
            ${txt('plTone', '🎙️ النبرة:', 'ودّي، مباشر')}
            ${chk('plUseBest', '⏰ استخدم أفضل ساعاتي (من التحليل) عند الجدولة')}
            ${txt('plHours', 'ساعات احتياطية (0-23 مفصولة بفواصل):', '9,13,20')}
            ${box('pl-hours')}
            <div class="b11-btn-row">${btn('best-refresh', '🔄 حدّث أفضل ساعاتي')}${btn('batch-gen', '✨ ولّد الدفعة', 'purple')}</div>
            <div id="pl-drafts"></div>
            <div class="b11-btn-row">${btn('drafts-sched', '✅ جدولة المحدد', 'green')}${btn('drafts-clear', '🗑️ مسح المسودات', 'red')}</div>
            ${box('pl-batch-status')}`)}
        ${sec('🧩 القوالب وبنك الأفكار', '#eab308', `
            ${area('plTemplatesText', 'القوالب (سطر: الاسم | التعليمات):', 5)}
            ${area('plIdeas', '💡 بنك الأفكار (سطر لكل فكرة، تُستهلك في الدفعات):', 4)}
            ${btn('ideas-gen', '💡 اقترح 10 أفكار جديدة')}`)}
        ${sec('🧵 Thread من مقال/رابط', '#22c55e', `
            <input type="text" id="pl-url" placeholder="https://example.com/article" style="direction:ltr;">
            <div class="b11-btn-row"><input type="number" id="pl-url-n" value="4" min="2" max="8" title="عدد الأجزاء">${btn('thread-gen', '🧵 حوّل إلى Thread', 'green')}</div>
            ${hint('يُضاف إلى المسودات أعلاه. الأجزاء تُفصل بسطر ---. يحتاج السماح للسكربت بالوصول لموقع الرابط (يسأل Tampermonkey).')}`)}
        ${sec('🖼️ بطاقة صورة بقالب + ALT', '#f97316', `
            <div class="b11-btn-row"><label style="display:block;font-size:10px;">لون 1<input type="color" data-k="plCardBg1" data-kind="text" value="${esc(s.plCardBg1)}" style="width:100%;height:28px;"></label>
            <label style="display:block;font-size:10px;">لون 2<input type="color" data-k="plCardBg2" data-kind="text" value="${esc(s.plCardBg2)}" style="width:100%;height:28px;"></label></div>
            <div class="b11-btn-row"><label style="display:block;font-size:10px;">لون النص<input type="color" data-k="plCardFg" data-kind="text" value="${esc(s.plCardFg)}" style="width:100%;height:28px;"></label>
            ${txt('plCardBrand', 'توقيع أسفل البطاقة', '@handle')}</div>
            <canvas id="pl-card-prev" width="540" height="540" style="width:100%;max-width:270px;border-radius:8px;display:block;margin:4px auto;"></canvas>
            ${btn('card-prev', '👁️ معاينة')}
            ${chk('plAutoAlt', '♿ توليد نص بديل (ALT) تلقائياً للصور التي بلا وصف')}
            ${hint('زر 🖼️ بجانب كل مسودة ينشئ بطاقة من نصها وتُرفق عند الجدولة. الصور تبقى في ذاكرة هذا التبويب فقط (قيد قائم في النشر المجدول).')}`)}
        ${sec('🌐 قواعد النشر', '#14b8a6', `
            ${chk('plAdapt', '🪄 صياغة مختلفة لكل منصة في النشر المتقاطع (Gemini)')}
            ${chk('plUtm', '🔗 أضف UTM لروابط منشوراتي (ما عدا bsky.app)')}
            ${txt('plUtmCampaign', 'اسم الحملة (utm_campaign):', 'bluesky')}
            ${chk('plShorten', '✂️ اختصر الروابط عبر is.gd (يوفّر حروفاً)')}
            ${box('pl-links')}
            ${hint('عدّ النقرات: UTM يظهر في Google Analytics/تحليلات موقعك، وروابط is.gd لها صفحة إحصاءات عامة (🔎).')}`)}
        ${sec('♻️ إعادة تدوير الناجح', '#f59e0b', `
            ${chk('plRecycleEn', 'أعد نشر أفضل منشور قديم بصياغة جديدة')}
            <div class="b11-btn-row">${num('plRecycleEveryDays', 'كل كم يوم', 1, 90)}${num('plRecycleMinDays', 'أقدم من (يوم)', 1, 365)}</div>
            ${btn('recycle-now', '♻️ نفّذ الآن')}`)}
        ${sec('💬 ردود ذكية على التعليقات', '#ec4899', `
            <select data-k="plSmartMode" data-kind="text" id="pl-smart-mode">
                <option value="off" ${s.plSmartMode === 'off' ? 'selected' : ''}>متوقفة</option>
                <option value="approve" ${s.plSmartMode === 'approve' ? 'selected' : ''}>اقتراح وأنا أوافق (موصى به)</option>
                <option value="auto" ${s.plSmartMode === 'auto' ? 'selected' : ''}>رد تلقائي مباشر</option></select>
            ${area('plSmartPersona', 'شخصيتك/أسلوبك في الرد:', 3)}
            <div class="b11-btn-row">${num('plSmartEveryMin', 'كل كم دقيقة', 5, 240)}${num('plSmartMax', 'حد لكل دورة', 1, 10)}</div>
            ${btn('smart-now', '🔎 افحص التعليقات الآن')}
            <div id="pl-replies"></div>
            ${hint('يرد على الردود والإشارات الجديدة فقط (بعد التفعيل). يحترم الحد اليومي للردود ووضع التجربة وقائمة الكلمات المحظورة.')}`)}
        ${sec('📊 التقرير الأسبوعي', '#3b82f6', `
            ${chk('plReportEn', 'أنشئ التقرير تلقائياً كل أسبوع (ويُرسل لتنبيهاتك إن فعّلتها)')}
            ${btn('report-now', '📊 أنشئ التقرير الآن', 'blue')}
            ${box('pl-report')}`)}
        </div>`;
    };

    /* —— التقويم —— */
    function postsOfDay(k) {
        return (S().scheduledPosts || []).filter(p => dkey(new Date(p.time)) === k).sort((a, b) => a.time - b.time);
    }
    function renderCal() {
        const cal = $('#pl-cal'); if (!cal) return;
        const first = new Date(calMonth), off = (first.getDay() + 1) % 7;
        const dim = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
        const tk = dkey(new Date());
        $('#pl-cal-title').textContent = first.toLocaleDateString('ar-EG', { month: 'long', year: 'numeric' });
        let h = `<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:2px;margin-top:6px;direction:rtl;">` +
            WD.map(d => `<div style="text-align:center;font-size:9px;color:#64748b;">${d}</div>`).join('');
        for (let i = 0; i < off; i++) h += '<div></div>';
        for (let d = 1; d <= dim; d++) {
            const k = `${first.getFullYear()}-${pad(first.getMonth() + 1)}-${pad(d)}`;
            const ps = postsOfDay(k);
            const bd = k === selDay ? '#0ea5e9' : (k === tk ? '#22c55e' : '#1e293b');
            h += `<div data-day="${k}" style="min-height:44px;background:#0a121e;border:1px solid ${bd};border-radius:4px;padding:2px;font-size:9px;cursor:pointer;overflow:hidden;">
                <div style="color:#94a3b8;">${d}</div>` +
                ps.slice(0, 3).map(p => `<div ${p.posted ? '' : 'draggable="true"'} data-pid="${esc(p.id)}" title="${esc((p.text || '').slice(0, 80))}" style="background:${p.posted ? '#14532d' : '#1e3a8a'};border-radius:3px;margin-top:1px;padding:0 2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${p.posted ? '✓' : pad(new Date(p.time).getHours()) + ':'}${esc((p.text || '').slice(0, 6))}</div>`).join('') +
                (ps.length > 3 ? `<div style="color:#64748b;">+${ps.length - 3}</div>` : '') + '</div>';
        }
        cal.innerHTML = h + '</div>';
        renderDay();
    }
    function renderDay() {
        const el = $('#pl-day'); if (!el) return;
        const ps = postsOfDay(selDay);
        let h = `<div style="font-size:10px;color:#cbd5e1;margin:6px 0 2px;">📅 ${esc(selDay)} — ${ps.length} منشور</div>`;
        ps.forEach(p => {
            const d = new Date(p.time);
            h += `<div style="background:#0a121e;border:1px solid #1e293b;border-radius:5px;padding:5px;margin:3px 0;font-size:10px;">
                <div style="display:flex;gap:4px;align-items:center;"><span>${p.posted ? '✅' : '⏳'}</span>
                <input type="time" data-ptime="${esc(p.id)}" value="${pad(d.getHours())}:${pad(d.getMinutes())}" ${p.posted ? 'disabled' : ''} style="width:90px;padding:2px;font-size:10px;">
                <span style="flex:1"></span><button class="b11-btn red" data-act="day-del" data-id="${esc(p.id)}" style="width:auto;padding:3px 8px;">🗑️</button></div>
                <textarea class="b11-textarea" data-ptext="${esc(p.id)}" rows="2" ${p.posted ? 'disabled' : ''} style="font-family:inherit;">${esc(p.text)}</textarea></div>`;
        });
        h += `<div style="background:#0a121e;border:1px dashed #334155;border-radius:5px;padding:5px;margin:4px 0;">
            <textarea class="b11-textarea" id="pl-new-text" rows="2" placeholder="منشور جديد في هذا اليوم..." style="font-family:inherit;"></textarea>
            <div class="b11-btn-row"><input type="time" id="pl-new-time" value="12:00">${btn('day-add', '➕ أضف', 'green')}</div></div>`;
        el.innerHTML = h;
    }

    /* —— المسودات —— */
    function renderDrafts() {
        const el = $('#pl-drafts'); if (!el) return;
        const ds = S().plDrafts;
        if (!ds.length) { el.innerHTML = '<div style="color:#64748b;text-align:center;font-size:10px;padding:6px;">لا توجد مسودات</div>'; return; }
        el.innerHTML = ds.map(d => {
            const parts = splitParts(d.text), iss = NS.plCheck(d.text, d.id);
            const th = draftBlobs.has(d.id) ? `<img data-thumb="${esc(d.id)}" style="width:56px;height:56px;border-radius:4px;object-fit:cover;">` : '';
            return `<div style="background:#0a121e;border:1px solid #1e293b;border-radius:6px;padding:5px;margin:4px 0;font-size:10px;">
                <div style="display:flex;gap:6px;align-items:center;"><input type="checkbox" data-dsel="${esc(d.id)}" ${d.sel ? 'checked' : ''}>
                <span style="color:#a78bfa;">${esc(d.tpl || '')}</span><span style="color:#64748b;flex:1;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;">${esc(d.topic || '')}</span>
                <button class="b11-btn gray" data-act="draft-card" data-id="${esc(d.id)}" style="width:auto;padding:3px 7px;" title="بطاقة صورة">🖼️</button>
                <button class="b11-btn gray" data-act="draft-check" data-id="${esc(d.id)}" style="width:auto;padding:3px 7px;" title="فحص الروابط">🔍</button>
                <button class="b11-btn red" data-act="draft-del" data-id="${esc(d.id)}" style="width:auto;padding:3px 7px;">✕</button></div>
                <div style="display:flex;gap:6px;">${th}<textarea class="b11-textarea" data-dtext="${esc(d.id)}" rows="${Math.min(8, 2 + parts.length * 2)}" style="font-family:inherit;flex:1;">${esc(d.text)}</textarea></div>
                <div style="color:#94a3b8;">${parts.map(p => glen(p)).join(' / ')} حرف${iss.map(i => `<div style="color:${i.level === 'error' ? '#f87171' : '#fbbf24'};">${i.level === 'error' ? '⛔' : '⚠️'} ${esc(i.msg)}</div>`).join('')}<span id="pl-lc-${esc(d.id)}"></span></div></div>`;
        }).join('');
        el.querySelectorAll('img[data-thumb]').forEach(im => { try { im.src = URL.createObjectURL(draftBlobs.get(im.dataset.thumb)); } catch (e) {} });
    }

    function renderReplies() {
        const el = $('#pl-replies'); if (!el) return;
        const q = S().plReplyQueue;
        el.innerHTML = q.length ? q.map(it => `<div style="background:#0a121e;border:1px solid #1e293b;border-radius:6px;padding:5px;margin:4px 0;font-size:10px;">
            <div style="color:#94a3b8;">@${esc(it.handle)}: ${esc(it.their)}</div>
            <textarea class="b11-textarea" data-rtext="${esc(it.id)}" rows="2" style="font-family:inherit;">${esc(it.reply)}</textarea>
            <div class="b11-btn-row">${btn('reply-ok', '✅ أرسل', 'green').replace('data-act', `data-id="${esc(it.id)}" data-act`)}${btn('reply-no', '⏭️ تجاهل', 'gray').replace('data-act', `data-id="${esc(it.id)}" data-act`)}</div></div>`).join('')
            : '<div style="color:#64748b;font-size:10px;text-align:center;">لا ردود بانتظار الموافقة</div>';
    }
    function renderMisc() {
        const h = $('#pl-hours');
        if (h) { const b = NS.plBestHours(); h.textContent = '⏰ الساعات المستخدمة: ' + NS.plHours().map(x => x + ':00').join(' • ') + (S().plUseBest ? (b ? ' (من تحليلك)' : ' (لا تحليل بعد — الاحتياطية)') : ''); }
        const l = $('#pl-links');
        if (l) l.innerHTML = S().plLinks.length ? S().plLinks.slice(-5).reverse().map(x => `<div dir="ltr">${esc(x.short)} → <a href="https://is.gd/stats.php?url=${encodeURIComponent(x.short.replace(/^https?:\/\/is\.gd\//, ''))}" target="_blank" style="color:#60a5fa;">🔎 إحصاءات</a></div>`).join('') : 'لا روابط مختصرة بعد';
        const r = $('#pl-report'); if (r) r.textContent = S().plReport ? `(${new Date(S().plReport.t).toLocaleString('ar-EG')})\n${S().plReport.text}` : 'لم يُنشأ تقرير بعد';
        const a = $('#pl-acc');
        if (a && !a.options.length) {
            a.innerHTML = `<option value="-1">الحساب الحالي</option>` + (NS.profiles || []).map((p, i) => `<option value="${i}">${esc(p.name)}</option>`).join('');
            a.value = String(Number.isInteger(S().plAccount) ? S().plAccount : -1);
        }
    }
    NS.renderPlanner = function () { if (!root()) return; renderCal(); renderDrafts(); renderReplies(); renderMisc(); };

    const status = (id, msg, ok) => { const e = $('#' + id); if (e) { e.textContent = msg; e.style.color = ok === false ? '#f87171' : '#e2e8f0'; } };
    const busyBtn = async (b, label, fn) => {
        if (b.disabled) return;
        const old = b.textContent; b.disabled = true; b.textContent = '⏳ ' + label;
        try { await fn(); } finally { b.disabled = false; b.textContent = old; }
    };

    /* —— الأحداث (تفويض واحد) —— */
    NS.bindPlanner = function () {
        const r = root(); if (!r || r._bound) return; r._bound = true;
        const save = () => NS.saveSettings();

        r.addEventListener('input', e => {
            const t = e.target;
            if (t.dataset.k) {
                const k = t.dataset.k, kind = t.dataset.kind;
                if (kind === 'check') S()[k] = t.checked;
                else if (kind === 'num') { const v = parseFloat(t.value); if (!isNaN(v)) S()[k] = v; }
                else if (kind === 'int') S()[k] = parseInt(t.value);
                else S()[k] = t.value;
                save();
            } else if (t.dataset.dtext) {
                const d = S().plDrafts.find(x => x.id === t.dataset.dtext); if (d) { d.text = t.value; save(); }
            } else if (t.dataset.rtext) {
                const d = S().plReplyQueue.find(x => x.id === t.dataset.rtext); if (d) { d.reply = t.value; save(); }
            }
        });
        r.addEventListener('change', e => {
            const t = e.target;
            if (t.dataset.k) { if (t.dataset.k === 'plUseBest' || t.dataset.k === 'plHours') renderMisc(); NS.forceSaveSettings(); }
            if (t.dataset.dsel) { const d = S().plDrafts.find(x => x.id === t.dataset.dsel); if (d) { d.sel = t.checked; save(); } }
            if (t.dataset.dtext) renderDrafts();
            if (t.dataset.ptime || t.dataset.ptext) {
                const id = t.dataset.ptime || t.dataset.ptext, p = S().scheduledPosts.find(x => x.id === id);
                if (!p || p.posted) return;
                if (t.dataset.ptime) { const [hh, mm] = t.value.split(':').map(Number); const d = new Date(p.time); d.setHours(hh, mm, 0, 0); p.time = d.getTime(); }
                else p.text = t.value;
                NS.forceSaveSettings(); renderCal(); if (NS.renderScheduledPosts) NS.renderScheduledPosts();
            }
        });

        // سحب وإفلات
        let dragId = null;
        r.addEventListener('dragstart', e => { const c = e.target.closest && e.target.closest('[data-pid]'); if (c) { dragId = c.dataset.pid; try { e.dataTransfer.setData('text/plain', dragId); e.dataTransfer.effectAllowed = 'move'; } catch (x) {} } });
        r.addEventListener('dragover', e => { if (dragId && e.target.closest('[data-day]')) e.preventDefault(); });
        r.addEventListener('drop', e => {
            const cell = e.target.closest && e.target.closest('[data-day]');
            if (!cell || !dragId) return;
            e.preventDefault();
            const p = S().scheduledPosts.find(x => x.id === dragId); dragId = null;
            if (!p || p.posted) return;
            const [y, m, d] = cell.dataset.day.split('-').map(Number), old = new Date(p.time);
            const nt = new Date(y, m - 1, d, old.getHours(), old.getMinutes(), 0, 0).getTime();
            if (nt < Date.now() && !confirm('هذا الموعد في الماضي وسيُنشر فوراً. متابعة؟')) return;
            p.time = nt; p.retryAt = 0; selDay = cell.dataset.day;
            NS.forceSaveSettings(); renderCal(); if (NS.renderScheduledPosts) NS.renderScheduledPosts();
        });

        r.addEventListener('click', async e => {
            const cell = e.target.closest('[data-day]');
            if (cell && !e.target.closest('[data-act]') && !e.target.closest('input,textarea')) { selDay = cell.dataset.day; renderCal(); return; }
            const b = e.target.closest('[data-act]'); if (!b) return;
            const act = b.dataset.act, id = b.dataset.id, s = S();
            try {
                switch (act) {
                    case 'cal-prev': calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1); renderCal(); break;
                    case 'cal-next': calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1); renderCal(); break;
                    case 'day-del': {
                        const i = s.scheduledPosts.findIndex(p => p.id === id);
                        if (i >= 0 && confirm('حذف المنشور المجدول؟')) { NS.mediaBlobs.delete(id); s.scheduledPosts.splice(i, 1); NS.forceSaveSettings(); renderCal(); if (NS.renderScheduledPosts) NS.renderScheduledPosts(); }
                        break;
                    }
                    case 'day-add': {
                        const text = ($('#pl-new-text').value || '').trim(), tm = $('#pl-new-time').value || '12:00';
                        if (!text) return alert('اكتب نص المنشور');
                        const [y, m, d] = selDay.split('-').map(Number), [hh, mm] = tm.split(':').map(Number);
                        const iss = NS.plCheck(text).filter(i => i.level === 'error');
                        if (iss.length) return alert('⛔ ' + iss[0].msg);
                        s.scheduledPosts.push({ id: uid('pl_'), text, time: new Date(y, m - 1, d, hh, mm).getTime(), posted: false, hasMedia: false, mediaType: 'image', mediaAlt: '', accountIdx: Number.isInteger(s.plAccount) ? s.plAccount : -1 });
                        NS.forceSaveSettings(); renderCal(); if (NS.renderScheduledPosts) NS.renderScheduledPosts();
                        break;
                    }
                    case 'best-refresh': await busyBtn(b, 'تحليل', async () => { await NS.apiTopPosts(); renderMisc(); }); break;
                    case 'batch-gen': await busyBtn(b, 'جارٍ التوليد', async () => {
                        status('pl-batch-status', '⏳ يولّد Gemini المنشورات...');
                        const n = await NS.plGenerateBatch();
                        status('pl-batch-status', `✅ أُنشئت ${n} مسودة — راجعها ثم اضغط «جدولة المحدد»`); renderDrafts();
                    }); break;
                    case 'drafts-sched': {
                        const ids = s.plDrafts.filter(d => d.sel).map(d => d.id);
                        const res = NS.plScheduleDrafts(ids);
                        status('pl-batch-status', `✅ جُدول ${res.scheduled} منشور` + (res.blocked.length ? `\n⛔ لم يُجدول:\n${res.blocked.join('\n')}` : ''), !res.blocked.length);
                        renderCal(); renderDrafts(); if (NS.renderScheduledPosts) NS.renderScheduledPosts();
                        break;
                    }
                    case 'drafts-clear': if (confirm('مسح كل المسودات؟')) { s.plDrafts = []; draftBlobs.clear(); NS.forceSaveSettings(); renderDrafts(); } break;
                    case 'draft-del': s.plDrafts = s.plDrafts.filter(d => d.id !== id); draftBlobs.delete(id); NS.forceSaveSettings(); renderDrafts(); break;
                    case 'draft-card': await busyBtn(b, '', async () => {
                        const d = s.plDrafts.find(x => x.id === id); if (!d) return;
                        draftBlobs.set(id, await NS.plMakeCard(d.text)); renderDrafts();
                    }); break;
                    case 'draft-check': await busyBtn(b, '', async () => {
                        const d = s.plDrafts.find(x => x.id === id); if (!d) return;
                        const bad = await NS.plCheckLinks(d.text), el = $('#pl-lc-' + id);
                        if (el) el.innerHTML = bad.length ? `<div style="color:#f87171;">⛔ روابط معطلة: ${esc(bad.join(' ، '))}</div>` : '<div style="color:#4ade80;">✅ الروابط تعمل (أو لا روابط)</div>';
                    }); break;
                    case 'ideas-gen': await busyBtn(b, 'جارٍ التوليد', async () => {
                        const n = await NS.plSuggestIdeas();
                        const ta = r.querySelector('[data-k="plIdeas"]'); if (ta) ta.value = s.plIdeas;
                        alert(`✅ أُضيفت ${n} فكرة`);
                    }); break;
                    case 'thread-gen': await busyBtn(b, 'جارٍ التحويل', async () => {
                        const n = await NS.plThreadFromUrl($('#pl-url').value, $('#pl-url-n').value);
                        status('pl-batch-status', `✅ أُنشئ Thread من ${n} أجزاء في المسودات`); renderDrafts();
                    }); break;
                    case 'card-prev': await busyBtn(b, '', async () => {
                        const blob = await NS.plMakeCard('هذه معاينة لشكل بطاقة المنشور بالألوان التي اخترتها ✨');
                        const bmp = await createImageBitmap(blob), cv = $('#pl-card-prev');
                        cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
                    }); break;
                    case 'recycle-now': await busyBtn(b, 'جارٍ التنفيذ', async () => { const ok = await NS.plRecycleRun(); alert(ok ? '✅ تم (راجع السجل)' : 'لا شيء لإعادة تدويره الآن'); }); break;
                    case 'smart-now': await busyBtn(b, 'جارٍ الفحص', async () => {
                        if (s.plSmartMode === 'off') { alert('فعّل الوضع أولاً (اقتراح أو تلقائي)'); return; }
                        const n = await NS.plSmartRun(); alert(`تم — ${n} رد جديد`); renderReplies();
                    }); break;
                    case 'reply-ok': await busyBtn(b, '', async () => { await NS.plApproveReply(id); renderReplies(); }); break;
                    case 'reply-no': s.plReplyQueue = s.plReplyQueue.filter(x => x.id !== id); NS.forceSaveSettings(); renderReplies(); break;
                    case 'report-now': await busyBtn(b, 'جارٍ التحليل', async () => { await NS.plBuildReport(); renderMisc(); }); break;
                }
            } catch (err) {
                NS.captureError && NS.captureError(err, 'planner.' + act);
                alert('❌ ' + err.message);
            }
        });
        NS.renderPlanner();
    };

    /* —— إدراج التبويب في اللوحة —— */
    const origHTML = NS.buildDashboardHTML;
    NS.buildDashboardHTML = function () {
        let h = origHTML();
        h = h.replace('<button class="b11-tab" data-t="errors">', m => '<button class="b11-tab" data-t="planner">🗓️ مخطّط</button>' + m);
        h = h.replace('<div class="b11-pane" data-p="errors"', m => NS.buildPlannerPane() + m);
        return h;
    };
    const origBind = NS.bindDashboardEvents;
    NS.bindDashboardEvents = function (panel, mini) {
        origBind(panel, mini);
        NS.bindPlanner();
        document.querySelectorAll('.b11-tab[data-t="planner"]').forEach(t => {
            const prev = t.onclick;
            t.onclick = function () { if (prev) prev.apply(this, arguments); NS.renderPlanner(); };
        });
    };

    console.log('📦 planner محمّل');
})();
