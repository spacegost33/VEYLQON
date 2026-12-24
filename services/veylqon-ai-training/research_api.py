#!/usr/bin/env python3
"""Loopback-only authenticated prototype API. Not an AIR production provider."""
import argparse
import hmac
import json
import os
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from corpus import BASE_VERSION
from train import load_checkpoint


MAX_BODY = 8192


def create_server(checkpoint, key, port=8082):
    if not isinstance(key, str) or len(key) < 32:
        raise ValueError('VEYLQON_RESEARCH_KEY of at least 32 characters required')
    model, tokenizer, manifest = load_checkpoint(checkpoint)
    key = ('Bearer ' + key).encode('utf-8')

    class Handler(BaseHTTPRequestHandler):
        # Never record prompts, URLs, bearer keys or generated content.
        def log_message(self, *_):
            pass

        def setup(self):
            super().setup()
            self.connection.settimeout(5)

        def reply(self, status, payload):
            body = json.dumps(payload, ensure_ascii=False).encode('utf-8')
            self.send_response(status)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def authorized(self):
            provided = self.headers.get('Authorization', '').encode('utf-8')
            return hmac.compare_digest(provided, key) and self.headers.get('X-VEYLQON-Research') == 'true'

        def do_GET(self):
            if not self.authorized():
                return self.reply(401, {'error': 'Research authorization required'})
            if self.path != '/ready':
                return self.reply(404, {'error': 'Unknown route'})
            return self.reply(200, {'status': 'research-only', 'model': BASE_VERSION, 'parameters': manifest['parameters']})

        def do_POST(self):
            if not self.authorized():
                return self.reply(401, {'error': 'Research authorization required'})
            if self.path != '/v1/chat/completions':
                return self.reply(404, {'error': 'Unknown route'})
            if self.headers.get('Content-Type', '').split(';', 1)[0] != 'application/json' or self.headers.get('Transfer-Encoding') or len(self.headers.get_all('Content-Length', [])) != 1:
                return self.reply(400, {'error': 'Unsupported request encoding'})
            try:
                n = int(self.headers['Content-Length'])
                if not 1 <= n <= MAX_BODY:
                    return self.reply(413, {'error': 'Request too large'})
                body = self.rfile.read(n)
                if len(body) != n:
                    raise ValueError('Incomplete body')
                request = json.loads(body)
                # Subset of chat completions. Deliberately no tools, structured
                # actions, network, files, arbitrary model names or streaming.
                if not isinstance(request, dict) or set(request) - {'model', 'messages', 'max_tokens', 'stream'} or request.get('model') != BASE_VERSION or request.get('stream', False) is not False:
                    raise ValueError('Unsupported research request')
                messages = request.get('messages', [])
                if not isinstance(messages, list) or len(messages) != 1 or not isinstance(messages[0], dict) or set(messages[0]) != {'role', 'content'} or messages[0]['role'] != 'user':
                    raise ValueError('Only one user prompt is supported')
                prompt = messages[0]['content']
                cap = request.get('max_tokens', 32)
                if not isinstance(prompt, str) or not prompt.strip() or len(prompt.encode('utf-8')) > 1200 or type(cap) is not int or not 1 <= cap <= 64:
                    raise ValueError('Invalid prompt or output bound')
                prefix = tokenizer.encode(f'User: {prompt}\nAIR:', add_bos=True)
                if len(prefix) > model.config['context']:
                    raise ValueError('Prompt is too long for the tiny model context')
            except (ValueError, UnicodeError, TypeError, TimeoutError):
                return self.reply(400, {'error': 'Invalid research request'})
            ids, finish = model.generate(prefix, max_tokens=cap, temperature=0)
            completion = tokenizer.decode(ids)
            return self.reply(200, {'object': 'chat.completion', 'model': BASE_VERSION, 'research_only': True,
                'choices': [{'index': 0, 'message': {'role': 'assistant', 'content': completion}, 'finish_reason': finish}],
                'usage': {'prompt_tokens': len(prefix), 'completion_tokens': len(ids), 'total_tokens': len(prefix) + len(ids)}})

    return HTTPServer(('127.0.0.1', port), Handler)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--checkpoint', required=True, type=Path)
    p.add_argument('--port', type=int, default=8082)
    p.add_argument('--research-only', required=True, action='store_true', help='Explicitly acknowledge this is not production inference')
    a = p.parse_args()
    with create_server(a.checkpoint, os.environ.get('VEYLQON_RESEARCH_KEY'), a.port) as server:
        print(f'Research model listening at 127.0.0.1:{a.port}; never expose publicly.', flush=True)
        server.serve_forever()

if __name__ == '__main__':
    main()
