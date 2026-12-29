#!/usr/bin/env python3
"""Read original Stitch exports, losslessly optimize PNGs for Android offline bundle."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import base64, re, io, hashlib, json, sys
from PIL import Image
src=Path(sys.argv[1]).resolve()
out=Path(sys.argv[2]).resolve();out.mkdir(parents=True,exist_ok=True)
def optimize(data):
    try:
        im=Image.open(io.BytesIO(data)).convert('RGBA')
        b=io.BytesIO();im.save(b,format='WEBP',lossless=True,quality=85,method=4,exact=True)
        raw=b.getvalue()
        if len(raw)>=len(data):return 'png',data
        result=Image.open(io.BytesIO(raw)).convert('RGBA')
        if result.size!=im.size or result.tobytes()!=im.tobytes():return 'png',data
        return 'webp',raw
    except Exception:return 'png',data
def do_one(path):
    doc=path.read_text();original_hash=hashlib.sha256(path.read_bytes()).hexdigest()
    def inline(m):
        raw=base64.b64decode(m.group(1));kind,bytes_=optimize(raw)
        return 'data:image/'+kind+';base64,'+base64.b64encode(bytes_).decode()
    doc=re.sub(r'data:image/png;base64,([A-Za-z0-9+/=]+)',inline,doc)
    def relative(m):
        rel=m.group(1);p=(path.parent/rel).resolve()
        if path.parent not in p.parents or not p.is_file():raise ValueError('Invalid or missing image '+rel)
        kind,data=optimize(p.read_bytes())
        return 'data:image/'+kind+';base64,'+base64.b64encode(data).decode()
    doc=re.sub(r'(?<=["\'])(images/[^"\']+\.png)(?=["\'])',relative,doc)
    # All assets remain inline; source screenshot files are kept outside the release.
    dest=out/path.parent.name;dest.mkdir(exist_ok=True);(dest/'code.html').write_text(doc)
    return {'folder':path.parent.name,'sha256_original':original_hash,'original_bytes':path.stat().st_size,'optimized_bytes':(dest/'code.html').stat().st_size}
with ThreadPoolExecutor(max_workers=3) as executor:
    result=list(executor.map(do_one,sorted(src.glob('*/code.html'))))
assert len(result)==136
(out/'source-manifest.json').write_text(json.dumps(result,indent=2))
print('screens',len(result),'optimized',sum(e['optimized_bytes'] for e in result))
