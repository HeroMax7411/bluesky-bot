/* ═══════════════════ crosspost — النشر المتعدد (v1.0.26) ═══════════════════
   كل منشور يُنشر بنجاح على بلو سكاي يُنشر أيضاً على:
   Telegram (قناة/مجموعة) • Mastodon • Tumblr • Facebook (صفحة Page)
   الوحدة مستقلة: تعمل سواء حُمّلت بـ @require أو لُصقت داخل الملف الواحد.
   ═══════════════════════════════════════════════════════════════════════ */
(function () {
    'use strict';
    const NS = window.__BSKY;
    if (!NS || NS._xpLoaded) return;
    NS._xpLoaded = true;

    /* ───────── الإعدادات الافتراضية ───────── */
    const DEFAULTS = {
        xpEnabled: false,
        xpTelegram: false, xpMastodon: false, xpTumblr: false, xpFacebook: false,
        xpTgChannel: '',                       // @channelname أو رقم المحادثة
        xpMastoInstance: 'https://mastodon.social',
        xpTumblrBlog: '',                      // myblog أو myblog.tumblr.com
        xpFbPageId: ''                         // رقم الصفحة (Page ID)
    };
    Object.keys(DEFAULTS).forEach(k => {
        if (NS.defaultState && !(k in NS.defaultState)) NS.defaultState[k] = DEFAULTS[k];
        if (NS.state[k] === undefined) NS.state[k] = DEFAULTS[k];
    });

    /* ───────── فك تشفير الأسرار (نفس مفتاح الـ vault، صيغة V2) ───────── */
    const b64ToU8 = b64 => { const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return u8; };
    let keyP = null;
    const getKey = () => {
        if (!keyP) keyP = (async () => {
            const dk = b64ToU8(localStorage.getItem('bsky_device_key_v2') || '');
            const salt = b64ToU8(localStorage.getItem('bsky_vault_salt_v2') || '');
            if (!dk.length || !salt.length) throw new Error('مفتاح التشفير غير موجود — احفظ سراً واحداً أولاً');
            const base = await crypto.subtle.importKey('raw', dk, 'PBKDF2', false, ['deriveKey']);
            return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 250000, hash: 'SHA-256' },
                base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
        })();
        return keyP;
    };
    const secret = async name => {
        const enc = (NS.state.secrets || {})[name];
        if (!enc || !enc.startsWith('V2:')) return '';
        try {
            const all = b64ToU8(enc.slice(3));
            const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, await getKey(), all.slice(12));
            return new TextDecoder().decode(pt);
        } catch (e) { return ''; }
    };

    /* ───────── أدوات ───────── */
    const glen = t => [...String(t)].length;
    const clip = (t, max) => { const a = [...String(t)]; return a.length <= max ? String(t) : a.slice(0, max - 1).join('') + '…'; };
    const check = async (r, name) => {
        if (r.ok) return;
        const t = await r.text().catch(() => '');
        throw new Error(`${name}: HTTP ${r.status} ${String(t).slice(0, 140)}`);
    };
    const hashtagsOf = text => Array.from(new Set((String(text).match(/(?:^|\s)#([^\s#.,;:!?'"()\[\]{}،؛]+)/g) || [])
        .map(x => x.trim().replace(/^#/, '')))).slice(0, 30);

    /* ───────── Telegram ───────── */
    async function sendTelegram(ctx) {
        const token = (await secret('xpTg')) || (await secret('tgToken'));
        const chat = String(NS.state.xpTgChannel || '').trim();
        if (!token || !chat) throw new Error('Telegram: التوكن أو القناة ناقصة');
        if (!/^[0-9]+:[A-Za-z0-9_-]+$/.test(token)) throw new Error('Telegram: توكن غير صالح');
        const base = `https://api.telegram.org/bot${token}/`;
        const full = ctx.parts.join('\n\n');
        if (ctx.file) {
            const video = ctx.mediaType === 'video';
            const fd = new FormData();
            fd.append('chat_id', chat);
            fd.append(video ? 'video' : 'photo', ctx.file, ctx.file.name || (video ? 'video.mp4' : 'image.jpg'));
            fd.append('caption', clip(full, 1024));
            await check(await NS.http(base + (video ? 'sendVideo' : 'sendPhoto'), { method: 'POST', body: fd }), 'Telegram');
            if (glen(full) > 1024) {
                await check(await NS.http(base + 'sendMessage', { method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ chat_id: chat, text: clip(full, 4096) }) }), 'Telegram');
            }
        } else {
            await check(await NS.http(base + 'sendMessage', { method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ chat_id: chat, text: clip(full, 4096) }) }), 'Telegram');
        }
    }

    /* ───────── Mastodon ───────── */
    async function sendMastodon(ctx) {
        const token = await secret('xpMasto');
        const inst = String(NS.state.xpMastoInstance || '').trim().replace(/\/+$/, '');
        if (!token) throw new Error('Mastodon: التوكن ناقص');
        if (!/^https:\/\/[^\s/]+$/.test(inst)) throw new Error('Mastodon: رابط الـ instance غير صالح (يبدأ بـ https://)');
        const auth = { Authorization: 'Bearer ' + token };
        let mediaId = null;
        if (ctx.file) {
            const fd = new FormData();
            fd.append('file', ctx.file, ctx.file.name || 'media');
            if (ctx.alt) fd.append('description', String(ctx.alt).slice(0, 1400));
            const r = await NS.http(inst + '/api/v2/media', { method: 'POST', headers: auth, body: fd });
            if (r.status !== 202) await check(r, 'Mastodon(media)');
            mediaId = (await r.json()).id;
            if (r.status === 202) await NS.sleep(5000); // معالجة الفيديو
        }
        let parent = null;
        for (let i = 0; i < ctx.parts.length; i++) {
            const body = { status: clip(ctx.parts[i], 500), visibility: 'public' };
            if (i === 0 && mediaId) body.media_ids = [mediaId];
            if (parent) body.in_reply_to_id = parent;
            const r = await NS.http(inst + '/api/v1/statuses', { method: 'POST',
                headers: Object.assign({}, auth, { 'Content-Type': 'application/json',
                    'Idempotency-Key': Date.now() + '-' + Math.random().toString(36).slice(2) }),
                body: JSON.stringify(body) });
            await check(r, 'Mastodon');
            parent = (await r.json()).id;
            if (i < ctx.parts.length - 1) await NS.sleep(800);
        }
    }

    /* ───────── Tumblr (NPF + OAuth2 Bearer) ───────── */
    async function sendTumblr(ctx) {
        const token = await secret('xpTumblr');
        let blog = String(NS.state.xpTumblrBlog || '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
        if (!token || !blog) throw new Error('Tumblr: التوكن أو اسم المدونة ناقص');
        const full = ctx.parts.join('\n\n');
        const tags = hashtagsOf(full).join(',');
        const url = `https://api.tumblr.com/v2/blog/${encodeURIComponent(blog)}/posts`;
        const auth = { Authorization: 'Bearer ' + token };
        const isImg = ctx.file && ctx.mediaType !== 'video';
        let r;
        if (isImg) {
            const content = [
                { type: 'image', media: [{ type: ctx.file.type || 'image/jpeg', identifier: 'img1' }], alt_text: String(ctx.alt || '').slice(0, 400) },
                { type: 'text', text: full }
            ];
            const fd = new FormData();
            fd.append('json', JSON.stringify({ content, tags, state: 'published' }));
            fd.append('img1', ctx.file, ctx.file.name || 'image.jpg');
            r = await NS.http(url, { method: 'POST', headers: auth, body: fd });
        } else {
            r = await NS.http(url, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, auth),
                body: JSON.stringify({ content: [{ type: 'text', text: full }], tags, state: 'published' }) });
        }
        await check(r, 'Tumblr');
    }

    /* ───────── Facebook Page (Graph API) ───────── */
    async function sendFacebook(ctx) {
        const token = await secret('xpFb');
        const page = String(NS.state.xpFbPageId || '').trim();
        if (!token || !page) throw new Error('Facebook: توكن الصفحة أو رقمها ناقص');
        const full = ctx.parts.join('\n\n');
        const base = 'https://graph.facebook.com/' + encodeURIComponent(page);
        if (ctx.file && ctx.mediaType !== 'video') {
            const fd = new FormData();
            fd.append('access_token', token);
            fd.append('caption', full);
            fd.append('source', ctx.file, ctx.file.name || 'image.jpg');
            await check(await NS.http(base + '/photos', { method: 'POST', body: fd }), 'Facebook');
        } else {
            const p = new URLSearchParams();
            p.set('access_token', token);
            p.set('message', full);
            const link = (full.match(/https?:\/\/[^\s<>"']+/) || [])[0];
            if (link) p.set('link', link.replace(/[.,;:!?)\]}،؛]+$/, ''));
            await check(await NS.http(base + '/feed', { method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: p.toString() }), 'Facebook');
        }
    }

    const PLATFORMS = [
        { name: 'Telegram', key: 'xpTelegram', fn: sendTelegram },
        { name: 'Mastodon', key: 'xpMastodon', fn: sendMastodon },
        { name: 'Tumblr', key: 'xpTumblr', fn: sendTumblr },
        { name: 'Facebook', key: 'xpFacebook', fn: sendFacebook }
    ];
    NS.xpActive = () => PLATFORMS.filter(p => NS.state[p.key]);

    /* ───────── التنفيذ ───────── */
    NS.crossPost = async function (post, file) {
        const active = NS.xpActive();
        if (!active.length) return [];
        let parts = String(post.text || '').split(/\n[ \t]*---[ \t]*\n/).map(t => t.trim()).filter(Boolean);
        if (!parts.length) parts = [''];
        parts[0] = NS.appendHashtags ? NS.appendHashtags(parts[0]) : parts[0];
        // رابط الاقتباس / البطاقة الخارجية: نضيفه كنص للمنصات الأخرى
        const extra = [post.quoteUrl, post.external && post.external.uri].filter(u => u && !parts.join('\n').includes(u));
        if (extra.length) parts[0] += '\n\n' + extra.join('\n');
        const ctx = { parts, file: file || null, mediaType: post.mediaType, alt: post.mediaAlt || '', post };

        const results = await Promise.all(active.map(async p => {
            try { await p.fn(ctx); NS.pushLog('xpost', `🌐 ${p.name} ✅`); return { name: p.name, ok: true }; }
            catch (e) {
                NS.pushLog('xpost-fail', `❌ ${p.name}: ${e.message}`);
                return { name: p.name, ok: false, error: e.message };
            }
        }));
        const ok = results.filter(r => r.ok).length;
        NS.notify('نشر متعدد', `${ok}/${results.length} منصة`);
        return results;
    };

    /* ───────── الربط مع النشر الأصلي ───────── */
    const origPublish = NS.publishScheduledPost;
    NS.publishScheduledPost = async function (post) {
        const xp = !!(post && !post.noCross && NS.state.xpEnabled && NS.xpActive().length);
        // المرفق يُحذف من الذاكرة بعد نجاح النشر الأصلي، لذا نأخذه قبل ذلك
        const file = xp && post.hasMedia && post.id ? (NS.mediaBlobs.get(post.id) || null) : null;
        const ok = await origPublish.apply(this, arguments);
        if (ok && xp) NS.crossPost(post, file).catch(e => NS.captureError(e, 'crosspost'));
        return ok;
    };

    /* ───────── الواجهة (أول قسم في تبويب 📡 محتوى) ───────── */
    const origHTML = NS.buildDashboardHTML;
    NS.buildDashboardHTML = function () {
        const s = NS.state, esc = NS.esc;
        const chk = (id, key, label) => `<label><input type="checkbox" id="${id}" ${s[key] ? 'checked' : ''}> ${label}</label>`;
        const txt = (id, key, ph) => `<input type="text" id="${id}" value="${esc(s[key])}" placeholder="${ph}" autocomplete="off">`;
        const pw = (id, ph) => `<input type="password" id="${id}" placeholder="${ph}" autocomplete="new-password">`;
        const hint = t => `<div style="font-size:9px;color:#94a3b8;line-height:1.5;">${t}</div>`;
        const section = `
            <div class="b11-section" style="border:1px solid #0085ff;">
                <div class="b11-section-title" style="color:#38bdf8;">🌐 النشر المتعدد (بلو سكاي + منصات أخرى)</div>
                ${chk('b11-xp-en', 'xpEnabled', 'تفعيل: كل منشور يُنشر على بلو سكاي يُنشر أيضاً على المنصات المفعّلة')}
                ${hint('يعمل على المنشورات المجدولة والدورية والتقويم والـ RSS. يُنشر على المنصات الأخرى بعد نجاح النشر على بلو سكاي.')}

                <div class="b11-section-title" style="margin-top:8px;color:#38bdf8;">✈️ Telegram</div>
                ${chk('b11-xp-tg', 'xpTelegram', 'نشر على قناة/مجموعة')}
                ${txt('b11-xp-tgch', 'xpTgChannel', '@channelname أو رقم المحادثة')}
                ${pw('b11-xp-tgtoken', 'Bot Token (فارغ = نفس توكن التنبيهات)')}
                ${hint('أضف البوت كمشرف (Admin) في القناة.')}

                <div class="b11-section-title" style="margin-top:8px;color:#a78bfa;">🐘 Mastodon</div>
                ${chk('b11-xp-ma', 'xpMastodon', 'تفعيل')}
                ${txt('b11-xp-mainst', 'xpMastoInstance', 'https://mastodon.social')}
                ${pw('b11-xp-matoken', 'Access Token')}
                ${hint('Settings ← Development ← New application (صلاحية write:statuses و write:media). لو الـ instance غير mastodon.social ستطلب منك Tampermonkey السماح بالنطاق — اختر Always allow.')}

                <div class="b11-section-title" style="margin-top:8px;color:#60a5fa;">📘 Tumblr</div>
                ${chk('b11-xp-tu', 'xpTumblr', 'تفعيل')}
                ${txt('b11-xp-tublog', 'xpTumblrBlog', 'اسم المدونة: myblog')}
                ${pw('b11-xp-tutoken', 'OAuth2 Access Token')}
                ${hint('الفيديو يُنشر نصاً فقط على Tumblr.')}

                <div class="b11-section-title" style="margin-top:8px;color:#3b82f6;">👍 Facebook (صفحة Page فقط)</div>
                ${chk('b11-xp-fb', 'xpFacebook', 'تفعيل')}
                ${txt('b11-xp-fbpage', 'xpFbPageId', 'رقم الصفحة Page ID')}
                ${pw('b11-xp-fbtoken', 'Page Access Token')}
                ${hint('فيسبوك لا يسمح بالنشر على الحساب الشخصي عبر API — الصفحات فقط. الفيديو يُنشر نصاً فقط.')}

                <div id="b11-xp-status" style="font-size:10px;color:#94a3b8;margin:6px 0;"></div>
                <div class="b11-btn-row">
                    <button id="b11-xp-save" class="b11-btn blue">💾 حفظ الأسرار مشفّرة</button>
                    <button id="b11-xp-test" class="b11-btn gray">🧪 اختبار النشر</button>
                </div>
            </div>`;
        const marker = '<div class="b11-pane" data-p="content" style="display:none">';
        return origHTML().replace(marker, () => marker + section);
    };

    const origBind = NS.bindDashboardEvents;
    NS.bindDashboardEvents = function (panel, mini) {
        origBind(panel, mini);
        const $ = id => document.getElementById(id);
        [['b11-xp-en', 'xpEnabled'], ['b11-xp-tg', 'xpTelegram'], ['b11-xp-ma', 'xpMastodon'],
         ['b11-xp-tu', 'xpTumblr'], ['b11-xp-fb', 'xpFacebook']].forEach(([id, k]) => {
            const el = $(id); if (el) el.onchange = e => { NS.state[k] = e.target.checked; NS.saveSettings(); };
        });
        [['b11-xp-tgch', 'xpTgChannel'], ['b11-xp-mainst', 'xpMastoInstance'],
         ['b11-xp-tublog', 'xpTumblrBlog'], ['b11-xp-fbpage', 'xpFbPageId']].forEach(([id, k]) => {
            const el = $(id);
            if (el) { el.oninput = e => { NS.state[k] = e.target.value.trim(); NS.saveSettings(); }; el.onblur = () => NS.forceSaveSettings(); }
        });
        const status = () => {
            const el = $('b11-xp-status');
            if (!el) return;
            const f = n => NS.hasSecret(n) ? '✅' : '—';
            el.innerText = `الأسرار المحفوظة — Telegram: ${NS.hasSecret('xpTg') ? '✅' : (NS.hasSecret('tgToken') ? '↪️ توكن التنبيهات' : '—')} | Mastodon: ${f('xpMasto')} | Tumblr: ${f('xpTumblr')} | Facebook: ${f('xpFb')}`;
        };
        status();
        const save = $('b11-xp-save');
        if (save) save.onclick = async () => {
            const map = { 'b11-xp-tgtoken': 'xpTg', 'b11-xp-matoken': 'xpMasto', 'b11-xp-tutoken': 'xpTumblr', 'b11-xp-fbtoken': 'xpFb' };
            for (const [id, name] of Object.entries(map)) {
                const el = $(id);
                if (el && el.value.trim()) { await NS.setSecret(name, el.value.trim()); el.value = ''; }
            }
            status();
        };
        const test = $('b11-xp-test');
        if (test) test.onclick = async () => {
            if (!NS.xpActive().length) { alert('فعّل منصة واحدة على الأقل'); return; }
            if (!confirm('سيُنشر منشور اختبار حقيقي على المنصات المفعّلة (بدون بلو سكاي). متابعة؟')) return;
            test.disabled = true; test.innerText = '⏳...';
            try {
                const res = await NS.crossPost({ text: '✅ اختبار النشر المتعدد — ' + new Date().toLocaleString('ar-EG') }, null);
                alert(res.map(r => `${r.ok ? '✅' : '❌'} ${r.name}${r.ok ? '' : '\n   ' + r.error}`).join('\n'));
            } catch (e) { alert('❌ ' + e.message); }
            test.disabled = false; test.innerText = '🧪 اختبار النشر';
        };
    };

    console.log('📦 crosspost محمّل - v' + NS.version);
})();
