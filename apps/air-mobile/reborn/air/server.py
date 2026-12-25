"""Private loopback API. Authentication uses the existing VEYLQON session.
Never bind publicly without an authenticated HTTPS reverse proxy and review.
"""
import argparse,json,re
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from .engine import Store,Engine,Providers,BrainError
class Handler(BaseHTTPRequestHandler):
    server_version="AIR-Lab"
    def log_message(self,*args):pass
    def output(self,status,body,typ="application/json"):
        if not isinstance(body,bytes):body=json.dumps(body,ensure_ascii=False).encode()
        self.send_response(status);self.send_header("Content-Type",typ);self.send_header("Content-Length",str(len(body)));self.send_header("Cache-Control","no-store");self.send_header("X-Content-Type-Options","nosniff")
        if typ=="application/zip":self.send_header("Content-Disposition",'attachment; filename="air-workspace.zip"')
        self.end_headers();self.wfile.write(body)
    def body(self):
        n=int(self.headers.get("Content-Length","0"))
        if n<1 or n>40000:raise BrainError("Invalid body length")
        obj=json.loads(self.rfile.read(n))
        if not isinstance(obj,dict):raise BrainError("Invalid body")
        return obj
    def handle_api(self):
        e=self.server.engine;s=e.store
        if self.path=="/health" and self.command=="GET":return self.output(200,{"status":"ok","scope":"private-lab"})
        auth=self.headers.get("Authorization","")
        if not auth.startswith("Bearer "):return self.output(401,{"error":"Sign in"})
        token=auth[7:]
        try:owner=e.providers.authenticate(token)
        except Exception:return self.output(401,{"error":"Unable to verify VEYLQON account"})
        method=self.command;path=self.path
        if method=="GET":
            if path=="/v1/files":return self.output(200,s.list_files(owner))
            if path=="/v1/export":return self.output(200,s.export(owner),"application/zip")
            if path=="/v1/reminders/due":return self.output(200,s.due(owner))
            if path=="/v1/preferences":return self.output(200,s.prefs(owner))
            match=re.fullmatch("/v1/tasks/([a-f0-9]{32})",path)
            if match:return self.output(200,s.get(owner,match[1]))
        if method=="POST":
            b=self.body()
            if path=="/v1/tasks":
                text=b.get("text");mode=b.get("mode","local")
                if mode in ("auto","cloud") and b.get("cloudConsent") is not True:raise BrainError("Explicit cloud consent required")
                return self.output(202,{"id":e.start(owner,text,mode,token)})
            match=re.fullmatch("/v1/tasks/([a-f0-9]{32})/cancel",path)
            if match:return self.output(200,{"cancelled":s.cancel(owner,match[1])})
            match=re.fullmatch("/v1/reminders/([a-f0-9]{32})/ack",path)
            if match:return self.output(200,{"acknowledged":s.ack_reminder(owner,match[1])})
            if path=="/v1/reviews":
                op=b.get("operation");return self.output(200,{"operation":op,"approval":s.approve(owner,op),"expiresIn":300})
            if path=="/v1/execute":
                if b.get("confirmed") is not True:raise BrainError("Explicit confirmation required")
                return self.output(200,s.execute(owner,b.get("approval"),b.get("operation")))
        return self.output(404,{"error":"Unknown route"})
    def dispatch(self):
        try:self.handle_api()
        except (BrainError,ValueError,KeyError,TypeError,json.JSONDecodeError) as exc:self.output(400,{"error":str(exc)[:200]})
        except Exception:self.output(500,{"error":"AIR private brain request failed"})
    do_GET=dispatch;do_POST=dispatch
def main():
    p=argparse.ArgumentParser();p.add_argument("--port",type=int,default=8765);p.add_argument("--db",default="air-private.sqlite");p.add_argument("--per-user",type=int,default=20);p.add_argument("--global-cap",type=int,default=500);args=p.parse_args()
    server=ThreadingHTTPServer(("127.0.0.1",args.port),Handler);server.engine=Engine(Store(args.db),Providers(),args.per_user,args.global_cap);server.serve_forever()
if __name__=="__main__":main()
