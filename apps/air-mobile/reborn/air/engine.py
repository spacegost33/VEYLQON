"""Provider-neutral private AIR brain with durable, account-isolated task and review state.
Model text never becomes an executable command. Only reviewed typed tools are dispatched.
"""
from __future__ import annotations
import ast, hashlib, json, os, pathlib, re, secrets, shutil, sqlite3, subprocess, tempfile, time, zipfile, io, threading, urllib.request, urllib.error, uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
API="https://veylqon-api.spacegostchess7.workers.dev"
MAX_FILE=32768
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):return None
OPENER=urllib.request.build_opener(NoRedirect)

class BrainError(Exception): pass
class Quota(BrainError): pass
def now(): return int(time.time())
def canonical(x): return json.dumps(x,sort_keys=True,separators=(",",":"),ensure_ascii=False)
def digest(x): return hashlib.sha256(canonical(x).encode()).hexdigest()
class Store:
    def __init__(self,db):
        self.db=str(db)
        with self.connect() as c:
            c.executescript("""
            CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY, owner TEXT NOT NULL, text TEXT NOT NULL, state TEXT NOT NULL, result TEXT, created INTEGER NOT NULL, updated INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS approvals(id TEXT PRIMARY KEY, owner TEXT NOT NULL, operation TEXT NOT NULL, expires INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0);
            CREATE TABLE IF NOT EXISTS files(owner TEXT NOT NULL, name TEXT NOT NULL, data BLOB NOT NULL, PRIMARY KEY(owner,name));
            CREATE TABLE IF NOT EXISTS reminders(id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT NOT NULL, due INTEGER NOT NULL, state TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS preferences(owner TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY(owner,key));
            CREATE TABLE IF NOT EXISTS usage(owner TEXT NOT NULL, day TEXT NOT NULL, calls INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(owner,day));
            """)
            c.execute("UPDATE tasks SET state='interrupted',updated=? WHERE state IN ('queued','running')",(now(),))
    def connect(self):
        c=sqlite3.connect(self.db,timeout=10);c.row_factory=sqlite3.Row;c.execute("PRAGMA busy_timeout=10000");return c
    def task(self,owner,text):
        k=uuid.uuid4().hex
        with self.connect() as c:c.execute("INSERT INTO tasks VALUES(?,?,?,?,?,?,?)",(k,owner,text,"queued",None,now(),now()))
        return k
    def get(self,owner,k):
        with self.connect() as c:
            r=c.execute("SELECT id,text,state,result,created,updated FROM tasks WHERE owner=? AND id=?",(owner,k)).fetchone()
            if r is None:raise BrainError("Task not found")
            return dict(r)
    def status(self,owner,k,state,result=None,expected=None):
        with self.connect() as c:
            q="UPDATE tasks SET state=?,result=?,updated=? WHERE owner=? AND id=?"
            vals=[state,result,now(),owner,k]
            if expected:q+=" AND state IN ("+",".join("?" for _ in expected)+")";vals+=expected
            return c.execute(q,vals).rowcount==1
    def cancel(self,owner,k):self.get(owner,k);return self.status(owner,k,"cancelled",expected=["queued","running","deferred"])
    def approve(self,owner,op):
        self.validate(op)
        k=secrets.token_urlsafe(24)
        with self.connect() as c:c.execute("INSERT INTO approvals(id,owner,operation,expires) VALUES(?,?,?,?)",(k,owner,digest(op),now()+300))
        return k
    def consume(self,owner,k,op):
        self.validate(op)
        with self.connect() as c:
            c.execute("BEGIN IMMEDIATE")
            ok=c.execute("UPDATE approvals SET used=1 WHERE owner=? AND id=? AND operation=? AND used=0 AND expires>=?",(owner,k,digest(op),now())).rowcount
            if ok!=1:raise BrainError("Exact review missing, expired, changed or already consumed")
    @staticmethod
    def name(n):
        if not isinstance(n,str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,80}",n) or ".." in n:raise BrainError("Invalid safe file name")
        return n
    def validate(self,op):
        if not isinstance(op,dict):raise BrainError("Invalid operation")
        kind=op.get("kind")
        if kind=="write":
            if set(op)!={"kind","name","text"}:raise BrainError("Invalid file draft")
            self.name(op["name"])
            if not isinstance(op["text"],str) or len(op["text"].encode())>MAX_FILE:raise BrainError("File exceeds bound")
        elif kind=="python":
            if set(op)!={"kind","name","sha256"} or not self.name(op["name"]).endswith(".py") or not re.fullmatch("[a-f0-9]{64}",str(op["sha256"])):raise BrainError("Invalid exact Python draft")
        elif kind=="reminder":
            if set(op)!={"kind","title","due"} or not isinstance(op["title"],str) or not 1<=len(op["title"])<=200 or type(op["due"]) is not int or not now()<op["due"]<=now()+31536000:raise BrainError("Invalid reminder")
        elif kind=="preference":
            if set(op)!={"kind","key","value"} or op["key"] not in ["display_name","response_style","language"] or not isinstance(op["value"],str) or len(op["value"])>120:raise BrainError("Invalid preference")
        else:raise BrainError("Unsupported operation")
    def read(self,owner,name):
        self.name(name)
        with self.connect() as c:
            row=c.execute("SELECT data FROM files WHERE owner=? AND name=?",(owner,name)).fetchone()
            if row is None:raise BrainError("File not found")
            return bytes(row[0])
    def export(self,owner):
        with self.connect() as c:rows=c.execute("SELECT name,data FROM files WHERE owner=? ORDER BY name",(owner,)).fetchall()
        target=io.BytesIO()
        with zipfile.ZipFile(target,"w",zipfile.ZIP_DEFLATED) as z:
            for r in rows:z.writestr(self.name(r["name"]),bytes(r["data"]))
        return target.getvalue()
    def list_files(self,owner):
        with self.connect() as c:return [dict(r) for r in c.execute("SELECT name,length(data) AS bytes FROM files WHERE owner=? ORDER BY name",(owner,))]
    def execute(self,owner,approval,op):
        self.consume(owner,approval,op)
        kind=op["kind"]
        if kind=="write":
            data=op["text"].encode()
            with self.connect() as c:
                if c.execute("SELECT count(*) FROM files WHERE owner=?",(owner,)).fetchone()[0]>=256 and c.execute("SELECT 1 FROM files WHERE owner=? AND name=?",(owner,op["name"])).fetchone() is None:raise BrainError("Workspace file cap")
                c.execute("INSERT OR REPLACE INTO files VALUES(?,?,?)",(owner,op["name"],data))
            return {"status":"verified","name":op["name"],"bytes":len(self.read(owner,op["name"])),"sha256":hashlib.sha256(data).hexdigest()}
        if kind=="python":
            code=self.read(owner,op["name"])
            if hashlib.sha256(code).hexdigest()!=op["sha256"]:raise BrainError("Reviewed file has changed")
            try:ast.parse(code)
            except SyntaxError:return {"status":"rejected","message":"Python syntax is invalid"}
            return isolated_python(code)
        if kind=="reminder":
            k=uuid.uuid4().hex
            with self.connect() as c:c.execute("INSERT INTO reminders VALUES(?,?,?,?,?)",(k,owner,op["title"],op["due"],"pending"))
            return {"status":"scheduled","id":k,"due":op["due"]}
        if kind=="preference":
            with self.connect() as c:c.execute("INSERT OR REPLACE INTO preferences VALUES(?,?,?)",(owner,op["key"],op["value"]))
            return {"status":"saved","key":op["key"]}
    def due(self,owner):
        with self.connect() as c:return [dict(r) for r in c.execute("SELECT id,title,due,state FROM reminders WHERE owner=? AND due<=? AND state='pending' ORDER BY due",(owner,now()))]
    def ack_reminder(self,owner,k):
        with self.connect() as c:return c.execute("UPDATE reminders SET state='acknowledged' WHERE owner=? AND id=? AND due<=? AND state='pending'",(owner,k,now())).rowcount==1
    def prefs(self,owner):
        with self.connect() as c:return {r["key"]:r["value"] for r in c.execute("SELECT key,value FROM preferences WHERE owner=?",(owner,))}
    def claim_cloud(self,owner,per_user=20,global_cap=500):
        day=time.strftime("%Y-%m-%d",time.gmtime())
        with self.connect() as c:
            c.execute("BEGIN IMMEDIATE")
            count=c.execute("SELECT calls FROM usage WHERE owner=? AND day=?",(owner,day)).fetchone()
            total=c.execute("SELECT coalesce(sum(calls),0) FROM usage WHERE day=?",(day,)).fetchone()[0]
            if (count and count[0]>=per_user) or total>=global_cap:raise Quota("Private brain cloud request allowance reached. Retry after UTC reset, or explicitly choose local.")
            c.execute("INSERT INTO usage VALUES(?,?,1) ON CONFLICT(owner,day) DO UPDATE SET calls=calls+1",(owner,day))
def isolated_python(code):
    """Only runs in a working unprivileged bubblewrap sandbox, no network.
    No host/unsandboxed fallback. Fixed interpreter, timeout and capped outputs.
    """
    bwrap=shutil.which("bwrap")
    if not bwrap:return {"status":"unavailable","message":"No isolated Python runner"}
    with tempfile.TemporaryDirectory() as td:
        p=pathlib.Path(td)/"draft.py";p.write_bytes(code)
        cmd=[bwrap,"--unshare-all","--die-with-parent","--new-session","--ro-bind","/usr","/usr","--ro-bind","/lib","/lib"]
        if pathlib.Path("/lib64").exists():cmd+=["--ro-bind","/lib64","/lib64"]
        cmd+=["--proc","/proc","--dev","/dev","--tmpfs","/tmp","--ro-bind",str(p),"/draft.py","--chdir","/tmp","--clearenv","--setenv","PATH","/usr/bin","/usr/bin/python3","-I","-B","/draft.py"]
        limiter=shutil.which("prlimit")
        if not limiter:return {"status":"unavailable","message":"Resource limiter unavailable"}
        cmd=[limiter,"--cpu=3:3","--as=268435456:268435456","--fsize=16384:16384","--nproc=32:32","--"]+cmd
        # Files avoid unbounded stdout/stderr capture; RLIMIT_FSIZE bounds child writes.
        try:
            with tempfile.TemporaryFile() as out,tempfile.TemporaryFile() as err:
                r=subprocess.run(cmd,stdout=out,stderr=err,timeout=6)
                out.seek(0);err.seek(0);a=out.read(16384).decode(errors="replace");b=err.read(16384).decode(errors="replace")
            if r.returncode and ("bwrap:" in b or "Operation not permitted" in b):return {"status":"unavailable","message":"Sandbox not available on this host"}
            return {"status":"completed" if r.returncode==0 else "failed","exitCode":r.returncode,"stdout":a,"stderr":b}
        except (OSError,subprocess.TimeoutExpired):return {"status":"unavailable","message":"Sandbox could not complete within limits"}
class Providers:
    def __init__(self,local=None):
        self.local=local or os.getenv("AIR_OLLAMA_MODEL","llama3.2:1b")
    def answer_local(self,text):
        payload=json.dumps({"model":self.local,"prompt":"Give a concise answer. Do not claim execution. User: "+text,"stream":False,"options":{"num_predict":150}}).encode()
        req=urllib.request.Request("http://127.0.0.1:11434/api/generate",payload,{"Content-Type":"application/json"})
        try:
            with OPENER.open(req,timeout=25) as r:return str(json.loads(r.read(65536))["response"])[:1800]
        except Exception as e:raise BrainError("Local model unavailable") from e
    def answer_cloud(self,text,token):
        req=urllib.request.Request(API+"/api/ai/air-agent",canonical({"provider":"veylqon","consent":True,"agentConsent":True,"text":text,"language":"auto"}).encode(),{"Authorization":"Bearer "+token,"Content-Type":"application/json","Accept":"application/x-ndjson"})
        try:
            with OPENER.open(req,timeout=40) as r:
                count=0;done=None
                for line in r:
                    count+=len(line)
                    if count>65536:raise BrainError("Cloud stream exceeds bounds")
                    event=json.loads(line)
                    if event["type"]=="done":done=event.get("reply")
                    elif event["type"]=="error":raise BrainError("Cloud answer interrupted")
                if not done:raise BrainError("Cloud answer incomplete")
                return str(done)[:1800]
        except urllib.error.HTTPError as e:
            if e.code==429:raise Quota("VEYLQON quota reached; retry later")
            raise BrainError("Cloud not available") from e
    def authenticate(self,token):
        if not re.fullmatch("[A-Za-z0-9_-]{43}",token):raise BrainError("Invalid session")
        req=urllib.request.Request(API+"/api/session",headers={"Authorization":"Bearer "+token,"Accept":"application/json"})
        with OPENER.open(req,timeout=8) as r:u=json.loads(r.read(32768))["user"]
        if u.get("emailRequired") and not u.get("emailVerified"):raise BrainError("Verify email first")
        owner=str(u["id"])
        if not re.fullmatch("[A-Za-z0-9_-]{1,160}",owner):raise BrainError("Invalid owner")
        return owner
class Engine:
    def __init__(self,store,providers=None,per_user=20,global_cap=500):
        self.store=store;self.providers=providers or Providers();self.pool=ThreadPoolExecutor(max_workers=3);self.per_user=per_user;self.global_cap=global_cap
        self.lock=threading.Lock();self.pending=0
    @staticmethod
    def complex(text):return bool(re.search(r"\b(write|build|debug|analy[sz]e|design|review|implement|refactor)\b.{0,140}\b(code|app|program|architecture|script|plan|website|budget)\b",text,re.I))
    def start(self,owner,text,mode,token):
        if not isinstance(text,str) or not 1<=len(text.strip())<=1200 or mode not in ("local","cloud","auto"):raise BrainError("Invalid request")
        with self.lock:
            if self.pending>=12:raise BrainError("Task queue full")
            self.pending+=1
        try:key=self.store.task(owner,text)
        except BaseException:
            with self.lock:self.pending-=1
            raise
        def task():
            try:
                if not self.store.status(owner,key,"running",expected=["queued"]):return
                use_cloud=mode=="cloud" or (mode=="auto" and self.complex(text))
                if use_cloud:self.store.claim_cloud(owner,self.per_user,self.global_cap)
                result=self.providers.answer_cloud(text,token) if use_cloud else self.providers.answer_local(text)
                self.store.status(owner,key,"completed",str(result),["running"])
            except Quota as e:self.store.status(owner,key,"deferred",str(e),["running"])
            except Exception as e:self.store.status(owner,key,"failed",str(e)[:160],["running"])
            finally:
                with self.lock:self.pending-=1
        self.pool.submit(task)
        return key
