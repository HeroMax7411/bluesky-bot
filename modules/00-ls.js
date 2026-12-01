/* ═══════════════════ LS — تخزين مشترك بين المواقع ═══════════════════
   localStorage منفصل لكل موقع، لذلك نستخدم GM_getValue/GM_setValue
   حتى تظهر نفس الإعدادات والمفاتيح المشفّرة على bsky.app و Facebook و Tumblr و Mastodon.
   أول مرة: تُرحَّل البيانات القديمة تلقائياً من localStorage (افتح bsky.app مرة واحدة بعد التحديث). */
const LS = (() => {
    const hasG = typeof GM_getValue === 'function';
    const hasS = typeof GM_setValue === 'function';
    const ls = () => { try { return window.localStorage; } catch (e) { return null; } };
    return {
        getItem(k) {
            if (!hasG) { const l = ls(); try { return l ? l.getItem(k) : null; } catch (e) { return null; } }
            let v = GM_getValue(k, null);
            if (v === null || v === undefined) {
                let old = null;
                try { const l = ls(); old = l ? l.getItem(k) : null; } catch (e) { old = null; }
                if (old !== null && hasS) { try { GM_setValue(k, old); } catch (e) {} }
                return old;
            }
            return v;
        },
        setItem(k, v) {
            if (hasS) { try { GM_setValue(k, String(v)); } catch (e) {} }
            try { const l = ls(); if (l) l.setItem(k, v); } catch (e) {}
        },
        removeItem(k) {
            try { if (typeof GM_setValue === 'function') GM_setValue(k, null); } catch (e) {}
            try { const l = ls(); if (l) l.removeItem(k); } catch (e) {}
        }
    };
})();

// يُصدَّر لباقي الوحدات (كل ملف @require قد يعمل بنطاق مستقل)
window.__BSKY_LS = LS;
