/* ═══════════════════ extras — API / حماية / محتوى / تحليل / تنبيهات (v1.0.25) ═══════════════════ */
(function () {
    'use strict';
    const LS = window.__BSKY_LS;
    const NS = window.__BSKY;
    if (!NS) return;

    NS.apiLast = { unf: Date.now(), best: Date.now() };

    /* ───────── الحماية التلقائية ───────── */
    const recent = [];
    const OK_TYPES = new Set(['like','follow','follow-back','reply','repost','notif-reply','message-reply',
        'comment-like','cleanup-unfollow','engager','api-like','api-follow','api-repost','api-unfollow']);
    const BAD_TYPES = new Set(['like-fail','follow-fail','follow-back-fail','reply-fail','comment-like-fail',
        'message-fail','engager-fail','cleanup-fail','api-act-fail']);
    let consec403 = 0;

    NS.safetyObserve = function (type) {
        if (!NS.state.autoSafety) return;
        if (OK_TYPES.has(type)) recent.push(true);
        else if (BAD_TYPES.has(type)) recent.push(false);
        else return;
        if (recent.length > 12) recent.shift();
        if (recent.length >= 8) {
            const fails = recent.filter(x => !x).length;
            if (fails / recent.length >= 0.6) NS.safetyTrip('نسبة فشل عالية في الأفعال', 30);
        }
    };

    NS.safetyObserveHttp = function (status) {
        if (!NS.state.autoSafety) return;
        if (status === 429) NS.safetyTrip('HTTP 429 — تجاوز حد المعدل', 60);
        else if (status === 403) { if (++consec403 >= 3) NS.safetyTrip('HTTP 403 متكرر', 120); }
        else if (status >= 200 && status < 300) consec403 = 0;
    };

    NS.safetyTrip = function (reason, minutes) {
        const until = Date.now() + minutes * 60000;
        if ((Number(NS.state.safetyPauseUntil) || 0) > Date.now()) return; // موقوف بالفعل
        NS.state.safetyPauseUntil = until;
        NS.state.safetyReason = reason;
        recent.length = 0; consec403 = 0;
        NS.forceSaveSettings();
        NS.pushLog('safety', `⛔ إيقاف مؤقت ${minutes} د — ${reason}`);
        NS.notify('⛔ إيقاف مؤقت', reason);
        if (NS.state.notifyErrors && NS.notifyExternal) NS.notifyExternal(`⛔ بوت بلو سكاي: إيقاف مؤقت ${minutes} دقيقة\n${reason}`);
        NS.renderSafety();
    };

    NS.clearSafetyPause = function () {
        NS.state.safetyPauseUntil = 0; NS.state.safetyReason = '';
        recent.length = 0; consec403 = 0;
        NS.forceSaveSettings(); NS.renderSafety();
    };

    // تسخين تدريجي للحدود اليومية
    NS.rampFactor = function () {
        if (!NS.state.rampUp) return 1;
        const st = Number(NS.state.botStartedAt) || 0;
        if (!st) return 0.3;
        const d = (Date.now() - st) / 86400000;
        return d < 3 ? 0.3 : d < 7 ? 0.6 : 1;
    };

    let lastErrNotify = 0;
    NS.notifyError = function (msg) {
        if (!NS.state.notifyErrors || !NS.notifyExternal) return;
        if (Date.now() - lastErrNotify < 10 * 60000) return;
        lastErrNotify = Date.now();
        NS.notifyExternal('🐛 خطأ في بوت بلو سكاي:\n' + String(msg).slice(0, 300));
    };

    /* ───────── XRPC ───────── */
    NS.apiModeOn = () => !!(NS.state.apiMode && NS.hasAppPassword());

    NS.xrpc = async function (nsid, opts) {
        opts = opts || {};
        let session = await NS.getCurrentSession();
        const method = opts.method || (opts.body ? 'POST' : 'GET');
        let url = 'https://bsky.social/xrpc/' + nsid;
        if (opts.params) {
            const q = new URLSearchParams();
            Object.entries(opts.params).forEach(([k, v]) => {
                if (v == null || v === '') return;
                if (Array.isArray(v)) v.forEach(x => q.append(k, x)); else q.append(k, v);
            });
            const qs = q.toString();
            if (qs) url += '?' + qs;
        }
        const send = () => NS.http(url, {
            method,
            headers: Object.assign({ 'Authorization': 'Bearer ' + session.accessJwt },
                opts.body ? { 'Content-Type': 'application/json' } : {}),
            body: opts.body ? JSON.stringify(opts.body) : undefined
        });
        let r = await send();
        let txt = await r.text().catch(() => '');
        if (r.status === 401 || (r.status === 400 && /ExpiredToken/i.test(txt))) {
            try { session = await NS.refreshSessionFor(session.handle); }
            catch (e) { NS.clearSessions(); session = await NS.getCurrentSession(); }
            r = await send();
            txt = await r.text().catch(() => '');
        }
        NS.safetyObserveHttp(r.status);
        if (!r.ok) {
            const err = new Error(`${nsid}: HTTP ${r.status} ${txt.slice(0, 120)}`);
            err.status = r.status;
            throw err;
        }
        return txt ? JSON.parse(txt) : {};
    };

    NS.apiCreate = async function (collection, record) {
        const s = await NS.getCurrentSession();
        return NS.xrpc('com.atproto.repo.createRecord', { body: { repo: s.did, collection, record } });
    };
    NS.apiDelete = async function (collection, rkey) {
        const s = await NS.getCurrentSession();
        return NS.xrpc('com.atproto.repo.deleteRecord', { body: { repo: s.did, collection, rkey } });
    };

    const nowIso = () => new Date().toISOString();
    const shuffle = arr => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = NS.rand(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const guardOf = myGen => () => myGen !== NS.loopGeneration || NS.state.paused;

    /* ───────── فلترة المنشورات (API) ───────── */
    NS.apiPostOk = function (post) {
        if (!post || !post.uri || !post.cid) return false;
        const a = post.author || {};
        const me = String(NS.state.myHandle || '').toLowerCase();
        if ((a.handle || '').toLowerCase() === me) return false;
        const v = a.viewer || {};
        if (v.muted || v.blockedBy || v.blocking) return false;
        if (post.labels && post.labels.length) return false;
        const text = (post.record && post.record.text) || '';
        if (NS.containsBlacklisted(text + ' ' + (a.handle || ''))) return false;
        if (!NS.matchesKeywords(text)) return false;
        if (NS.state.onlyArabic && !NS.isArabicText(text)) return false;
        if (NS.state.languageFilter && NS.state.languageFilter !== 'ar' && !NS.matchesLanguage(text)) return false;
        if (NS.state.skipNoAvatar && !a.avatar) return false;
        return true;
    };

    NS.apiAct = async function (kind, post) {
        const a = post.author || {};
        try {
            if (kind === 'like') {
                await NS.apiCreate('app.bsky.feed.like', { $type: 'app.bsky.feed.like', subject: { uri: post.uri, cid: post.cid }, createdAt: nowIso() });
                NS.state.processedLikes.push(post.uri);
                NS.bumpStat('likes'); NS.dailyIncrement('likes');
                NS.pushLog('api-like', `❤️ @${a.handle}`);
                NS.state.lastClickResult = '✅ إعجاب (API)';
            } else if (kind === 'repost') {
                await NS.apiCreate('app.bsky.feed.repost', { $type: 'app.bsky.feed.repost', subject: { uri: post.uri, cid: post.cid }, createdAt: nowIso() });
                NS.state.processedReposts.push(post.uri);
                NS.bumpStat('reposts'); NS.dailyIncrement('reposts');
                NS.pushLog('api-repost', `🔁 @${a.handle}`);
            } else if (kind === 'follow') {
                await NS.apiCreate('app.bsky.graph.follow', { $type: 'app.bsky.graph.follow', subject: a.did, createdAt: nowIso() });
                NS.state.processedFollows.push(a.handle);
                NS.bumpStat('follows'); NS.dailyIncrement('follows');
                NS.pushLog('api-follow', `👤 @${a.handle}`);
            }
            NS.rateRecord();
            return true;
        } catch (e) {
            if (kind === 'like') NS.state.processedLikes.push(post.uri);
            if (kind === 'follow') NS.state.processedFollows.push(a.handle);
            NS.pushLog('api-act-fail', `❌ ${kind} @${a.handle}: ${e.message}`);
            return false;
        }
    };

    // معالجة قائمة منشورات: إعجاب/إعادة نشر/متابعة بحدود لكل دورة
    NS.apiProcess = async function (posts, o, myGen) {
        const s = NS.state, guard = guardOf(myGen);
        let n = 0, likes = 0, reposts = 0, follows = 0;
        const kws = NS.parseList(s.repostKeywords);
        for (const post of posts) {
            if (guard()) return n;
            if (!NS.apiPostOk(post)) continue;
            const a = post.author || {}, v = post.viewer || {}, av = a.viewer || {};
            const gap = () => NS.sleepGen(NS.rand(1500, 4000), myGen);

            if (o.like && likes < o.maxLike && !v.like && !s.processedLikes.includes(post.uri) &&
                Math.random() * 100 <= s.likeRatio && NS.dailyCheck('likes') && NS.rateCheck()) {
                likes++;
                if (s.dryRun) NS.pushLog('dry', `إعجاب (API) @${a.handle}`);
                else if (await NS.apiAct('like', post)) { n++; await gap(); }
            }
            if (guard()) return n;
            if (o.repost && reposts < o.maxRepost && !v.repost && !s.processedReposts.includes(post.uri) &&
                (!kws.length || kws.some(w => ((post.record && post.record.text) || '').toLowerCase().includes(w))) &&
                NS.dailyCheck('reposts') && NS.rateCheck()) {
                reposts++;
                if (s.dryRun) NS.pushLog('dry', `إعادة نشر (API) @${a.handle}`);
                else if (await NS.apiAct('repost', post)) { n++; await gap(); }
            }
            if (guard()) return n;
            if (o.follow && follows < o.maxFollow && !av.following && a.did &&
                !s.processedFollows.includes(a.handle) && Math.random() * 100 <= s.followRatio &&
                NS.dailyCheck('follows') && NS.rateCheck()) {
                follows++;
                if (s.dryRun) NS.pushLog('dry', `متابعة (API) @${a.handle}`);
                else if (await NS.apiAct('follow', post)) { n++; await gap(); }
            }
        }
        if (n) NS.saveSettings();
        return n;
    };

    /* (1) وضع API: الإعجاب/المتابعة/إعادة النشر من الـ Feed */
    NS.apiFeedActions = async function (myGen) {
        const s = NS.state;
        let items = null;
        const feed = String(s.apiFeedUri || '').trim();
        if (feed) {
            try { items = (await NS.xrpc('app.bsky.feed.getFeed', { params: { feed, limit: 30 } })).feed; }
            catch (e) { NS.pushLog('api-info', 'ℹ️ تعذّر قراءة الـ Feed — استخدام الخط الزمني'); }
        }
        if (!items) items = (await NS.xrpc('app.bsky.feed.getTimeline', { params: { limit: 30 } })).feed;
        const posts = shuffle((items || []).map(i => i && i.post).filter(Boolean));
        return NS.apiProcess(posts, {
            like: s.autoLike, repost: s.autoRepost, follow: s.autoFollow,
            maxLike: Math.max(1, Number(s.apiPerRunLikes) || 5), maxRepost: 1, maxFollow: 2
        }, myGen);
    };

    /* (2) تفاعل مستهدف بالكلمات المفتاحية */
    NS.apiKeywordTask = async function (myGen) {
        const s = NS.state;
        const qs = String(s.kwQueries || '').split('\n').map(x => x.trim()).filter(Boolean);
        if (!qs.length) return 0;
        const idx = (Number(s.kwIdx) || 0) % qs.length;
        s.kwIdx = idx + 1;
        const q = qs[idx];
        let lang = /^[a-z]{2,3}$/i.test(s.languageFilter || '') ? s.languageFilter.toLowerCase() : (s.onlyArabic ? 'ar' : '');
        const res = await NS.xrpc('app.bsky.feed.searchPosts', { params: { q, sort: 'latest', limit: 25, lang } });
        const posts = shuffle(res.posts || []);
        NS.pushLog('api-info', `🔎 «${q}» — ${posts.length} نتيجة`);
        const max = Math.max(1, Number(s.kwMaxPerRun) || 5);
        return NS.apiProcess(posts, { like: s.kwLike, follow: s.kwFollow, repost: false, maxLike: max, maxRepost: 0, maxFollow: Math.ceil(max / 2) }, myGen);
    };

    /* (3) إلغاء متابعة من لا يتابعك عبر API */
    NS.apiUnfollowTask = async function (myGen) {
        const s = NS.state, guard = guardOf(myGen);
        if (!NS.dailyCheck('unfollows')) return 0;
        const did = (await NS.getCurrentSession()).did;
        const wl = new Set(NS.parseList(s.whitelist).map(x => x.replace(/^@/, '')));
        let cursor, all = [];
        for (let i = 0; i < 10; i++) {
            const r = await NS.xrpc('app.bsky.graph.getFollows', { params: { actor: did, limit: 100, cursor } });
            all = all.concat(r.follows || []);
            cursor = r.cursor;
            if (!cursor) break;
            await NS.sleep(300);
        }
        const cand = all.filter(f => {
            const v = f.viewer || {};
            return v.following && !v.followedBy && !wl.has(String(f.handle || '').toLowerCase());
        }).reverse(); // الأقدم أولاً
        NS.pushLog('api-info', `🧹 ${all.length} متابَع — ${cand.length} لا يتابعونك`);
        const max = Math.max(1, Number(s.apiUnfollowMax) || 10);
        const grace = Math.max(0, Number(s.apiUnfollowGraceDays) || 0) * 86400000;
        let n = 0, checks = 0;
        for (const f of cand) {
            if (guard() || n >= max || !NS.dailyCheck('unfollows') || !NS.rateCheck()) break;
            const rkey = String(f.viewer.following).split('/').pop();
            if (grace > 0) {
                if (checks++ >= 40) break;
                try {
                    const rec = await NS.xrpc('com.atproto.repo.getRecord', { params: { repo: did, collection: 'app.bsky.graph.follow', rkey } });
                    const created = Date.parse(rec && rec.value && rec.value.createdAt);
                    if (created && Date.now() - created < grace) continue;
                } catch (e) { continue; }
            }
            if (s.dryRun) { NS.pushLog('dry', `إلغاء متابعة (API) @${f.handle}`); n++; continue; }
            try {
                await NS.apiDelete('app.bsky.graph.follow', rkey);
                NS.rateRecord();
                NS.bumpStat('unfollows'); NS.dailyIncrement('unfollows');
                NS.state.unfollowedUsers.push(f.handle);
                NS.pushLog('api-unfollow', `🧹 @${f.handle}`);
                n++;
            } catch (e) { NS.pushLog('api-act-fail', `❌ unfollow @${f.handle}: ${e.message}`); }
            if (!await NS.sleepGen(NS.rand(2000, 4500), myGen)) break;
        }
        if (n) NS.saveSettings();
        return s.dryRun ? 0 : n;
    };

    /* (12) إشراف + (13) تنبيهات: استطلاع الإشعارات */
    NS.modEvaluate = function (author) {
        const s = NS.state, v = author.viewer || {};
        if (v.following || v.followedBy) return null;
        const h = String(author.handle || '').toLowerCase();
        if (NS.parseList(s.whitelist).map(x => x.replace(/^@/, '')).includes(h)) return null;
        const hay = [author.handle, author.displayName, author.description].join(' ').toLowerCase();
        const kws = NS.parseList(s.modKeywords);
        if (kws.some(k => hay.includes(k))) return 'كلمة محظورة';
        if (s.modNoAvatar && !author.avatar) {
            const created = Date.parse(author.createdAt || author.indexedAt || '');
            if (created && Date.now() - created < (Number(s.modMinAgeDays) || 7) * 86400000) return 'بلا صورة وحساب جديد';
        }
        return null;
    };

    NS.apiNotifTask = async function (myGen) {
        const s = NS.state;
        const res = await NS.xrpc('app.bsky.notification.listNotifications', { params: { limit: 50 } });
        const list = res.notifications || [];
        if (!list.length) return 0;
        const seen = s.notifySeenAt ? Date.parse(s.notifySeenAt) : 0;
        const fresh = seen ? list.filter(n => Date.parse(n.indexedAt) > seen) : [];
        s.notifySeenAt = list[0].indexedAt;
        NS.saveSettings();
        if (!fresh.length) return 0;

        // تنبيهات
        if (s.notifyEnabled && NS.notifyExternal) {
            const wanted = fresh.filter(n => ['mention', 'reply', 'quote'].includes(n.reason) ? s.notifyMentions : (n.reason === 'follow' ? s.notifyFollows : false));
            const names = { mention: 'إشارة', reply: 'رد', quote: 'اقتباس', follow: 'متابعة جديدة' };
            wanted.slice(0, 5).forEach(n => {
                const a = n.author || {};
                const t = (n.record && n.record.text) ? ': ' + String(n.record.text).slice(0, 160) : '';
                NS.notifyExternal(`🔔 ${names[n.reason] || n.reason} من @${a.handle}${t}`);
            });
            if (wanted.length > 5) NS.notifyExternal(`🔔 …و ${wanted.length - 5} إشعارات أخرى`);
        }

        // إشراف
        let n = 0;
        if (s.modEnabled) {
            const done = new Set(s.modDone);
            const max = Math.max(1, Number(s.modMaxPerRun) || 5);
            for (const it of fresh) {
                if (n >= max || guardOf(myGen)()) break;
                const a = it.author;
                if (!a || !a.did || done.has(a.did)) continue;
                const why = NS.modEvaluate(a);
                if (!why) continue;
                done.add(a.did); s.modDone.push(a.did);
                if (s.dryRun) { NS.pushLog('dry', `إشراف (${s.modAction}) @${a.handle} — ${why}`); continue; }
                try {
                    if (s.modAction === 'block') await NS.apiCreate('app.bsky.graph.block', { $type: 'app.bsky.graph.block', subject: a.did, createdAt: nowIso() });
                    else await NS.xrpc('app.bsky.graph.muteActor', { body: { actor: a.did } });
                    NS.pushLog('mod', `🚫 ${s.modAction === 'block' ? 'حظر' : 'كتم'} @${a.handle} — ${why}`);
                    n++;
                } catch (e) { NS.pushLog('api-fail', `❌ إشراف @${a.handle}: ${e.message}`); }
                await NS.sleepGen(NS.rand(1000, 2500), myGen);
            }
            NS.saveSettings();
        }
        return 0;
    };

    /* (9)(10)(11) تحليلات */
    NS.apiSnapshot = async function () {
        const did = (await NS.getCurrentSession()).did;
        const p = await NS.xrpc('app.bsky.actor.getProfile', { params: { actor: did } });
        const d = NS.todayStr();
        const row = { d, f: p.followersCount || 0, g: p.followsCount || 0, p: p.postsCount || 0 };
        const g = NS.state.growth;
        const i = g.findIndex(x => x.d === d);
        if (i >= 0) g[i] = row; else g.push(row);
        NS.state.growth = g.slice(-365);
        NS.forceSaveSettings();
        NS.renderGrowth();
        return row;
    };

    NS.apiAuthorPosts = async function (maxPages) {
        const did = (await NS.getCurrentSession()).did;
        let cursor, out = [];
        for (let i = 0; i < (maxPages || 2); i++) {
            const r = await NS.xrpc('app.bsky.feed.getAuthorFeed', { params: { actor: did, limit: 50, filter: 'posts_no_replies', cursor } });
            (r.feed || []).forEach(it => { if (!it.reason && it.post) out.push(it.post); });
            cursor = r.cursor;
            if (!cursor) break;
            await NS.sleep(300);
        }
        return out;
    };
    const score = p => (p.likeCount || 0) + 2 * (p.repostCount || 0) + 3 * (p.replyCount || 0) + 2 * (p.quoteCount || 0);
    NS.postScore = score;

    NS.apiTopPosts = async function () {
        const posts = await NS.apiAuthorPosts(2);
        const top = posts.slice().sort((a, b) => score(b) - score(a)).slice(0, 5);
        const byHour = {};
        posts.forEach(p => {
            const t = Date.parse(p.record && p.record.createdAt);
            if (!t) return;
            const h = new Date(t).getHours();
            (byHour[h] = byHour[h] || { sum: 0, n: 0 });
            byHour[h].sum += score(p); byHour[h].n++;
        });
        const hours = Object.entries(byHour).map(([h, v]) => ({ h: +h, avg: v.sum / v.n, n: v.n }))
            .filter(x => x.n >= 2).sort((a, b) => b.avg - a.avg).slice(0, 3);
        NS.topPostsCache = { top, hours, total: posts.length };
        NS.renderTopPosts();
        return NS.topPostsCache;
    };

    /* (8) إعادة نشر أفضل منشوراتك القديمة */
    NS.apiBestRepost = async function () {
        const s = NS.state;
        if (Date.now() - (Number(s.bestRepostLast) || 0) < (Number(s.bestRepostEveryDays) || 7) * 86400000) return 0;
        if (!NS.dailyCheck('reposts')) return 0;
        const minAge = (Number(s.bestRepostMinDays) || 30) * 86400000;
        const posts = await NS.apiAuthorPosts(3);
        const pick = posts.filter(p => {
            const t = Date.parse(p.record && p.record.createdAt);
            return t && Date.now() - t > minAge && !(p.viewer && p.viewer.repost) && !s.bestReposted.includes(p.uri);
        }).sort((a, b) => score(b) - score(a))[0];
        s.bestRepostLast = Date.now();
        if (!pick) { NS.pushLog('api-info', 'ℹ️ لا يوجد منشور قديم مناسب لإعادة النشر'); NS.saveSettings(); return 0; }
        if (s.dryRun) { NS.pushLog('dry', `إعادة نشر أفضل منشور: "${String(pick.record.text).slice(0, 40)}"`); return 0; }
        await NS.apiCreate('app.bsky.feed.repost', { $type: 'app.bsky.feed.repost', subject: { uri: pick.uri, cid: pick.cid }, createdAt: nowIso() });
        s.bestReposted.push(pick.uri);
        NS.bumpStat('reposts'); NS.dailyIncrement('reposts');
        NS.pushLog('api-repost', `⭐ أفضل منشور قديم: "${String(pick.record.text).slice(0, 40)}"`);
        NS.forceSaveSettings();
        return 1;
    };

    /* (11) تصدير المتابعين/المتابَعين CSV */
    NS.exportGraphCsv = async function (kind, onProgress) {
        const did = (await NS.getCurrentSession()).did;
        const api = kind === 'followers' ? 'app.bsky.graph.getFollowers' : 'app.bsky.graph.getFollows';
        const rows = [['handle', 'did', 'displayName', 'followsMe', 'iFollow']];
        let cursor, pages = 0;
        do {
            const r = await NS.xrpc(api, { params: { actor: did, limit: 100, cursor } });
            (r[kind] || []).forEach(p => rows.push([p.handle, p.did, p.displayName || '',
                (kind === 'followers' || (p.viewer && p.viewer.followedBy)) ? '1' : '0',
                (kind === 'follows' || (p.viewer && p.viewer.following)) ? '1' : '0']));
            cursor = r.cursor; pages++;
            if (onProgress) onProgress(rows.length - 1);
            await NS.sleep(350);
        } while (cursor && pages < 60);
        const csv = '\ufeff' + rows.map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\n');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
        a.download = `bsky-${kind}-${NS.todayStr()}.csv`;
        a.click();
        return rows.length - 1;
    };

    /* (5) نشر دوري */
    NS.computeNextRun = function (item, from) {
        const d = new Date(from);
        d.setSeconds(0, 0); d.setMinutes(0); d.setHours(Number(item.hour) || 0);
        if (d.getTime() <= from) d.setDate(d.getDate() + 1);
        if (item.freq === 'weekly') {
            let g = 0;
            while (d.getDay() !== Number(item.dow) && g++ < 8) d.setDate(d.getDate() + 1);
        }
        return d.getTime();
    };

    NS.checkRecurringPosts = function () {
        const s = NS.state, now = Date.now();
        if (!Array.isArray(s.recurring)) return;
        s.recurring.forEach(item => {
            if (!item || !item.texts || !item.texts.length) return;
            if (!item.nextRun) item.nextRun = NS.computeNextRun(item, now);
            if (item.nextRun > now) return;
            const key = 'rec_' + item.id;
            if (NS._publishingIds.has(key)) return;
            // فات الموعد بأكثر من 6 ساعات (المتصفح كان مغلقاً) → نتخطّاه
            if (now - item.nextRun > 6 * 3600000) { item.nextRun = NS.computeNextRun(item, now); NS.saveSettings(); return; }
            if (!NS.dailyCheck('posts')) return;
            NS._publishingIds.add(key);
            const text = item.texts[(Number(item.idx) || 0) % item.texts.length];
            NS.publishScheduledPost({ id: key + '_' + now, text, accountIdx: item.accountIdx }).then(ok => {
                NS._publishingIds.delete(key);
                const cur = NS.state.recurring.find(x => x.id === item.id);
                if (!cur) return;
                if (ok) { cur.idx = (Number(cur.idx) || 0) + 1; cur.nextRun = NS.computeNextRun(cur, Date.now()); cur.fails = 0; }
                else { cur.fails = (cur.fails || 0) + 1; cur.nextRun = cur.fails >= 3 ? NS.computeNextRun(cur, Date.now()) : Date.now() + 30 * 60000; }
                NS.forceSaveSettings(); NS.renderRecurring();
            }).catch(() => NS._publishingIds.delete(key));
        });
    };

    /* (6) نشر من RSS */
    NS.rssCheck = async function () {
        const s = NS.state;
        if (!s.rssUrl) throw new Error('رابط RSS فارغ');
        const r = await NS.http(s.rssUrl, { headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*' } });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const xml = new DOMParser().parseFromString(await r.text(), 'text/xml');
        if (xml.querySelector('parsererror')) throw new Error('RSS غير صالح');
        const items = Array.from(xml.querySelectorAll('item, entry')).slice(0, 30).map(it => {
            const g = sel => { const e = it.querySelector(sel); return e ? (e.textContent || '').trim() : ''; };
            let link = g('link');
            const le = it.querySelector('link[href]');
            if (le) link = le.getAttribute('href') || link;
            const title = g('title');
            const guid = g('guid') || g('id') || link;
            const desc = (g('description') || g('summary') || g('content')).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
            return { title, link, guid, desc };
        }).filter(i => i.link && i.title);

        if (!s.rssInit) {
            items.forEach(i => s.rssSeen.push(i.guid));
            s.rssInit = true; s.rssSeen = s.rssSeen.slice(-500);
            NS.forceSaveSettings();
            NS.pushLog('rss', `📰 تم تسجيل ${items.length} مقال حالي كمقروء — الجديد فقط سيُنشر`);
            return 0;
        }
        const seen = new Set(s.rssSeen);
        const fresh = items.filter(i => !seen.has(i.guid)).reverse();
        if (!fresh.length) return 0;
        if (!NS.dailyCheck('posts')) { NS.pushLog('limit', '⛔ حد المنشورات'); return 0; }
        const it = fresh[0];
        const build = title => String(s.rssTemplate || '{title}\n\n{link}')
            .replace(/\{title\}/g, title).replace(/\{link\}/g, it.link).replace(/\{summary\}/g, it.desc);
        const glen = t => (typeof Intl !== 'undefined' && Intl.Segmenter) ? [...new Intl.Segmenter().segment(t)].length : [...t].length;
        let title = it.title, text = build(title);
        for (let g = 0; glen(text) > 300 && title.length > 10 && g < 50; g++) {
            title = title.slice(0, Math.max(10, title.length - (glen(text) - 298))).trim() + '…';
            text = build(title);
        }
        if (s.dryRun) { NS.pushLog('dry', `RSS: "${it.title.slice(0, 40)}"`); return 0; }
        const ok = await NS.publishScheduledPost({ id: 'rss_' + Date.now(), text,
            external: { uri: it.link, title: it.title.slice(0, 300), description: it.desc }, accountIdx: -1 });
        s.rssSeen.push(it.guid); // حتى لو فشل لا نكرر المحاولة بلا نهاية
        s.rssSeen = s.rssSeen.slice(-500);
        NS.forceSaveSettings();
        if (ok) NS.pushLog('rss', `📰 نُشر: ${it.title.slice(0, 40)}`);
        return ok ? 1 : 0;
    };

    /* ───────── المُجدول الرئيسي للمهام عبر API ───────── */
    NS.apiTick = async function (myGen) {
        if (!NS.hasAppPassword()) return 0;
        const s = NS.state, guard = guardOf(myGen);
        let n = 0;
        const due = (key, ms) => { const now = Date.now(); if (now - (NS.apiLast[key] || 0) < ms) return false; NS.apiLast[key] = now; return true; };
        const run = async (name, fn) => {
            try { return (await fn()) || 0; }
            catch (e) { NS.pushLog('api-fail', `❌ ${name}: ${e.message}`); NS.captureError(e, 'api.' + name); return 0; }
        };

        if (NS.apiModeOn() && (s.autoLike || s.autoFollow || s.autoRepost) && due('feed', 45000)) {
            n += await run('feed', () => NS.apiFeedActions(myGen)); if (guard()) return n;
        }
        if (s.kwEnabled && due('kw', Math.max(5, Number(s.kwEveryMin) || 10) * 60000)) {
            n += await run('kw', () => NS.apiKeywordTask(myGen)); if (guard()) return n;
        }
        if (s.apiUnfollow && due('unf', 30 * 60000)) {
            n += await run('unfollow', () => NS.apiUnfollowTask(myGen)); if (guard()) return n;
        }
        if (s.rssEnabled && s.rssUrl && due('rss', Math.max(10, Number(s.rssIntervalMin) || 60) * 60000)) {
            n += await run('rss', () => NS.rssCheck()); if (guard()) return n;
        }
        if ((s.notifyEnabled || s.modEnabled) && due('notif', 5 * 60000)) {
            n += await run('notif', () => NS.apiNotifTask(myGen)); if (guard()) return n;
        }
        if (s.trackGrowth !== false && due('snap', 6 * 3600000)) {
            await run('snapshot', () => NS.apiSnapshot());
        }
        if (s.bestRepostEnabled && due('best', 6 * 3600000)) {
            n += await run('best-repost', () => NS.apiBestRepost());
        }
        return n;
    };

    /* ═══════════════ الواجهة ═══════════════ */
    const origHTML = NS.buildDashboardHTML;
    NS.buildDashboardHTML = function () {
        let h = origHTML();
        const s = NS.state, esc = NS.esc;
        const chk = (id, key, label) => `<label><input type="checkbox" id="${id}" ${s[key] ? 'checked' : ''}> ${label}</label>`;
        const num = (id, key, ph, min, max) => `<input type="number" id="${id}" value="${esc(s[key])}" placeholder="${ph}" min="${min}" max="${max}">`;
        const txt = (id, key, ph) => `<input type="text" id="${id}" value="${esc(s[key])}" placeholder="${ph}">`;
        const area = (id, key, rows, ph) => `<textarea id="${id}" rows="${rows}" class="b11-textarea" placeholder="${ph || ''}">${esc(s[key])}</textarea>`;
        const sec = (title, color, body) => `<div class="b11-section"><div class="b11-section-title" style="color:${color};">${title}</div>${body}</div>`;
        const hint = t => `<div style="font-size:9px;color:#94a3b8;">${t}</div>`;
        const pw = (id, secret, ph) => `<input type="password" id="${id}" placeholder="${NS.hasSecret(secret) ? '•••••• (محفوظ — اكتب جديداً للتغيير)' : esc(ph)}" autocomplete="off">`;

        const tabs = `<button class="b11-tab" data-t="auto">🤖 أتمتة</button><button class="b11-tab" data-t="content">📡 محتوى</button>`;

        const panes = `
        <div class="b11-pane" data-p="auto" style="display:none">
            ${sec('⚡ وضع API', '#22c55e',
                chk('b11-api-mode', 'apiMode', 'الإعجاب/المتابعة/إعادة النشر عبر API (أسرع وأثبت)') +
                hint('يحتاج كلمة مرور التطبيق (تبويب ⏰ نشر). يعمل بدون فتح صفحات أو تمرير، وتُحترم كل الفلاتر والحدود.') +
                txt('b11-api-feed', 'apiFeedUri', 'at://… رابط Feed (فارغ = الخط الزمني)') +
                num('b11-api-likes', 'apiPerRunLikes', 'إعجابات لكل دورة', 1, 20))}
            ${sec('🔎 تفاعل بالكلمات المفتاحية', '#0085ff',
                chk('b11-kw-en', 'kwEnabled', 'تفعيل') +
                area('b11-kw-q', 'kwQueries', 3, 'بحث في كل سطر، مثال:\n#تصوير\nبرمجة جافاسكربت') +
                chk('b11-kw-like', 'kwLike', 'إعجاب بالنتائج') + chk('b11-kw-follow', 'kwFollow', 'متابعة أصحابها') +
                `<div class="b11-btn-row">${num('b11-kw-max', 'kwMaxPerRun', 'حد لكل دورة', 1, 20)}${num('b11-kw-every', 'kwEveryMin', 'كل كم دقيقة', 5, 240)}</div>`)}
            ${sec('🧹 إلغاء متابعة عبر API', '#f97316',
                chk('b11-unf-api', 'apiUnfollow', 'إلغاء متابعة من لا يتابعك (الأقدم أولاً)') +
                `<div class="b11-btn-row">${num('b11-unf-max', 'apiUnfollowMax', 'حد لكل مرة', 1, 100)}${num('b11-unf-grace', 'apiUnfollowGraceDays', 'مهلة أيام', 0, 60)}</div>` +
                num('b11-unf-daily', 'dailyLimitUnfollows', 'حد يومي', 0, 1000) +
                `<label style="font-size:10px;">✅ قائمة بيضاء (لا يُلغى متابعتها، سطر لكل حساب):</label>` + area('b11-whitelist', 'whitelist', 3, 'friend.bsky.social'))}
            ${sec('🛡️ الحماية التلقائية', '#ef4444',
                chk('b11-safety', 'autoSafety', 'إيقاف مؤقت عند 429/403 أو ارتفاع نسبة الفشل') +
                chk('b11-ramp', 'rampUp', 'تسخين تدريجي للحدود (30٪ ثم 60٪ ثم 100٪ خلال أسبوع)') +
                `<div id="b11-safety-status" style="font-size:10px;background:#0a121e;padding:6px;border-radius:4px;margin:4px 0;"></div>` +
                `<button id="b11-safety-clear" class="b11-btn gray">▶️ إلغاء الإيقاف المؤقت الآن</button>`)}
            ${sec('🚫 إشراف تلقائي (من الإشعارات)', '#a855f7',
                chk('b11-mod-en', 'modEnabled', 'تفعيل (لا يمسّ من تتابعه أو يتابعك)') +
                area('b11-mod-kw', 'modKeywords', 3, 'كلمات في الاسم/الوصف تُكتم أو تُحظر') +
                chk('b11-mod-noav', 'modNoAvatar', 'بلا صورة + حساب جديد') +
                `<div class="b11-btn-row">${num('b11-mod-age', 'modMinAgeDays', 'عمر الحساب (أيام)', 1, 365)}${num('b11-mod-max', 'modMaxPerRun', 'حد لكل فحص', 1, 20)}</div>` +
                `<select id="b11-mod-action" class="b11-textarea" style="padding:6px 8px;"><option value="mute" ${s.modAction === 'mute' ? 'selected' : ''}>كتم</option><option value="block" ${s.modAction === 'block' ? 'selected' : ''}>حظر</option></select>`)}
            ${sec('⭐ إعادة نشر أفضل منشوراتك', '#eab308',
                chk('b11-best-en', 'bestRepostEnabled', 'إعادة نشر أفضل منشور قديم دورياً') +
                `<div class="b11-btn-row">${num('b11-best-every', 'bestRepostEveryDays', 'كل كم يوم', 1, 90)}${num('b11-best-min', 'bestRepostMinDays', 'أقدم من (يوم)', 1, 365)}</div>`)}
        </div>

        <div class="b11-pane" data-p="content" style="display:none">
            ${sec('🔄 نشر دوري', '#22c55e',
                area('b11-rec-texts', 'recText', 3, 'نص المنشور. لعدة نصوص تتناوب افصل بينها بسطر ===') +
                `<div class="b11-btn-row"><select id="b11-rec-freq" class="b11-textarea" style="padding:6px 8px;"><option value="daily">يومياً</option><option value="weekly">أسبوعياً</option></select>
                  <select id="b11-rec-dow" class="b11-textarea" style="padding:6px 8px;"><option value="6">السبت</option><option value="0">الأحد</option><option value="1">الاثنين</option><option value="2">الثلاثاء</option><option value="3">الأربعاء</option><option value="4">الخميس</option><option value="5">الجمعة</option></select></div>` +
                `<input type="number" id="b11-rec-hour" value="12" min="0" max="23" placeholder="الساعة (0-23)">` +
                `<button id="b11-rec-add" class="b11-btn green">➕ إضافة منشور دوري</button>` +
                hint('الحساب الناشر يُؤخذ من قائمة "الحساب الناشر" في تبويب ⏰ نشر. فاتت المواعيد أثناء إغلاق المتصفح تُتخطّى.') +
                `<div id="b11-rec-list"></div>`)}
            ${sec('📰 النشر من RSS', '#f59e0b',
                chk('b11-rss-en', 'rssEnabled', 'نشر المقالات الجديدة تلقائياً') +
                txt('b11-rss-url', 'rssUrl', 'https://example.com/feed.xml') +
                num('b11-rss-int', 'rssIntervalMin', 'فحص كل (دقيقة)', 10, 1440) +
                area('b11-rss-tpl', 'rssTemplate', 3, '{title} {link} {summary}') +
                `<button id="b11-rss-test" class="b11-btn blue">🔍 فحص الآن</button>` +
                hint('أول فحص يسجّل المقالات الحالية كمقروءة ولا ينشرها. عند طلب Tampermonkey السماح بنطاق الموقع اختر "Always allow".'))}
            ${sec('🔔 تنبيهات خارجية (Telegram / Discord)', '#06b6d4',
                chk('b11-nt-en', 'notifyEnabled', 'تفعيل التنبيهات') +
                chk('b11-nt-mention', 'notifyMentions', 'إشارات وردود واقتباسات') +
                chk('b11-nt-follow', 'notifyFollows', 'متابعون جدد') +
                chk('b11-nt-err', 'notifyErrors', 'الأخطاء والإيقاف المؤقت') +
                `<input type="password" id="b11-sec-tgtoken" placeholder="Telegram Bot Token" autocomplete="off">
                 <input type="password" id="b11-sec-tgchat" placeholder="Telegram Chat ID" autocomplete="off">
                 <input type="password" id="b11-sec-discord" placeholder="Discord Webhook URL" autocomplete="off">` +
                `<div id="b11-sec-status" style="font-size:10px;color:#94a3b8;"></div>` +
                `<div class="b11-btn-row"><button id="b11-sec-save" class="b11-btn blue">💾 حفظ مشفّراً</button><button id="b11-sec-test" class="b11-btn gray">🔔 اختبار</button></div>`)}

            ${sec('🌐 النشر المتقاطع', '#14b8a6',
                chk('b11-cp-en', 'crossPostEnabled', 'نشر نسخة من كل منشور يُنشره البوت على المنصات المفعّلة') +
                hint('يُنشر أول جزء من المنشور (النص + الصورة/الفيديو) ويشمل المجدول والدوري والتقويم وRSS. المفاتيح تُحفظ مشفّرة على هذا الجهاز ولا تُصدَّر مع الإعدادات.') +
                `<div class="b11-section-title" style="color:#38bdf8;margin-top:8px;">✈️ Telegram</div>` +
                chk('b11-cp-tg', 'crossPostTelegram', 'تفعيل') +
                pw('b11-cp-tgtoken', 'crossTgToken', 'Bot Token (123456:ABC…)') +
                pw('b11-cp-tgchat', 'crossTgChat', 'Chat ID أو @channel') +
                hint('إن تركتهما فارغتين يُستخدم بوت التنبيهات المحفوظ أعلاه.') +
                `<div class="b11-section-title" style="color:#6364ff;margin-top:8px;">🐘 Mastodon</div>` +
                chk('b11-cp-mast', 'crossPostMastodon', 'تفعيل') +
                txt('b11-cp-mast-inst', 'mastodonInstance', 'https://mastodon.social') +
                pw('b11-cp-mast-token', 'mastodonToken', 'Access Token (write:statuses + write:media)') +
                hint('لنسخة غير mastodon.social اسمح بنطاقها عندما يطلب Tampermonkey (Always allow).') +
                `<div class="b11-section-title" style="color:#35465c;margin-top:8px;filter:brightness(2.2);">📝 Tumblr</div>` +
                chk('b11-cp-tum', 'crossPostTumblr', 'تفعيل') +
                txt('b11-cp-tum-blog', 'tumblrBlogName', 'myblog أو myblog.tumblr.com') +
                pw('b11-cp-tum-ck', 'tumblrConsumerKey', 'Consumer Key') +
                pw('b11-cp-tum-cs', 'tumblrConsumerSecret', 'Consumer Secret') +
                pw('b11-cp-tum-tk', 'tumblrToken', 'OAuth Token') +
                pw('b11-cp-tum-ts', 'tumblrTokenSecret', 'OAuth Token Secret') +
                hint('الفيديو غير مدعوم في Tumblr هنا (يُنشر النص فقط).') +
                `<div class="b11-section-title" style="color:#3b82f6;margin-top:8px;">📘 Facebook Page</div>` +
                chk('b11-cp-fb', 'crossPostFacebook', 'تفعيل') +
                txt('b11-cp-fb-page', 'facebookPageId', 'Page ID') +
                pw('b11-cp-fb-token', 'facebookPageToken', 'Page Access Token') +
                `<div class="b11-btn-row"><button id="b11-cp-save" class="b11-btn blue">💾 حفظ المفاتيح مشفّرة</button><button id="b11-cp-test" class="b11-btn gray">🧪 منشور تجريبي</button></div>`)}
        </div>`;

        const analytics = `
            <div class="b11-section">
                <div class="b11-section-title">👥 نمو المتابعين</div>
                ${chk('b11-growth-en', 'trackGrowth', 'تسجيل يومي (API)')}
                <canvas id="b11-growth" width="340" height="110" style="background:#0f172a;border-radius:6px;"></canvas>
                <div id="b11-growth-info" style="font-size:10px;color:#94a3b8;"></div>
                <button id="b11-an-refresh" class="b11-btn blue">🔄 تحديث التحليلات</button>
                <div class="b11-section-title" style="margin-top:6px;">🏆 أفضل منشوراتك</div>
                <div id="b11-top-posts" style="font-size:10px;background:#0f172a;padding:6px;border-radius:4px;">اضغط تحديث</div>
                <div id="b11-best-hours" style="font-size:10px;color:#60a5fa;margin-top:4px;"></div>
                <div class="b11-btn-row">
                    <button id="b11-csv-followers" class="b11-btn gray">⬇️ متابعون CSV</button>
                    <button id="b11-csv-follows" class="b11-btn gray">⬇️ متابَعون CSV</button>
                </div>
                <div id="b11-csv-status" style="font-size:10px;color:#94a3b8;"></div>
            </div>`;

        const postExtra = `
                <label style="font-size:10px;">🔗 اقتباس منشور (رابط bsky.app اختياري):</label>
                <input type="text" id="b11-post-quote" placeholder="https://bsky.app/profile/…/post/…">
                <div id="b11-post-count" style="font-size:10px;color:#94a3b8;"></div>
                <div style="font-size:9px;color:#94a3b8;">💡 لسلسلة Thread افصل بين المنشورات بسطر يحتوي --- فقط</div>`;

        h = h.replace('<button class="b11-tab" data-t="errors">', () => tabs + '<button class="b11-tab" data-t="errors">');
        h = h.replace('<div class="b11-pane" data-p="errors"', () => panes + '<div class="b11-pane" data-p="errors"');
        h = h.replace('<button id="b11-reset-stats"', () => analytics + '<button id="b11-reset-stats"');
        h = h.replace('<button id="b11-add-post" class="b11-btn green">', () => postExtra + '<button id="b11-add-post" class="b11-btn green">');
        return h;
    };

    /* عرض */
    NS.renderSafety = function () {
        const el = document.getElementById('b11-safety-status');
        if (!el) return;
        const until = Number(NS.state.safetyPauseUntil) || 0;
        const f = NS.rampFactor();
        const days = NS.state.botStartedAt ? Math.floor((Date.now() - NS.state.botStartedAt) / 86400000) : 0;
        let html = until > Date.now()
            ? `<div style="color:#ef4444;">⛔ موقوف مؤقتاً حتى ${new Date(until).toLocaleTimeString('ar-EG')} — ${NS.esc(NS.state.safetyReason || '')}</div>`
            : `<div style="color:#22c55e;">✅ لا يوجد إيقاف مؤقت</div>`;
        html += `<div>📈 معامل الحدود الحالي: ×${f} ${NS.state.rampUp ? `(اليوم ${days} من التشغيل)` : '(التسخين معطّل)'}</div>`;
        el.innerHTML = html;
    };

    NS.renderRecurring = function () {
        const el = document.getElementById('b11-rec-list');
        if (!el) return;
        const list = NS.state.recurring || [];
        if (!list.length) { el.innerHTML = '<div style="color:#64748b;text-align:center;font-size:10px;">لا توجد منشورات دورية</div>'; return; }
        const days = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
        el.innerHTML = list.map(r => `
            <div style="background:#0a121e;padding:6px 8px;border-radius:5px;margin:4px 0;font-size:10px;border:1px solid #1e293b;display:flex;justify-content:space-between;gap:6px;">
                <div style="min-width:0;flex:1;">
                    <div style="color:#cbd5e1;word-break:break-word;">${NS.esc((r.texts[0] || '').slice(0, 45))}${r.texts.length > 1 ? ` (+${r.texts.length - 1} نص)` : ''}</div>
                    <div style="color:#94a3b8;font-size:9px;">${r.freq === 'weekly' ? 'أسبوعياً ' + days[r.dow] : 'يومياً'} ${r.hour}:00 • التالي: ${r.nextRun ? new Date(r.nextRun).toLocaleString('ar-EG') : '—'}</div>
                </div>
                <button data-del-rec="${NS.esc(r.id)}" style="background:#ef4444;border:none;color:#fff;border-radius:4px;cursor:pointer;padding:4px 8px;">🗑️</button>
            </div>`).join('');
        el.querySelectorAll('[data-del-rec]').forEach(b => b.onclick = () => {
            NS.state.recurring = NS.state.recurring.filter(x => x.id !== b.dataset.delRec);
            NS.forceSaveSettings(); NS.renderRecurring();
        });
    };

    NS.renderGrowth = function () {
        const cv = document.getElementById('b11-growth');
        if (!cv) return;
        const ctx = cv.getContext('2d'), W = cv.width, H = cv.height;
        ctx.clearRect(0, 0, W, H);
        const g = (NS.state.growth || []).slice(-30);
        const info = document.getElementById('b11-growth-info');
        if (g.length < 2) {
            ctx.fillStyle = '#64748b'; ctx.font = '11px sans-serif';
            ctx.fillText('تحتاج يومين من البيانات على الأقل', 10, H / 2);
            if (info && g.length) info.innerText = `المتابعون الآن: ${g[g.length - 1].f}`;
            return;
        }
        const vals = g.map(x => x.f), min = Math.min(...vals), max = Math.max(...vals), span = Math.max(1, max - min);
        ctx.strokeStyle = '#0085ff'; ctx.lineWidth = 2; ctx.beginPath();
        g.forEach((x, i) => {
            const px = 10 + i * ((W - 20) / (g.length - 1));
            const py = H - 20 - ((x.f - min) / span) * (H - 40);
            i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
        });
        ctx.stroke();
        ctx.fillStyle = '#64748b'; ctx.font = '9px sans-serif';
        ctx.fillText(g[0].d.slice(5), 6, H - 6); ctx.fillText(g[g.length - 1].d.slice(5), W - 34, H - 6);
        const diff = vals[vals.length - 1] - vals[0];
        if (info) info.innerText = `المتابعون: ${vals[vals.length - 1]} • التغيّر خلال ${g.length} يوم: ${diff >= 0 ? '+' : ''}${diff}`;
    };

    NS.renderTopPosts = function () {
        const el = document.getElementById('b11-top-posts'), hr = document.getElementById('b11-best-hours');
        const c = NS.topPostsCache;
        if (!el || !c) return;
        if (!c.top.length) { el.innerText = 'لا توجد منشورات'; return; }
        el.innerHTML = c.top.map(p => {
            const rkey = String(p.uri).split('/').pop();
            const link = `https://bsky.app/profile/${encodeURIComponent((p.author && p.author.handle) || '')}/post/${rkey}`;
            return `<div style="margin:3px 0;">⭐ ${NS.postScore(p)} (❤️${p.likeCount || 0} 🔁${p.repostCount || 0} 💬${p.replyCount || 0}) — <a href="${link}" target="_blank" style="color:#60a5fa;">${NS.esc(String((p.record && p.record.text) || '').slice(0, 40))}</a></div>`;
        }).join('');
        if (hr) hr.innerText = c.hours.length
            ? '⏰ أفضل أوقات نشر لك: ' + c.hours.map(x => `${x.h}:00 (متوسط ${x.avg.toFixed(1)})`).join(' | ')
            : `(تحليل ${c.total} منشوراً — لا بيانات كافية لتحديد أفضل ساعة بعد)`;
    };

    /* ربط الأحداث */
    const origBind = NS.bindDashboardEvents;
    NS.bindDashboardEvents = function (panel, mini) {
        origBind(panel, mini);
        NS.bindExtras(panel);
    };

    NS.bindExtras = function (panel) {
        const $ = id => document.getElementById(id);
        const bs = (id, key, kind) => {
            const el = $(id);
            if (!el) return;
            if (kind === 'check') el.onchange = e => { NS.state[key] = e.target.checked; NS.saveSettings(); if (key === 'rampUp') NS.renderSafety(); };
            else if (kind === 'num') el.oninput = e => { const v = parseFloat(e.target.value); if (!isNaN(v)) { NS.state[key] = v; NS.saveSettings(); } };
            else if (kind === 'select') el.onchange = e => { NS.state[key] = e.target.value; NS.saveSettings(); };
            else el.oninput = e => { NS.state[key] = e.target.value; NS.saveSettings(); };
            el.onblur = () => NS.forceSaveSettings();
        };
        [['b11-api-mode', 'apiMode'], ['b11-kw-en', 'kwEnabled'], ['b11-kw-like', 'kwLike'], ['b11-kw-follow', 'kwFollow'],
         ['b11-unf-api', 'apiUnfollow'], ['b11-safety', 'autoSafety'], ['b11-ramp', 'rampUp'], ['b11-mod-en', 'modEnabled'],
         ['b11-mod-noav', 'modNoAvatar'], ['b11-best-en', 'bestRepostEnabled'], ['b11-rss-en', 'rssEnabled'],
         ['b11-nt-en', 'notifyEnabled'], ['b11-nt-mention', 'notifyMentions'], ['b11-nt-follow', 'notifyFollows'],
         ['b11-nt-err', 'notifyErrors'], ['b11-growth-en', 'trackGrowth']].forEach(([id, k]) => bs(id, k, 'check'));
        [['b11-api-likes', 'apiPerRunLikes'], ['b11-kw-max', 'kwMaxPerRun'], ['b11-kw-every', 'kwEveryMin'],
         ['b11-unf-max', 'apiUnfollowMax'], ['b11-unf-grace', 'apiUnfollowGraceDays'], ['b11-unf-daily', 'dailyLimitUnfollows'],
         ['b11-mod-age', 'modMinAgeDays'], ['b11-mod-max', 'modMaxPerRun'], ['b11-best-every', 'bestRepostEveryDays'],
         ['b11-best-min', 'bestRepostMinDays'], ['b11-rss-int', 'rssIntervalMin']].forEach(([id, k]) => bs(id, k, 'num'));
        [['b11-api-feed', 'apiFeedUri'], ['b11-kw-q', 'kwQueries'], ['b11-whitelist', 'whitelist'], ['b11-mod-kw', 'modKeywords'],
         ['b11-rss-tpl', 'rssTemplate']].forEach(([id, k]) => bs(id, k, 'text'));
        bs('b11-mod-action', 'modAction', 'select');
        const rssUrl = $('b11-rss-url');
        if (rssUrl) rssUrl.oninput = e => { NS.state.rssUrl = e.target.value.trim(); NS.state.rssInit = false; NS.state.rssSeen = []; NS.saveSettings(); };

        // حماية
        const sc = $('b11-safety-clear'); if (sc) sc.onclick = () => NS.clearSafetyPause();

        // نشر دوري
        const recAdd = $('b11-rec-add');
        if (recAdd) recAdd.onclick = () => {
            const raw = ($('b11-rec-texts').value || '').trim();
            const texts = raw.split(/\n[ \t]*===[ \t]*\n/).map(t => t.trim()).filter(Boolean);
            if (!texts.length) { alert('أدخل نص المنشور'); return; }
            const acc = $('b11-post-account') ? parseInt($('b11-post-account').value, 10) : -1;
            const item = { id: Date.now() + '_' + Math.random().toString(36).slice(2, 6), texts,
                freq: $('b11-rec-freq').value, dow: parseInt($('b11-rec-dow').value, 10),
                hour: Math.min(23, Math.max(0, parseInt($('b11-rec-hour').value, 10) || 0)),
                idx: 0, accountIdx: isNaN(acc) ? -1 : acc };
            item.nextRun = NS.computeNextRun(item, Date.now());
            NS.state.recurring.push(item);
            NS.forceSaveSettings();
            $('b11-rec-texts').value = '';
            NS.renderRecurring();
        };

        // RSS
        const rssTest = $('b11-rss-test');
        if (rssTest) rssTest.onclick = async () => {
            rssTest.disabled = true; rssTest.innerText = '⏳...';
            try {
                const wasInit = NS.state.rssInit;
                const n = await NS.rssCheck();
                alert(wasInit ? (n ? '✅ تم نشر مقال جديد' : 'ℹ️ لا توجد مقالات جديدة') : '✅ تم تسجيل المقالات الحالية كمقروءة. الجديد فقط سيُنشر.');
            } catch (e) { alert('❌ ' + e.message); }
            rssTest.disabled = false; rssTest.innerText = '🔍 فحص الآن';
        };

        // أسرار التنبيهات
        const secStatus = () => {
            const el = $('b11-sec-status');
            if (el) el.innerText = `Telegram: ${NS.hasSecret('tgToken') && NS.hasSecret('tgChat') ? '✅' : '—'} | Discord: ${NS.hasSecret('discord') ? '✅' : '—'} (محفوظة مشفّرة)`;
        };
        secStatus();
        const secSave = $('b11-sec-save');
        if (secSave) secSave.onclick = async () => {
            const map = { 'b11-sec-tgtoken': 'tgToken', 'b11-sec-tgchat': 'tgChat', 'b11-sec-discord': 'discord' };
            for (const [id, name] of Object.entries(map)) {
                const el = $(id);
                if (el && el.value.trim()) {
                    if (name === 'discord' && !/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(el.value.trim())) { alert('رابط Discord Webhook غير صالح'); continue; }
                    await NS.setSecret(name, el.value.trim()); el.value = '';
                }
            }
            secStatus();
        };
        const secTest = $('b11-sec-test');
        if (secTest) secTest.onclick = async () => {
            const ok = await NS.notifyExternal('✅ اختبار تنبيه من بوت بلو سكاي', true);
            alert(ok ? '✅ أُرسل الاختبار' : '❌ فشل — تحقق من البيانات المحفوظة');
        };

        // تحليلات
        const anRefresh = $('b11-an-refresh');
        if (anRefresh) anRefresh.onclick = async () => {
            if (!NS.hasAppPassword()) { alert('احفظ كلمة مرور التطبيق أولاً (تبويب ⏰ نشر)'); return; }
            anRefresh.disabled = true; anRefresh.innerText = '⏳...';
            try { await NS.apiSnapshot(); await NS.apiTopPosts(); } catch (e) { alert('❌ ' + e.message); }
            anRefresh.disabled = false; anRefresh.innerText = '🔄 تحديث التحليلات';
        };
        ['followers', 'follows'].forEach(kind => {
            const b = $('b11-csv-' + kind);
            if (!b) return;
            b.onclick = async () => {
                if (!NS.hasAppPassword()) { alert('احفظ كلمة مرور التطبيق أولاً'); return; }
                b.disabled = true;
                try {
                    const n = await NS.exportGraphCsv(kind, c => { const st = $('b11-csv-status'); if (st) st.innerText = `⏳ ${c} حساب...`; });
                    const st = $('b11-csv-status'); if (st) st.innerText = `✅ تم تصدير ${n} حساب`;
                } catch (e) { alert('❌ ' + e.message); }
                b.disabled = false;
            };
        });

        // منشور جديد: اقتباس + عدّاد
        const txtEl = $('b11-post-text'), cntEl = $('b11-post-count');
        const updateCount = () => {
            if (!txtEl || !cntEl) return;
            const parts = txtEl.value.split(/\n[ \t]*---[ \t]*\n/).map(t => t.trim());
            const glen = t => (typeof Intl !== 'undefined' && Intl.Segmenter) ? [...new Intl.Segmenter().segment(t)].length : [...t].length;
            const f = NS.buildFacets(txtEl.value);
            cntEl.innerHTML = parts.map((p, i) => { const l = glen(p); return `<span style="color:${l > 300 ? '#ef4444' : '#94a3b8'}">${parts.length > 1 ? 'جزء ' + (i + 1) + ': ' : ''}${l}/300</span>`; }).join(' • ')
                + (f.length ? ` • 🔗 ${f.length} رابط/هاشتاج` : '');
        };
        if (txtEl) { txtEl.addEventListener('input', updateCount); updateCount(); }
        const addBtn = $('b11-add-post');
        if (addBtn) {
            const orig = addBtn.onclick;
            addBtn.onclick = () => {
                const before = NS.state.scheduledPosts.length;
                const q = ($('b11-post-quote').value || '').trim();
                orig();
                if (NS.state.scheduledPosts.length > before) {
                    if (q) { NS.state.scheduledPosts[NS.state.scheduledPosts.length - 1].quoteUrl = q; NS.forceSaveSettings(); }
                    $('b11-post-quote').value = '';
                    updateCount();
                }
            };
        }

        // ── النشر المتقاطع ──
        [['b11-cp-en', 'crossPostEnabled'], ['b11-cp-tg', 'crossPostTelegram'], ['b11-cp-mast', 'crossPostMastodon'],
         ['b11-cp-tum', 'crossPostTumblr'], ['b11-cp-fb', 'crossPostFacebook']].forEach(([id, k]) => bs(id, k, 'check'));
        [['b11-cp-mast-inst', 'mastodonInstance'], ['b11-cp-tum-blog', 'tumblrBlogName'], ['b11-cp-fb-page', 'facebookPageId']]
            .forEach(([id, k]) => bs(id, k, 'text'));
        const cpSecrets = {
            'b11-cp-tgtoken': 'crossTgToken', 'b11-cp-tgchat': 'crossTgChat', 'b11-cp-mast-token': 'mastodonToken',
            'b11-cp-tum-ck': 'tumblrConsumerKey', 'b11-cp-tum-cs': 'tumblrConsumerSecret',
            'b11-cp-tum-tk': 'tumblrToken', 'b11-cp-tum-ts': 'tumblrTokenSecret', 'b11-cp-fb-token': 'facebookPageToken'
        };
        const cpSave = $('b11-cp-save');
        if (cpSave) cpSave.onclick = async () => {
            let n = 0;
            for (const [id, name] of Object.entries(cpSecrets)) {
                const el = $(id);
                if (el && el.value.trim()) {
                    await NS.setSecret(name, el.value.trim());
                    el.value = '';
                    el.placeholder = '•••••• (محفوظ — اكتب جديداً للتغيير)';
                    n++;
                }
            }
            NS.forceSaveSettings();
            alert(n ? `✅ حُفظ ${n} مفتاح مشفّراً` : 'ℹ️ لا توجد مفاتيح جديدة للحفظ');
        };
        const cpTest = $('b11-cp-test');
        if (cpTest) cpTest.onclick = async () => {
            if (!NS.state.crossPostEnabled) { alert('فعّل النشر المتقاطع أولاً'); return; }
            if (!confirm('سيُنشر منشور تجريبي علنياً على المنصات المفعّلة. متابعة؟')) return;
            cpTest.disabled = true;
            try {
                const r = await NS.crossPost({ text: '✅ اختبار النشر المتقاطع — ' + new Date().toLocaleString('ar-EG') });
                const keys = Object.keys(r);
                alert(keys.length ? keys.map(k => (r[k] ? '✅ ' : '❌ ') + k).join('\n') : 'لا توجد منصة مفعّلة');
            } catch (e) { alert('❌ ' + e.message); }
            cpTest.disabled = false;
        };

        // تحديث العرض عند فتح التبويبات
        panel.querySelectorAll('.b11-tab').forEach(tab => {
            tab.addEventListener('click', () => {
                if (tab.dataset.t === 'auto') NS.renderSafety();
                if (tab.dataset.t === 'content') { NS.renderRecurring(); secStatus(); }
                if (tab.dataset.t === 'analytic') { NS.renderGrowth(); NS.renderTopPosts(); }
            });
        });
        NS.renderSafety(); NS.renderRecurring(); NS.renderGrowth();
    };

    console.log('📦 extras محمّل - v' + NS.version);
})();


