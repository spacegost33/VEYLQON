"""Run on a trusted host with pg client tools. Pause writers before backup."""
import hashlib,json,os,pathlib,subprocess,sys,urllib.parse
os.umask(0o077)
if len(sys.argv)!=3 or sys.argv[1] not in ('backup','restore'):
    sys.exit('Usage: python3 scripts/transfer-db.py backup|restore DIRECTORY')
mode,folder=sys.argv[1],pathlib.Path(sys.argv[2])
url=urllib.parse.urlsplit(os.environ['DATABASE_URL' if mode=='backup' else 'RESTORE_DATABASE_URL'])
if url.scheme not in ('postgres','postgresql') or not url.hostname or not url.username or not url.path[1:]:
    sys.exit('Expected a PostgreSQL URI with user, host and database')
env={k:v for k,v in os.environ.items() if k in ('PATH','HOME','LD_LIBRARY_PATH','LANG','SYSTEMROOT')}
env.update(PGHOST=url.hostname,PGPORT=str(url.port or 5432),PGUSER=urllib.parse.unquote(url.username),
           PGPASSWORD=urllib.parse.unquote(url.password or ''),PGDATABASE=urllib.parse.unquote(url.path[1:]),PGCONNECT_TIMEOUT='10')
for k,v in urllib.parse.parse_qsl(url.query):
    if k not in ('sslmode','sslrootcert','channel_binding'):sys.exit('Unsupported connection option '+k)
    env['PG'+k.upper()]=v
if url.hostname not in ('localhost','127.0.0.1','::1') and env.setdefault('PGSSLMODE','verify-full')!='verify-full':
    sys.exit('Use sslmode=verify-full for remote transfers')
def sql(q):
    return subprocess.check_output(['psql','-XAtw','-v','ON_ERROR_STOP=1','-c',q],env=env,text=True).strip()
def counts():
    names=sql("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename").splitlines()
    if any(not n.replace('_','').isalnum() for n in names):sys.exit('Unexpected table name')
    if not names:return {}
    rows=sql(' UNION ALL '.join([f"""SELECT '{n}',count(*) FROM public."{n}" """ for n in names]))
    return dict(line.split('|') for line in rows.splitlines())
dump=folder/'nova.dump'
manifest=folder/'manifest.json'
def digest():
    with dump.open('rb') as stream:
        h=hashlib.sha256()
        for chunk in iter(lambda:stream.read(1048576),b''):h.update(chunk)
        return h.hexdigest()
if mode=='backup':
    folder.mkdir(mode=0o700)
    before=counts()
    if 'nx2_users' not in before:sys.exit('Not a NOVA source')
    subprocess.run(['pg_dump','-w','-Fc','--no-owner','--no-acl','-f',dump],env=env,check=True)
    if before!=counts():sys.exit('Row counts changed. Pause all writers and repeat in a new directory')
    manifest.write_text(json.dumps(dict(tables=before,sha256=digest()),indent=2))
else:
    data=json.loads(manifest.read_text())
    if data['sha256']!=digest():sys.exit('Checksum mismatch')
    if counts() or sql("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname!='information_schema'")!='0':
        sys.exit('Refusing a nonempty target')
    subprocess.run(['pg_restore','-w','--exit-on-error','--single-transaction','--no-owner','--no-acl','-d',env['PGDATABASE'],dump],check=True,env=env)
    if counts()!=data['tables']:sys.exit('Verification failed. Keep traffic on the source')
print(mode,'verified')
