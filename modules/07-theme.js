/* ═══════════════════ theme — ثيم ليلي (v1.0.25) ═══════════════════ */
(function () {
    'use strict';
    const LS = window.__BSKY_LS;
    const NS = window.__BSKY;
    if (!NS) return;

    // ثلاثة أنماط ليلية (كلها داكنة فتبقى ألوان العناصر الداخلية مقروءة)
    const THEMES = [['midnight', 'ليلي أزرق'], ['oled', 'أسود OLED'], ['aurora', 'أورورا بنفسجي']];

    NS.getTheme = () => {
        const t = NS.state.theme;
        return THEMES.some(x => x[0] === t) ? t : 'midnight'; // 'dark'/'light' القديمة → ليلي أزرق
    };

    NS.applyTheme = function () {
        const t = NS.getTheme();
        [document.getElementById(NS.PANEL_ID), document.getElementById(NS.PANEL_ID + '-mini')].forEach(el => {
            if (!el) return;
            THEMES.forEach(x => el.classList.remove('b11-t-' + x[0]));
            el.classList.add('b11-t-' + t);
        });
    };

    // حالة التشغيل تظهر كنقطة ملوّنة على الشعار
    NS.applyRunState = function () {
        const el = document.getElementById(NS.PANEL_ID);
        if (!el) return;
        const safety = (Number(NS.state.safetyPauseUntil) || 0) > Date.now();
        el.setAttribute('data-run', safety ? 'safety' : (NS.state.paused ? 'paused' : 'running'));
    };

    NS.injectCSS = function () {
        const old = document.getElementById('b11-css');
        if (old) old.remove();
        const s = NS.state, P = '#' + NS.PANEL_ID, M = P + '-mini';
        const w = (s.panelSize && s.panelSize.w) || 400, h = (s.panelSize && s.panelSize.h) || 600;
        const css = document.createElement('style');
        css.id = 'b11-css';
        css.textContent = `
/* ───── ألوان الأنماط ───── */
.b11-t-midnight{--bg0:#060a18;--bg1:#0d1530;--card:rgba(18,28,58,.62);--inset:#070c1e;--border:#233157;--text:#e8eeff;--muted:#8c9bc4;--accent:#4f8cff;--accent-d:#2f63d6;--accent2:#22d3ee;--glow:rgba(79,140,255,.45);--ring:rgba(79,140,255,.35);--track:#1a2548;--hdr1:#16224a;--hdr2:#0b1228;--aur1:rgba(79,140,255,.16);--aur2:rgba(34,211,238,.09);--gray1:#2f3d6b;--gray2:#222e55;}
.b11-t-oled{--bg0:#000;--bg1:#05060a;--card:rgba(255,255,255,.04);--inset:#000;--border:#1d2030;--text:#f4f6fb;--muted:#7f8aa3;--accent:#38bdf8;--accent-d:#0284c7;--accent2:#34d399;--glow:rgba(56,189,248,.42);--ring:rgba(56,189,248,.3);--track:#14161f;--hdr1:#0c0e16;--hdr2:#000;--aur1:rgba(56,189,248,.07);--aur2:rgba(52,211,153,.05);--gray1:#262a3a;--gray2:#1a1d2a;}
.b11-t-aurora{--bg0:#090514;--bg1:#160a30;--card:rgba(58,28,108,.38);--inset:#080413;--border:#3a2569;--text:#f5ecff;--muted:#b5a1dc;--accent:#a855f7;--accent-d:#7e22ce;--accent2:#f472b6;--glow:rgba(168,85,247,.5);--ring:rgba(168,85,247,.35);--track:#261549;--hdr1:#2a1260;--hdr2:#120726;--aur1:rgba(168,85,247,.2);--aur2:rgba(244,114,182,.1);--gray1:#44307a;--gray2:#31205a;}

@keyframes b11-fade{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@keyframes b11-pulse{0%,100%{box-shadow:0 0 0 1px rgba(255,255,255,.14),0 8px 22px var(--glow)}50%{box-shadow:0 0 0 1px rgba(255,255,255,.2),0 8px 34px var(--glow)}}
@keyframes b11-blink{0%,100%{opacity:1}50%{opacity:.35}}

/* ───── اللوحة ───── */
${P}{position:fixed;top:70px;right:20px;z-index:99999;width:${w}px;height:${h}px;max-width:calc(100vw - 20px);max-height:calc(100vh - 20px);
 color:var(--text);border-radius:18px;border:1px solid var(--border);
 background:
  radial-gradient(1px 1px at 12% 7%,rgba(255,255,255,.75),transparent),
  radial-gradient(1px 1px at 38% 20%,rgba(255,255,255,.5),transparent),
  radial-gradient(1.5px 1.5px at 72% 11%,rgba(255,255,255,.65),transparent),
  radial-gradient(1px 1px at 88% 30%,rgba(255,255,255,.4),transparent),
  radial-gradient(1px 1px at 55% 4%,rgba(255,255,255,.5),transparent),
  radial-gradient(120% 70% at 100% 0%,var(--aur1),transparent 55%),
  radial-gradient(90% 60% at 0% 100%,var(--aur2),transparent 60%),
  linear-gradient(165deg,var(--bg1),var(--bg0));
 box-shadow:0 24px 60px rgba(0,0,0,.65),0 0 0 1px rgba(255,255,255,.03),0 0 46px -12px var(--glow);
 font-family:'Segoe UI',Tahoma,'Noto Sans Arabic',system-ui,-apple-system,sans-serif;font-size:12px;
 flex-direction:column;overflow:hidden;direction:rtl;text-align:right;color-scheme:dark;box-sizing:border-box;}
${P} *{box-sizing:border-box;}

/* ───── الرأس ───── */
#b11-header{padding:12px 14px;background:linear-gradient(135deg,var(--hdr1),var(--hdr2));display:flex;justify-content:space-between;align-items:center;cursor:move;border-bottom:1px solid var(--border);user-select:none;}
.b11-brand{display:flex;align-items:center;gap:11px;}
.b11-logo{position:relative;width:36px;height:36px;border-radius:11px;background:linear-gradient(135deg,var(--accent),var(--accent2));color:#fff;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:20px;box-shadow:0 0 18px var(--glow),inset 0 1px 0 rgba(255,255,255,.35);}
.b11-logo::after{content:'';position:absolute;bottom:-3px;inset-inline-end:-3px;width:12px;height:12px;border-radius:50%;border:2px solid var(--bg0);background:#64748b;}
${P}[data-run="running"] .b11-logo::after{background:#22c55e;box-shadow:0 0 9px #22c55e;animation:b11-blink 1.8s infinite;}
${P}[data-run="paused"] .b11-logo::after{background:#f59e0b;box-shadow:0 0 8px #f59e0b;}
${P}[data-run="safety"] .b11-logo::after{background:#ef4444;box-shadow:0 0 9px #ef4444;animation:b11-blink 1s infinite;}
.b11-title{font-weight:800;font-size:14px;letter-spacing:.2px;background:linear-gradient(90deg,#fff,var(--accent2));-webkit-background-clip:text;background-clip:text;color:transparent;}
.b11-ver{font-size:9.5px;color:var(--accent2);font-weight:700;opacity:.9;}
.b11-controls{display:flex;gap:5px;}
.b11-icon{width:28px;height:28px;border:1px solid var(--border);border-radius:9px;background:rgba(255,255,255,.05);color:var(--muted);cursor:pointer;font-size:12px;transition:all .15s;}
.b11-icon:hover{background:var(--ring);color:#fff;border-color:var(--accent);}

/* ───── التبويبات (شبكة 5 × 2) ───── */
#b11-tabs{display:grid;grid-template-columns:repeat(5,1fr);gap:5px;padding:8px 10px;background:rgba(0,0,0,.2);border-bottom:1px solid var(--border);flex-shrink:0;}
.b11-tab{min-width:0;min-height:34px;display:flex;align-items:center;justify-content:center;text-align:center;line-height:1.25;padding:4px 2px;font-size:10px;font-weight:700;font-family:inherit;color:var(--muted);background:transparent;border:1px solid transparent;border-radius:9px;cursor:pointer;white-space:normal;transition:all .18s;}
.b11-tab:hover{color:var(--text);background:rgba(255,255,255,.06);}
.b11-tab.active{color:#fff;background:linear-gradient(135deg,var(--accent),var(--accent-d));border-color:rgba(255,255,255,.16);box-shadow:0 4px 14px var(--glow);}

/* ───── المحتوى ───── */
#b11-body{flex:1;padding:12px;overflow-y:auto;overflow-x:hidden;scrollbar-width:thin;scrollbar-color:var(--border) transparent;}
#b11-body::-webkit-scrollbar{width:7px;}
#b11-body::-webkit-scrollbar-thumb{background:var(--border);border-radius:4px;}
#b11-body::-webkit-scrollbar-thumb:hover{background:var(--accent);}
.b11-pane{animation:b11-fade .25s ease;}
.b11-section{background:var(--card);border:1px solid var(--border);border-radius:13px;padding:10px 12px;margin:9px 0;backdrop-filter:blur(6px);box-shadow:0 6px 18px rgba(0,0,0,.25),inset 0 1px 0 rgba(255,255,255,.045);}
.b11-section-title{display:flex;align-items:center;font-weight:800;font-size:11.5px;margin-bottom:8px;color:var(--text);}
.b11-section-title::before{content:'';display:inline-block;width:6px;height:6px;border-radius:50%;background:currentColor;margin-inline-end:7px;box-shadow:0 0 9px currentColor;flex:0 0 auto;}

/* ───── النماذج ───── */
${P} label{display:flex;align-items:center;gap:9px;font-size:11.5px;margin:6px 0;cursor:pointer;color:var(--text);line-height:1.45;}
${P} input[type="checkbox"]{appearance:none;-webkit-appearance:none;flex:0 0 auto;width:34px;height:19px;margin:0;border-radius:999px;cursor:pointer;
 border:1px solid var(--border);background-color:var(--track);
 background-image:radial-gradient(circle at center,#e8eeff 0,#e8eeff 6.5px,transparent 7px);background-size:19px 19px;background-repeat:no-repeat;background-position:0 center;
 transition:background-position .22s cubic-bezier(.4,0,.2,1),background-color .2s,box-shadow .2s;}
${P} input[type="checkbox"]:checked{background-color:var(--accent);background-position:100% center;box-shadow:0 0 11px var(--glow);}
${P} input[type="checkbox"]:focus-visible{outline:none;box-shadow:0 0 0 3px var(--ring);}
${P} input[type="text"],${P} input[type="number"],${P} input[type="password"],${P} input[type="datetime-local"],${P} input[type="file"],${P} select,${P} .b11-textarea{
 width:100%;font-size:11.5px;font-family:inherit;padding:8px 10px;margin:4px 0;background:var(--inset);color:var(--text);border:1px solid var(--border);border-radius:10px;transition:border-color .15s,box-shadow .15s;}
${P} input[type="text"],${P} input[type="password"],${P} .b11-textarea{unicode-bidi:plaintext;text-align:start;}
${P} input[type="password"]{direction:ltr;}
${P} .b11-textarea{line-height:1.55;resize:vertical;min-height:38px;}
${P} input::placeholder,${P} textarea::placeholder{color:var(--muted);opacity:.65;}
${P} input:focus,${P} select:focus,${P} textarea:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px var(--ring);}
${P} select{cursor:pointer;appearance:none;-webkit-appearance:none;padding-left:30px;
 background-image:linear-gradient(45deg,transparent 50%,var(--muted) 50%),linear-gradient(135deg,var(--muted) 50%,transparent 50%);
 background-position:15px calc(50% + 1px),20px calc(50% + 1px);background-size:5px 5px,5px 5px;background-repeat:no-repeat;}
${P} select option{background:var(--bg1);color:var(--text);}
${P} input[type="file"]{padding:6px 8px;cursor:pointer;}
${P} input[type="file"]::file-selector-button{margin-inline-end:8px;padding:4px 10px;border:none;border-radius:7px;background:var(--gray1);color:var(--text);cursor:pointer;font-family:inherit;}

/* ───── الأزرار ───── */
.b11-btn{width:100%;padding:9px 10px;border:1px solid rgba(255,255,255,.09);border-radius:11px;font-weight:700;font-size:11.5px;cursor:pointer;margin:4px 0;color:#fff;font-family:inherit;
 box-shadow:0 4px 14px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.13);transition:transform .12s,filter .15s,box-shadow .15s;}
.b11-btn:hover{transform:translateY(-1px);filter:brightness(1.13);}
.b11-btn:active{transform:translateY(0) scale(.99);}
.b11-btn:disabled{opacity:.55;cursor:wait;transform:none;}
.b11-btn.green{background:linear-gradient(135deg,#10b981,#047857);}
.b11-btn.blue{background:linear-gradient(135deg,var(--accent),var(--accent-d));}
.b11-btn.gray{background:linear-gradient(135deg,var(--gray1),var(--gray2));}
.b11-btn.purple{background:linear-gradient(135deg,#8b5cf6,#6d28d9);}
.b11-btn.red{background:linear-gradient(135deg,#f43f5e,#be123c);}
#b11-toggle{padding:13px;font-size:14px;font-weight:900;border-radius:13px;margin:10px 0;letter-spacing:.4px;}
#b11-toggle.green{box-shadow:0 6px 22px rgba(16,185,129,.4),inset 0 1px 0 rgba(255,255,255,.18);}
#b11-toggle.red{box-shadow:0 6px 22px rgba(244,63,94,.4),inset 0 1px 0 rgba(255,255,255,.18);}
.b11-btn-row{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin:5px 0;}
.b11-btn-row > *{min-width:0;}
.b11-btn-row .b11-btn{margin:0;}

/* ───── الحالة والأرقام ───── */
.b11-status{display:flex;flex-wrap:wrap;gap:6px;padding:9px;background:var(--inset);border:1px solid var(--border);border-radius:12px;font-size:10.5px;margin-bottom:8px;justify-content:space-around;}
.b11-status span{padding:3px 9px;border-radius:999px;background:rgba(255,255,255,.05);border:1px solid var(--border);}
.b11-last{background:var(--card);padding:9px 11px;border-radius:11px;font-size:10.5px;margin-bottom:8px;border:1px solid var(--border);color:var(--muted);}
.b11-last b{color:var(--text);}
.b11-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-bottom:8px;}
.b11-stats div{background:var(--card);padding:10px 4px;border-radius:11px;text-align:center;font-size:11px;border:1px solid var(--border);font-weight:600;box-shadow:inset 0 1px 0 rgba(255,255,255,.04);}
.b11-stats b{display:block;font-size:15px;margin-top:2px;color:var(--accent2);text-shadow:0 0 12px var(--glow);}
#b11-log-box,.b11-list{background:var(--inset);padding:10px;border-radius:11px;font-size:10.5px;color:var(--text);max-height:380px;overflow-y:auto;font-family:'Cascadia Code',Consolas,'Segoe UI',monospace;line-height:1.7;border:1px solid var(--border);direction:ltr;text-align:left;unicode-bidi:plaintext;}
.b11-missing-media{cursor:help;color:#ef4444;font-weight:bold;}
.b11-new-profile-form{background:rgba(255,255,255,.03);border:1px dashed var(--accent);border-radius:11px;padding:9px;margin:7px 0;}
.b11-app-pass-hint{background:var(--ring);border-radius:9px;padding:7px 9px;font-size:9.5px;color:var(--text);margin:5px 0;line-height:1.5;}
.b11-app-pass-hint a{color:var(--accent2);text-decoration:underline;word-break:break-all;}
${P} a{color:var(--accent2);}

/* ───── تذييل ومقبض التحجيم ───── */
#b11-footer{padding:7px 12px;font-size:10px;color:var(--accent2);background:rgba(0,0,0,.25);border-top:1px solid var(--border);text-align:center;}
#b11-footer::before{content:'●';margin-inline-end:6px;font-size:8px;vertical-align:1px;}
#b11-resize{position:absolute;bottom:0;left:0;width:22px;height:22px;cursor:nwse-resize;background:linear-gradient(135deg,transparent 50%,var(--accent) 50%,var(--accent) 60%,transparent 60%,transparent 70%,var(--accent) 70%,var(--accent) 80%,transparent 80%);opacity:.55;border-bottom-left-radius:18px;}
#b11-resize:hover{opacity:1;}

/* ───── عناصر بألوان مضمّنة قديمة → تتبع الثيم ───── */
${P} [style*="#0a121e"],${P} [style*="#0f172a"]{background:var(--inset) !important;}
${P} [style*="#1e293b"]{border-color:var(--border) !important;}
${P} [style*="#1e3a5f"]{background:linear-gradient(135deg,var(--ring),transparent) !important;border-color:var(--accent) !important;}
${P} [style*="#94a3b8"]{color:var(--muted) !important;}
${P} canvas{border:1px solid var(--border);border-radius:11px;max-width:100%;}

/* ───── الزر العائم (الملغّر) ───── */
${M}{background:linear-gradient(135deg,var(--accent),var(--accent2)) !important;border-radius:16px !important;width:52px !important;height:52px !important;
 box-shadow:0 0 0 1px rgba(255,255,255,.14),0 8px 24px var(--glow) !important;animation:b11-pulse 3s ease-in-out infinite;transition:transform .15s;}
${M}:hover{transform:scale(1.08);}
`;
        document.head.appendChild(css);
    };

    // نقطة حالة التشغيل
    const origToggle = NS.updateToggleButton;
    NS.updateToggleButton = function () { origToggle(); NS.applyRunState(); };
    const origSafety = NS.renderSafety;
    NS.renderSafety = function () { if (origSafety) origSafety(); NS.applyRunState(); };

    // ربط زر الثيم (يتنقّل بين الأنماط الليلية الثلاثة)
    const origBind = NS.bindDashboardEvents;
    NS.bindDashboardEvents = function (panel, mini) {
        origBind(panel, mini);
        NS.applyTheme();
        NS.applyRunState();
        const tb = document.getElementById('b11-theme');
        if (tb) {
            tb.innerText = '🎨';
            tb.title = 'تبديل الثيم';
            tb.onclick = () => {
                const i = THEMES.findIndex(x => x[0] === NS.getTheme());
                const nx = THEMES[(i + 1) % THEMES.length];
                NS.state.theme = nx[0];
                NS.saveSettings();
                NS.applyTheme();
                NS.setFooter('🎨 الثيم: ' + nx[1]);
            };
        }
    };

    console.log('📦 theme محمّل - v' + NS.version);
})();


