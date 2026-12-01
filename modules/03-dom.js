/* ═══════════════════ dom — أدوات DOM ═══════════════════ */
(function () {
    'use strict';
    const LS = window.__BSKY_LS;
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

