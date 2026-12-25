"""Run the actual entrypoint with mocked Workers FFI and provider HTTP."""
import asyncio
import json
import sys
import types
import unittest
from unittest.mock import patch

class Response:
    def __init__(self, body, status=200, headers=None):
        self.body=body; self.status=status; self.headers=headers or {}; self.ok=status<300
    async def text(self): return self.body

class WorkerEntrypoint: pass
workers=types.ModuleType("workers")
workers.WorkerEntrypoint=WorkerEntrypoint
workers.Response=Response
workers.fetch=None
sys.modules["workers"]=workers
import entry

class TestEntry(unittest.IsolatedAsyncioTestCase):
    def make(self):
        d=entry.Default()
        d.env=types.SimpleNamespace(VEYLQON_AIR_PYTHON_SECRET="a"*64,VEYLQON_AIR_CF_ACCOUNT_ID="b"*32,VEYLQON_AIR_CF_TOKEN="c"*40)
        return d
    def req(self,path,data,secret="a"*64):
        return types.SimpleNamespace(url="https://air-python.internal/"+path,method="POST",headers={"X-AIR-Internal":secret},text=lambda: asyncio.sleep(0,result=json.dumps(data)))
    async def test_private_boundary(self):
        result=await self.make().fetch(self.req("answer",{},secret="wrong"))
        self.assertEqual(result.status,404)
    async def test_probe_checks_actual_config_and_secret_without_inference(self):
        d=self.make()
        with patch.object(entry,"fetch",None):
            r=await d.fetch(self.req("probe",{}))
            self.assertEqual(json.loads(r.body),{"ready":True})
            self.assertEqual((await d.fetch(self.req("probe",{},secret="wrong"))).status,404)
            self.assertEqual((await d.fetch(self.req("probe",{"extra":1}))).status,502)
            d.env.VEYLQON_AIR_CF_TOKEN="incorrect token with spaces"
            self.assertEqual((await d.fetch(self.req("probe",{}))).status,502)
    async def test_answer_stream_passed_through(self):
        data={"text":"Explain DNS","language":"en","scope":"general","history":[]}
        async def fake(url,**kw):
            self.assertEqual(url,"https://api.cloudflare.com/client/v4/accounts/"+"b"*32+"/ai/v1/chat/completions")
            self.assertEqual(kw["headers"]["Authorization"],"Bearer "+"c"*40)
            self.assertTrue(json.loads(kw["body"])["stream"])
            return Response("data: [DONE]\n\n",headers={"Content-Type":"text/event-stream"})
        with patch.object(entry,"fetch",fake):
            result=await self.make().fetch(self.req("answer",data))
        self.assertEqual(result.status,200)
        self.assertEqual(result.body,"data: [DONE]\n\n")
    async def test_agent_draft_and_no_key_leak(self):
        data={"text":"Write Python code","language":"en","history":[],"artifactContext":None,"workspaceContext":None}
        answer={"kind":"final","reply":"A draft.","artifact":{"filename":"test.py","language":"python","content":"print(1)"}}
        async def fake(url,**kw):
            return Response(json.dumps({"choices":[{"message":{"content":json.dumps(answer)}}]}),headers={"Content-Type":"application/json"})
        with patch.object(entry,"fetch",fake):
            result=await self.make().fetch(self.req("agent",data))
        self.assertEqual(result.status,200)
        self.assertEqual(json.loads(result.body)["artifact"],answer["artifact"])
        self.assertNotIn("c"*40,result.body)
    async def test_provider_error_generic(self):
        async def fake(*a,**kw): raise RuntimeError("secret")
        with patch.object(entry,"fetch",fake), patch("builtins.print") as log:
            result=await self.make().fetch(self.req("plan",{"text":"Set timer","language":"en"}))
        log.assert_called_once_with("AIR_PY failure", "provider_headers", "runtime")
        self.assertEqual(result.status,502)
        self.assertNotIn("secret",result.body)

if __name__=="__main__": unittest.main()
