import asyncio
import json
import unittest
from core import agent, answer_request, calculate, checked_plan, convert, plan, request, loads

class TestCore(unittest.TestCase):
    def test_arithmetic(self):
        self.assertEqual(calculate("2^3^2"),512)
        self.assertEqual(calculate("-2^2"),-4)
        self.assertEqual(calculate("-5%3"),-2)
        self.assertEqual(calculate("（2＋3）×4"),20)
        for expr in ("2**2","1/0","__import__('os')","2^200","(-2)^0.5","1e6","("*22+"2"+")"*22):
            with self.subTest(expr=expr), self.assertRaises((ValueError,ArithmeticError,TypeError)): calculate(expr)
    def test_conversion(self):
        self.assertAlmostEqual(convert(5,"km","mi")["value"],3.10685596)
        for v,a,b in ((True,"km","mi"),(3,"kg","m"),(1,"oops","m")):
            with self.assertRaises(ValueError): convert(v,a,b)
    def test_answer_payload(self):
        result=answer_request({"text":"What is DNS?","language":"en","history":[{"request":"What is TCP?","reply":"TCP is a protocol."}],"scope":"general"})
        self.assertEqual(result["model"],"@cf/zai-org/glm-4.7-flash")
        self.assertTrue(result["stream"])
        self.assertFalse(result["store"])
        self.assertEqual(result["chat_template_kwargs"], {"enable_thinking":False})
        self.assertEqual(result["messages"][-1]["content"],"What is DNS?")
        self.assertEqual(result["messages"][-2]["role"],"assistant")
        self.assertNotIn("account",result)
    def test_health_answer_payload(self):
        x=answer_request({"text":"How should I pace?","language":"hi","history":[],"scope":"health"})
        self.assertIn("Do not diagnose",x["messages"][0]["content"])
    def test_schema_refuses_extra_data(self):
        with self.assertRaises(ValueError):
            answer_request({"text":"hi","language":"en","history":[],"scope":"general","userId":"secret"})
        with self.assertRaises(ValueError): loads('{"kind":"x","kind":"y"}')
    def test_plan_rejects_guessed_actions(self):
        for steps in ([{"kind":"send","message":"hello"}],[{"kind":"launch","app":"settings"},{"kind":"time"}],[{"kind":"alarm","hour":25,"minute":0}],[{"kind":"timer","seconds":True}],[{"kind":"calculate","expression":"1/0"}]):
            with self.subTest(steps=steps), self.assertRaises((ValueError,ArithmeticError)): checked_plan({"kind":"draft","steps":steps})
    def test_valid_plan(self):
        v={"kind":"draft","steps":[{"kind":"calculate","expression":"3+4"},{"kind":"launch","app":"chrome"}]}
        self.assertEqual(checked_plan(v),v)

class TestAgent(unittest.IsolatedAsyncioTestCase):
    def data(self):
        return {"text":"Calculate then convert","language":"en","history":[],"artifactContext":None,"workspaceContext":None}
    def model(self,replies):
        seen=[]
        async def call(payload):
            seen.append(payload.copy() | {"messages":payload["messages"][:]})
            return json.dumps(replies.pop(0))
        return call,seen
    async def test_loop_and_tool_result(self):
        m,seen=self.model([{"kind":"tool","name":"calculate","args":{"expression":"2*5"}},{"kind":"tool","name":"convert","args":{"value":10,"from":"km","to":"m"}},{"kind":"final","reply":"That is 10,000 m.","artifact":None}])
        result=await agent(self.data(),m)
        self.assertEqual(result,{"reply":"That is 10,000 m.","artifact":None,"tools":["calculate","convert"]})
        self.assertEqual(len(seen),3)
        self.assertIn("10.0",seen[1]["messages"][-1]["content"])
        self.assertEqual(seen[0]["model"],"@cf/qwen/qwen3.8-27b")
    async def test_refuses_unknown_tool(self):
        m,seen=self.model([{"kind":"tool","name":"shell","args":{"command":"whoami"}}])
        with self.assertRaises(ValueError): await agent(self.data(),m)
        self.assertEqual(len(seen),1)
    async def test_tool_budget(self):
        m,seen=self.model([{"kind":"tool","name":"calculate","args":{"expression":"1+1"}}]*3)
        with self.assertRaises(ValueError): await agent(self.data(),m)
        self.assertEqual(len(seen),3)
    async def test_workspace_mismatch(self):
        d=self.data(); d["workspaceContext"]={"operation":"revise","source":{"filename":"demo.py","language":"python","content":"print(1)"}}
        m,seen=self.model([{"kind":"final","reply":"Draft","artifact":{"filename":"other.py","language":"python","content":"print(2)"}}])
        with self.assertRaises(ValueError): await agent(d,m)
    async def test_draft_only(self):
        m,seen=self.model([{"kind":"draft","steps":[{"kind":"timer","seconds":300}]}])
        result=await plan({"text":"set timer for five minutes","language":"en"},m)
        self.assertEqual(result["steps"],[{"kind":"timer","seconds":300}])
        self.assertEqual(seen[0]["tool_choice"],"none")
        self.assertFalse(seen[0]["stream"])
        self.assertNotIn("history",seen[0])
if __name__ == "__main__": unittest.main()
