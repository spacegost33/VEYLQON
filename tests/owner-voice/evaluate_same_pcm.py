"""Only upstream demo audio; real speaker + ASR models consuming identical float PCM."""
import pathlib, wave, time, argparse
import numpy as np
import sherpa_onnx
parser=argparse.ArgumentParser(description="Evaluate only upstream demo audio, not a security calibration.")
parser.add_argument("--models",required=True,type=pathlib.Path,help="Directory containing campplus.onnx and extracted sherpa-onnx-whisper-tiny")
parser.add_argument("--demo",required=True,type=pathlib.Path,help="Extracted upstream sr-data-1.0.0 directory")
args=parser.parse_args();root=args.models
models=root/'sherpa-onnx-whisper-tiny'
start=time.monotonic()
extractor=sherpa_onnx.SpeakerEmbeddingExtractor(sherpa_onnx.SpeakerEmbeddingExtractorConfig(
    model=str(root/'campplus.onnx'),num_threads=1,debug=False))
recognizer=sherpa_onnx.OfflineRecognizer.from_whisper(
    encoder=str(models/'tiny-encoder.int8.onnx'),decoder=str(models/'tiny-decoder.int8.onnx'),
    tokens=str(models/'tiny-tokens.txt'),language='',num_threads=1)
print("Cold init both models sec", round(time.monotonic()-start,2),flush=True)
for path in [args.demo/'test'/'3d-speaker'/'speaker1_b_en_16k.wav',models/'test_wavs'/'0.wav']:
    with wave.open(str(path),'rb') as wav:
        assert wav.getnchannels()==1 and wav.getsampwidth()==2 and wav.getframerate()==16000
        pcm=np.frombuffer(wav.readframes(wav.getnframes()),dtype='<i2').astype(np.float32)/32768
    t=time.monotonic()
    speaker=extractor.create_stream(); speaker.accept_waveform(16000,pcm);speaker.input_finished()
    assert extractor.is_ready(speaker); embed=extractor.compute(speaker)
    mid=time.monotonic()
    stream=recognizer.create_stream(); stream.accept_waveform(16000,pcm);recognizer.decode_stream(stream)
    text=stream.result.text.strip()
    assert len(embed)==512 and text
    print("same PCM speaker + ASR OK",len(pcm)/16000,"s,",round(mid-t,2),"speaker sec,",round(time.monotonic()-mid,2),"ASR sec,",len(text),"transcript chars",flush=True)
    pcm.fill(0)
