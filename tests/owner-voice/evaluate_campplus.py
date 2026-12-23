"""Local speaker embedding evaluation using upstream demonstration audio only.
A sample benchmark, not a calibrated liveness/security system.
No voiceprints or audio sent off-device or included in reports.
"""
import pathlib, wave, time, argparse
import numpy as np
import sherpa_onnx
parser=argparse.ArgumentParser(description="Evaluate only upstream demo audio, not a security calibration.")
parser.add_argument("--models",required=True,type=pathlib.Path,help="Directory containing campplus.onnx and extracted sherpa-onnx-whisper-tiny")
parser.add_argument("--demo",required=True,type=pathlib.Path,help="Extracted upstream sr-data-1.0.0 directory")
args=parser.parse_args();root=args.models
config=sherpa_onnx.SpeakerEmbeddingExtractorConfig(model=str(root/'campplus.onnx'),num_threads=1,debug=False)
extractor=sherpa_onnx.SpeakerEmbeddingExtractor(config)
data=args.demo/'test'/'3d-speaker'
def load(path):
    with wave.open(str(path),'rb') as f:
        assert f.getnchannels()==1 and f.getsampwidth()==2 and f.getframerate()==16000
        a=np.frombuffer(f.readframes(f.getnframes()),dtype='<i2').astype(np.float32)/32768
        return a
def embedding(a):
    stream=extractor.create_stream()
    stream.accept_waveform(16000,a.tolist()); stream.input_finished()
    if not extractor.is_ready(stream): return None
    e=np.array(extractor.compute(stream),dtype=np.float32)
    if not np.isfinite(e).all() or np.linalg.norm(e)<1e-8: return None
    return e/np.linalg.norm(e)
def mean_template(arr):
    value=np.mean(arr,axis=0);return value/np.linalg.norm(value)
start=time.monotonic()
samples={p.stem: load(p) for p in sorted(data.glob('*.wav'))}
enroll=[embedding(samples['speaker1_a_en_16k']),embedding(samples['speaker1_a_cn_16k'])]
owner=mean_template(enroll)
for name, a in samples.items():
    if name.startswith('speaker1_a'):continue
    is_same=name.startswith('speaker1_')
    result=[]
    for seconds in (0.8,1.5,3.0,None):
        v=a[:int(seconds*16000)] if seconds else a
        t=time.monotonic();e=embedding(v);ms=round((time.monotonic()-t)*1000)
        result.append(f"{seconds or 'full'}s={float(owner@e):.3f} ({ms}ms)" if e is not None else f"{seconds or 'full'}s=insufficient")
    print(('same-demo-speaker' if is_same else 'different-demo-speaker'),name.split('_')[-2],f"{len(a)/16000:.2f}s",' | '.join(result))
replay=embedding(samples['speaker1_a_en_16k'])
print('Replay of enrollment utterance similarity:',round(float(owner@replay),3),'-- no liveness detection; must not be treated as authentication.')
print('Embedding dimensions:',extractor.dim,'elapsed seconds:',round(time.monotonic()-start,2))
