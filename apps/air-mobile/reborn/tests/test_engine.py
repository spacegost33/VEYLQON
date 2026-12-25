import unittest,tempfile,pathlib,time,zipfile,io,hashlib,threading
from air.engine import Store,Engine,BrainError
class Fake:
    def __init__(self):self.local=0;self.cloud=0
    def answer_local(self,text):self.local+=1;return "local "+text
    def answer_cloud(self,text,token):self.cloud+=1;return "cloud "+text
class EngineTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.store=Store(pathlib.Path(self.tmp.name)/"test.sqlite")
    def tearDown(self):self.tmp.cleanup()
    def test_exact_review_and_replay(self):
        op={"kind":"write","name":"draft.py","text":"print(42)"}
        k=self.store.approve("one",op)
        for owner,changed in [("two",op),("one",{**op,"text":"changed"})]:
            with self.assertRaises(BrainError):self.store.execute(owner,k,changed)
        r=self.store.execute("one",k,op);self.assertEqual(r["status"],"verified")
        with self.assertRaises(BrainError):self.store.execute("one",k,op)
        with self.assertRaises(BrainError):self.store.read("two","draft.py")
        self.assertEqual(zipfile.ZipFile(io.BytesIO(self.store.export("one"))).read("draft.py"),b"print(42)")
        self.assertEqual(zipfile.ZipFile(io.BytesIO(self.store.export("two"))).namelist(),[])
    def test_path_bounds(self):
        for n in ["../x","/tmp/x","a/b","a..b"]:
            with self.assertRaises(BrainError):self.store.approve("a",{"kind":"write","name":n,"text":"x"})
    def test_reminder(self):
        op={"kind":"reminder","title":"study","due":int(time.time())+60}
        k=self.store.approve("a",op)
        r=self.store.execute("a",k,op);self.assertEqual(r["status"],"scheduled");self.assertEqual(self.store.due("a"),[])
        self.assertFalse(self.store.ack_reminder("b",r["id"]))
    def test_preferences(self):
        op={"kind":"preference","key":"response_style","value":"military English"}
        self.store.execute("a",self.store.approve("a",op),op)
        self.assertEqual(self.store.prefs("a")["response_style"],"military English")
        self.assertEqual(self.store.prefs("b"),{})
    def test_routing_and_quota(self):
        f=Fake();e=Engine(self.store,f,per_user=1,global_cap=2)
        def wait(k):
            for _ in range(100):
                r=self.store.get("a",k)
                if r["state"] not in ("queued","running"):return r
                time.sleep(.01)
            self.fail("task timeout")
        self.assertEqual(wait(e.start("a","what is binary search","auto","t"))["state"],"completed")
        self.assertEqual(wait(e.start("a","build a Python program","auto","t"))["state"],"completed")
        self.assertEqual(wait(e.start("a","write a script","cloud","t"))["state"],"deferred")
        self.assertEqual((f.local,f.cloud),(1,1))
        e.pool.shutdown()
    def test_cancel_no_overwrite(self):
        started=threading.Event();release=threading.Event()
        class Slow(Fake):
            def answer_local(self,text):started.set();release.wait(1);return "late"
        e=Engine(self.store,Slow());k=e.start("a","hello","local","t");self.assertTrue(started.wait(1))
        with self.assertRaises(BrainError):self.store.cancel("b",k)
        self.assertTrue(self.store.cancel("a",k));release.set();e.pool.shutdown()
        self.assertEqual(self.store.get("a",k)["state"],"cancelled")
    def test_sandbox_fail_closed(self):
        op={"kind":"write","name":"bad.py","text":"not valid +"}
        self.store.execute("a",self.store.approve("a",op),op)
        run={"kind":"python","name":"bad.py","sha256":hashlib.sha256(op["text"].encode()).hexdigest()}
        self.assertEqual(self.store.execute("a",self.store.approve("a",run),run)["status"],"rejected")
        run["sha256"]="0"*64
        with self.assertRaises(BrainError):self.store.execute("a",self.store.approve("a",run),run)
    def test_startup_marks_interrupted(self):
        k=self.store.task("a","pending");Store(self.store.db);self.assertEqual(self.store.get("a",k)["state"],"interrupted")
if __name__=="__main__":unittest.main()
