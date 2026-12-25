"""Prepare the pinned, independently trained British model for private voice audition."""
import argparse
import hashlib
import pathlib
import shutil
import tarfile
import tempfile
import urllib.request

MODEL = 'vits-piper-en_GB-northern_english_male-medium'
URL = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/' + MODEL + '.tar.bz2'
SHA256 = '2bb2c1e709f58c11f17c693b3b38f500e110e7f54f2651774ec48b8d41f12c55'
MAX_BYTES = 100_000_000
ATTRIBUTION = """AIR independent English voice audition
Source: https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models
Model: https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_GB/northern_english_male/medium
Dataset: Northern English Male, OpenSLR 83 (https://www.openslr.org/83/)
Dataset license: CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/)
Model and phoneme data are supplied unmodified by the Sherpa ONNX distribution.
See archived MODEL_CARD, source and upstream license notices.
eSpeak NG phoneme data: https://github.com/espeak-ng/espeak-ng (GPL-3.0-or-later).
For private audition only; verify full redistribution requirements before public distribution.
No game dialogue or actor recordings are included. Not a replica of any character.
"""

def prepare(archive, out):
    digest = hashlib.sha256()
    with archive.open('rb') as f:
        for chunk in iter(lambda: f.read(1024*1024), b''):
            digest.update(chunk)
    if digest.hexdigest() != SHA256:
        raise ValueError('AIR voice archive checksum mismatch')
    if out.exists():
        raise ValueError('AIR voice output already exists; choose a new directory')
    with tempfile.TemporaryDirectory(dir=out.parent) as temp:
        stage = pathlib.Path(temp)/'voice'
        stage.mkdir()
        total = 0
        names = set()
        with tarfile.open(archive, 'r:bz2') as tar:
            for entry in tar:
                path = pathlib.PurePosixPath(entry.name)
                if path.is_absolute() or '..' in path.parts or not path.parts or path.parts[0] != MODEL:
                    raise ValueError('Unexpected model archive path')
                if entry.isdir():
                    continue
                if not entry.isfile() or len(path.parts)<2:
                    raise ValueError('Unexpected model member')
                rel = pathlib.PurePosixPath(*path.parts[1:])
                name = str(rel)
                if name in names:
                    raise ValueError('Duplicate model member')
                names.add(name)
                if name == 'en_GB-northern_english_male-medium.onnx':
                    dest = stage/'voice.onnx'
                elif name in ('tokens.txt','MODEL_CARD','en_GB-northern_english_male-medium.onnx.json'):
                    dest = stage/name
                elif rel.parts[0] == 'espeak-ng-data':
                    dest = stage.joinpath(*rel.parts)
                else:
                    raise ValueError('Unexpected model content: '+name)
                total += entry.size
                if total > MAX_BYTES:
                    raise ValueError('Model extraction exceeds limit')
                dest.parent.mkdir(parents=True, exist_ok=True)
                with tar.extractfile(entry) as src, dest.open('wb') as dst:
                    shutil.copyfileobj(src, dst)
        for path in (stage/'voice.onnx',stage/'tokens.txt',stage/'MODEL_CARD',stage/'espeak-ng-data'/'phontab',stage/'espeak-ng-data'/'en_dict'):
            if not path.is_file() or path.stat().st_size==0:
                raise ValueError('Missing voice asset: '+str(path))
        (stage/'ATTRIBUTION.txt').write_text(ATTRIBUTION,encoding='utf-8')
        stage.rename(out)
    print('Verified AIR British male neural voice pack:',total,'bytes')

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--archive',type=pathlib.Path)
    p.add_argument('--out',type=pathlib.Path,required=True)
    a=p.parse_args()
    out=a.out.resolve()
    out.parent.mkdir(parents=True,exist_ok=True)
    if a.archive:
        prepare(a.archive,out)
    else:
        with tempfile.TemporaryDirectory() as tmp:
            archive=pathlib.Path(tmp)/'voice.tar.bz2'
            with urllib.request.urlopen(URL,timeout=90) as response, archive.open('wb') as f:
                size=0
                while chunk:=response.read(1024*1024):
                    size+=len(chunk)
                    if size>MAX_BYTES:raise ValueError('Voice archive exceeds limit')
                    f.write(chunk)
            prepare(archive,out)
