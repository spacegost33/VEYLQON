"""Optional local build-only model installation. Requires Python sentencepiece."""
import argparse,hashlib,os,pathlib,shutil,tarfile,tempfile,urllib.request
import sentencepiece as spm
p=argparse.ArgumentParser()
p.add_argument('--aar-sha256',default='9042637b206ef2dd98ea3a2fe28ffaa7e8767557848d94b5e25c268db188535b',help='SHA-256 pinned from official Sherpa v1.12.34 HTTPS release download')
p.add_argument('--archive-sha256',default='f170013b4716e41b62b9bfd809687c207cef798ef9bc6534d524e17af9b6561a')
p.add_argument('--aar',type=pathlib.Path,help='Locally downloaded official AAR')
p.add_argument('--archive',type=pathlib.Path,help='Locally downloaded official model archive')
p.add_argument('--out',type=pathlib.Path,help='Write verified assets to specified app directory')
a=p.parse_args()
pdir=pathlib.Path(__file__).resolve().parent.parent
out=a.out.resolve() if a.out else pdir/'air-wake-assets'
base='https://github.com/k2-fsa/sherpa-onnx/releases/download/'
model='sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01'
def verify(src,digest):
    h=hashlib.sha256()
    with src.open('rb') as f:
        for b in iter(lambda:f.read(1024*1024),b''):h.update(b)
    if h.hexdigest()!=digest.lower():raise SystemExit('SHA-256 verification failed: '+src.name)
def get(local,url,dst,digest):
    if local:shutil.copyfile(local,dst)
    else:
        with urllib.request.urlopen(url,timeout=60) as response,dst.open('wb') as f:shutil.copyfileobj(response,f)
    verify(dst,digest)
with tempfile.TemporaryDirectory() as tmp:
    t=pathlib.Path(tmp)
    get(a.aar,base+'v1.12.34/sherpa-onnx-1.12.34.aar',t/'sherpa-onnx.aar',a.aar_sha256)
    get(a.archive,base+'kws-models/'+model+'.tar.bz2',t/'model.tgz',a.archive_sha256)
    # ONNX Runtime 1.23.2 was identified in the official pinned ARM64 library.
    # Ship upstream redistribution notices inside the optional APK's assets.
    raw='https://raw.githubusercontent.com/'
    notices=[
        ('sherpa-license.txt',raw+'k2-fsa/sherpa-onnx/v1.12.34/LICENSE','cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30'),
        ('onnx-license.txt',raw+'microsoft/onnxruntime/v1.23.2/LICENSE','2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c'),
        ('onnx-notices.txt',raw+'microsoft/onnxruntime/v1.23.2/ThirdPartyNotices.txt','e9e90971a8e75a9a8ac0c6412e29c1202d079998389915aa485f46c816c3b4cc')
    ]
    for name,url,digest in notices:get(None,url,t/name,digest)
    files={
        'encoder.onnx':['encoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx'],
        'decoder.onnx':['decoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx','decoder-epoch-12-avg-2-chunk-16-left-64.onnx'],
        'joiner.onnx':['joiner-epoch-12-avg-2-chunk-16-left-64.int8.onnx'],
        'tokens.txt':['tokens.txt'], 'bpe.model':['bpe.model'],'model-readme.txt':['README.md']
    }
    with tarfile.open(t/'model.tgz') as tar:
        members={pathlib.PurePosixPath(m.name).name:m for m in tar.getmembers() if m.isfile()}
        for dest,opts in files.items():
            found=next((members[o] for o in opts if o in members),None)
            if not found:raise SystemExit('Missing model asset '+dest)
            with tar.extractfile(found) as src,(t/dest).open('wb') as f:shutil.copyfileobj(src,f)
    processor=spm.SentencePieceProcessor(model_file=str(t/'bpe.model'))
    tokens={line.rsplit(maxsplit=1)[0] for line in (t/'tokens.txt').read_text().splitlines() if line.strip()}
    phrases=[]
    named=['HEY AIR','HELLO AIR','HI AIR','WAKE UP AIR','AIR WAKE UP']
    short=['AIR','WAKE UP']
    for keyword in named+short:
        pieces=processor.encode(keyword,out_type=str)
        if not pieces or any(piece not in tokens or piece=='<unk>' for piece in pieces):raise SystemExit('Could not tokenize '+keyword)
        phrases.append(' '.join(pieces)+' @'+keyword.replace(' ','_'))
    if phrases[:2]!=['▁HE Y ▁A IR @HEY_AIR','▁HE LL O ▁A IR @HELLO_AIR']:raise SystemExit('Unexpected model tokenization; refusing to build')
    # A short alias can win before a longer phrase has finished. The default
    # spotter excludes both short aliases; the opt-in spotter treats every
    # match as a wake-only event, never as an action or captured command.
    (t/'keywords.txt').write_text('\n'.join(phrases[:len(named)])+'\n')
    (t/'keywords-bare.txt').write_text('\n'.join(phrases)+'\n')
    out.mkdir(parents=True,exist_ok=True)
    for f in ['sherpa-onnx.aar','encoder.onnx','decoder.onnx','joiner.onnx','tokens.txt','keywords.txt','keywords-bare.txt','sherpa-license.txt','onnx-license.txt','onnx-notices.txt','model-readme.txt']:shutil.copyfile(t/f,out/f)
    print('Verified asset pack created. Review keyword tokens:',phrases)
