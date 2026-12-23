"""Check the signed file itself, including the signing block and ZIP overhead."""
import os, sys, zipfile, pathlib, hashlib
path=pathlib.Path(sys.argv[1])
with zipfile.ZipFile(path) as apk:
    entries=apk.infolist()
    names={e.filename for e in entries}
    prefix='lib/arm64-v8a/'
    errors=[]
    for n in ['librnllama.so','librnllama_v8.so','librnllama_jni_v8.so']:
        if prefix+n not in names: errors.append('Missing '+n)
    for n in names:
        if (n.startswith('lib/') and not n.startswith(prefix)) or n.lower().endswith('.gguf') or 'ggml-hexagon/' in n or 'librnllama_v8_2' in n:
            errors.append('Unexpected payload '+n)
    if os.getenv('AIR_WAKE_REQUIRED')=='1':
        for n in ['libonnxruntime.so','libsherpa-onnx-jni.so']:
            if prefix+n not in names: errors.append('Missing AIR wake runtime '+n)
        for n in ['encoder.onnx','decoder.onnx','joiner.onnx','tokens.txt','keywords.txt','keywords-bare.txt']:
            name='assets/air-kws/'+n
            if name not in names or apk.getinfo(name).file_size==0: errors.append('Missing AIR wake asset '+n)
        for keyword_file,expected in (('keywords.txt',{'HEY_AIR','HELLO_AIR','HI_AIR','WAKE_UP_AIR','AIR_WAKE_UP'}),('keywords-bare.txt',{'HEY_AIR','HELLO_AIR','HI_AIR','WAKE_UP_AIR','AIR_WAKE_UP','AIR','WAKE_UP'})):
            keyword_path='assets/air-kws/'+keyword_file
            if keyword_path in names:
                labels=[line.rsplit('@',1)[-1] for line in apk.read(keyword_path).decode('utf-8').splitlines() if line.strip()]
                if len(labels)!=len(expected) or set(labels)!=expected:
                    errors.append('Unexpected AIR wake aliases in '+keyword_file)
        for i in range(9):
            name=f'assets/air-lumen/lumen_{i:02}.png'
            if name not in names or apk.getinfo(name).file_size==0: errors.append('Missing Lumen animation frame '+name)
    size=path.stat().st_size
    if size>80000000: errors.append('Above the 80 MB download budget')
    report=['## VEYLQON Health signed APK',f'{size/1e6:.3f} MB ({size:,} bytes)', 'SHA256 '+hashlib.sha256(path.read_bytes()).hexdigest(),'','Largest entries by compressed size','']
    report.extend(f'- {e.compress_size/1e6:.3f} MB — {e.filename}' for e in sorted(entries,key=lambda x:-x.compress_size)[:25])
    report.extend(errors or ['Size and packaging checks passed'])
    print('\n'.join(report))
    if os.getenv('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'],'a') as stream: print('\n'.join(report),file=stream)
    sys.exit(bool(errors))
