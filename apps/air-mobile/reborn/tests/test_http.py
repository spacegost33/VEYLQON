import json, tempfile,pathlib,threading,time,unittest,http.client
from http.server import ThreadingHTTPServer
from air.server import Handler
from air.engine import Engine,Store
class Providers:
    def authenticate(self,t):
        if t not in ('alice','bob'):raise ValueError("Unauthorized")
        return t
    def answer_local(self,text):return "local: "+text
    def answer_cloud(self,text,token):return "cloud: "+text
class HTTPTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.server=ThreadingHTTPServer(("127.0.0.1",0),Handler)
        self.server.engine=Engine(Store(pathlib.Path(self.tmp.name)/"http.sqlite"),Providers())
        self.thread=threading.Thread(target=self.server.serve_forever,daemon=True);self.thread.start()
    def tearDown(self):
        self.server.shutdown();self.server.server_close();self.server.engine.pool.shutdown();self.thread.join();self.tmp.cleanup()
    def call(self,method,path,body=None,token="alice"):
        c=http.client.HTTPConnection("127.0.0.1",self.server.server_port,timeout=5)
        headers={"Authorization":"Bearer "+token}
        if body is not None:headers["Content-Type"]="application/json";body=json.dumps(body)
        c.request(method,path,body,headers);r=c.getresponse();raw=r.read();c.close()
        return r.status,json.loads(raw) if r.getheader("Content-Type")=="application/json" else raw
    def test_http_consent_and_task(self):
        self.assertEqual(self.call("GET","/v1/files",token="wrong")[0],401)
        self.assertEqual(self.call("POST","/v1/tasks",{"text":"build app","mode":"cloud"})[0],400)
        code,res=self.call("POST","/v1/tasks",{"text":"binary search","mode":"local"})
        self.assertEqual(code,202);path="/v1/tasks/"+res["id"]
        for _ in range(50):
            _,t=self.call("GET",path)
            if t["state"]=="completed":break
            time.sleep(.02)
        self.assertEqual(t["result"],"local: binary search")
        self.assertEqual(self.call("GET",path,token="bob")[0],400)
    def test_http_review_and_export(self):
        op={"kind":"write","name":"notes.txt","text":"test"}
        _,review=self.call("POST","/v1/reviews",{"operation":op})
        body={"operation":op,"approval":review["approval"],"confirmed":True}
        self.assertEqual(self.call("POST","/v1/execute",{**body,"confirmed":False})[0],400)
        self.assertEqual(self.call("POST","/v1/execute",body,token="bob")[0],400)
        self.assertEqual(self.call("POST","/v1/execute",body)[1]["status"],"verified")
        self.assertEqual(self.call("POST","/v1/execute",body)[0],400)
        self.assertEqual(self.call("GET","/v1/files")[1],[{"name":"notes.txt","bytes":4}])
        self.assertEqual(self.call("GET","/v1/files",token="bob")[1],[])
        self.assertEqual(self.call("GET","/v1/export")[1][:2],b"PK")
if __name__=="__main__":unittest.main()
