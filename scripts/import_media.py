"""Import the generated art, theme and narration into apps/genesis-web/public.

Usage: python3 -I scripts/import_media.py <folder with the downloaded files>
Images become WebP at a web size; narration WAVs become small mono MP3s (needs ffmpeg).
"""
import pathlib
import subprocess
import sys

from PIL import Image

src = pathlib.Path(sys.argv[1])
root = pathlib.Path(__file__).resolve().parent.parent / 'apps' / 'genesis-web' / 'public'
art = root / 'art'
vo = root / 'audio' / 'vo'
art.mkdir(parents=True, exist_ok=True)
vo.mkdir(parents=True, exist_ok=True)

# The two-planet "second genesis" art belongs to the last chapter (7); the alien shoreline
# loading screen doubles as the deep-time chapter (6) card.
RENAME = {'chapter-6': ['chapter-7'], 'loading-4': ['loading-4', 'chapter-6']}

for f in sorted(src.glob('*.png')):
  for stem in RENAME.get(f.stem, [f.stem]):
    width = 640 if stem.startswith('theory-') else 1600
    im = Image.open(f).convert('RGB')
    if im.width > width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    out = art / (stem + '.webp')
    im.save(out, 'WEBP', quality=80, method=6)
    print(out.relative_to(root), out.stat().st_size // 1024, 'KB')

def ff(args):
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *args], check=True)

for f in sorted(src.glob('vo-*.wav')):
    out = vo / (f.stem[3:] + '.mp3')
    ff(['-i', str(f), '-ac', '1', '-b:a', '64k', str(out)])
    print(out.relative_to(root), out.stat().st_size // 1024, 'KB')

theme = src / 'theme.mp3'
if theme.exists():
    out = root / 'audio' / 'theme.mp3'
    ff(['-i', str(theme), '-b:a', '128k', str(out)])
    print(out.relative_to(root), out.stat().st_size // 1024, 'KB')
