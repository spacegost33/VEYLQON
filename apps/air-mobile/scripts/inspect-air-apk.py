"""Validate standalone signed payload; actual Android behavior still requires device testing."""
import hashlib, os, pathlib, re, sys, zipfile
def service_blocks(tree, name):
    """Collect the service's own attributes from the signed aapt xmltree."""
    services=[]
    lines=tree.splitlines()
    for i,line in enumerate(lines):
        if not re.match(r'^\s*E: service(?:\s|$)', line):
            continue
        indent=len(line)-len(line.lstrip())
        own=[]
        for child in lines[i+1:]:
            if not child.strip():
                continue
            if len(child)-len(child.lstrip())<=indent or child.lstrip().startswith('E:'):
                break
            own.append(child)
        block='\n'.join(own)
        if re.search(r'android:name(?:\([^)]*\))?="(?:com\.veylqon\.air)?\.'+re.escape(name)+r'"',block):
            services.append(block)
    return services
def private_service(block):
    return re.search(r'android:exported(?:\([^)]*\))?=(?:\(type 0x12\)0x0+(?:\s|$)|false(?:\s|$))',block)
def require_retained_wake_manifest(tree):
    """Validate the actual signed service attributes, not source config."""
    services=service_blocks(tree,'AirWakeService')
    if len(services)!=1:
        raise SystemExit('Expected exactly one AIR wake microphone service in signed manifest')
    if not re.search(r'android:stopWithTask(?:\([^)]*\))?=(?:\(type 0x12\)0x0+(?:\s|$)|false(?:\s|$))',services[0]):
        raise SystemExit('AIR wake signed manifest must explicitly retain the opted-in service on Recents removal')
    if not private_service(services[0]):
        raise SystemExit('AIR wake signed manifest must remain non-exported')
    voices=service_blocks(tree,'AirNeuralVoiceService')
    if os.environ.get('AIR_NEURAL_VOICE')=='1':
        if len(voices)!=1 or not private_service(voices[0]) or not re.search(r'android:process(?:\([^)]*\))?=":airvoice"',voices[0]):
            raise SystemExit('AIR neural voice must be non-exported in the separate :airvoice process')
        if re.search(r'android:foregroundServiceType',voices[0]):
            raise SystemExit('AIR neural voice process must not declare a foreground/microphone service')
    elif voices:
        raise SystemExit('Unexpected separate voice service in lightweight AIR APK')

p=pathlib.Path(sys.argv[1])
if len(sys.argv)>2:
    require_retained_wake_manifest(pathlib.Path(sys.argv[2]).read_text(encoding='utf-8'))
with zipfile.ZipFile(p) as apk:
    names=set(apk.namelist())
    required=['lib/arm64-v8a/libonnxruntime.so','lib/arm64-v8a/libsherpa-onnx-jni.so','lib/arm64-v8a/librnllama.so','lib/arm64-v8a/librnllama_v8.so','lib/arm64-v8a/librnllama_jni_v8.so']
    required+=['assets/air-kws/'+n for n in ['encoder.onnx','decoder.onnx','joiner.onnx','tokens.txt','keywords.txt','keywords-bare.txt']]
    required+=[f'assets/air-halo/halo_{i:02}.png' for i in range(9)]
    neural=os.environ.get('AIR_NEURAL_VOICE')=='1'
    if neural:
        required += ['assets/air-voice/'+n for n in ['voice.onnx','tokens.txt','MODEL_CARD','ATTRIBUTION.txt','espeak-ng-data/phontab','espeak-ng-data/en_dict']]
    elif any(n.startswith('assets/air-voice/') for n in names):
        raise SystemExit('Unexpected neural voice pack in standard AIR APK')
    missing=[n for n in required if n not in names or apk.getinfo(n).file_size==0]
    for keyword_file,expected in (('keywords.txt',{'HEY_AIR','HELLO_AIR','HI_AIR','WAKE_UP_AIR','AIR_WAKE_UP'}),('keywords-bare.txt',{'HEY_AIR','HELLO_AIR','HI_AIR','WAKE_UP_AIR','AIR_WAKE_UP','AIR','WAKE_UP'})):
        path='assets/air-kws/'+keyword_file
        if path in names:
            labels=[line.rsplit('@',1)[-1] for line in apk.read(path).decode('utf-8').splitlines() if line.strip()]
            if len(labels)!=len(expected) or set(labels)!=expected:
                raise SystemExit('Unexpected AIR wake aliases in '+keyword_file)
    unexpected=[n for n in names if (n.startswith('lib/') and not n.startswith('lib/arm64-v8a/')) or '.gguf' in n.lower() or 'libmaplibre' in n.lower() or 'ggml-hexagon/' in n or any(v in n for v in ('librnllama_v8_2','librnllama_v8_7','librnllama_jni_v8_2','librnllama_jni_v8_7'))]
    if missing or unexpected or p.stat().st_size>(150_000_000 if neural else 80_000_000):
        raise SystemExit(f'Invalid AIR APK: missing {missing}; unexpected {unexpected}; size {p.stat().st_size}')
print(f'VEYLQON AIR standalone signed payload: {p.stat().st_size:,} bytes; SHA256 {hashlib.sha256(p.read_bytes()).hexdigest()}; local wake, optional-download model runtime and nine Halo assets present')
