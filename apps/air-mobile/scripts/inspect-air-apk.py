"""Validate standalone signed payload; actual Android behavior still requires device testing."""
import hashlib, pathlib, sys, zipfile
p=pathlib.Path(sys.argv[1])
with zipfile.ZipFile(p) as apk:
    names=set(apk.namelist())
    required=['lib/arm64-v8a/libonnxruntime.so','lib/arm64-v8a/libsherpa-onnx-jni.so']
    required+=['assets/air-kws/'+n for n in ['encoder.onnx','decoder.onnx','joiner.onnx','tokens.txt','keywords.txt','keywords-bare.txt']]
    required+=[f'assets/air-lumen/lumen_{i:02}.png' for i in range(9)]
    missing=[n for n in required if n not in names or apk.getinfo(n).file_size==0]
    for keyword_file,expected in (('keywords.txt',{'HEY_AIR','HELLO_AIR','HI_AIR','WAKE_UP_AIR','AIR_WAKE_UP'}),('keywords-bare.txt',{'HEY_AIR','HELLO_AIR','HI_AIR','WAKE_UP_AIR','AIR_WAKE_UP','AIR','WAKE_UP'})):
        path='assets/air-kws/'+keyword_file
        if path in names:
            labels=[line.rsplit('@',1)[-1] for line in apk.read(path).decode('utf-8').splitlines() if line.strip()]
            if len(labels)!=len(expected) or set(labels)!=expected:
                raise SystemExit('Unexpected AIR wake aliases in '+keyword_file)
    unexpected=[n for n in names if 'librnllama' in n or '.gguf' in n.lower() or 'libmaplibre' in n.lower()]
    if missing or unexpected or p.stat().st_size>80_000_000:
        raise SystemExit(f'Invalid AIR APK: missing {missing}; unexpected {unexpected}; size {p.stat().st_size}')
print(f'VEYLQON AIR standalone signed payload: {p.stat().st_size:,} bytes; SHA256 {hashlib.sha256(p.read_bytes()).hexdigest()}; local wake and nine Silk assets present')
