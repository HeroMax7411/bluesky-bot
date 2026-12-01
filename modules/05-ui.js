/* ═══════════════════ ui ═══════════════════ */
(function () {
    'use strict';
    const LS = window.__BSKY_LS;
    const NS = window.__BSKY;
    if (!NS) { console.error('❌ ui'); return; }

    NS.autoDetectMyHandle = function () {
        if (NS.state.myHandle) return;
        let link = document.querySelector('a[data-testid="AppTabBar_Profile_Link"]')
                || document.querySelector('nav a[aria-label="Profile"]')
                || document.querySelector('a[href^="/profile/"][aria-label*="rofile"]')
                || document.querySelector('a[aria-label="Profile"][role="link"]');
        if (link) {
            const m = (link.getAttribute('href') || '').match(/\/profile\/([^/]+)/);
            if (m && m[1]) {
                NS.state.myHandle = m[1];
                NS.forceSaveSettings();
                NS.notify('تم الاكتشاف', m[1]);
                return;
            }
        }
        const feedback = document.querySelector('a[href*="zendesk.com"][href*="="]');
        if (feedback) {
            const m = (feedback.getAttribute('href') || '').match(/=([a-z0-9.-]+\.bsky\.social)/i);
            if (m && m[1]) {
                NS.state.myHandle = m[1];
                NS.forceSaveSettings();
                NS.notify('تم الاكتشاف', m[1]);
            }
        }
    };

    NS.findScrollContainer = function () {
        const now = Date.now();
        if (NS.scrollCache.el && now - NS.scrollCache.ts < 10000 &&
            NS.scrollCache.path === location.pathname &&
            document.contains(NS.scrollCache.el) &&
            NS.scrollCache.el.scrollHeight > NS.scrollCache.el.clientHeight + 100) {
            return NS.scrollCache.el;
        }
        const de = document.scrollingElement || document.documentElement;
        if (de && de.scrollHeight > de.clientHeight + 300) {
            NS.scrollCache = { el: de, ts: now, path: location.pathname };
            return de;
        }
        let best = null, bestScore = 0;
        for (const el of document.querySelectorAll('main, main *')) {
            if (NS.isInsidePanel(el)) continue;
            const s = getComputedStyle(el);
            if (s.overflowY !== 'auto' && s.overflowY !== 'scroll') continue;
            const sc = el.scrollHeight - el.clientHeight;
            if (sc < 300) continue;
            let d = 0, p = el;
            while (p) { d++; p = p.parentElement; }
            const score = sc - d;
            if (score > bestScore) { bestScore = score; best = el; }
        }
        const result = best || de;
        NS.scrollCache = { el: result, ts: now, path: location.pathname };
        return result;
    };

    NS.autoScrollDown = async function (aggressive, myGen) {
        if (!NS.state.autoScroll) return;
        const c = NS.findScrollContainer();
        if (!c || NS.isInsidePanel(c)) return;
        const b = c.scrollTop;
        const step = aggressive ? c.clientHeight * 1.5 : c.clientHeight * 0.85;
        c.scrollTop = b + step;
        c.dispatchEvent(new Event('scroll', { bubbles: true }));
        await NS.sleepGen(aggressive ? NS.rand(2500, 4000) : NS.rand(1500, 3000), myGen);
    };

    NS.maybeResetMemory = function () {
        const e = (Date.now() - NS.lastMemoryReset) / 60000;
        if (e >= NS.state.resetMemoryEveryMin) {
            ['processedLikes','processedFollows','processedFollowBacks','processedCommentLikes',
             'processedNotifReplies','processedMessages','processedReposts','processedPosts']
                .forEach(k => NS.state[k] = NS.state[k].slice(-200));
            NS.lastMemoryReset = Date.now();
            NS.saveSettings();
        }
    };

    NS.updateToggleButton = function () {
        const btn = document.getElementById('b11-toggle');
        if (!btn) return;
        if (NS.state.paused) {
            btn.innerText = '▶️ تشغيل البوت';
            btn.className = 'b11-btn green';
        } else {
            btn.innerText = '⏸️ إيقاف البوت';
            btn.className = 'b11-btn red';
        }
    };

    NS.startBot = function () {
        NS.state.paused = false;
        NS.forceSaveSettings();
        NS.updateToggleButton();
        if (!NS.IS_BSKY) {
            NS.setFooter('ℹ️ الأتمتة تعمل على bsky.app فقط — افتح تبويب bsky.app');
            NS.pushLog('start', '▶️ تم التشغيل (التنفيذ في تبويب bsky.app)');
            return;
        }
        NS.setFooter('⏳ جاري التشغيل...');
        NS.pushLog('start', '▶️ تم تشغيل البوت يدوياً');
        setTimeout(() => { NS.botLoop(); }, 500);
    };

    NS.stopBot = function () {
        NS.state.paused = true;
        NS.forceSaveSettings();
        NS.loopGeneration++;
        NS.activeLoopId = null;
        NS.cyclesWithoutAction = 0;
        NS.updateToggleButton();
        NS.setFooter('⏸️ البوت موقوف — Shift+B');
        NS.notify('البوت موقوف', 'اضغط الزر مرة أخرى للتشغيل');
        NS.pushLog('stop', '⏸️ تم إيقاف البوت يدوياً');
    };

    NS.botLoop = async function () {
        // ✅ حماية: لا نُشغّل أتمتة النقر على أي موقع غير bsky.app (Facebook / Tumblr / Mastodon ...)
        if (!NS.IS_BSKY) {
            NS.setFooter('ℹ️ الأتمتة تعمل على bsky.app فقط — هنا اللوحة والإعدادات فقط');
            return;
        }
        const myGen = ++NS.loopGeneration;
        NS.activeLoopId = myGen;
        NS.cyclesWithoutAction = 0;
        if (!NS.state.myHandle && NS.handleDetectionAttempts < 5) {
            NS.autoDetectMyHandle();
            NS.handleDetectionAttempts++;
        }
        NS.pushLog('startup', `🚀 فحص الصفحة: ${location.pathname}`);
        console.log(`▶️ جيل ${myGen}`);
        await NS.waitForContent(myGen, 15000);

        while (NS.activeLoopId === myGen && myGen === NS.loopGeneration) {
            let actionCount = 0;
            try {
                if (NS.state.paused) {
                    NS.setFooter('⏸️ موقوف');
                    if (!await NS.sleepGen(2000, myGen)) break;
                    continue;
                }
                if (NS.state.scheduleEnabled && !NS.isWithinSchedule()) {
                    NS.setFooter('⏰ خارج الجدولة');
                    if (!await NS.sleepGen(60000, myGen)) break;
                    continue;
                }
                if (Date.now() < (Number(NS.state.safetyPauseUntil) || 0)) {
                    NS.setFooter('⛔ إيقاف مؤقت حتى ' + new Date(NS.state.safetyPauseUntil).toLocaleTimeString('ar-EG'));
                    if (!await NS.sleepGen(15000, myGen)) break;
                    continue;
                }
                {
                    NS.checkScheduledPosts();
                    NS.checkContentCalendar();
                    NS.checkRecurringPosts();
                    actionCount += await NS.apiTick(myGen);
                    if (myGen !== NS.loopGeneration || NS.state.paused) break;

                    const onN = location.pathname.includes('/notifications');
                    const onM = location.pathname.includes('/messages');
                    const onF = location.pathname.includes('/followers');

                    if (onF) NS.trackCurrentFollowers();
                    if (onN) NS.collectEngagers();

                    if (NS.state.paused) continue;
                    if (NS.state.autoReplyMessages && onM) actionCount += await NS.doReplyToMessages(myGen);
                    if (myGen !== NS.loopGeneration || NS.state.paused) break;

                    if (NS.state.autoFollowBack && onN) actionCount += await NS.doFollowBack(myGen);
                    if (myGen !== NS.loopGeneration || NS.state.paused) break;

                    if (NS.state.autoReplyNotifications && onN) actionCount += await NS.doReplyToNotifications(myGen);
                    if (myGen !== NS.loopGeneration || NS.state.paused) break;

                    if (NS.state.autoLikeCommenters && (onN || /\/profile\//.test(location.pathname)))
                        actionCount += await NS.doLikeCommenters(myGen);
                    if (myGen !== NS.loopGeneration || NS.state.paused) break;

                    if (NS.state.autoLike && !NS.apiModeOn()) actionCount += await NS.doAutoLike(myGen);
                    if (myGen !== NS.loopGeneration || NS.state.paused) break;

                    if (NS.state.autoRepost && !NS.apiModeOn()) actionCount += await NS.doAutoRepost(myGen);
                    if (myGen !== NS.loopGeneration || NS.state.paused) break;

                    if (NS.state.autoFollow && !NS.apiModeOn()) actionCount += await NS.doAutoFollow(myGen);
                    if (myGen !== NS.loopGeneration || NS.state.paused) break;

                    if (NS.state.autoUnfollow) actionCount += await NS.doCleanupNonFollowers(myGen);
                    if (myGen !== NS.loopGeneration || NS.state.paused) break;

                    if (NS.state.followEngagers) actionCount += await NS.doFollowEngagers(myGen);
                    if (myGen !== NS.loopGeneration || NS.state.paused) break;

                    if (NS.state.autoReply && !onN && !onM) actionCount += await NS.doAutoReply(myGen);
                    if (myGen !== NS.loopGeneration || NS.state.paused) break;

                    NS.maybeResetMemory();
                    await NS.maybeAutoNavigate(myGen);
                    if (myGen !== NS.loopGeneration || NS.state.paused) break;

                    if (actionCount === 0) {
                        NS.cyclesWithoutAction++;
                        NS.setFooter(`⚠️ لا جديد (${NS.cyclesWithoutAction}/${NS.state.stuckThreshold})`);
                        if (NS.cyclesWithoutAction >= NS.state.stuckThreshold) {
                            await NS.autoScrollDown(true, myGen);
                            NS.cyclesWithoutAction = 0;
                        } else {
                            await NS.autoScrollDown(false, myGen);
                        }
                    } else {
                        NS.cyclesWithoutAction = 0;
                        await NS.autoScrollDown(false, myGen);
                        if (NS.state.humanBreakEnabled) {
                            NS.state.actionCounter = (NS.state.actionCounter || 0) + actionCount;
                            const threshold = NS.rand(NS.state.humanBreakEveryMin, NS.state.humanBreakEveryMax);
                            if (NS.state.actionCounter >= threshold) {
                                const bm = NS.rand(NS.state.breakDurationMin, NS.state.breakDurationMax);
                                NS.pushLog('break', `☕ ${bm} د`);
                                NS.setFooter(`☕ استراحة ${bm} دقيقة...`);
                                NS.state.actionCounter = 0;
                                NS.forceSaveSettings();
                                if (!await NS.sleepGen(bm * 60000 + NS.rand(0, 30000), myGen)) break;
                            } else NS.forceSaveSettings();
                        }
                    }
                }
            } catch (err) {
                console.error('🔴 خطأ:', err);
                NS.captureError(err, 'botLoop');
                if (actionCount === 0) NS.cyclesWithoutAction++;
            }
            if (NS.state.paused) {
                NS.setFooter('⏸️ موقوف');
            } else {
                NS.setFooter(`⏱️ يعمل — ${actionCount} فعل`);
            }
            const wait = actionCount > 0 ? NS.state.fastCycleMs : NS.rand(4000, 7000);
            if (!await NS.sleepGen(wait, myGen)) break;
        }
        if (NS.activeLoopId === myGen) NS.activeLoopId = null;
        console.log(`🔚 خرج جيل ${myGen}`);
    };

    NS.setFooter = function (msg) {
        const el = document.getElementById('b11-footer');
        if (el) el.innerText = msg + ' • Shift+B';
    };

    NS.exportToSheets = function () {
        const rows = [['التاريخ','إعجابات','متابعات','إلغاء','ردود','رد متابعة','إعجاب معلق','رد إشعار','رد رسالة','منشورات','إعادة نشر']];
        NS.stats.history.forEach(h => rows.push([h.d, h.likes||0, h.follows||0, h.unfollows||0, h.replies||0,
            h.followBacks||0, h.commentLikes||0, h.notifReplies||0, h.messageReplies||0, h.posts||0, h.reposts||0]));
        const tsv = rows.map(r => r.join('\t')).join('\n');
        if (typeof GM_setClipboard === 'function') GM_setClipboard(tsv);
        else navigator.clipboard.writeText(tsv);
        alert('✅ تم النسخ');
    };

    // تصدير بدون كلمات المرور المشفّرة (المفتاح مرتبط بهذا الجهاز ولا يفيد في غيره)
    NS.exportSettings = function () {
        const state = Object.assign({}, NS.state);
        state.blueskyAppPassword = '';
        state.secrets = {};
        const profiles = NS.profiles.map(p => {
            const c = Object.assign({}, p);
            c.appPassword = '';
            if (c.settings) c.settings = Object.assign({}, c.settings, { blueskyAppPassword: '' });
            return c;
        });
        const data = { version: NS.version, exported: new Date().toISOString(),
            state, stats: NS.stats, profiles };
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `bsky-bot-${NS.todayStr()}.json`;
        a.click();
    };

    NS.importSettings = function (file) {
        const r = new FileReader();
        r.onload = e => {
            try {
                const d = JSON.parse(e.target.result);
                if (d.state) {
                    const keepPass = NS.state.blueskyAppPassword;
                    NS.safeAssign(NS.state, d.state);
                    if (!d.state.blueskyAppPassword) NS.state.blueskyAppPassword = keepPass;
                }
                if (d.stats) { NS.safeAssign(NS.stats, d.stats); NS.saveStats(); }
                if (d.profiles && Array.isArray(d.profiles)) {
                    // نحتفظ بكلمات مرور الحسابات الحالية إن كانت الملفات المستوردة بلا كلمة مرور
                    const old = NS.profiles;
                    NS.profiles = d.profiles.filter(p => p && typeof p === 'object').map(p => {
                        if (!p.appPassword) {
                            const m = old.find(o => o.handle && o.handle === p.handle);
                            if (m) p.appPassword = m.appPassword;
                        }
                        return p;
                    });
                    NS.saveProfiles();
                }
                NS.forceSaveSettings();
                alert('✅ تم الاستيراد');
                location.reload();
            } catch (err) { alert('❌ ملف غير صالح: ' + err.message); }
        };
        r.readAsText(file);
    };

    NS.saveCurrentAsProfile = function (name) {
        const cleanSettings = JSON.parse(JSON.stringify(NS.state));
        delete cleanSettings.processedLikes;
        delete cleanSettings.activityLog;
        NS.profiles.push({
            name: name,
            handle: NS.state.myHandle,
            appPassword: NS.state.blueskyAppPassword,
            did: null,
            settings: cleanSettings
        });
        NS.saveProfiles();
        alert(`✅ حُفظ: ${name}\n📛 ${NS.state.myHandle}\n🔑 ${NS.hasAppPassword() ? 'محفوظة' : '⚠️ فارغة'}`);
    };

    NS.addNewProfile = async function (handle, appPassword, displayName) {
        handle = String(handle || '').trim();
        appPassword = String(appPassword || '').trim();
        displayName = String(displayName || '').trim() || handle;
        if (!handle) { alert('⚠️ أدخل اسم الحساب'); return false; }
        if (!appPassword) { alert('⚠️ أدخل كلمة مرور التطبيق'); return false; }
        const exists = NS.profiles.some(p => {
            const h = p.handle || (p.settings && p.settings.myHandle) || '';
            return h.toLowerCase() === handle.toLowerCase();
        });
        if (exists) { alert(`⚠️ الحساب موجود: ${handle}`); return false; }

        // كلمة المرور تُشفَّر دائماً (لا نخزّنها كنص صريح)
        const encPass = await NS.encrypt(appPassword);
        NS.profiles.push({
            name: displayName,
            handle: handle,
            appPassword: encPass,
            did: null,
            settings: NS.safeAssign({}, JSON.parse(JSON.stringify(NS.defaultState)), {
                myHandle: handle,
                blueskyAppPassword: encPass
            })
        });
        NS.saveProfiles();
        alert(`✅ تمت الإضافة: ${displayName}`);
        NS.renderProfiles();
        NS.populatePostAccountSelect();
        return true;
    };

    NS.switchProfile = function (idx) {
        if (!NS.profiles[idx]) return;
        const curIdx = NS.profiles.findIndex(x =>
            !!NS.state.myHandle && String(x.handle || (x.settings && x.settings.myHandle) || '').toLowerCase() === String(NS.state.myHandle).toLowerCase());
        const current = curIdx >= 0 ? NS.profiles[curIdx] : null;
        if (current) {
            current.settings = JSON.parse(JSON.stringify(NS.state));
            current.handle = NS.state.myHandle;
            current.appPassword = NS.state.blueskyAppPassword;
        }
        const p = NS.profiles[idx];
        NS.state = NS.safeAssign({}, JSON.parse(JSON.stringify(NS.defaultState)), p.settings || {});
        if (p.handle) NS.state.myHandle = p.handle;
        if (p.appPassword) NS.state.blueskyAppPassword = p.appPassword;
        NS.clearSessions();
        ['unfollowedUsers','processedLikes','processedFollows','processedFollowBacks',
         'processedCommentLikes','processedNotifReplies','processedMessages','processedReposts',
         'processedPosts','activityLog','scheduledPosts','knownFollowers','engagerQueue','bestReposted','modDone','recurring','rssSeen','growth']
            .forEach(k => { if (!Array.isArray(NS.state[k])) NS.state[k] = []; });
        NS.activeProfileIdx = idx;
        NS.forceSaveSettings();
        NS.saveProfiles();
        NS.notify('تم التبديل', p.name + ' — بدّل الحساب في موقع bsky نفسه أيضاً');
        setTimeout(() => location.reload(), 800);
    };

    NS.deleteProfile = function (idx) {
        if (!confirm('حذف الحساب؟')) return;
        NS.profiles.splice(idx, 1);
        if (NS.activeProfileIdx === idx) NS.activeProfileIdx = -1;
        else if (NS.activeProfileIdx > idx) NS.activeProfileIdx--;
        NS.saveProfiles();
        NS.renderProfiles();
    };

    NS.populatePostAccountSelect = function () {
        const sel = document.getElementById('b11-post-account');
        if (!sel) return;
        const prevVal = sel.value;
        sel.innerHTML = '';
        const optCur = document.createElement('option');
        optCur.value = '-1';
        optCur.textContent = `الحساب الحالي (${NS.state.myHandle || 'غير محدد'})`;
        sel.appendChild(optCur);
        NS.profiles.forEach((p, i) => {
            const opt = document.createElement('option');
            opt.value = String(i);
            const h = p.handle || (p.settings && p.settings.myHandle) || '—';
            const hasPass = !!(p.appPassword || (p.settings && p.settings.blueskyAppPassword));
            opt.textContent = `${p.name} — ${h}${hasPass ? '' : ' ⚠️ بلا كلمة مرور'}`;
            sel.appendChild(opt);
        });
        if (prevVal && Array.from(sel.options).some(o => o.value === prevVal)) sel.value = prevVal;
    };

    NS.createDashboard = function () {
        if (document.getElementById(NS.PANEL_ID)) return;
        const s = NS.state;

        const mini = document.createElement('div');
        mini.id = NS.PANEL_ID + '-mini';
        mini.innerHTML = 'B';
        Object.assign(mini.style, {
            position: 'fixed', bottom: '20px', right: '20px', zIndex: '99998',
            width: '50px', height: '50px', borderRadius: '12px',
            background: 'linear-gradient(135deg, #0085ff, #0066cc)',
            color: '#fff', fontSize: '26px', fontWeight: '900',
            display: s.collapsed ? 'flex' : 'none',
            alignItems: 'center', justifyContent: 'center',
            cursor: 'pointer', boxShadow: '0 4px 16px rgba(0,133,255,0.5)',
            fontFamily: 'Arial, sans-serif', userSelect: 'none'
        });
        mini.onclick = () => {
            mini.style.display = 'none';
            const p = document.getElementById(NS.PANEL_ID);
            if (p) p.style.display = 'flex';
            NS.state.collapsed = false;
            NS.saveSettings();
        };
        document.body.appendChild(mini);

        const panel = document.createElement('div');
        panel.id = NS.PANEL_ID;
        panel.style.display = s.collapsed ? 'none' : 'flex';
        panel.innerHTML = NS.buildDashboardHTML();
        document.body.appendChild(panel);
        // لا نترك اختصارات bsky (j/k/n/…) تلتقط ما نكتبه داخل اللوحة
        ['keydown', 'keyup', 'keypress'].forEach(ev => panel.addEventListener(ev, e => e.stopPropagation()));

        NS.injectCSS();
        NS.bindDashboardEvents(panel, mini);
        NS.renderAll();
        NS.populatePostAccountSelect();
        NS.updateToggleButton();
    };

    NS.buildDashboardHTML = function () {
        const s = NS.state, esc = NS.esc;
        const passPlaceholder = NS.hasAppPassword()
            ? '✅ محفوظة — أدخل جديدة للتغيير'
            : 'xxxx-xxxx-xxxx-xxxx';
        return `
        <div id="b11-header">
            <div class="b11-brand">
                <div class="b11-logo">B</div>
                <div>
                    <div class="b11-title">بوت بلو سكاي</div>
                    <div class="b11-ver">v${NS.version} PRO</div>
                </div>
            </div>
            <div class="b11-controls">
                <button class="b11-icon" id="b11-theme">🌓</button>
                <button class="b11-icon" id="b11-collapse">➖</button>
                <button class="b11-icon" id="b11-close">✖</button>
            </div>
        </div>
        <div id="b11-tabs">
            <button class="b11-tab active" data-t="inter">🎯 تفاعل</button>
            <button class="b11-tab" data-t="schedule">⏰ نشر</button>
            <button class="b11-tab" data-t="filter">🛡️ فلاتر</button>
            <button class="b11-tab" data-t="advanced">🚀 متقدم</button>
            <button class="b11-tab" data-t="analytic">📊 تحليل</button>
            <button class="b11-tab" data-t="settings">⚙️ إعدادات</button>
            <button class="b11-tab" data-t="errors">🐛 أخطاء</button>
            <button class="b11-tab" data-t="log">📜 سجل</button>
        </div>
        <div id="b11-body">

        <div class="b11-pane" data-p="inter">
            <div class="b11-status">
                <span id="b11-dbg-like">❤️?</span>
                <span id="b11-dbg-follow">👤?</span>
                <span id="b11-dbg-loop">🔄0</span>
                <span id="b11-dbg-cycle">📊0</span>
                <span id="b11-dbg-break">☕0</span>
            </div>
            <div class="b11-last"><b>🎯 آخر نتيجة:</b> <span id="b11-last-result">—</span></div>
            <button id="b11-toggle" class="b11-btn ${s.paused ? 'green' : 'red'}">${s.paused ? '▶️ تشغيل البوت' : '⏸️ إيقاف البوت'}</button>
            <div class="b11-section">
                <div class="b11-section-title" style="color:#f59e0b;">🔄 من الإشعارات</div>
                <label><input type="checkbox" id="b11-fback" ${s.autoFollowBack?'checked':''}> رد المتابعة</label>
                <label><input type="checkbox" id="b11-clike" ${s.autoLikeCommenters?'checked':''}> إعجاب المعلّقين</label>
                <label><input type="checkbox" id="b11-notif-reply" ${s.autoReplyNotifications?'checked':''}> الرد على الإشعارات</label>
            </div>
            <div class="b11-section">
                <div class="b11-section-title" style="color:#a855f7;">📨 الرسائل</div>
                <label><input type="checkbox" id="b11-msg-reply" ${s.autoReplyMessages?'checked':''}> الرد على الرسائل</label>
                <textarea id="b11-msg-txt" rows="2" class="b11-textarea">${esc(s.messageReplyText)}</textarea>
            </div>
            <div class="b11-section">
                <div class="b11-section-title" style="color:#0085ff;">🎯 عام</div>
                <label><input type="checkbox" id="b11-like" ${s.autoLike?'checked':''}> إعجاب تلقائي</label>
                <label><input type="checkbox" id="b11-follow" ${s.autoFollow?'checked':''}> متابعة تلقائية</label>
                <label><input type="checkbox" id="b11-repost" ${s.autoRepost?'checked':''}> إعادة نشر</label>
                <label><input type="checkbox" id="b11-scroll-on" ${s.autoScroll?'checked':''}> تمرير تلقائي</label>
                <label><input type="checkbox" id="b11-nav" ${s.navEnabled?'checked':''}> 🧭 تنقّل آلي</label>
                <label><input type="checkbox" id="b11-unfollow" ${s.autoUnfollow?'checked':''}> 🧹 إلغاء متابعة</label>
                <label><input type="checkbox" id="b11-reply" ${s.autoReply?'checked':''}> رد تلقائي عام</label>
                <label style="background:#3b2a05;padding:4px 6px;border-radius:5px;border:1px solid #f59e0b;"><input type="checkbox" id="b11-dry" ${s.dryRun?'checked':''}> 🧪 وضع التجربة (لا ينفّذ فعلياً — ألغِه ليعمل البوت)</label>
            </div>
            <div class="b11-section">
                <div class="b11-section-title">💬 قوالب الردود</div>
                <label style="font-size:10px;">📝 نص فقط:</label>
                <textarea id="b11-reply-txt" rows="2" class="b11-textarea">${esc(s.replyTextOnly)}</textarea>
                <label style="font-size:10px;">🖼️ صور/فيديو:</label>
                <textarea id="b11-reply-img" rows="2" class="b11-textarea">${esc(s.replyWithImage)}</textarea>
                <label style="font-size:10px;">💬 عام:</label>
                <textarea id="b11-reply-general" rows="2" class="b11-textarea">${esc(s.customReplyText)}</textarea>
            </div>
            <div class="b11-section">
                <label>👤 اسم حسابك:</label>
                <input type="text" id="b11-myhandle" value="${esc(s.myHandle)}" placeholder="username.bsky.social">
            </div>
        </div>

        <div class="b11-pane" data-p="schedule" style="display:none">
            <div class="b11-section">
                <div class="b11-section-title" style="color:#3b82f6;">🔑 كلمة مرور التطبيق</div>
                <input type="password" id="b11-app-pass" value="" placeholder="${passPlaceholder}" autocomplete="off">
                <div style="font-size:9px;color:#94a3b8;">${NS.hasAppPassword() ? '✅ محفوظة — أدخل قيمة جديدة للتغيير' : 'أدخلها مرة واحدة'}</div>
                <label style="margin-top:6px;"><input type="checkbox" id="b11-encrypt" ${s.encryptPasswords?'checked':''}> 🔐 تشفير AES-GCM</label>
                <div class="b11-app-pass-hint">
                    ⚠️ من: <a href="${NS.APP_PASSWORD_URL}" target="_blank">${NS.APP_PASSWORD_URL}</a>
                </div>
            </div>
            <div class="b11-section">
                <div class="b11-section-title">📝 منشور جديد</div>
                <label style="font-size:10px;">👤 الحساب الناشر:</label>
                <select id="b11-post-account" class="b11-textarea" style="padding:6px 8px;">
                    <option value="-1">الحساب الحالي</option>
                </select>
                <textarea id="b11-post-text" rows="3" class="b11-textarea" placeholder="نص المنشور..."></textarea>
                <label style="font-size:10px;">🖼️ صورة/فيديو:</label>
                <input type="file" id="b11-post-media" accept="image/*,video/*">
                <label style="font-size:10px;">📝 Alt:</label>
                <input type="text" id="b11-post-alt" placeholder="وصف الصورة">
                <label style="font-size:10px;">⏰ وقت النشر:</label>
                <input type="datetime-local" id="b11-post-time">
                <button id="b11-add-post" class="b11-btn green">➕ إضافة منشور</button>
            </div>
            <div class="b11-section">
                <div class="b11-section-title">📋 المنشورات المجدولة</div>
                <div id="b11-post-list"></div>
                <button id="b11-clear-posts" class="b11-btn gray">🗑️ مسح المنشورات المنشورة</button>
            </div>
            <div class="b11-section">
                <div class="b11-section-title">🌤️ الطقس</div>
                <label><input type="checkbox" id="b11-weather-on" ${s.weatherPosts?'checked':''}> إضافة الطقس</label>
                <input type="text" id="b11-weather-city" value="${esc(s.weatherCity)}" placeholder="المدينة">
                <div class="b11-btn-row" style="grid-template-columns:1fr 1fr;">
                    <input type="number" id="b11-weather-lat" value="${s.weatherLat}" step="0.001">
                    <input type="number" id="b11-weather-lon" value="${s.weatherLon}" step="0.001">
                </div>
                <button id="b11-check-weather" class="b11-btn blue">🔍 فحص الطقس</button>
            </div>
            <div class="b11-section">
                <div class="b11-section-title">📅 تقويم المحتوى</div>
                <label><input type="checkbox" id="b11-cal-on" ${s.calendarEnabled?'checked':''}> تفعيل (10 ص)</label>
                ${['sun','mon','tue','wed','thu','fri','sat'].map(d =>
                  `<input type="text" id="b11-cal-${d}" value="${esc(s.calendar[d] || '')}" placeholder="${d}" class="b11-textarea" style="padding:4px;">`
                ).join('')}
            </div>
            <div class="b11-section">
                <div class="b11-section-title">🗓️ أحداث عالمية</div>
                <label><input type="checkbox" id="b11-events" ${s.worldEvents?'checked':''}> إضافة تحية</label>
            </div>
        </div>

        <div class="b11-pane" data-p="filter" style="display:none">
            <label style="background:#1e3a5f;padding:8px;border-radius:6px;display:block;margin:8px 0;border:1px solid #3b82f6;">
                <input type="checkbox" id="b11-only-arabic" ${s.onlyArabic?'checked':''}>
                <b style="color:#60a5fa;">🇸🇦 محتوى عربي فقط</b>
            </label>
            <label>🌍 رمز اللغة (فارغ = بدون قيد):</label>
            <input type="text" id="b11-lang-filter" value="${esc(s.languageFilter)}" placeholder="ar / en / fr">
            <div class="b11-section">
                <div class="b11-section-title" style="color:#ef4444;">🚫 كلمات محظورة</div>
                <textarea id="b11-blacklist" rows="4" class="b11-textarea">${esc(s.blacklistWords)}</textarea>
            </div>
            <div class="b11-section">
                <label><input type="checkbox" id="b11-kw-on" ${s.useKeywordFilter?'checked':''}> تفعيل كلمات مفتاحية</label>
                <textarea id="b11-keywords" rows="3" class="b11-textarea">${esc(s.keywordFilter)}</textarea>
            </div>
            <label><input type="checkbox" id="b11-noavatar" ${s.skipNoAvatar?'checked':''}> تجاهل بلا صورة</label>
            <button id="b11-clear-mem" class="b11-btn gray">🧠 مسح ذاكرة التفاعل</button>
        </div>

        <div class="b11-pane" data-p="advanced" style="display:none">
            <div class="b11-section">
                <div class="b11-section-title" style="color:#a855f7;">🤝 متابعة المتفاعلين</div>
                <label><input type="checkbox" id="b11-engagers" ${s.followEngagers?'checked':''}> متابعة من تفاعل</label>
                <div style="font-size:10px;color:#94a3b8;">الطابور: ${s.engagerQueue.length}</div>
            </div>
            <div class="b11-section">
                <div class="b11-section-title" style="color:#10b981;">🔍 تحليل المشاعر</div>
                <label><input type="checkbox" id="b11-sentiment" ${s.sentimentAnalysis?'checked':''}> تحليل قبل الرد</label>
            </div>
            <div class="b11-section">
                <div class="b11-section-title" style="color:#f59e0b;">🎯 متغيرات القوالب</div>
                <label><input type="checkbox" id="b11-tmpl-vars" ${s.useTemplateVars?'checked':''}> {name} {handle} {post} {time} {date}</label>
            </div>
            <div class="b11-section">
                <div class="b11-section-title" style="color:#3b82f6;">📝 هاشتاجات تلقائية</div>
                <label><input type="checkbox" id="b11-hashtags" ${s.autoHashtags?'checked':''}> إضافة هاشتاجات</label>
                <label style="font-size:10px;">🏷️ ثابتة (كل منشور):</label>
                <input type="text" id="b11-default-hashtags" value="${esc(s.defaultHashtags || '')}" placeholder="تصوير, فن">
                <label style="font-size:10px;">🔑 حسب الكلمة المفتاحية:</label>
                <textarea id="b11-hashtag-map" rows="3" class="b11-textarea">${esc(s.hashtagMap)}</textarea>
            </div>
            <div class="b11-section">
                <div class="b11-section-title" style="color:#ec4899;">📊 A/B Testing</div>
                <label><input type="checkbox" id="b11-ab" ${s.abTesting?'checked':''}> تتبع أداء القوالب</label>
                <div id="b11-ab-report" style="font-size:10px;background:#0f172a;padding:6px;border-radius:4px;"></div>
            </div>
            <div class="b11-section">
                <div class="b11-section-title" style="color:#22c55e;">🧠 تعلّم التفضيلات</div>
                <label><input type="checkbox" id="b11-ml" ${s.mlPreferences?'checked':''}> تتبع أفضل الأوقات</label>
                <div id="b11-ml-report" style="font-size:10px;background:#0f172a;padding:6px;border-radius:4px;"></div>
            </div>
            <div class="b11-section">
                <div class="b11-section-title" style="color:#06b6d4;">📈 تتبع إلغاء المتابعة</div>
                <label><input type="checkbox" id="b11-track-unf" ${s.trackUnfollowers?'checked':''}> تتبع من ألغى</label>
                <div style="font-size:10px;color:#94a3b8;">متابعون: ${s.knownFollowers.length}</div>
            </div>
        </div>
        <div class="b11-pane" data-p="analytic" style="display:none">
            <div class="b11-stats">
                <div>❤️ <b id="st-likes">0</b></div>
                <div>👤 <b id="st-follows">0</b></div>
                <div>🧹 <b id="st-unfollows">0</b></div>
            </div>
            <div class="b11-stats">
                <div>💬 <b id="st-replies">0</b></div>
                <div>🔄 <b id="st-followbacks">0</b></div>
                <div>❤️‍🔥 <b id="st-commentlikes">0</b></div>
            </div>
            <div class="b11-stats">
                <div>💬 <b id="st-notifreplies">0</b></div>
                <div>📨 <b id="st-msgreplies">0</b></div>
                <div>📝 <b id="st-posts">0</b></div>
            </div>
            <div class="b11-stats">
                <div>🔁 <b id="st-reposts">0</b></div>
                <div>🤝 <b id="st-engagerfollows">0</b></div>
                <div>—</div>
            </div>
            <div class="b11-section">
                <div class="b11-section-title">📊 العدادات اليومية</div>
                <div id="b11-daily" style="font-size:10px;background:#0f172a;padding:6px;border-radius:4px;"></div>
            </div>
            <div class="b11-section">
                <div class="b11-section-title">📈 رسم بياني (7 أيام)</div>
                <canvas id="b11-chart" width="340" height="120" style="background:#0f172a;border-radius:6px;"></canvas>
            </div>
            <div class="b11-btn-row">
                <button id="b11-export-csv" class="b11-btn gray">⬇️ CSV</button>
                <button id="b11-export-sheets" class="b11-btn green">📊 Sheets</button>
            </div>
            <button id="b11-reset-stats" class="b11-btn gray">🗑️ تصفير الإحصائيات</button>
        </div>

        <div class="b11-pane" data-p="settings" style="display:none">
            <div class="b11-section" style="border:1px solid #22c55e;">
                <div class="b11-section-title" style="color:#22c55e;">🔄 تحديثات البوت</div>
                <div style="font-size:11px;text-align:center;">v${NS.version}</div>
                <div id="b11-update-status" style="font-size:10px;text-align:center;">✅ فحص كل 24 ساعة</div>
                <button id="b11-check-update" class="b11-btn green">🔄 فحص التحديثات</button>
                <label style="font-size:10px;"><input type="checkbox" id="b11-auto-update" ${s.autoUpdateCheck !== false ? 'checked' : ''}> فحص تلقائي</label>
                <div id="b11-last-check" style="font-size:9px;text-align:center;"></div>
            </div>
            <div class="b11-section">
                <div class="b11-section-title">⏰ جدولة زمنية</div>
                <label><input type="checkbox" id="b11-sch-on" ${s.scheduleEnabled?'checked':''}> تفعيل</label>
                <div class="b11-btn-row">
                    <input type="number" id="b11-sch-start" value="${s.scheduleStart}" min="0" max="23">
                    <input type="number" id="b11-sch-end" value="${s.scheduleEnd}" min="0" max="24">
                </div>
            </div>
            <div class="b11-section">
                <div class="b11-section-title">🔢 حد يومي</div>
                <label><input type="checkbox" id="b11-dl-on" ${s.dailyLimitsEnabled?'checked':''}> تفعيل</label>
                <div class="b11-btn-row">
                    <input type="number" id="b11-dl-likes" value="${s.dailyLimitLikes}" placeholder="إعجابات">
                    <input type="number" id="b11-dl-follows" value="${s.dailyLimitFollows}" placeholder="متابعات">
                    <input type="number" id="b11-dl-replies" value="${s.dailyLimitReplies}" placeholder="ردود">
                    <input type="number" id="b11-dl-msgs" value="${s.dailyLimitMessages}" placeholder="رسائل">
                    <input type="number" id="b11-dl-posts" value="${s.dailyLimitPosts}" placeholder="منشورات">
                    <input type="number" id="b11-dl-reposts" value="${s.dailyLimitReposts}" placeholder="إعادة">
                </div>
            </div>
            <div class="b11-section">
                <div class="b11-section-title">⚙️ معدل</div>
                <input type="number" id="b11-rate" value="${s.rateLimitPerMin}" min="1" max="30">
            </div>
            <div class="b11-section">
                <div class="b11-section-title">☕ استراحة</div>
                <label><input type="checkbox" id="b11-hb-on" ${s.humanBreakEnabled?'checked':''}> تفعيل</label>
                <div class="b11-btn-row">
                    <input type="number" id="b11-hb-min" value="${s.humanBreakEveryMin}">
                    <input type="number" id="b11-hb-max" value="${s.humanBreakEveryMax}">
                    <input type="number" id="b11-br-min" value="${s.breakDurationMin}">
                    <input type="number" id="b11-br-max" value="${s.breakDurationMax}">
                </div>
            </div>
            <div class="b11-section">
                <div class="b11-section-title" style="color:#a855f7;">👥 الحسابات المتعددة</div>
                <div id="b11-profiles"></div>
                <button id="b11-add-profile" class="b11-btn green">➕ حفظ الحالي كحساب</button>
            </div>
            <div class="b11-section">
                <div class="b11-section-title">💾 الإعدادات</div>
                <button id="b11-export-settings" class="b11-btn blue">⬇️ تصدير</button>
                <button id="b11-import-settings" class="b11-btn green">⬆️ استيراد</button>
                <input type="file" id="b11-import-file" accept=".json" style="display:none;">
            </div>
            <div class="b11-section" style="border:1px solid #ff5e5b;">
                <div class="b11-section-title" style="color:#ff5e5b;">❤️ دعم المطوّر</div>
                <button id="b11-donate" class="b11-btn" style="background:linear-gradient(135deg,#ff5e5b,#d946ef);">☕ Ko-fi</button>
            </div>
            <div class="b11-section" style="border:1px solid #0085ff;">
                <div class="b11-section-title" style="color:#0085ff;">👨‍💻 المطوّر</div>
                <button id="b11-dev" class="b11-btn blue">🌐 الموقع</button>
                <button id="b11-github" class="b11-btn gray">🐙 GitHub</button>
            </div>
        </div>

        <div class="b11-pane" data-p="errors" style="display:none">
            <div class="b11-section">
                <div class="b11-section-title" style="color:#ef4444;">🐛 سجل الأخطاء</div>
                <div id="b11-error-count" style="font-size:11px;text-align:center;"></div>
                <button id="b11-report-error" class="b11-btn" style="background:linear-gradient(135deg,#ef4444,#dc2626);">📤 إرسال إلى GitHub</button>
                <div style="font-size:9px;color:#94a3b8;text-align:center;margin:3px 0;">⚠️ راجع البيانات قبل النشر — لا نُرسل معرّف الحساب</div>
                <div class="b11-btn-row">
                    <button id="b11-export-errors" class="b11-btn gray">⬇️ تصدير</button>
                    <button id="b11-clear-errors" class="b11-btn gray">🗑️ مسح</button>
                </div>
            </div>
            <div class="b11-section">
                <div class="b11-section-title">📋 آخر الأخطاء:</div>
                <div id="b11-error-list" style="font-size:10px;font-family:monospace;background:#0a121e;padding:8px;border-radius:6px;max-height:280px;overflow-y:auto;"></div>
            </div>
        </div>

        <div class="b11-pane" data-p="log" style="display:none">
            <button id="b11-log-clear" class="b11-btn gray">🗑️ مسح السجل</button>
            <div id="b11-log-box" class="b11-list"></div>
        </div>

        </div>
        <div id="b11-resize"></div>
        <div id="b11-footer">جاهز • Shift+B</div>
        `;
    };

    NS.injectCSS = function () {
        if (document.getElementById('b11-css')) return;
        const s = NS.state;
        const css = document.createElement('style');
        css.id = 'b11-css';
        css.textContent = `
            #${NS.PANEL_ID}{position:fixed;top:70px;right:20px;z-index:99999;width:${s.panelSize.w}px;height:${s.panelSize.h}px;background:linear-gradient(160deg,#0d1420 0%,#161e27 100%);color:#e2e8f0;border-radius:14px;border:1px solid #1e293b;box-shadow:0 12px 40px rgba(0,0,0,0.6);font-family:-apple-system,'Segoe UI',sans-serif;font-size:12px;flex-direction:column;overflow:hidden;}
            #b11-header{padding:12px 14px;background:linear-gradient(135deg,#1e293b,#0f172a);display:flex;justify-content:space-between;align-items:center;cursor:move;border-bottom:1px solid #1e293b;}
            .b11-brand{display:flex;align-items:center;gap:10px;}
            .b11-logo{width:34px;height:34px;border-radius:9px;background:linear-gradient(135deg,#0085ff,#0066cc);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:19px;}
            .b11-title{font-weight:700;font-size:13px;color:#fff;}
            .b11-ver{font-size:9px;color:#60a5fa;font-weight:600;}
            .b11-controls{display:flex;gap:4px;}
            .b11-icon{width:26px;height:26px;border:none;border-radius:6px;background:rgba(255,255,255,0.06);color:#cbd5e1;cursor:pointer;font-size:12px;}
            .b11-icon:hover{background:rgba(255,255,255,0.15);color:#fff;}
            #b11-tabs{display:flex;gap:2px;padding:6px;background:#0a121e;overflow-x:auto;flex-shrink:0;}
            .b11-tab{flex:1;min-width:44px;background:transparent;color:#64748b;border:none;padding:6px 2px;border-radius:6px;font-size:9px;cursor:pointer;font-weight:600;white-space:nowrap;}
            .b11-tab.active{background:linear-gradient(135deg,#0085ff,#0066cc);color:#fff;}
            #b11-body{flex:1;padding:12px;overflow-y:auto;overflow-x:hidden;}
            #b11-body::-webkit-scrollbar{width:6px;}
            #b11-body::-webkit-scrollbar-thumb{background:#334155;border-radius:3px;}
            .b11-section{background:rgba(15,23,42,0.5);border:1px solid #1e293b;border-radius:8px;padding:8px 10px;margin:6px 0;}
            .b11-section-title{font-weight:700;font-size:11px;margin-bottom:6px;color:#cbd5e1;}
            #${NS.PANEL_ID} label{display:flex;align-items:center;gap:6px;font-size:11px;margin:4px 0;cursor:pointer;color:#cbd5e1;}
            #${NS.PANEL_ID} input[type="checkbox"]{accent-color:#0085ff;}
            #${NS.PANEL_ID} input[type="text"],#${NS.PANEL_ID} input[type="number"],#${NS.PANEL_ID} input[type="password"],#${NS.PANEL_ID} input[type="datetime-local"],#${NS.PANEL_ID} input[type="file"]{width:100%;font-size:11px;padding:6px 8px;margin:3px 0;background:#0a121e;color:#e2e8f0;border:1px solid #1e293b;border-radius:6px;box-sizing:border-box;}
            #${NS.PANEL_ID} input:focus{outline:none;border-color:#0085ff;}
            #${NS.PANEL_ID} .b11-textarea{width:100%;font-size:11px;padding:6px 8px;margin:3px 0;background:#0a121e;color:#e2e8f0;border:1px solid #1e293b;border-radius:6px;box-sizing:border-box;font-family:'Consolas',monospace;resize:vertical;}
            #${NS.PANEL_ID} select{width:100%;font-size:11px;padding:6px 8px;margin:3px 0;background:#0a121e;color:#e2e8f0;border:1px solid #1e293b;border-radius:6px;box-sizing:border-box;cursor:pointer;}
            .b11-btn{width:100%;padding:8px;border:none;border-radius:6px;font-weight:700;font-size:11px;cursor:pointer;margin:3px 0;color:#fff;font-family:inherit;}
            .b11-btn:hover{filter:brightness(1.1);}
            .b11-btn.green{background:linear-gradient(135deg,#22c55e,#16a34a);}
            .b11-btn.blue{background:linear-gradient(135deg,#0085ff,#0066cc);}
            .b11-btn.gray{background:linear-gradient(135deg,#475569,#334155);}
            .b11-btn.purple{background:linear-gradient(135deg,#6366f1,#4f46e5);}
            .b11-btn.red{background:linear-gradient(135deg,#ef4444,#dc2626);}
            #b11-toggle{padding:12px;font-size:14px;font-weight:900;border-radius:8px;margin:8px 0;letter-spacing:0.5px;}
            .b11-btn-row{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:4px 0;}
            .b11-btn-row .b11-btn{margin:0;}
            .b11-status{display:flex;gap:8px;padding:8px;background:#0a121e;border:1px solid #1e293b;border-radius:8px;font-size:10px;margin-bottom:6px;justify-content:space-around;}
            .b11-last{background:#0a121e;padding:8px;border-radius:6px;font-size:10px;margin-bottom:6px;border:1px solid #1e293b;}
            #b11-log-box{background:#0a121e;padding:8px;border-radius:6px;font-size:10px;color:#cbd5e1;max-height:380px;overflow-y:auto;font-family:'Consolas',monospace;line-height:1.6;}
            .b11-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:8px;}
            .b11-stats div{background:#0a121e;padding:8px 4px;border-radius:6px;text-align:center;font-size:11px;border:1px solid #1e293b;font-weight:600;}
            #b11-resize{position:absolute;bottom:0;left:0;width:20px;height:20px;cursor:nwse-resize;background:linear-gradient(135deg,transparent 50%,#0085ff 50%,#0085ff 60%,transparent 60%,transparent 70%,#0085ff 70%,#0085ff 80%,transparent 80%);opacity:0.6;}
            #b11-footer{padding:6px 12px;font-size:10px;color:#10b981;background:#0a121e;border-top:1px solid #1e293b;text-align:center;border-bottom-left-radius:14px;border-bottom-right-radius:14px;}
            .b11-missing-media{cursor:help;color:#ef4444;font-weight:bold;}
            .b11-new-profile-form{background:#0f1a2e;border:1px dashed #3b82f6;border-radius:8px;padding:8px;margin:6px 0;}
            .b11-app-pass-hint{background:#1e3a5f;border-radius:6px;padding:6px 8px;font-size:9px;color:#93c5fd;margin:4px 0;}
            .b11-app-pass-hint a{color:#60a5fa;text-decoration:underline;word-break:break-all;}
        `;
        document.head.appendChild(css);
    };

    NS.bindDashboardEvents = function (panel, mini) {
        document.querySelectorAll('.b11-tab').forEach(tab => {
            tab.onclick = () => {
                document.querySelectorAll('.b11-tab').forEach(t => t.classList.remove('active'));
                document.querySelectorAll('.b11-pane').forEach(p => p.style.display = 'none');
                tab.classList.add('active');
                document.querySelector(`.b11-pane[data-p="${tab.dataset.t}"]`).style.display = 'block';
                if (tab.dataset.t === 'log') NS.renderLog();
                if (tab.dataset.t === 'analytic') { NS.renderChart(); NS.renderDailyStats(); }
                if (tab.dataset.t === 'advanced') { NS.renderABReport(); NS.renderMLReport(); }
                if (tab.dataset.t === 'errors') NS.renderErrorTab();
                if (tab.dataset.t === 'schedule') NS.populatePostAccountSelect();
            };
        });

        const bind = (id, key, isCheck) => {
            const el = document.getElementById(id);
            if (!el) return;
            el[isCheck ? 'onchange' : 'oninput'] = e => {
                NS.state[key] = isCheck ? e.target.checked : e.target.value;
                NS.saveSettings();
            };
            if (!isCheck) {
                el.onblur = () => NS.forceSaveSettings();
                el.onkeydown = e => { if (e.key === 'Enter' && el.tagName !== 'TEXTAREA') { NS.forceSaveSettings(); el.blur(); } };
            }
        };
        const bn = (id, key, min, max) => {
            min = min || 0; max = max || 100000;
            const el = document.getElementById(id);
            if (!el) return;
            el.oninput = e => {
                const v = parseFloat(e.target.value);
                if (!isNaN(v) && v >= min && v <= max) { NS.state[key] = v; NS.saveSettings(); }
            };
            el.onblur = () => NS.forceSaveSettings();
        };

        [['b11-like','autoLike'],['b11-follow','autoFollow'],['b11-unfollow','autoUnfollow'],
         ['b11-reply','autoReply'],['b11-scroll-on','autoScroll'],['b11-dry','dryRun'],
         ['b11-nav','navEnabled'],['b11-fback','autoFollowBack'],['b11-clike','autoLikeCommenters'],
         ['b11-notif-reply','autoReplyNotifications'],['b11-msg-reply','autoReplyMessages'],
         ['b11-repost','autoRepost']].forEach(([id, key]) => bind(id, key, true));

        bind('b11-myhandle','myHandle');
        bind('b11-reply-txt','replyTextOnly');
        bind('b11-reply-img','replyWithImage');
        bind('b11-reply-general','customReplyText');
        bind('b11-msg-txt','messageReplyText');
        bind('b11-blacklist','blacklistWords');
        bind('b11-keywords','keywordFilter');
        bind('b11-kw-on','useKeywordFilter',true);
        bind('b11-noavatar','skipNoAvatar',true);
        bind('b11-hb-on','humanBreakEnabled',true);
        bind('b11-only-arabic','onlyArabic',true);
        bind('b11-lang-filter','languageFilter');
        bind('b11-encrypt','encryptPasswords',true);
        bind('b11-sch-on','scheduleEnabled',true);
        bind('b11-dl-on','dailyLimitsEnabled',true);
        bind('b11-weather-on','weatherPosts',true);
        bind('b11-weather-city','weatherCity');
        bind('b11-cal-on','calendarEnabled',true);
        bind('b11-events','worldEvents',true);
        bind('b11-engagers','followEngagers',true);
        bind('b11-sentiment','sentimentAnalysis',true);
        bind('b11-tmpl-vars','useTemplateVars',true);
        bind('b11-hashtags','autoHashtags',true);
        bind('b11-default-hashtags','defaultHashtags');
        bind('b11-hashtag-map','hashtagMap');
        bind('b11-ab','abTesting',true);
        bind('b11-ml','mlPreferences',true);
        bind('b11-track-unf','trackUnfollowers',true);

        // حقل كلمة المرور — لا نستعيد القيمة، نحفظ الجديدة فقط
        const passEl = document.getElementById('b11-app-pass');
        if (passEl) {
            const savePass = async () => {
                const v = passEl.value.trim();
                if (!v) return;
                try {
                    await NS.setAppPassword(v);
                    NS.clearSessions();
                    passEl.value = '';
                    passEl.placeholder = '✅ محفوظة — أدخل جديدة للتغيير';
                    NS.notify('✅', 'كلمة المرور محفوظة');
                } catch (e) {
                    alert('فشل حفظ كلمة المرور: ' + e.message);
                }
            };
            passEl.onchange = savePass;
            passEl.onblur = savePass;
        }

        ['sun','mon','tue','wed','thu','fri','sat'].forEach(d => {
            const el = document.getElementById(`b11-cal-${d}`);
            if (el) {
                el.oninput = e => { NS.state.calendar[d] = e.target.value; NS.saveSettings(); };
                el.onblur = () => NS.forceSaveSettings();
            }
        });

        bn('b11-rate','rateLimitPerMin',1,30);
        bn('b11-hb-min','humanBreakEveryMin',5,100);
        bn('b11-hb-max','humanBreakEveryMax',5,200);
        bn('b11-br-min','breakDurationMin',1,30);
        bn('b11-br-max','breakDurationMax',1,60);
        bn('b11-sch-start','scheduleStart',0,23);
        bn('b11-sch-end','scheduleEnd',0,24);
        bn('b11-dl-likes','dailyLimitLikes',0,100000);
        bn('b11-dl-follows','dailyLimitFollows',0,100000);
        bn('b11-dl-replies','dailyLimitReplies',0,100000);
        bn('b11-dl-msgs','dailyLimitMessages',0,100000);
        bn('b11-dl-posts','dailyLimitPosts',0,1000);
        bn('b11-dl-reposts','dailyLimitReposts',0,10000);
        bn('b11-weather-lat','weatherLat',-90,90);
        bn('b11-weather-lon','weatherLon',-180,180);

        const toggleBtn = document.getElementById('b11-toggle');
        if (toggleBtn) {
            toggleBtn.onclick = () => {
                if (NS.state.paused) NS.startBot();
                else NS.stopBot();
            };
        }

        document.getElementById('b11-add-post').onclick = () => {
            const text = document.getElementById('b11-post-text').value.trim();
            const timeInput = document.getElementById('b11-post-time').value;
            const mediaInput = document.getElementById('b11-post-media');
            const alt = document.getElementById('b11-post-alt').value;
            const accountIdx = parseInt(document.getElementById('b11-post-account').value, 10);

            if (!text && !mediaInput.files[0]) { alert('أدخل نصاً أو وسائط'); return; }
            if (!timeInput) { alert('حدد الوقت'); return; }
            const time = new Date(timeInput).getTime();
            if (isNaN(time)) { alert('وقت غير صالح'); return; }

            let targetLabel = `الحساب الحالي (${NS.state.myHandle || 'غير محدد'})`;
            if (accountIdx >= 0) {
                const p = NS.profiles[accountIdx];
                if (!p) { alert('❌ الحساب غير موجود'); return; }
                const hasPass = !!(p.appPassword || (p.settings && p.settings.blueskyAppPassword));
                if (!hasPass) { alert(`⚠️ "${p.name}" بلا كلمة مرور`); return; }
                targetLabel = p.name;
            }

            const id = Date.now() + '_' + Math.random().toString(36).slice(2, 8);
            const file = mediaInput.files[0] || null;
            if (file) {
                NS.mediaBlobs.set(id, file);
                if (NS.mediaBlobs.size > NS.MAX_MEDIA_BLOBS) {
                    const firstKey = NS.mediaBlobs.keys().next().value;
                    NS.mediaBlobs.delete(firstKey);
                }
            }
            NS.state.scheduledPosts.push({
                id, text, time, posted: false,
                hasMedia: !!file, mediaAlt: alt,
                mediaType: file && file.type && file.type.startsWith('video') ? 'video' : 'image',
                accountIdx
            });
            NS.forceSaveSettings();
            document.getElementById('b11-post-text').value = '';
            document.getElementById('b11-post-time').value = '';
            document.getElementById('b11-post-alt').value = '';
            document.getElementById('b11-post-media').value = '';
            NS.renderScheduledPosts();
            NS.notify('تمت الإضافة', `سيُنشر من: ${targetLabel}`);
        };

        document.getElementById('b11-clear-posts').onclick = () => {
            NS.state.scheduledPosts = NS.state.scheduledPosts.filter(p => !p.posted);
            NS.forceSaveSettings();
            NS.renderScheduledPosts();
        };

        document.getElementById('b11-check-weather').onclick = async () => {
            const w = await NS.fetchWeather();
            if (w) alert(`🌤️ ${NS.state.weatherCity}: ${w.temp}°C ${w.desc}`);
            else alert('❌ فشل');
        };

        document.getElementById('b11-add-profile').onclick = () => {
            const name = prompt('اسم الحساب:');
            if (name) { NS.saveCurrentAsProfile(name); NS.renderProfiles(); }
        };

        document.getElementById('b11-donate').onclick = () => window.open(NS.DONATE_URL, '_blank');
        document.getElementById('b11-dev').onclick = () => window.open(NS.DEV_URL, '_blank');
        document.getElementById('b11-github').onclick = () => window.open(`https://github.com/${NS.GITHUB_REPO}`, '_blank');
        document.getElementById('b11-report-error').onclick = () => NS.reportErrorToGitHub();
        document.getElementById('b11-export-errors').onclick = NS.exportErrorLog;
        document.getElementById('b11-clear-errors').onclick = NS.clearErrorLog;

        document.getElementById('b11-export-settings').onclick = NS.exportSettings;
        document.getElementById('b11-import-settings').onclick = () => document.getElementById('b11-import-file').click();
        document.getElementById('b11-import-file').onchange = e => {
            if (e.target.files[0]) NS.importSettings(e.target.files[0]);
        };

        document.getElementById('b11-clear-mem').onclick = () => {
            if (confirm('مسح ذاكرة التفاعل؟')) {
                ['processedLikes','processedFollows','processedFollowBacks','processedCommentLikes',
                 'processedNotifReplies','processedMessages','processedReposts','processedPosts']
                    .forEach(k => NS.state[k] = []);
                NS.state.unfollowedUsers = [];
                NS.state.actionCounter = 0;
                NS.forceSaveSettings();
                NS.pushLog('info', '🧠 مسح الذاكرة');
            }
        };

        document.getElementById('b11-theme').onclick = () => {
            NS.state.theme = NS.state.theme === 'dark' ? 'light' : 'dark';
            panel.style.background = NS.state.theme === 'light' ? '#f1f5f9' : '#161e27';
            panel.style.color = NS.state.theme === 'light' ? '#0f172a' : '#e2e8f0';
            NS.saveSettings();
        };
        document.getElementById('b11-collapse').onclick = () => {
            panel.style.display = 'none';
            mini.style.display = 'flex';
            NS.state.collapsed = true;
            NS.saveSettings();
        };
        document.getElementById('b11-close').onclick = () => {
            panel.style.display = 'none';
            mini.style.display = 'flex';
            NS.state.collapsed = true;
            NS.saveSettings();
        };

        // ✅ Shift+B لا يعمل أثناء الكتابة في حقول الإدخال
        document.addEventListener('keydown', e => {
            const t = e.target;
            if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
            if (e.shiftKey && e.key.toLowerCase() === 'b') {
                const vis = panel.style.display !== 'none';
                panel.style.display = vis ? 'none' : 'flex';
                mini.style.display = vis ? 'flex' : 'none';
                NS.state.collapsed = vis;
                NS.saveSettings();
            }
        });

        const handle = document.getElementById('b11-header');
        let p1 = 0, p2 = 0, p3 = 0, p4 = 0;
        handle.onmousedown = e => {
            if (e.target.closest('.b11-icon')) return;
            e.preventDefault();
            p3 = e.clientX; p4 = e.clientY;
            document.onmouseup = () => { document.onmouseup = null; document.onmousemove = null; };
            document.onmousemove = ev => {
                ev.preventDefault();
                p1 = p3 - ev.clientX;
                p2 = p4 - ev.clientY;
                p3 = ev.clientX; p4 = ev.clientY;
                panel.style.top = (panel.offsetTop - p2) + "px";
                panel.style.left = (panel.offsetLeft - p1) + "px";
                panel.style.right = 'auto';
            };
        };

        const resizer = document.getElementById('b11-resize');
        let rw = 0, rh = 0, rx = 0, ry = 0;
        resizer.onmousedown = e => {
            e.preventDefault();
            rx = e.clientX; ry = e.clientY;
            rw = panel.offsetWidth; rh = panel.offsetHeight;
            document.onmouseup = () => { document.onmouseup = null; document.onmousemove = null; NS.forceSaveSettings(); };
            document.onmousemove = ev => {
                const w = Math.max(320, Math.min(900, rw + (rx - ev.clientX)));
                const h = Math.max(300, Math.min(900, rh + (ev.clientY - ry)));
                panel.style.width = w + 'px';
                panel.style.height = h + 'px';
                NS.state.panelSize = { w, h };
            };
        };

        document.getElementById('b11-export-csv').onclick = () => {
            const rows = [['date','likes','follows','unfollows','replies','followBacks',
                           'commentLikes','notifReplies','messageReplies','posts','reposts']];
            NS.stats.history.forEach(h => rows.push([
                h.d, h.likes||0, h.follows||0, h.unfollows||0, h.replies||0,
                h.followBacks||0, h.commentLikes||0, h.notifReplies||0,
                h.messageReplies||0, h.posts||0, h.reposts||0
            ]));
            const blob = new Blob([rows.map(r => r.join(',')).join('\n')], { type: 'text/csv' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = 'bsky-stats.csv';
            a.click();
        };
        document.getElementById('b11-export-sheets').onclick = NS.exportToSheets;
        document.getElementById('b11-reset-stats').onclick = () => {
            if (confirm('تصفير الإحصائيات؟')) {
                NS.stats = { likes: 0, follows: 0, unfollows: 0, replies: 0, followBacks: 0,
                    commentLikes: 0, notifReplies: 0, messageReplies: 0, posts: 0,
                    reposts: 0, engagerFollows: 0, history: [] };
                NS.saveStats();
                NS.updateStatsUI();
                NS.renderChart();
            }
        };
        document.getElementById('b11-log-clear').onclick = () => {
            if (confirm('مسح السجل؟')) {
                NS.state.activityLog = [];
                NS.forceSaveSettings();
                NS.renderLog();
            }
        };

        const checkUpdBtn = document.getElementById('b11-check-update');
        if (checkUpdBtn) {
            checkUpdBtn.onclick = async () => {
                const status = document.getElementById('b11-update-status');
                checkUpdBtn.disabled = true;
                checkUpdBtn.innerText = '⏳...';
                if (status) status.innerText = '⏳ GitHub...';
                const hasUpdate = await NS.checkForUpdate(false);
                checkUpdBtn.disabled = false;
                checkUpdBtn.innerText = '🔄 فحص التحديثات';
                if (status) status.innerText = hasUpdate ? '🆕 تحديث!' : '✅ أحدث نسخة';
                const lastEl = document.getElementById('b11-last-check');
                if (lastEl) lastEl.innerText = `آخر فحص: ${new Date().toLocaleString('ar-EG')}`;
            };
        }
        const autoUpdEl = document.getElementById('b11-auto-update');
        if (autoUpdEl) autoUpdEl.onchange = e => { NS.state.autoUpdateCheck = e.target.checked; NS.saveSettings(); };

        const lastCheckEl = document.getElementById('b11-last-check');
        if (lastCheckEl) {
            const last = parseInt(LS.getItem('bsky_bot_last_update_check') || '0', 10);
            if (last > 0) lastCheckEl.innerText = `آخر فحص: ${new Date(last).toLocaleString('ar-EG')}`;
        }
    };

    NS.renderAll = function () {
        NS.renderLog();
        NS.updateStatsUI();
        NS.renderScheduledPosts();
        NS.renderDailyStats();
        NS.renderProfiles();
        NS.renderChart();
        NS.renderABReport();
        NS.renderMLReport();
        NS.renderErrorTab();
    };

    NS.updateStatsUI = function () {
        const s = (id, v) => { const e = document.getElementById(id); if (e) e.innerText = v; };
        s('st-likes', NS.stats.likes); s('st-follows', NS.stats.follows);
        s('st-unfollows', NS.stats.unfollows); s('st-replies', NS.stats.replies);
        s('st-followbacks', NS.stats.followBacks || 0);
        s('st-commentlikes', NS.stats.commentLikes || 0);
        s('st-notifreplies', NS.stats.notifReplies || 0);
        s('st-msgreplies', NS.stats.messageReplies || 0);
        s('st-posts', NS.stats.posts || 0);
        s('st-reposts', NS.stats.reposts || 0);
        s('st-engagerfollows', NS.stats.engagerFollows || 0);
    };

    NS.updateDebugInfo = function (type, val) {
        const map = { like: 'b11-dbg-like', follow: 'b11-dbg-follow' };
        const icons = { like: '❤️', follow: '👤' };
        const el = document.getElementById(map[type]);
        if (!el) return;
        const c = val > 0 ? '#10b981' : '#ef4444';
        el.innerHTML = `${icons[type]}<b style="color:${c}">${val}</b>`;
    };

    NS.renderLog = function () {
        const el = document.getElementById('b11-log-box');
        if (!el) return;
        el.innerHTML = NS.state.activityLog.slice(-100).reverse().map(l => {
            const color = l.type.includes('fail') ? '#ef4444'
                : l.type.includes('break') ? '#a855f7'
                : l.type.includes('follow-back') ? '#f59e0b'
                : l.type.includes('comment-like') ? '#ec4899'
                : l.type.includes('notif-reply') ? '#3b82f6'
                : l.type.includes('message-reply') ? '#8b5cf6'
                : l.type.includes('post') ? '#22c55e'
                : l.type.includes('repost') ? '#06b6d4'
                : l.type.includes('engager') ? '#10b981'
                : l.type.includes('cleanup') ? '#f97316'
                : l.type.includes('unfollower') ? '#ef4444'
                : l.type.includes('startup') ? '#22c55e'
                : l.type.includes('start') ? '#22c55e'
                : l.type.includes('stop') ? '#ef4444'
                : l.type.includes('reply') ? '#06b6d4'
                : '#cbd5e1';
            return `<div style="color:${color}">${new Date(l.t).toLocaleTimeString()} • ${l.type} • ${NS.esc(l.detail)}</div>`;
        }).join('');
        const last = document.getElementById('b11-last-result');
        if (last && NS.state.lastClickResult) last.innerText = NS.state.lastClickResult;
    };

    NS.renderScheduledPosts = function () {
        const el = document.getElementById('b11-post-list');
        if (!el) return;
        if (!NS.state.scheduledPosts.length) {
            el.innerHTML = '<div style="color:#64748b;text-align:center;padding:6px;">لا توجد منشورات</div>';
            return;
        }
        el.innerHTML = NS.state.scheduledPosts.slice(-20).reverse().map(p => {
            const d = new Date(p.time);
            const st = p.posted ? '✅' : '⏳';
            let mediaIcon = '';
            if (p.hasMedia) {
                if (NS.mediaBlobs.has(p.id)) {
                    mediaIcon = `<span title="✅ المرفق جاهز" style="cursor:help;">📎</span>`;
                } else {
                    mediaIcon = `<span class="b11-missing-media" title="⚠️ الملف فقد — أعد رفعه">⚠️</span>`;
                }
            }
            let accLabel = `👤 الحالي`;
            if (typeof p.accountIdx === 'number' && p.accountIdx >= 0) {
                if (NS.profiles[p.accountIdx]) accLabel = `👤 ${NS.esc(NS.profiles[p.accountIdx].name)}`;
                else accLabel = `👤 <span style="color:#ef4444;" title="⚠️ الحساب محذوف">(محذوف)</span>`;
            }
            return `<div style="background:#0a121e;padding:6px 8px;border-radius:5px;margin:4px 0;font-size:10px;border:1px solid #1e293b;">
                <div style="display:flex;justify-content:space-between;gap:6px;">
                    <div style="overflow:hidden;flex:1;min-width:0;">
                        <div style="color:#cbd5e1;word-break:break-word;">${st} ${mediaIcon} ${NS.esc((p.text || '').slice(0, 45))}${(p.text || '').length > 45 ? '...' : ''}</div>
                        <div style="color:#60a5fa;margin-top:3px;">${accLabel}</div>
                        <div style="color:#94a3b8;font-size:9px;">⏰ ${d.toLocaleString('ar-EG')}</div>
                    </div>
                    <button data-del-post="${NS.esc(p.id)}" title="🗑️ حذف" style="background:linear-gradient(135deg,#ef4444,#dc2626);border:none;color:#fff;padding:5px 8px;border-radius:4px;cursor:pointer;font-size:12px;font-weight:bold;">🗑️</button>
                </div>
            </div>`;
        }).join('');
        el.querySelectorAll('[data-del-post]').forEach(b => {
            b.onclick = e => { e.stopPropagation(); NS.deleteScheduledPost(b.dataset.delPost); };
        });
    };

    NS.deleteScheduledPost = function (id) {
        const idx = NS.state.scheduledPosts.findIndex(p => p.id === id);
        if (idx === -1) return;
        const post = NS.state.scheduledPosts[idx];
        const preview = (post.text || '').slice(0, 40) || '(بدون نص)';
        if (!confirm(`🗑️ حذف المنشور؟\n\n"${preview}"`)) return;
        if (NS.mediaBlobs.has(id)) NS.mediaBlobs.delete(id);
        NS.state.scheduledPosts.splice(idx, 1);
        NS.forceSaveSettings();
        NS.renderScheduledPosts();
        NS.notify('✅', 'حُذف');
    };

    NS.renderDailyStats = function () {
        const el = document.getElementById('b11-daily');
        if (!el) return;
        const c = NS.getDailyCounters();
        el.innerHTML = `❤️ ${c.likes||0}/${NS.state.dailyLimitLikes} | 👤 ${c.follows||0}/${NS.state.dailyLimitFollows} |
            💬 ${c.replies||0}/${NS.state.dailyLimitReplies} | 📨 ${c.messages||0}/${NS.state.dailyLimitMessages} |
            📝 ${c.posts||0}/${NS.state.dailyLimitPosts} | 🔁 ${c.reposts||0}/${NS.state.dailyLimitReposts}`;
    };

    NS.renderProfiles = function () {
        const el = document.getElementById('b11-profiles');
        if (!el) return;
        let html = `
            <div class="b11-new-profile-form">
                <div class="b11-section-title">➕ إضافة حساب جديد</div>
                <input type="text" id="b11-new-profile-handle" placeholder="اسم الحساب (username.bsky.social)" style="margin-bottom:4px;" autocomplete="off">
                <input type="password" id="b11-new-profile-pass" placeholder="كلمة مرور التطبيق" style="margin-bottom:4px;" autocomplete="new-password">
                <input type="text" id="b11-new-profile-name" placeholder="اسم مستعار (اختياري)" style="margin-bottom:4px;" autocomplete="off">
                <div class="b11-app-pass-hint">
                    ⚠️ من: <a href="${NS.APP_PASSWORD_URL}" target="_blank">${NS.APP_PASSWORD_URL}</a>
                </div>
                <button id="b11-add-new-profile" class="b11-btn blue">💾 حفظ</button>
            </div>`;
        if (NS.profiles.length === 0) {
            html += '<div style="color:#64748b;font-size:10px;text-align:center;padding:4px;">لا توجد حسابات محفوظة</div>';
        } else {
            html += NS.profiles.map((p, i) => `
                <div style="display:flex;justify-content:space-between;align-items:center;background:#0a121e;padding:5px 8px;border-radius:5px;margin:3px 0;font-size:11px;">
                    <div style="overflow:hidden;flex:1;">
                        <div>${i === NS.activeProfileIdx ? '🟢' : '⚪'} ${NS.esc(p.name)}</div>
                        <div style="font-size:9px;color:#94a3b8;">📛 ${NS.esc(p.handle || '—')} | 🔑 ${p.appPassword ? 'محفوظة ✅' : '⚠️'}</div>
                    </div>
                    <div>
                        <button data-sw="${i}" style="background:#22c55e;border:none;color:#fff;padding:2px 6px;border-radius:3px;cursor:pointer;font-size:9px;margin-right:3px;">تبديل</button>
                        <button data-del="${i}" style="background:#ef4444;border:none;color:#fff;padding:2px 6px;border-radius:3px;cursor:pointer;font-size:9px;">حذف</button>
                    </div>
                </div>
            `).join('');
        }
        el.innerHTML = html;
        el.querySelectorAll('[data-sw]').forEach(b => b.onclick = () => NS.switchProfile(+b.dataset.sw));
        el.querySelectorAll('[data-del]').forEach(b => b.onclick = () => NS.deleteProfile(+b.dataset.del));
        const addBtn = document.getElementById('b11-add-new-profile');
        if (addBtn) {
            addBtn.onclick = async () => {
                const h = document.getElementById('b11-new-profile-handle');
                const p = document.getElementById('b11-new-profile-pass');
                const n = document.getElementById('b11-new-profile-name');
                const ok = await NS.addNewProfile(h.value, p.value, n.value);
                if (ok) { h.value = ''; p.value = ''; n.value = ''; }
            };
        }
        NS.populatePostAccountSelect();
    };

    NS.renderChart = function () {
        const cv = document.getElementById('b11-chart');
        if (!cv) return;
        const ctx = cv.getContext('2d');
        const W = cv.width, H = cv.height;
        ctx.clearRect(0, 0, W, H);
        const last7 = NS.stats.history.slice(-7);
        if (!last7.length) {
            ctx.fillStyle = '#64748b'; ctx.font = '12px sans-serif';
            ctx.fillText('لا توجد بيانات', 10, H / 2);
            return;
        }
        const max = Math.max(...last7.map(h => (h.likes||0) + (h.follows||0)), 10);
        const bw = W / last7.length;
        last7.forEach((h, i) => {
            const lh = ((h.likes||0) / max) * (H - 30);
            const fh = ((h.follows||0) / max) * (H - 30);
            const x = i * bw + 4;
            ctx.fillStyle = '#ef4444';
            ctx.fillRect(x, H - 20 - lh, bw / 2 - 2, lh);
            ctx.fillStyle = '#0085ff';
            ctx.fillRect(x + bw / 2, H - 20 - fh, bw / 2 - 2, fh);
            ctx.fillStyle = '#64748b'; ctx.font = '9px sans-serif';
            ctx.fillText(h.d.slice(5), x, H - 6);
        });
    };

    NS.renderABReport = function () {
        const el = document.getElementById('b11-ab-report');
        if (!el) return;
        const entries = Object.entries(NS.state.replyPerf || {}).sort((a, b) => b[1].uses - a[1].uses).slice(0, 5);
        if (!entries.length) { el.innerText = 'لا توجد بيانات'; return; }
        el.innerHTML = entries.map(([t, d]) => `<div>• "${NS.esc(t.slice(0, 20))}" — ${d.uses}</div>`).join('');
    };

    NS.renderMLReport = function () {
        const el = document.getElementById('b11-ml-report');
        if (!el) return;
        const best = NS.getBestHour();
        el.innerText = best.count > 0 ? `⏰ أفضل ساعة: ${best.hour}:00 (${best.count} فعل)` : 'لا توجد بيانات';
    };

    console.log('📦 ui محمّل - v' + NS.version);
})();

