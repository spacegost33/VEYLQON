"""Only uploads dist-web to the staging branch created by infra/staging.yml."""
import io, json, os, pathlib, re, subprocess, sys, time, urllib.request, zipfile
if len(sys.argv)!=2 or not re.fullmatch(r'nova-stage[-A-Za-z0-9]*',sys.argv[1]):
    sys.exit('Supply a nova-stage stack name')
root=pathlib.Path(__file__).resolve().parents[1]
subprocess.run(['npm','run','web:stage'],cwd=root,check=True)
out=root/'dist-web'
stream=io.BytesIO()
with zipfile.ZipFile(stream,'w',zipfile.ZIP_DEFLATED) as archive:
    for f in out.rglob('*'):
        if f.is_file():archive.write(f,f.relative_to(out))
print('Prepared',stream.tell(),'bytes')
if os.getenv('NOVA_APPROVE_STAGE_UPLOAD')!='yes':
    sys.exit('Dry run only. Set NOVA_APPROVE_STAGE_UPLOAD=yes to publish staging.')
def aws(*args):
    return json.loads(subprocess.check_output(['aws',*args,'--output','json','--no-cli-pager']))
stack=aws('cloudformation','describe-stacks','--stack-name',sys.argv[1])['Stacks'][0]
values={v['OutputKey']:v['OutputValue'] for v in stack['Outputs']}
app=values['AppId']
opts=['--app-id',app,'--branch-name','staging']
job=aws('amplify','create-deployment',*opts)
try:
    req=urllib.request.Request(job['zipUploadUrl'],data=stream.getvalue(),method='PUT',headers={'Content-Type':'application/zip'})
    with urllib.request.urlopen(req,timeout=90) as r:
        if r.status!=200:sys.exit('Upload failed')
except Exception:sys.exit('Staging upload failed. Request a new deployment.')
opts+=['--job-id',job['jobId']]
aws('amplify','start-deployment',*opts)
for _ in range(90):
    status=aws('amplify','get-job',*opts)['job']['summary']['status']
    if status=='SUCCEED':break
    if status in ('FAILED','CANCELLED'):sys.exit('Staging publish '+status)
    time.sleep(5)
else:sys.exit('Check Amplify staging job before proceeding')
for key,path in [('ApiOrigin','/ready'),('WebOrigin','/health')]:
    with urllib.request.urlopen(values[key]+path,timeout=15) as r:
        if json.load(r).get('status')!='ok':sys.exit('Readiness failed')
print('Check sign-in and synchronization on',values['WebOrigin'])
