/* ═══════════════════ actions — الإجراءات التلقائية ═══════════════════ */
(function () {
    'use strict';
    const LS = window.__BSKY_LS;
    const NS = window.__BSKY;
    if (!NS) { console.error('❌ actions'); return; }

    NS.getSession = function () { return NS.getCurrentSession(); };

    NS.publishScheduledPost = async function (post) {
        const box = { s: null };
        let targetLabel = 'الحساب الحالي';
        try {
            if (typeof post.accountIdx === 'number' && post.accountIdx >= 0) {
                const p = NS.profiles[post.accountIdx];
                if (!p) { NS.pushLog('post-fail', '❌ الحساب محذوف'); return false; }
                targetLabel = p.name;
                box.s = await NS.getProfileSession(post.accountIdx);
            } else {
                box.s = await NS.getCurrentSession();
            }
        } catch (e) {
            NS.pushLog('post-fail', `❌ [${targetLabel}] ${e.message}`);
            NS.captureError(e, 'publishScheduledPost.session');
            return false;
        }

        // طلب موثّق مع تجديد الجلسة عند 401
        const authed = async (url, opts) => {
            opts = opts || {};
            const mk = () => Object.assign({}, opts, { headers: Object.assign({}, opts.headers, { Authorization: 'Bearer ' + box.s.accessJwt }) });
            let r = await NS.http(url, mk());
            if (r.status === 401) {
                try { box.s = await NS.refreshSessionFor(box.s.handle); } catch (e) { throw new Error('فشل تجديد الجلسة'); }
                r = await NS.http(url, mk());
            }
            if (NS.safetyObserveHttp) NS.safetyObserveHttp(r.status);
            return r;
        };
        const glen = t => (typeof Intl !== 'undefined' && Intl.Segmenter) ? [...new Intl.Segmenter().segment(t)].length : [...t].length;

        const resolveQuote = async url => {
            const m = String(url).match(/bsky\.app\/profile\/([^/\s]+)\/post\/([A-Za-z0-9]+)/);
            if (!m) throw new Error('رابط الاقتباس غير صالح');
            let did = decodeURIComponent(m[1]);
            if (!did.startsWith('did:')) {
                const r = await authed('https://bsky.social/xrpc/com.atproto.identity.resolveHandle?handle=' + encodeURIComponent(did));
                if (!r.ok) throw new Error('تعذّر حلّ حساب الاقتباس');
                did = (await r.json()).did;
            }
            const uri = `at://${did}/app.bsky.feed.post/${m[2]}`;
            const r2 = await authed('https://bsky.social/xrpc/app.bsky.feed.getPosts?uris=' + encodeURIComponent(uri));
            if (!r2.ok) throw new Error('تعذّر جلب المنشور المقتبس');
            const pp = ((await r2.json()).posts || [])[0];
            if (!pp) throw new Error('المنشور المقتبس غير موجود');
            return { uri: pp.uri, cid: pp.cid };
        };

        let root = null;
        try {
            // Thread: افصل المنشورات بسطر --- فقط
            const parts = String(post.text || '').split(/\n[ \t]*---[ \t]*\n/).map(t => t.trim()).filter(Boolean);
            if (!parts.length) parts.push('');
            if (NS.state.weatherPosts) {
                const w = await NS.fetchWeather();
                if (w) parts[0] += `\n\n🌤️ ${NS.state.weatherCity}: ${w.temp}°C ${w.desc}`;
            }
            if (NS.state.worldEvents) {
                const ev = NS.getWorldEvent();
                if (ev) parts[0] = ev + '\n\n' + parts[0];
            }
            parts[0] = NS.appendHashtags(parts[0]);
            parts.forEach((t, i) => { const l = glen(t); if (l > 300) throw new Error(`${parts.length > 1 ? 'الجزء ' + (i + 1) : 'النص'} أطول من 300 حرف (${l})`); });

            // وسائط
            let mediaEmbed = null;
            const mediaFile = post.hasMedia && post.id ? NS.mediaBlobs.get(post.id) : null;
            if (mediaFile) {
                try {
                    const blob = await NS.uploadBlob(box.s.accessJwt, mediaFile, box.s.handle);
                    if (post.mediaType === 'video') mediaEmbed = { $type: 'app.bsky.embed.video', video: blob };
                    else mediaEmbed = { $type: 'app.bsky.embed.images', images: [{ image: blob, alt: post.mediaAlt || '' }] };
                } catch (e) {
                    NS.pushLog('post-fail', '⚠️ فشل رفع المرفق: ' + e.message);
                }
            } else if (post.hasMedia) {
                NS.pushLog('post-fail', '⚠️ المرفق غير متاح');
            }

            // اقتباس / بطاقة رابط
            let embed = mediaEmbed;
            if (post.quoteUrl) {
                const ref = await resolveQuote(post.quoteUrl);
                const rec = { $type: 'app.bsky.embed.record', record: ref };
                embed = mediaEmbed ? { $type: 'app.bsky.embed.recordWithMedia', record: rec, media: mediaEmbed } : rec;
            } else if (!embed && post.external && post.external.uri) {
                embed = { $type: 'app.bsky.embed.external', external: {
                    uri: post.external.uri, title: String(post.external.title || post.external.uri).slice(0, 300),
                    description: String(post.external.description || '').slice(0, 1000) } };
            }

            const lang = /^[a-z]{2,3}$/i.test(NS.state.languageFilter || '') ? NS.state.languageFilter.toLowerCase() : 'ar';
            let parent = null;
            for (let i = 0; i < parts.length; i++) {
                const record = { $type: 'app.bsky.feed.post', text: parts[i], createdAt: new Date().toISOString(), langs: [lang] };
                const facets = NS.buildFacets(parts[i]);
                if (facets.length) record.facets = facets;
                if (i === 0 && embed) record.embed = embed;
                if (parent) record.reply = { root, parent };
                const res = await authed('https://bsky.social/xrpc/com.atproto.repo.createRecord', {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ repo: box.s.did, collection: 'app.bsky.feed.post', record })
                });
                if (!res.ok) {
                    const errTxt = await res.text().catch(() => '');
                    throw new Error('فشل النشر: HTTP ' + res.status + ' ' + errTxt.slice(0, 100));
                }
                const j = await res.json();
                const ref = { uri: j.uri, cid: j.cid };
                if (!root) root = ref;
                parent = ref;
                NS.bumpStat('posts');
                NS.dailyIncrement('posts');
                if (i < parts.length - 1) await NS.sleep(NS.rand(800, 1600));
            }

            NS.pushLog('post', `✅ [${targetLabel}] "${parts[0].slice(0, 40)}..."${parts.length > 1 ? ` (Thread × ${parts.length})` : ''}`);
            NS.notify('تم النشر', `${targetLabel}: ${parts[0].slice(0, 40)}`);

            // ✅ النشر المتقاطع
            if (NS.crossPost) {
                try {
                    await NS.crossPost({
                        text: parts[0],
                        mediaFile: mediaFile,
                        mediaType: post.mediaType,
                        mediaAlt: post.mediaAlt || '',
                        targets: post.crossTargets, captionless: !!post.crossNoCaption
                    });
                } catch (e) {
                    NS.pushLog('crosspost-fail', '❌ ' + e.message);
                }
            }

            if (post.id && NS.mediaBlobs.has(post.id)) NS.mediaBlobs.delete(post.id);
            return true;
        } catch (err) {
            NS.pushLog('post-fail', `❌ [${targetLabel}] ${err.message}`);
            NS.captureError(err, 'publishScheduledPost');
            if (NS.notifyError) NS.notifyError('فشل النشر: ' + err.message);
            // نُشر جزء من الـ Thread: لا نعيد المحاولة حتى لا يتكرر
            return !!root;
        }
    };

    // ✅ forceSaveSettings يستبدل المصفوفة بنسخ، لذا نحدّث المنشور الحالي بالمعرّف
    NS._publishingIds = NS._publishingIds || new Set();
    NS.checkScheduledPosts = function () {
        const now = Date.now();
        NS.state.scheduledPosts.slice().forEach(p => {
            if (p.posted || p.time > now || NS._publishingIds.has(p.id)) return;
            NS._publishingIds.add(p.id);
            NS.publishScheduledPost(p).then(ok => {
                NS._publishingIds.delete(p.id);
                if (ok) {
                    const cur = NS.state.scheduledPosts.find(x => x.id === p.id);
                    if (cur) cur.posted = true;
                    NS.forceSaveSettings();
                    NS.renderScheduledPosts();
                }
            }).catch(() => { NS._publishingIds.delete(p.id); });
        });
    };

    NS.checkContentCalendar = function () {
        if (!NS.state.calendarEnabled) return;
        const now = new Date(), hour = now.getHours();
        const dayNames = ['sun','mon','tue','wed','thu','fri','sat'];
        const dayKey = dayNames[now.getDay()];
        const content = NS.state.calendar[dayKey];
        if (!content) return;
        const todayKey = `${NS.todayStr()}_calendar_${dayKey}`;
        if (NS.state.processedPosts.includes(todayKey)) return;
        if (hour !== 10) return;
        if (NS._calendarBusy) return;
        NS._calendarBusy = true;
        NS.publishScheduledPost({ text: content }).then(ok => {
            NS._calendarBusy = false;
            if (ok) { NS.state.processedPosts.push(todayKey); NS.forceSaveSettings(); }
        }).catch(() => { NS._calendarBusy = false; });
    };

    // ✅ نجاح المتابعة: الزر نفسه أو وجود unfollowBtn داخل الحاوية
    const followDone = t => NS.isAlreadyFollowing(t.btn) || !!(t.post && t.post.querySelector('[data-testid="unfollowBtn"]'));
    const likeDone = t => NS.isAlreadyLiked(t.btn) || !!(t.post && t.post.querySelector('[data-testid="unlikeBtn"]'));

    // متابعة عبر API (بديل عندما لا يوجد زر Follow داخل إشعار "تابعك")
    NS.apiFollow = async function (actor) {
        let session = await NS.getCurrentSession();
        const call = async (url, opts) => {
            opts = opts || {};
            opts.headers = Object.assign({}, opts.headers, { 'Authorization': 'Bearer ' + session.accessJwt });
            let r = await NS.http(url, opts);
            if (r.status === 401) {
                session = await NS.refreshSessionFor(session.handle);
                opts.headers.Authorization = 'Bearer ' + session.accessJwt;
                r = await NS.http(url, opts);
            }
            return r;
        };
        const pr = await call('https://bsky.social/xrpc/app.bsky.actor.getProfile?actor=' + encodeURIComponent(actor));
        if (!pr.ok) throw new Error('getProfile HTTP ' + pr.status);
        const prof = await pr.json();
        if (prof && prof.viewer && prof.viewer.following) return 'already';
        const res = await call('https://bsky.social/xrpc/com.atproto.repo.createRecord', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ repo: session.did, collection: 'app.bsky.graph.follow',
                record: { $type: 'app.bsky.graph.follow', subject: prof.did, createdAt: new Date().toISOString() } })
        });
        if (!res.ok) throw new Error('follow HTTP ' + res.status);
        return 'followed';
    };

    NS.doFollowBack = async function (myGen) {
        if (!location.pathname.includes('/notifications')) return 0;
        const n = await NS.doFollowBackDom(myGen);
        if (n > 0 || !NS.hasAppPassword() || NS.state.dryRun) return n;
        if (!NS.dailyCheck('followBacks')) return 0;
        let count = 0;
        const items = Array.from(document.querySelectorAll('[data-testid^="feedItem-by-"]'));
        for (const it of items) {
            if (myGen !== NS.loopGeneration || NS.state.paused) return count;
            if (!NS.rateCheck() || !NS.dailyCheck('followBacks')) break;
            if (NS.detectNotificationType((it.innerText || '').slice(0, 300)) !== 'follow') continue;
            const h = NS.getHandleFromContainer(it);
            if (!h || h === NS.state.myHandle || NS.containsBlacklisted(h)) continue;
            if (NS.state.processedFollowBacks.includes(h)) continue;
            NS.state.processedFollowBacks.push(h);
            try {
                NS.rateRecord();
                const r = await NS.apiFollow(h);
                if (r === 'followed') {
                    NS.bumpStat('followBacks'); NS.dailyIncrement('followBacks'); count++;
                    NS.pushLog('follow-back', `🔄 (API) ${h}`);
                } else NS.pushLog('follow-back', `↩️ تتابعه مسبقاً: ${h}`);
            } catch (e) {
                NS.pushLog('follow-back-fail', `❌ ${h}: ${e.message}`);
            }
            if (!await NS.sleepGen(NS.rand(1500, 3000), myGen)) return count;
        }
        if (count) NS.saveSettings();
        return count;
    };

    NS.doFollowBackDom = async function (myGen) {
        if (!location.pathname.includes('/notifications')) return 0;
        if (!NS.dailyCheck('followBacks')) { NS.pushLog('limit', '⛔ حد رد المتابعة'); return 0; }
        const targets = NS.collectAllFollowButtons();
        NS.updateDebugInfo('follow', targets.length);
        let count = 0;
        for (const t of targets) {
            if (myGen !== NS.loopGeneration || NS.state.paused) return count;
            if (!NS.rateCheck()) break;
            if (NS.state.processedFollowBacks.includes(t.handle)) continue;
            if (NS.state.dryRun) { NS.pushLog('dry', `رد متابعة: ${t.handle}`); continue; }
            t.btn.scrollIntoView({ block: 'center', behavior: 'instant' });
            if (!await NS.sleepGen(NS.rand(700, 1500), myGen)) return count;
            NS.rateRecord();
            NS.fire(t.btn);
            if (!await NS.sleepGen(NS.rand(2000, 3000), myGen)) return count;
            if (followDone(t)) {
                NS.state.processedFollowBacks.push(t.handle);
                NS.bumpStat('followBacks');
                NS.dailyIncrement('followBacks');
                count++;
                NS.pushLog('follow-back', `🔄 ${t.handle}`);
                NS.notify('رد متابعة', `تابعت ${t.handle}`);
            } else {
                NS.state.processedFollowBacks.push(t.handle);
                NS.pushLog('follow-back-fail', `❌ ${t.handle}`);
            }
        }
        if (count) NS.saveSettings();
        return count;
    };

    NS.doLikeCommenters = async function (myGen) {
        const onN = location.pathname.includes('/notifications');
        const onP = /\/profile\/[^/]+/.test(location.pathname);
        if (!onN && !onP) return 0;
        if (!NS.dailyCheck('commentLikes')) return 0;
        const targets = NS.collectAllLikeButtons();
        NS.updateDebugInfo('like', targets.length);
        let count = 0;
        for (const t of targets) {
            if (myGen !== NS.loopGeneration || NS.state.paused) return count;
            if (!NS.rateCheck()) break;
            if (NS.state.processedCommentLikes.includes(t.key)) continue;
            if (NS.state.dryRun) { NS.pushLog('dry', `إعجاب معلّق`); continue; }
            t.btn.scrollIntoView({ block: 'center', behavior: 'instant' });
            if (!await NS.sleepGen(NS.rand(700, 1400), myGen)) return count;
            NS.rateRecord();
            NS.fire(t.btn);
            if (!await NS.sleepGen(NS.rand(1500, 2500), myGen)) return count;
            if (likeDone(t)) {
                NS.state.processedCommentLikes.push(t.key);
                NS.bumpStat('commentLikes');
                NS.dailyIncrement('commentLikes');
                count++;
                NS.pushLog('comment-like', `❤️ ${t.key.slice(0, 40)}`);
            } else {
                NS.state.processedCommentLikes.push(t.key);
                NS.pushLog('comment-like-fail', `❌ ${t.key.slice(0, 40)}`);
            }
        }
        if (count) NS.saveSettings();
        return count;
    };

    NS.doAutoLike = async function (myGen) {
        if (Math.random() * 100 > NS.state.likeRatio) return 0;
        if (!NS.dailyCheck('likes')) { NS.pushLog('limit', '⛔ حد الإعجاب'); return 0; }
        const targets = NS.collectAllLikeButtons();
        NS.updateDebugInfo('like', targets.length);
        let count = 0;
        for (const t of targets) {
            if (myGen !== NS.loopGeneration || NS.state.paused) return count;
            if (!NS.rateCheck()) break;
            if (NS.state.processedLikes.includes(t.key)) continue;
            t.btn.scrollIntoView({ block: 'center', behavior: 'instant' });
            if (!await NS.sleepGen(NS.rand(700, 1400), myGen)) return count;
            if (NS.state.dryRun) { NS.pushLog('dry', `إعجاب`); continue; }
            NS.rateRecord();
            NS.fire(t.btn);
            if (!await NS.sleepGen(NS.rand(1500, 2500), myGen)) return count;
            if (likeDone(t)) {
                NS.state.processedLikes.push(t.key);
                NS.bumpStat('likes');
                NS.dailyIncrement('likes');
                count++;
                NS.pushLog('like', `✅ ${t.key.slice(0, 50)}`);
                NS.state.lastClickResult = `✅ إعجاب`;
            } else {
                NS.state.processedLikes.push(t.key);
                NS.pushLog('like-fail', `❌ ${t.key.slice(0, 40)}`);
            }
        }
        if (count) NS.saveSettings();
        return count;
    };

    NS.doAutoFollow = async function (myGen) {
        if (Math.random() * 100 > NS.state.followRatio) return 0;
        if (!NS.dailyCheck('follows')) { NS.pushLog('limit', '⛔ حد المتابعة'); return 0; }
        const targets = NS.collectAllFollowButtons();
        NS.updateDebugInfo('follow', targets.length);
        let count = 0;
        for (const t of targets) {
            if (myGen !== NS.loopGeneration || NS.state.paused) return count;
            if (!NS.rateCheck()) break;
            if (NS.state.processedFollows.includes(t.handle)) continue;
            if (NS.state.autoFollowBack && location.pathname.includes('/notifications')) {
                if (NS.state.processedFollowBacks.includes(t.handle)) continue;
            }
            t.btn.scrollIntoView({ block: 'center', behavior: 'instant' });
            if (!await NS.sleepGen(NS.rand(700, 1400), myGen)) return count;
            if (NS.state.dryRun) { NS.pushLog('dry', `متابعة: ${t.handle}`); continue; }
            NS.rateRecord();
            NS.fire(t.btn);
            if (!await NS.sleepGen(NS.rand(2000, 3200), myGen)) return count;
            if (followDone(t)) {
                NS.state.processedFollows.push(t.handle);
                NS.bumpStat('follows');
                NS.dailyIncrement('follows');
                count++;
                NS.pushLog('follow', `✅ ${t.handle}`);
            } else {
                NS.state.processedFollows.push(t.handle);
                NS.pushLog('follow-fail', `❌ ${t.handle}`);
            }
        }
        if (count) NS.saveSettings();
        return count;
    };

    NS.doAutoRepost = async function (myGen) {
        if (!NS.state.autoRepost) return 0;
        if (!NS.dailyCheck('reposts')) { NS.pushLog('limit', '⛔ حد إعادة النشر'); return 0; }
        const targets = NS.collectAllRepostButtons();
        let count = 0;
        for (const t of targets.slice(0, 3)) {
            if (myGen !== NS.loopGeneration || NS.state.paused) return count;
            if (!NS.rateCheck()) break;
            if (NS.state.processedReposts.includes(t.key)) continue;
            if (NS.state.dryRun) { NS.pushLog('dry', `إعادة نشر`); continue; }
            t.btn.scrollIntoView({ block: 'center', behavior: 'instant' });
            if (!await NS.sleepGen(NS.rand(700, 1400), myGen)) return count;
            NS.rateRecord();
            NS.fire(t.btn);
            if (!await NS.sleepGen(NS.rand(2000, 3000), myGen)) return count;
            const confirm = Array.from(document.querySelectorAll('[role="menuitem"], button'))
                .find(b => { const txt = (b.innerText || '').trim().toLowerCase(); return txt === 'repost' || txt === 'إعادة نشر'; });
            if (confirm) { NS.fire(confirm); await NS.sleepGen(1500, myGen); }
            NS.state.processedReposts.push(t.key);
            NS.bumpStat('reposts');
            NS.dailyIncrement('reposts');
            count++;
            NS.pushLog('repost', `🔄 ${t.key.slice(0, 40)}`);
        }
        if (count) NS.saveSettings();
        return count;
    };

    NS.waitForConfirmModal = async function (maxWaitMs, myGen) {
        maxWaitMs = maxWaitMs || 5000;
        const start = Date.now();
        while (Date.now() - start < maxWaitMs) {
            if (myGen !== NS.loopGeneration) return null;
            if (NS.state.paused) return null;
            const confirm = Array.from(document.querySelectorAll('button, [role="button"], [role="menuitem"]'))
                .find(b => {
                    if (NS.isInsidePanel(b)) return false;
                    const t = (b.innerText || '').trim().toLowerCase();
                    const l = (b.getAttribute('aria-label') || '').toLowerCase();
                    return t === 'unfollow' || t === 'إلغاء المتابعة' || l.includes('unfollow') || l.includes('إلغاء المتابعة');
                });
            if (confirm) return confirm;
            await NS.sleep(200);
        }
        return null;
    };

    NS.doCleanupNonFollowers = async function (myGen) {
        if (!NS.isOwnProfilePage(['follows', 'following'])) return 0;
        if (!NS.state.autoUnfollow) return 0;
        if (NS.state.knownFollowers.length === 0) { NS.pushLog('cleanup', '⚠️ زُر /followers أولاً'); return 0; }
        const followers = new Set(NS.state.knownFollowers);
        const buttonsData = [], seen = new Set();
        const allBtns = document.querySelectorAll('button, [role="button"]');
        for (const btn of allBtns) {
            if (NS.isInsidePanel(btn) || !NS.isAlreadyFollowing(btn)) continue;
            let container = btn, found = false;
            for (let i = 0; i < 15 && container; i++) {
                if (container.querySelector && container.querySelector('a[href^="/profile/"]')) { found = true; break; }
                container = container.parentElement;
            }
            if (!found || !container) continue;
            const h = NS.getHandleFromContainer(container);
            if (!h || seen.has(h)) continue;
            seen.add(h);
            buttonsData.push({ btn, container, handle: h });
        }
        NS.pushLog('cleanup', `📋 ${buttonsData.length} زر متابَع`);
        if (!buttonsData.length) return 0;
        let n = 0, skipped = 0, failed = 0;
        for (const item of buttonsData) {
            if (myGen !== NS.loopGeneration || NS.state.paused) return n;
            if (!NS.rateCheck()) break;
            const h = item.handle;
            if (followers.has(h)) { skipped++; continue; }
            if (NS.state.unfollowedUsers.includes(h)) continue;
            if (NS.state.dryRun) { NS.pushLog('dry', `إلغاء: ${h}`); continue; }
            item.btn.scrollIntoView({ block: 'center', behavior: 'instant' });
            if (!await NS.sleepGen(NS.rand(500, 1000), myGen)) return n;
            NS.rateRecord();
            NS.fire(item.btn);

            // ✅ إما نافذة تأكيد، أو إلغاء مباشر (الزر يتحول إلى Follow)
            const flipped = () => !NS.isAlreadyFollowing(item.btn) ||
                !!item.container.querySelector('[data-testid="followBtn"]');
            let confirm = null, waitMs = 0;
            while (waitMs < 5000 && !confirm) {
                if (myGen !== NS.loopGeneration || NS.state.paused) return n;
                await NS.sleep(200);
                waitMs += 200;
                if (flipped()) break;
                confirm = await NS.waitForConfirmModal(100, myGen);
            }
            if (!confirm && flipped()) {
                NS.bumpStat('unfollows');
                NS.state.unfollowedUsers.push(h);
                NS.pushLog('cleanup-unfollow', `🧹 ${h}`);
                n++;
            } else if (confirm) {
                await NS.sleepGen(NS.rand(300, 600), myGen);
                NS.fire(confirm);
                await NS.sleepGen(NS.rand(1500, 2500), myGen);
                NS.bumpStat('unfollows');
                NS.state.unfollowedUsers.push(h);
                NS.pushLog('cleanup-unfollow', `🧹 ${h}`);
                n++;
            } else {
                failed++;
                NS.pushLog('cleanup-fail', `⚠️ ${h}`);
            }
            if (!await NS.sleepGen(NS.rand(1500, 3000), myGen)) return n;
        }
        NS.pushLog('cleanup', `📊 ألغيت ${n} | تخطّيت ${skipped} | فشل ${failed}`);
        if (n) NS.saveSettings();
        return n;
    };

    NS.doReplyToNotifications = async function (myGen) {
        if (!location.pathname.includes('/notifications')) return 0;
        if (!NS.dailyCheck('notifReplies')) return 0;

        const notifications = Array.from(document.querySelectorAll('[data-testid^="feedItem-by-"]'));
        if (!notifications.length) return 0;

        let count = 0;
        for (const n of notifications) {
            if (myGen !== NS.loopGeneration || NS.state.paused) return count;
            if (!NS.rateCheck()) break;

            const txt = (n.innerText || '').slice(0, 500);
            const type = NS.detectNotificationType(txt);
            if (type !== 'reply') continue;

            const key = txt.slice(0, 100);
            if (NS.state.processedNotifReplies.includes(key)) continue;
            if (NS.state.onlyArabic && !NS.isArabicText(txt)) continue;
            if (NS.containsBlacklisted(txt)) continue;

            let replyBtn = n.querySelector('[data-testid="replyBtn"], [data-testid="reply-button"], [data-testid="replyButton"]');
            if (!replyBtn) {
                replyBtn = Array.from(n.querySelectorAll('button, [role="button"]')).find(b => {
                    if (NS.isInsidePanel(b)) return false;
                    const aria = (b.getAttribute('aria-label') || '').toLowerCase().trim();
                    const txtBtn = (b.innerText || '').trim().toLowerCase();
                    const tid = (b.getAttribute('data-testid') || '').toLowerCase();
                    return tid.includes('reply') ||
                           aria === 'reply' || aria.startsWith('reply ') ||
                           aria === 'رد' || aria.startsWith('رد ') ||
                           txtBtn === 'reply' || txtBtn === 'رد';
                });
            }
            if (!replyBtn) continue;

            if (NS.state.dryRun) {
                NS.pushLog('dry', `رد إشعار: "${txt.slice(0, 40)}"`);
                NS.state.processedNotifReplies.push(key);
                continue;
            }

            if (NS.findComposer()) await NS.dismissComposer(myGen);
            replyBtn.scrollIntoView({ block: 'center', behavior: 'instant' });
            if (!await NS.sleepGen(NS.rand(800, 1500), myGen)) return count;

            NS.rateRecord();
            NS.fire(replyBtn);

            const editor = await NS.waitForComposer(myGen, 10000);
            if (!editor) {
                NS.pushLog('reply-fail', '❌ محرر رد الإشعار لم يظهر');
                NS.state.processedNotifReplies.push(key);
                try { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true })); } catch (e) {}
                await NS.sleepGen(800, myGen);
                continue;
            }
            await NS.sleepGen(NS.rand(800, 1500), myGen);

            let pool;
            if (NS.state.sentimentAnalysis) {
                const sent = NS.analyzeSentiment(txt);
                pool = sent === 'negative'
                    ? ["أتمنى لك الأفضل 💙", "الله يعينك 🙏"]
                    : String(NS.state.customReplyText || '').split('\n').map(s => s.trim()).filter(Boolean);
            } else {
                pool = String(NS.state.customReplyText || '').split('\n').map(s => s.trim()).filter(Boolean);
            }
            let selected = pool.length > 0 ? pool[NS.rand(0, pool.length - 1)] : "شكراً! 🙏";
            selected = NS.applyTemplateVars(selected, { name: 'صديقي', post: txt });
            selected = NS.appendHashtags(selected);

            NS.setInputValue(editor, selected);
            if (!await NS.sleepGen(NS.rand(1200, 2000), myGen)) return count;

            const written = (editor.value || editor.innerText || '').trim();
            if (!written) {
                NS.pushLog('reply-fail', '❌ النص لم يُكتب');
                NS.state.processedNotifReplies.push(key);
                continue;
            }

            const send = NS.findComposerSend();
            if (!send || send.disabled) {
                NS.pushLog('reply-fail', '❌ زر الإرسال غير متاح');
                NS.state.processedNotifReplies.push(key);
                continue;
            }
            NS.rateRecord();
            NS.fire(send);
            await NS.sleepGen(NS.rand(1500, 2500), myGen);

            NS.bumpStat('notifReplies');
            NS.dailyIncrement('notifReplies');
            count++;
            NS.state.processedNotifReplies.push(key);
            NS.pushLog('notif-reply', `✅ "${selected.slice(0, 30)}"`);
            NS.notify('رد إشعار', selected.slice(0, 40));
        }
        if (count) NS.saveSettings();
        return count;
    };

    NS.goBackToMessagesList = async function (myGen) {
        if (location.pathname === '/messages' || location.pathname.endsWith('/messages/')) return;
        const backBtn = document.querySelector('a[href="/messages"]')
                     || Array.from(document.querySelectorAll('button, [role="button"], a'))
                          .find(b => {
                              if (NS.isInsidePanel(b)) return false;
                              const aria = (b.getAttribute('aria-label') || '').toLowerCase();
                              return aria.includes('back') || aria.includes('رجوع') ||
                                     aria === 'العودة' || aria.includes('return');
                          });
        if (backBtn) { NS.fire(backBtn); await NS.sleepGen(NS.rand(1500, 2000), myGen); }
        else { history.back(); await NS.sleepGen(2000, myGen); }
    };

    // ✅ v1.0.25 — إعادة كتابة الرد على الرسائل:
    //  - إعادة جلب قائمة المحادثات في كل دورة (العناصر القديمة تُفصل من DOM بعد الرجوع)
    //  - فحص "You:/أنت:" يعمل حتى لو سبقه اسم المحادثة
    //  - مفتاح المحادثة = الرابط فقط + فترة تهدئة (لا يتأثر بتغيّر وقت "5m")
    //  - إرسال بزر Send أو بمفتاح Enter كبديل، ونجاح الإرسال يُتحقق منه بتفريغ الحقل
    const MSG_COOLDOWN_MS = 6 * 60 * 60 * 1000;
    const dryMsgSeen = new Set();

    const isMessagesList = () => /^\/messages\/?$/.test(location.pathname);

    const convoLinks = () => Array.from(document.querySelectorAll('a[href^="/messages/"]')).filter(a => {
        if (NS.isInsidePanel(a)) return false;
        const href = a.getAttribute('href') || '';
        if (!/^\/messages\/[^/?#]+/.test(href)) return false;
        if (/^\/messages\/(inbox|settings|requests)/.test(href)) return false;
        return true;
    });

    const convoName = a => {
        const label = (a.getAttribute('aria-label') || '').trim();
        if (label) return label;
        const first = (a.innerText || '').split('\n').map(x => x.trim()).filter(Boolean)[0];
        return first || 'محادثة';
    };

    NS.doReplyToMessages = async function (myGen) {
        if (!location.pathname.includes('/messages')) return 0;
        if (!isMessagesList()) {
            await NS.goBackToMessagesList(myGen);
            return 0;
        }
        if (!NS.dailyCheck('messages')) return 0;

        if (!NS.state.messageCooldown || typeof NS.state.messageCooldown !== 'object') NS.state.messageCooldown = {};
        const cd = NS.state.messageCooldown;
        const now0 = Date.now();
        Object.keys(cd).forEach(k => { if (now0 - cd[k] > MSG_COOLDOWN_MS * 2) delete cd[k]; });

        if (!convoLinks().length) { NS.pushLog('message-info', 'ℹ️ لا توجد محادثات (قد تكون الصفحة لم تكتمل)'); return 0; }

        let count = 0;
        const tried = new Set();

        for (let guard = 0; guard < 10; guard++) {
            if (myGen !== NS.loopGeneration || NS.state.paused) return count;
            if (!NS.rateCheck()) break;
            if (!NS.dailyCheck('messages')) break;

            if (!isMessagesList()) {
                await NS.goBackToMessagesList(myGen);
                if (!await NS.sleepGen(1200, myGen)) return count;
                if (!isMessagesList()) break;
            }

            // إعادة الجلب في كل دورة
            const c = convoLinks().find(a => {
                const href = a.getAttribute('href') || '';
                if (tried.has(href)) return false;
                const preview = (a.innerText || '').slice(0, 300);
                const name = convoName(a);
                if (name.toLowerCase().includes('deleted account')) { tried.add(href); return false; }
                // آخر رسالة منّي → لا نرد على أنفسنا
                if (/(^|\n)\s*(You|أنت)\s*[:：]/i.test(preview)) { tried.add(href); return false; }
                if (NS.containsBlacklisted(preview)) { tried.add(href); return false; }
                if (NS.state.onlyArabic && !NS.isArabicText(preview)) { tried.add(href); return false; }
                if (NS.state.dryRun) return !dryMsgSeen.has(href);
                return !(cd[href] && Date.now() - cd[href] < MSG_COOLDOWN_MS);
            });
            if (!c) break;

            const href = c.getAttribute('href') || '';
            const name = convoName(c);
            const previewText = (c.innerText || '').slice(0, 300);
            tried.add(href);

            if (NS.state.dryRun) {
                dryMsgSeen.add(href);
                NS.pushLog('dry', `رد رسالة: ${name}`);
                continue;
            }

            NS.fire(c);
            NS.pushLog('message-open', `📨 فتح: ${name}`);
            if (!await NS.sleepGen(NS.rand(2000, 3500), myGen)) return count;

            const editor = await NS.waitForComposer(myGen, 8000);
            if (!editor) {
                NS.pushLog('message-fail', `❌ محرر لم يظهر — ${name}`);
                cd[href] = Date.now();
                await NS.goBackToMessagesList(myGen);
                continue;
            }
            await NS.sleepGen(NS.rand(500, 900), myGen);

            const pool = String(NS.state.messageReplyText || '').split('\n').map(s => s.trim()).filter(Boolean);
            let selected = pool.length > 0 ? pool[NS.rand(0, pool.length - 1)] : "شكراً 🙏";
            selected = NS.applyTemplateVars(selected, { name, post: previewText });
            if (NS.state.autoHashtags) selected = NS.appendHashtags(selected);

            NS.setInputValue(editor, selected);
            if (!await NS.sleepGen(NS.rand(1200, 2000), myGen)) return count;

            const readEditor = () => (editor.value != null && editor.tagName === 'TEXTAREA'
                ? editor.value : (editor.innerText || editor.textContent || '')).trim();
            if (!readEditor()) {
                NS.pushLog('message-fail', `❌ النص لم يُكتب — ${name}`);
                cd[href] = Date.now();
                await NS.goBackToMessagesList(myGen);
                continue;
            }

            const send = Array.from(document.querySelectorAll('button, [role="button"]')).find(b => {
                if (NS.isInsidePanel(b) || b.disabled) return false;
                if (b.getAttribute('aria-disabled') === 'true') return false;
                const l = (b.getAttribute('aria-label') || '').toLowerCase().trim();
                const t = (b.innerText || '').trim().toLowerCase();
                const tid = (b.getAttribute('data-testid') || '').toLowerCase();
                return l === 'send' || l.includes('send message') || l === 'إرسال' || l.includes('إرسال رسالة') ||
                       t === 'send' || t === 'إرسال' || tid.includes('send');
            });

            NS.rateRecord();
            if (send) {
                NS.fire(send);
            } else {
                // بديل: Enter يرسل الرسالة في محادثات bsky
                editor.focus();
                const ev = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
                try { editor.dispatchEvent(new KeyboardEvent('keydown', ev)); } catch (e) {}
                try { editor.dispatchEvent(new KeyboardEvent('keypress', ev)); } catch (e) {}
                try { editor.dispatchEvent(new KeyboardEvent('keyup', ev)); } catch (e) {}
            }
            await NS.sleepGen(NS.rand(1800, 2800), myGen);

            // نجاح الإرسال = الحقل فُرّغ (أو اختفى)
            const stillThere = document.contains(editor) && readEditor() === selected.trim();
            cd[href] = Date.now();
            if (stillThere) {
                NS.pushLog('message-fail', `❌ لم يُرسَل — ${name}${send ? '' : ' (لا يوجد زر إرسال)'}`);
            } else {
                NS.bumpStat('messageReplies');
                NS.dailyIncrement('messages');
                count++;
                NS.pushLog('message-reply', `✅ رد على ${name}`);
                NS.notify('رد رسالة', name);
            }
            NS.forceSaveSettings();

            await NS.goBackToMessagesList(myGen);
            if (!await NS.sleepGen(NS.rand(1200, 2000), myGen)) return count;
        }
        return count;
    };

    NS.doAutoReply = async function (myGen) {
        if (!NS.state.autoReply) return 0;
        if (!NS.rateCheck()) return 0;
        if (!NS.dailyCheck('replies')) { NS.pushLog('limit', '⛔ حد الردود'); return 0; }

        const btns = NS.findReplyButtons();
        if (!btns.length) { NS.pushLog('reply-info', 'ℹ️ لا توجد أزرار رد'); return 0; }

        const btn = btns[NS.rand(0, btns.length - 1)];

        const c = btn.closest('[data-testid^="feedItem-by-"]')
               || btn.closest('[data-testid*="post"]')
               || btn.closest('[role="article"]')
               || btn.closest('[role="link"]')
               || btn.closest('article')
               || (function () {
                      let p = btn;
                      for (let i = 0; i < 12 && p; i++) {
                          if (p.querySelector && p.querySelector('a[href*="/post/"]')) return p;
                          p = p.parentElement;
                      }
                      return null;
                  })();

        if (c) {
            const postTextCheck = (c.innerText || '').slice(0, 800);
            if (NS.containsBlacklisted(postTextCheck)) { NS.pushLog('reply-skip', '⏭️ محظور'); return 0; }
            if (NS.state.useKeywordFilter && !NS.matchesKeywords(postTextCheck)) { NS.pushLog('reply-skip', '⏭️ كلمات مفتاحية'); return 0; }
            if (NS.state.onlyArabic && !NS.isArabicText(postTextCheck)) { NS.pushLog('reply-skip', '⏭️ ليس عربي'); return 0; }
        }

        let pool;
        if (c && (NS.postHasVideo(c) || NS.postHasImage(c))) {
            pool = String(NS.state.replyWithImage || '').split('\n').map(s => s.trim()).filter(Boolean);
        } else {
            pool = String(NS.state.replyTextOnly || '').split('\n').map(s => s.trim()).filter(Boolean);
        }
        if (!pool.length) pool = String(NS.state.customReplyText || '').split('\n').map(s => s.trim()).filter(Boolean);
        if (!pool.length) pool = ["منشور رائع! ✨", "Great post! 👍", "Nice! 👏"];

        let selected = pool[NS.rand(0, pool.length - 1)];
        const postText = c ? (c.innerText || '').slice(0, 200) : '';
        selected = NS.applyTemplateVars(selected, { post: postText });
        selected = NS.appendHashtags(selected);

        if (NS.state.dryRun) { NS.pushLog('dry', `رد: "${selected.slice(0, 40)}"`); return 0; }

        for (let attempt = 1; attempt <= 2; attempt++) {
            if (myGen !== NS.loopGeneration || NS.state.paused) return 0;
            try {
                if (NS.findComposer()) await NS.dismissComposer(myGen);
                btn.scrollIntoView({ block: 'center', behavior: 'instant' });
                if (!await NS.sleepGen(NS.rand(500, 900), myGen)) return 0;
                NS.rateRecord();
                NS.fire(btn);

                const editor = await NS.waitForComposer(myGen, 10000);
                if (!editor) {
                    NS.pushLog('reply-fail', `❌ محرر (محاولة ${attempt})`);
                    try { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true })); } catch (e) {}
                    await NS.sleepGen(800, myGen);
                    continue;
                }
                await NS.sleepGen(NS.rand(500, 900), myGen);
                NS.setInputValue(editor, selected);
                if (!await NS.sleepGen(NS.rand(1200, 1800), myGen)) return 0;

                const written = (editor.value || editor.innerText || '').trim();
                if (!written) { NS.pushLog('reply-fail', '❌ النص لم يُكتب'); continue; }

                const send = NS.findComposerSend();
                if (!send) { NS.pushLog('reply-fail', '❌ زر الإرسال'); continue; }
                if (send.disabled) {
                    await NS.sleepGen(800, myGen);
                    if (send.disabled) { NS.pushLog('reply-fail', '❌ معطّل'); continue; }
                }

                NS.rateRecord();
                NS.fire(send);
                await NS.sleepGen(NS.rand(1500, 2500), myGen);

                NS.bumpStat('replies');
                NS.dailyIncrement('replies');
                NS.pushLog('reply', `✅ "${selected.slice(0, 40)}"`);
                NS.state.lastClickResult = `✅ رد: ${selected.slice(0, 30)}`;
                NS.notify('رد تلقائي', selected.slice(0, 40));
                return 1;
            } catch (e) {
                NS.captureError(e, 'doAutoReply');
                await NS.sleepGen(1000, myGen);
            }
        }
        return 0;
    };

    NS.doFollowEngagers = async function (myGen) {
        if (!NS.state.followEngagers || !NS.dailyCheck('engagerFollows')) return 0;
        if (!NS.state.engagerQueue || NS.state.engagerQueue.length === 0) return 0;

        const handle = NS.state.engagerQueue[0];
        const targetPath = `/profile/${handle}`;

        if (location.pathname !== targetPath) {
            if (!NS.state.engagerAttempts) NS.state.engagerAttempts = {};
            NS.state.engagerAttempts[handle] = (NS.state.engagerAttempts[handle] || 0) + 1;
            if (NS.state.engagerAttempts[handle] > 3) {
                delete NS.state.engagerAttempts[handle];
                NS.state.engagerQueue.shift();
                NS.pushLog('engager-skip', `⏭️ فشل مرات: ${handle}`);
                NS.saveSettings();
                return 0;
            }
            NS.saveSettings();

            if (myGen !== NS.loopGeneration || NS.state.paused) return 0;
            await NS.sleepGen(1500, myGen);
            if (myGen !== NS.loopGeneration || NS.state.paused) return 0;

            NS.pushLog('engager-nav', `🧭 → ${targetPath}`);
            NS.forceSaveSettings();
            location.href = 'https://bsky.app' + targetPath;
            return 0;
        }

        if (NS.state.engagerAttempts && NS.state.engagerAttempts[handle]) {
            delete NS.state.engagerAttempts[handle];
        }
        NS.state.engagerQueue.shift();
        NS.saveSettings();

        const target = NS.collectAllFollowButtons().find(b => b.handle === handle);
        if (!target) {
            NS.pushLog('engager-skip', `⏭️ لا يوجد زر: ${handle}`);
            return 0;
        }

        if (NS.state.dryRun) {
            NS.pushLog('dry', `متابعة متفاعل: ${handle}`);
            return 0;
        }

        NS.rateRecord();
        NS.fire(target.btn);
        if (!await NS.sleepGen(2500, myGen)) return 0;

        if (followDone(target)) {
            NS.bumpStat('engagerFollows');
            NS.dailyIncrement('engagerFollows');
            NS.pushLog('engager', `✅ ${handle}`);
            return 1;
        }
        NS.pushLog('engager-fail', `❌ ${handle}`);
        return 0;
    };

    NS.collectEngagers = function () {
        if (!NS.state.followEngagers) return;
        if (!location.pathname.includes('/notifications')) return;
        const notifications = document.querySelectorAll('[data-testid^="feedItem-by-"]');
        for (const n of notifications) {
            const txt = (n.innerText || '').slice(0, 300);
            const type = NS.detectNotificationType(txt);
            if (type !== 'like' && type !== 'reply' && type !== 'repost') continue;
            const handle = NS.getHandleFromContainer(n);
            if (!handle || handle === NS.state.myHandle) continue;
            if (NS.containsBlacklisted(handle)) continue;
            if (NS.state.knownFollowers.includes(handle)) continue;
            if (!NS.state.engagerQueue.includes(handle)) {
                NS.state.engagerQueue.push(handle);
                if (NS.state.engagerQueue.length > 200) NS.state.engagerQueue.shift();
            }
        }
        NS.saveSettings();
    };

    NS.trackCurrentFollowers = function () {
        if (!NS.state.trackUnfollowers) return;
        if (!NS.isOwnProfilePage(['followers'])) return;
        const handles = new Set();
        document.querySelectorAll('a[href^="/profile/"]').forEach(a => {
            if (NS.isInsidePanel(a)) return;
            const h = a.getAttribute('href').replace('/profile/', '').split('/')[0];
            if (h && h !== NS.state.myHandle && !h.includes('?')) handles.add(h);
        });
        if (!handles.size) return;
        if (NS.state.knownFollowers.length === 0) {
            NS.state.knownFollowers = Array.from(handles).slice(-2000);
            NS.forceSaveSettings();
            NS.pushLog('tracker', `📥 حفظ ${handles.size} متابع`);
            return;
        }
        const prev = new Set(NS.state.knownFollowers);
        const lost = Array.from(prev).filter(h => !handles.has(h));
        if (lost.length > 0 && prev.size > 0 && handles.size >= prev.size * 0.9) {
            lost.slice(0, 5).forEach(h => NS.pushLog('unfollower', `👋 ألغى: ${h}`));
        }
        const merged = new Set([...NS.state.knownFollowers, ...handles]);
        NS.state.knownFollowers = Array.from(merged).slice(-2000);
        NS.forceSaveSettings();
    };

    console.log('📦 actions محمّل - v' + NS.version);
})();

