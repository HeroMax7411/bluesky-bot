/* ═══════════════════ navigator — التنقّل الآلي ═══════════════════ */
(function () {
    'use strict';
    const LS = window.__BSKY_LS;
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
        if (!NS.IS_BSKY) return;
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


