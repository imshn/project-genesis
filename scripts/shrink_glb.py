"""Re-encode a GLB's textures as smaller JPEGs (core glTF), keeping geometry untouched."""
import io, json, struct, sys
from PIL import Image

src, dst, size = sys.argv[1], sys.argv[2], int(sys.argv[3])
b = open(src, 'rb').read()
jl = struct.unpack('<I', b[12:16])[0]
j = json.loads(b[20:20 + jl])
binstart = 20 + jl + 8
blob = b[binstart:binstart + j['buffers'][0]['byteLength']]
img_views = {im['bufferView']: k for k, im in enumerate(j.get('images', []))}
out = bytearray()
views = []
for i, v in enumerate(j['bufferViews']):
    data = blob[v.get('byteOffset', 0): v.get('byteOffset', 0) + v['byteLength']]
    if i in img_views:
        im = Image.open(io.BytesIO(data)).convert('RGB')
        im.thumbnail((size, size), Image.LANCZOS)
        buf = io.BytesIO(); im.save(buf, 'JPEG', quality=88, optimize=True); data = buf.getvalue()
        j['images'][img_views[i]]['mimeType'] = 'image/jpeg'
    while len(out) % 4: out.append(0)
    nv = {k: val for k, val in v.items() if k != 'byteOffset'}
    nv['byteOffset'] = len(out); nv['byteLength'] = len(data)
    out += data; views.append(nv)
while len(out) % 4: out.append(0)
j['bufferViews'] = views
j['buffers'] = [{'byteLength': len(out)}]
js = json.dumps(j, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
total = 12 + 8 + len(js) + 8 + len(out)
with open(dst, 'wb') as f:
    f.write(struct.pack('<III', 0x46546C67, 2, total))
    f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
    f.write(struct.pack('<II', len(out), 0x004E4942)); f.write(out)
print(dst, total)
