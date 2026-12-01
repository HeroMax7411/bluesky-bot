/* ═══════════════════ vault — التشفير وإدارة الجلسات ═══════════════════ */
(function () {
    'use strict';
    const LS = window.__BSKY_LS;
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
            const v = LS.getItem(name);
            if (v) return b64ToU8(v);
            const arr = new Uint8Array(len);
            crypto.getRandomValues(arr);
            LS.setItem(name, u8ToB64(arr));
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
    NS.getSecret = async function (name) {
        const v = NS.state.secrets && NS.state.secrets[name];
        if (!v) return '';
        return await _decrypt(v);
    };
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


