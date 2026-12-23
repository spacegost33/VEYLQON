"""Validate standalone signed payload; actual Android behavior still requires device testing."""
import hashlib, pathlib, sys, zipfile
p=pathlib.Path(sys.argv[1])
with zipfile.ZipFile(p) as apk:
    names=set(apk.namelist())
    required=['lib/arm64-v8a/libonnxruntime.so','lib/arm64-v8a/libsherpa-onnx-jni.so']
    required+=['assets/air-kws/'+n for n in ['encoder.onnx','decoder.onnx','joiner.onnx','tokens.txt','keywords.txt','keywords-bare.txt']]
    required+=[f'assets/air-lumen/lumen_{i:02}.png' for i in range(9)]
    missing=[n for n in required if n not in names or apk.getinfo(n).file_size==0]
    unexpected=[n for n in names if 'librnllama' in n or '.gguf' in n.lower() or 'libmaplibre' in n.lower()]
    if missing or unexpected or p.stat().st_size>80_000_000:
        raise SystemExit(f'Invalid AIR APK: missing {missing}; unexpected {unexpected}; size {p.stat().st_size}')
print(f'VEYLQON AIR standalone signed payload: {p.stat().st_size:,} bytes; SHA256 {hashlib.sha256(p.read_bytes()).hexdigest()}; local wake and nine Silk assets present')
