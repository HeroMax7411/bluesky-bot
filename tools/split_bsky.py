#!/usr/bin/env python3
"""
تقسيم bsky-bot.user.js (النسخة الأصلية v1.0.25) إلى وحدات داخل src/ + إدخال وحدة النشر المتعدد.

الخطوات:
  1) انسخ ملفك الأصلي إلى جذر المشروع باسم bsky-bot.user.js (بجانب README.md)
  2) من جذر المشروع شغّل:   python tools/split_bsky.py
  3) النتيجة: bsky-bot.user.js الجديد في الجذر + src/01..10 (والأصلي محفوظ في tools/backup/)
"""
import re, sys, shutil, pathlib

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent
SRC = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'bsky-bot.user.js'
REPO = 'HeroMax7411/bluesky-bot'
OLD, NEW = '1.0.25', '1.0.26'
CHANGELOG = '   v1.0.26 — نشر متعدد (بلو سكاي + Telegram + Mastodon + Tumblr + Facebook) وتقسيم الملف إلى وحدات @require\n'

if not SRC.exists():
    sys.exit(f'❌ لم أجد {SRC} — انسخ ملفك الأصلي إلى جذر المشروع أولاً')
text = SRC.read_text(encoding='utf-8').replace('\r\n', '\n')
if '// @require' in text and '/src/01-core.js' in text:
    sys.exit('ℹ️ الملف مقسّم بالفعل — لا حاجة لتشغيل السكربت مرة أخرى')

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

cp = HERE / 'crosspost.js'
cp_body = cp.read_text(encoding='utf-8').replace('\r\n', '\n').strip('\n')
names = [n for n, _, _ in modules]
pos = names.index('theme') + 1 if 'theme' in names else len(modules)
modules.insert(pos, ('crosspost', '/* ═══════════════════ crosspost ═══════════════════ */', cp_body))

(ROOT / 'tools' / 'backup').mkdir(parents=True, exist_ok=True)
shutil.copy(SRC, ROOT / 'tools' / 'backup' / f'bsky-bot-{OLD}.user.js')

(ROOT / 'src').mkdir(exist_ok=True)
for old in (ROOT / 'src').glob('*.js'):
    old.unlink()
requires = []
for idx, (name, mk, body) in enumerate(modules, 1):
    if name == 'core':
        body = body.replace("'" + OLD + "'", "'" + NEW + "'")
    fname = f'{idx:02d}-{name}.js'
    (ROOT / 'src' / fname).write_text(f'// bsky-bot module: {name}\n{mk}\n{body}\n', encoding='utf-8')
    requires.append(f'// @require      https://raw.githubusercontent.com/{REPO}/main/src/{fname}?v={NEW}')

header = header.replace(OLD, NEW).rstrip('\n')
header_full = header + '\n// ==/UserScript==\n'
header = header + '\n' + '\n'.join(requires) + '\n// ==/UserScript==\n'
main = header + preamble + '\n/* ════════════════ بدء التشغيل ════════════════ */\n' + startup + '\n'
(ROOT / 'bsky-bot.user.js').write_text(main, encoding='utf-8')

# نسخة الملف الواحد: بدون @require وبدون أي اعتماد على GitHub (للتثبيت المباشر في Tampermonkey)
full = header_full + preamble
for idx, (name, mk, body) in enumerate(modules, 1):
    if name == 'core':
        body = body.replace("'" + OLD + "'", "'" + NEW + "'")
    full += '\n' + mk + '\n' + body + '\n'
full += '\n/* ════════════════ بدء التشغيل ════════════════ */\n' + startup + '\n'
(ROOT / 'bsky-bot.full.user.js').write_text(full, encoding='utf-8')

print('✅ تم التقسيم + إنشاء bsky-bot.full.user.js (ملف واحد كامل للتثبيت المباشر)')
for r in requires:
    print('  ', r.split('/')[-1])
print('الآن: git add . && git commit -m "v1.0.26" && git push')
