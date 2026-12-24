import contextlib
import io
import json
import tempfile
import threading
import unittest
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError
import numpy as np
from corpus import HERE, BASE_VERSION, load_corpus, Tokenizer, format_row
from train import run, load_checkpoint
from tiny_transformer import Transformer
from research_api import create_server
from finetune import encode_supervised


class TokenizerTests(unittest.TestCase):
    def test_unicode_roundtrip_and_deterministic_fit(self):
        source = ['hello hello', 'ಹಲೋ ಹಲೋ', 'नमस्ते hello']
        tok = Tokenizer.fit(source, 12)
        self.assertEqual(tok.as_dict(), Tokenizer.fit(source[::-1], 12).as_dict())
        for s in source + ['Unknown 東京 🙂']:
            self.assertEqual(tok.decode(tok.encode(s, add_bos=True, add_eos=True), errors='strict'), s)
        self.assertEqual(Tokenizer.from_dict(tok.as_dict()).as_dict(), tok.as_dict())

    def test_train_and_validation_distinct(self):
        rows = load_corpus()
        self.assertEqual(len(rows['train']), 40)
        self.assertEqual(len(rows['validation']), 14)
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / 'data.jsonl'
            dup = dict(rows['train'][0], id='dup', split='validation')
            p.write_text((HERE / 'corpus.jsonl').read_text() + json.dumps(dup) + '\n')
            with self.assertRaisesRegex(ValueError, 'duplicate prompt'):
                load_corpus(p)

    def test_finetune_masks_prompt_and_rejects_bad_templates(self):
        class FakeTokenizer:
            def apply_chat_template(self, messages, tokenize, add_generation_prompt, enable_thinking):
                text = ''.join(m['role'] + ': ' + m['content'] + '\n' for m in messages)
                return text + ('assistant: ' if add_generation_prompt else '')
            def __call__(self, text, add_special_tokens):
                return {'input_ids': list(text.encode('utf-8'))}
        tok = FakeTokenizer()
        row = load_corpus()['train'][0]
        encoded, prefix = encode_supervised(tok, row, cap=1200)
        self.assertEqual(encoded['labels'][:len(prefix)], [-100] * len(prefix))
        self.assertEqual(encoded['labels'][len(prefix):], encoded['input_ids'][len(prefix):])
        with self.assertRaisesRegex(ValueError, 'context limit'):
            encode_supervised(tok, row, cap=5)
        tok.apply_chat_template = lambda *args, **kwargs: 'mismatch' if kwargs['add_generation_prompt'] else 'full answer'
        with self.assertRaisesRegex(ValueError, 'boundary'):
            encode_supervised(tok, row)


class TransformerTests(unittest.TestCase):
    def test_attention_is_causal(self):
        model = Transformer(258, context=6, width=8, hidden=10, seed=8)
        a, b = np.array([[1, 2, 3, 4]]), np.array([[1, 2, 99, 100]])
        np.testing.assert_allclose(model.forward(a)[:, :2], model.forward(b)[:, :2], atol=0, rtol=0)

    def test_analytic_gradients_match_central_differences(self):
        m = Transformer(258, context=5, width=8, hidden=10, seed=6, dtype=np.float64)
        x, y = np.array([[1, 4, 1], [3, 2, 7]]), np.array([[4, 1, 2], [2, 7, 9]])
        _, _, g = m.loss(x, y, gradients=True)
        for k in m.weights:
            # Compare the component with largest magnitude: nontrivial check for each tensor.
            idx = np.unravel_index(np.argmax(np.abs(g[k])), g[k].shape)
            prev = m.weights[k][idx]
            eps = 1e-5
            m.weights[k][idx] = prev + eps
            plus = m.loss(x, y)[0]
            m.weights[k][idx] = prev - eps
            minus = m.loss(x, y)[0]
            m.weights[k][idx] = prev
            numeric = (plus - minus) / (2 * eps)
            self.assertAlmostEqual(float(g[k][idx]), numeric, places=6, msg=k)


class EndToEndTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.checkpoint = Path(cls.temp.name) / 'model'
        with contextlib.redirect_stdout(io.StringIO()):
            cls.metadata, cls.metrics = run(HERE / 'corpus.jsonl', cls.checkpoint, steps=50, batch=4, context=32, width=16, hidden=32, seed=7, merges=16)

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def test_training_and_reload(self):
        self.assertEqual(self.metadata['initialization'], 'random-no-pretrained-weights')
        self.assertGreater(self.metrics['held_out_before']['nll'], self.metrics['held_out_after']['nll'])
        m, tok, manifest = load_checkpoint(self.checkpoint)
        original = Transformer(**manifest['config'], seed=manifest['seed'])
        self.assertTrue(all(not np.array_equal(original.weights[k], m.weights[k]) for k in m.weights))
        self.assertEqual(tok.as_dict(), Tokenizer.fit([format_row(r) for r in load_corpus()['train']], 16).as_dict())
        with self.assertRaises(FileExistsError):
            with contextlib.redirect_stdout(io.StringIO()):
                run(HERE / 'corpus.jsonl', self.checkpoint, steps=1)

    def test_reject_checkpoint_tampering(self):
        target = self.checkpoint / 'metrics.json'
        source = target.read_bytes()
        try:
            target.write_bytes(source + b' ')
            with self.assertRaisesRegex(ValueError, 'checksum mismatch'):
                load_checkpoint(self.checkpoint)
        finally:
            target.write_bytes(source)

    def test_local_research_api_and_safe_rejections(self):
        key = 't' * 40
        with create_server(self.checkpoint, key, 0) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            base = f'http://127.0.0.1:{server.server_port}'
            headers = {'Authorization': 'Bearer ' + key, 'X-VEYLQON-Research': 'true', 'Content-Type': 'application/json'}
            try:
                with urlopen(Request(base + '/ready', headers=headers), timeout=5) as response:
                    self.assertEqual(json.load(response)['status'], 'research-only')
                data = {'model': BASE_VERSION, 'messages': [{'role': 'user', 'content': 'Hello'}], 'max_tokens': 4}
                with urlopen(Request(base + '/v1/chat/completions', data=json.dumps(data).encode(), headers=headers), timeout=5) as response:
                    output = json.load(response)
                    self.assertTrue(output['research_only'])
                    self.assertLessEqual(output['usage']['completion_tokens'], 4)
                    self.assertIn(output['choices'][0]['finish_reason'], ('stop', 'length'))
                with self.assertRaises(HTTPError) as auth:
                    urlopen(Request(base + '/ready', headers={'Authorization': 'Bearer ' + key}), timeout=5)
                self.assertEqual(auth.exception.code, 401)
                for extra in ({'tools': []}, {'response_format': {'type': 'json_object'}}, {'model': 'other'}, {'stream': True}, {'max_tokens': 1000}):
                    with self.assertRaises(HTTPError) as rejected:
                        urlopen(Request(base + '/v1/chat/completions', data=json.dumps(data | extra).encode(), headers=headers), timeout=5)
                    self.assertEqual(rejected.exception.code, 400)
            finally:
                server.shutdown()
                thread.join()

if __name__ == '__main__':
    unittest.main()
