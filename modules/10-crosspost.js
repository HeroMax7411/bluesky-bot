/* ═══════════════════ crosspost — النشر المتقاطع (v1.0.26) ═══════════════════ */
(function () {
    'use strict';
    const LS = window.__BSKY_LS;
    const NS = window.__BSKY;
    if (!NS) { console.error('❌ crosspost'); return; }

    const isVideo = (file, type) => type === 'video' || !!(file && file.type && file.type.indexOf('video/') === 0);
    const fileNameOf = (file, type) => {
        if (file && file.name) return file.name;
        const sub = String((file && file.type) || '').split('/')[1] || '';
        const ext = sub.replace(/[^a-z0-9]/gi, '') || (isVideo(file, type) ? 'mp4' : 'jpg');
        return (isVideo(file, type) ? 'video.' : 'image.') + ext;
    };
    const httpFail = async res => {
        const t = await res.text().catch(() => '');
        throw new Error('HTTP ' + res.status + ' ' + t.slice(0, 100));
    };

    // ── Telegram ──
    async function crossToTelegram(text, file, type) {
        // مفاتيح خاصة بالنشر، وإن غابت يُستخدم بوت التنبيهات المحفوظ
        const token = (await NS.getSecret('crossTgToken')) || (await NS.getSecret('tgToken'));
        const chat = (await NS.getSecret('crossTgChat')) || (await NS.getSecret('tgChat'));
        if (!token || !chat) throw new Error('بيانات Telegram مفقودة');
        if (!/^[0-9]+:[A-Za-z0-9_-]+$/.test(token)) throw new Error('Token غير صالح');
        const base = `https://api.telegram.org/bot${token}/`;

        if (file) {
            const vid = isVideo(file, type);
            const fd = new FormData();
            fd.append('chat_id', chat);
            fd.append(vid ? 'video' : 'photo', file, fileNameOf(file, type));
            fd.append('caption', String(text || '').slice(0, 1024));
            const res = await NS.http(base + (vid ? 'sendVideo' : 'sendPhoto'), { method: 'POST', body: fd });
            if (!res.ok) await httpFail(res);
            return true;
        }
        const res = await NS.http(base + 'sendMessage', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: chat, text: String(text || '').slice(0, 4096) })
        });
        if (!res.ok) await httpFail(res);
        return true;
    }

    // ── Mastodon ──
    async function crossToMastodon(text, file, type, alt) {
        const instance = String(NS.state.mastodonInstance || '').trim().replace(/\/+$/, '');
        const token = await NS.getSecret('mastodonToken');
        if (!instance || !token) throw new Error('بيانات Mastodon مفقودة');
        if (!/^https:\/\//i.test(instance)) throw new Error('عنوان النسخة يجب أن يبدأ بـ https://');
        const auth = { 'Authorization': 'Bearer ' + token };

        const mediaIds = [];
        if (file) {
            const fd = new FormData();
            fd.append('file', file, fileNameOf(file, type));
            if (alt) fd.append('description', String(alt).slice(0, 1500));
            const m = await NS.http(instance + '/api/v2/media', { method: 'POST', headers: auth, body: fd });
            if (!m.ok) await httpFail(m);
            const md = await m.json();
            if (!md || !md.id) throw new Error('استجابة رفع الوسائط غير صالحة');
            mediaIds.push(md.id);
            if (m.status === 202) { // معالجة غير متزامنة (الفيديو)
                let ready = false;
                for (let i = 0; i < 12 && !ready; i++) {
                    await NS.sleep(5000);
                    const p = await NS.http(`${instance}/api/v1/media/${md.id}`, { headers: auth });
                    ready = p.status === 200;
                }
                if (!ready) throw new Error('انتهت مهلة معالجة الوسائط');
            }
        }

        const body = { status: String(text || '').slice(0, 5000), visibility: 'public' };
        if (mediaIds.length) body.media_ids = mediaIds;
        const res = await NS.http(instance + '/api/v1/statuses', {
            method: 'POST',
            headers: Object.assign({ 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() }, auth),
            body: JSON.stringify(body)
        });
        if (!res.ok) await httpFail(res);
        return true;
    }

    // ── Tumblr (OAuth 1.0a HMAC-SHA1) ──
    async function hmacSha1Base64(key, data) {
        const enc = new TextEncoder();
        const cryptoKey = await crypto.subtle.importKey(
            'raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
        const sig = await crypto.subtle.sign('HMAC', cryptoKey, enc.encode(data));
        let bin = '';
        for (const b of new Uint8Array(sig)) bin += String.fromCharCode(b);
        return btoa(bin);
    }
    const oauthEnc = s => encodeURIComponent(String(s))
        .replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());

    async function crossToTumblr(text, file, type) {
        const blog = String(NS.state.tumblrBlogName || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').replace(/\.tumblr\.com$/i, '');
        const ck = await NS.getSecret('tumblrConsumerKey');
        const cs = await NS.getSecret('tumblrConsumerSecret');
        const tk = await NS.getSecret('tumblrToken');
        const ts = await NS.getSecret('tumblrTokenSecret');
        if (!blog || !ck || !cs || !tk || !ts) throw new Error('بيانات Tumblr مفقودة');

        if (file && isVideo(file, type)) {
            NS.pushLog('crosspost-info', 'ℹ️ Tumblr: الفيديو غير مدعوم هنا — نُشر النص فقط');
            file = null;
        }

        const url = `https://api.tumblr.com/v2/blog/${blog}.tumblr.com/post`;
        const oauthParams = {
            oauth_consumer_key: ck,
            oauth_nonce: crypto.randomUUID().replace(/-/g, ''),
            oauth_signature_method: 'HMAC-SHA1',
            oauth_timestamp: String(Math.floor(Date.now() / 1000)),
            oauth_token: tk,
            oauth_version: '1.0'
        };
        const sign = async baseParams => {
            const ps = Object.keys(baseParams).sort()
                .map(k => oauthEnc(k) + '=' + oauthEnc(baseParams[k])).join('&');
            const base = ['POST', oauthEnc(url), oauthEnc(ps)].join('&');
            return hmacSha1Base64(oauthEnc(cs) + '&' + oauthEnc(ts), base);
        };
        const header = () => 'OAuth ' + Object.keys(oauthParams)
            .map(k => oauthEnc(k) + '="' + oauthEnc(oauthParams[k]) + '"').join(', ');

        let res;
        if (file) {
            const fd = new FormData();
            fd.append('type', 'photo');
            fd.append('data', file, fileNameOf(file, type));
            fd.append('caption', String(text || '').slice(0, 2000));
            // multipart → معاملات الجسم لا تدخل في التوقيع
            oauthParams.oauth_signature = await sign(oauthParams);
            res = await NS.http(url, { method: 'POST', headers: { Authorization: header() }, body: fd });
        } else {
            const bodyParams = { type: 'text', body: String(text || '').slice(0, 4000) };
            // form-urlencoded → معاملات الجسم تدخل في التوقيع
            oauthParams.oauth_signature = await sign(Object.assign({}, oauthParams, bodyParams));
            res = await NS.http(url, {
                method: 'POST',
                headers: { Authorization: header(), 'Content-Type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams(bodyParams).toString()
            });
        }
        if (!res.ok) await httpFail(res);
        return true;
    }

    // ── Facebook Page ──
    async function crossToFacebook(text, file, type) {
        const pageId = String(NS.state.facebookPageId || '').trim();
        const token = await NS.getSecret('facebookPageToken');
        if (!pageId || !token) throw new Error('بيانات Facebook مفقودة');
        const page = encodeURIComponent(pageId);

        if (file) {
            const vid = isVideo(file, type);
            const fd = new FormData();
            fd.append('source', file, fileNameOf(file, type));
            fd.append(vid ? 'description' : 'caption', String(text || '').slice(0, 5000));
            fd.append('access_token', token);
            const res = await NS.http(`https://graph.facebook.com/v19.0/${page}/${vid ? 'videos' : 'photos'}`, {
                method: 'POST', body: fd
            });
            if (!res.ok) await httpFail(res);
            return true;
        }
        const res = await NS.http(`https://graph.facebook.com/v19.0/${page}/feed`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: String(text || '').slice(0, 63206), access_token: token })
        });
        if (!res.ok) await httpFail(res);
        return true;
    }

    // ── الواجهة العامة ──
    // targets: منصات تُنشر حتى لو النشر المتقاطع العام مغلق (مثل ['Telegram','Mastodon'])
    // captionless: بدون نص مرفق مع الصورة للمنصات المحددة في targets (النص مكتوب على البطاقة)
    NS.crossPost = async function ({ text, mediaFile, mediaType, mediaAlt, texts, targets, captionless }) {
        const s = NS.state;
        const tg = Array.isArray(targets) ? targets : [];
        if (!s.crossPostEnabled && !tg.length) return {};
        const firstPart = String(text || '').split(/\n[ \t]*---[ \t]*\n/)[0].trim();
        if (!firstPart && !mediaFile) return {};

        const tx = k => (captionless && mediaFile && tg.includes(k)) ? '' : String((texts && texts[k]) || firstPart);   // نص مخصّص لكل منصة (اختياري)
        const on = k => (s.crossPostEnabled && s['crossPost' + k]) || tg.includes(k);
        const tasks = [];
        const results = {};
        const run = (key, fn) => {
            tasks.push((async () => {
                try { await fn(); results[key] = true; NS.pushLog('crosspost', `✅ ${key}`); }
                catch (e) { results[key] = false; NS.pushLog('crosspost-fail', `❌ ${key}: ${e.message}`); }
            })());
        };

        if (on('Telegram')) run('Telegram', () => crossToTelegram(tx('Telegram'), mediaFile, mediaType));
        if (on('Mastodon')) run('Mastodon', () => crossToMastodon(tx('Mastodon'), mediaFile, mediaType, mediaAlt));
        if (s.crossPostTumblr)   run('Tumblr',   () => crossToTumblr(tx('Tumblr'), mediaFile, mediaType));
        if (on('Facebook')) run('Facebook', () => crossToFacebook(tx('Facebook'), mediaFile, mediaType));

        await Promise.all(tasks);
        return results;
    };

    console.log('📦 crosspost محمّل');
})();

