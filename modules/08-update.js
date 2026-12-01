/* ═══════════════════ update ═══════════════════ */
(function () {
    'use strict';
    const LS = window.__BSKY_LS;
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
        try { LS.setItem(LAST_CHECK_KEY, Date.now().toString()); } catch (e) {}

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
        const lastCheck = parseInt(LS.getItem(LAST_CHECK_KEY) || '0', 10);
        if (Date.now() - lastCheck >= AUTO_CHECK_INTERVAL) setTimeout(() => NS.checkForUpdate(true), 30000);
        setInterval(() => {
            if (NS.state.autoUpdateCheck === false) return;
            const last = parseInt(LS.getItem(LAST_CHECK_KEY) || '0', 10);
            if (Date.now() - last >= AUTO_CHECK_INTERVAL) NS.checkForUpdate(true);
        }, 6 * 60 * 60 * 1000);
    };

    NS.checkUpdateOnInstall = function () {
        const last = parseInt(LS.getItem(LAST_CHECK_KEY) || '0', 10);
        if (last === 0) setTimeout(() => NS.checkForUpdate(true), 60000);
    };

    console.log('📦 update محمّل - v' + NS.version);
})();


