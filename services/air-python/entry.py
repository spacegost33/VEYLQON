"""Private Cloudflare Python Worker. Deploy only with public endpoints disabled."""
import asyncio
import hmac
import json
import re

from workers import WorkerEntrypoint, Response, fetch
from core import agent, answer_request, plan, loads


class Default(WorkerEntrypoint):
    async def fetch(self, request):
        # Service binding is the primary network boundary; shared secret is
        # defense in depth should this worker ever be exposed by mistake.
        secret = getattr(self.env, "VEYLQON_AIR_PYTHON_SECRET", "")
        header = request.headers.get("X-AIR-Internal") or ""
        if not isinstance(secret, str) or not re.fullmatch(r"[0-9a-f]{64}", secret) or not re.fullmatch(r"[0-9a-f]{64}", header) or not hmac.compare_digest(secret, header):
            print("AIR_PY auth_denied")
            return Response("Not found", status=404)
        path = request.url.split("?",1)[0].split("/",3)[-1]
        if request.method != "POST" or path not in ("answer","agent","plan","probe"):
            return Response("Not found", status=404)
        # The authenticated JS Worker already bounded/authorized the body.
        stage="request"
        try:
            raw = await request.text()
            if len(raw.encode("utf-8")) > 40000:
                raise ValueError("Request too large")
            data=loads(raw)
            stage="configuration"
            account=getattr(self.env,"VEYLQON_AIR_CF_ACCOUNT_ID","")
            token=getattr(self.env,"VEYLQON_AIR_CF_TOKEN","")
            if not isinstance(account,str) or not re.fullmatch(r"[0-9a-fA-F]{32}",account) or not isinstance(token,str) or not re.fullmatch(r"[\x21-\x7e]{32,512}",token):
                raise ValueError("Provider unconfigured")
            if path=="probe":
                if data!={}: raise ValueError("Invalid probe")
                return Response('{"ready":true}',headers={"Content-Type":"application/json","Cache-Control":"no-store"})
            endpoint="https://api.cloudflare.com/client/v4/accounts/"+account.lower()+"/ai/v1/chat/completions"
            async def call(body):
                nonlocal stage
                stage="provider_headers"
                resp=await fetch(endpoint,method="POST",headers={"Authorization":"Bearer "+token,"Content-Type":"application/json","Accept":"text/event-stream" if body["stream"] else "application/json"},body=json.dumps(body,ensure_ascii=False),redirect="error")
                if not resp.ok:
                    print("AIR_PY provider_http", resp.status)
                    raise ValueError("Provider unavailable")
                content_type=(resp.headers.get("Content-Type") or "").lower().split(";",1)[0].strip()
                if body["stream"]:
                    if content_type!="text/event-stream": raise ValueError("Invalid provider stream")
                    return resp
                if content_type!="application/json": raise ValueError("Invalid provider response")
                stage="provider_body"
                result=await resp.text()
                if len(result.encode("utf-8"))>32768: raise ValueError("Provider body too large")
                return loads(result)["choices"][0]["message"]["content"]
            if path=="answer":
                upstream=await asyncio.wait_for(call(answer_request(data)),7.5)
                stage="stream_handoff"
                return Response(upstream.body,headers={"Content-Type":"text/event-stream","Cache-Control":"no-store, no-transform"})
            result=await asyncio.wait_for((agent if path=="agent" else plan)(data,call),30)
            return Response(json.dumps(result,ensure_ascii=False),headers={"Content-Type":"application/json","Cache-Control":"no-store"})
        except Exception as exc:
            # Fixed stage and allowlisted category only; never log prompts, keys,
            # provider bodies or exception strings.
            category="timeout" if isinstance(exc,TimeoutError) else "invalid_response" if isinstance(exc,ValueError) else "runtime"
            print("AIR_PY failure", stage, category)
            # Never relay provider stack traces, credentials or private text.
            return Response('{"error":"AIR hosted service unavailable"}',status=502,headers={"Content-Type":"application/json","Cache-Control":"no-store"})
