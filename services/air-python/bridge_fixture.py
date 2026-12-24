"""Local test process: run actual Python core with controlled model replies."""
import asyncio
import json
import sys
from core import agent, answer_request, plan

async def main():
    job=json.load(sys.stdin)
    async def model(payload):
        if not job["replies"]: raise ValueError("Unexpected model call")
        return json.dumps(job["replies"].pop(0))
    if job["path"]=="answer":
        payload=answer_request(job["data"])
        assert payload["stream"] and payload["model"]=="@cf/zai-org/glm-4.7-flash"
        print(json.dumps({"stream":"data: {\"choices\":[{\"delta\":{\"content\":\"DNS translates domain names.\"}}]}\n\ndata: [DONE]\n\n"}))
    else:
        print(json.dumps(await (agent if job["path"]=="agent" else plan)(job["data"],model)))
asyncio.run(main())
