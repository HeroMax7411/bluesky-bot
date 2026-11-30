#!/usr/bin/env python3
"""
تقسيم bsky-bot.user.js إلى وحدات جاهزة للرفع على GitHub + إدخال وحدة النشر المتعدد.

الاستخدام (ضع الملفات الثلاثة في نفس المجلد):
    bsky-bot.user.js   ← ملفك الحالي (v1.0.25)
    crosspost.js
    split_bsky.py
ثم:
    python split_bsky.py
الناتج في مجلد out/ :
    out/bsky-bot.user.js      ← الملف الرئيسي (الهيدر + @require + بدء التشغيل)
    out/src/01-core.js ... 10-navigator.js
ارفع محتويات out/ كما هي إلى جذر المستودع.
"""
import re, sys, pathlib

HERE = pathlib.Path(__file__).resolve().parent
SRC = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / 'bsky-bot.user.js'
REPO = 'HeroMax7411/bluesky-bot'
OLD, NEW = '1.0.25', '1.0.26'
CHANGELOG = '   v1.0.26 — نشر متعدد (بلو سكاي + Telegram + Mastodon + Tumblr + Facebook) وتقسيم الملف إلى وحدات @require\n'

text = SRC.read_text(encoding='utf-8').replace('\r\n', '\n')

m = re.search(r'// ==/UserScript==\n', text)
if not m:
    sys.exit('❌ لم أجد نهاية هيدر اليوزر سكربت')
header, rest = text[:m.start()], text[m.end():]

marker = re.compile(r'^/\* ═{5,} (.+?) ═{5,} \*/$', re.M)
ms = list(marker.finditer(rest))
if len(ms) < 8:
    sys.exit(f'❌ وجدت {len(ms)} وحدات فقط — هل الملف هو v1.0.25 الأصلي؟')

preamble = rest[:ms[0].start()]
preamble = preamble.replace('   v' + OLD + ' —', CHANGELOG + '   v' + OLD + ' —', 1)

modules, startup = [], None
for i, mm in enumerate(ms):
    end = ms[i + 1].start() if i + 1 < len(ms) else len(rest)
    body = rest[mm.end():end].strip('\n')
    name = mm.group(1).split()[0]
    if not name.isascii():
        startup = body
    else:
        modules.append((name, mm.group(0), body))
if startup is None:
    sys.exit('❌ لم أجد وحدة بدء التشغيل')

# وحدة النشر المتعدد بعد الثيم
cp = HERE / 'crosspost.js'
if not cp.exists():
    sys.exit('❌ ضع crosspost.js بجانب هذا السكربت')
cp_body = cp.read_text(encoding='utf-8').replace('\r\n', '\n').strip('\n')
names = [n for n, _, _ in modules]
pos = names.index('theme') + 1 if 'theme' in names else len(modules)
modules.insert(pos, ('crosspost', '/* ═══════════════════ crosspost ═══════════════════ */', cp_body))

out = HERE / 'out'
(out / 'src').mkdir(parents=True, exist_ok=True)
requires = []
for idx, (name, mk, body) in enumerate(modules, 1):
    if name == 'core':
        body = body.replace("'" + OLD + "'", "'" + NEW + "'")
    fname = f'{idx:02d}-{name}.js'
    (out / 'src' / fname).write_text(f'// bsky-bot module: {name}\n{mk}\n{body}\n', encoding='utf-8')
    requires.append(f'// @require      https://raw.githubusercontent.com/{REPO}/main/src/{fname}?v={NEW}')

header = header.replace(OLD, NEW).rstrip('\n') + '\n' + '\n'.join(requires) + '\n// ==/UserScript==\n'
main = header + preamble + '\n/* ════════════════ بدء التشغيل ════════════════ */\n' + startup + '\n'
(out / 'bsky-bot.user.js').write_text(main, encoding='utf-8')

print('✅ تم. الملفات في:', out)
for r in requires:
    print('  ', r.split('/')[-1])
