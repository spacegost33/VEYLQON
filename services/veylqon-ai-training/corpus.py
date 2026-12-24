"""Curated synthetic records and deterministic provenance/tokenization helpers."""
import hashlib
import json
import re
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
LICENSE = 'CC0-1.0'
SOURCE = 'original synthetic example for VEYLQON AI research; no chat logs or external text'
BOS, EOS, FIRST_MERGE = 256, 257, 258
BASE_VERSION = 'veylqon-ai-research-v0'
SYSTEM = ('You are AIR, a respectful VEYLQON text assistant. Respond concisely in the requested '
          'language. Explain what you can and cannot do. Do not claim an action occurred without '
          'a verified result. Respect permissions; ask for clarification before consequential actions.')


def sha256(path):
    h = hashlib.sha256()
    with Path(path).open('rb') as f:
        for block in iter(lambda: f.read(1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()


def load_corpus(path=HERE / 'corpus.jsonl'):
    rows = []
    seen = set()
    ids = set()
    for lineno, line in enumerate(Path(path).read_text(encoding='utf-8').splitlines(), 1):
        try:
            row = json.loads(line)
            fields = {'id', 'split', 'language', 'user', 'assistant', 'license', 'source'}
            if not isinstance(row, dict) or set(row) != fields:
                raise ValueError('incorrect fields')
            if not isinstance(row['id'], str) or not re.fullmatch('[a-z0-9-]{1,64}', row['id']) or row['id'] in ids:
                raise ValueError('invalid or duplicate id')
            if row['split'] not in ('train', 'validation') or row['language'] not in ('en', 'kn', 'hi', 'mixed'):
                raise ValueError('invalid split or language')
            if row['license'] != LICENSE or row['source'] != SOURCE:
                raise ValueError('unreviewed license or provenance')
            for key in ('user', 'assistant'):
                if not isinstance(row[key], str) or not row[key].strip() or len(row[key]) > 1200:
                    raise ValueError('wrong text length')
            prompt = ' '.join(row['user'].casefold().split())
            if prompt in seen:
                raise ValueError('duplicate prompt across splits')
            seen.add(prompt)
            ids.add(row['id'])
            rows.append(row)
        except (ValueError, KeyError, TypeError) as exc:
            raise ValueError(f'Corpus line {lineno}: {exc}') from exc
    result = {split: [r for r in rows if r['split'] == split] for split in ('train', 'validation')}
    if len(result['train']) < 12 or len(result['validation']) < 6:
        raise ValueError('Not enough distinct training/validation rows')
    return result


def format_row(row):
    return f"User: {row['user']}\nAIR: {row['assistant']}"


def merge_pair(tokens, pair, new_id):
    result = []
    i = 0
    while i < len(tokens):
        if i + 1 < len(tokens) and (tokens[i], tokens[i + 1]) == pair:
            result.append(new_id)
            i += 2
        else:
            result.append(tokens[i])
            i += 1
    return result


class Tokenizer:
    """UTF-8 byte vocabulary + learned BPE pairs (train split only)."""
    def __init__(self, merges=()):
        self.merges = []
        self.bytes_for = [bytes([i]) for i in range(256)] + [b'', b'']
        seen = set()
        if len(merges) > 512:
            raise ValueError('too many merges')
        for pair in merges:
            if len(pair) != 2 or any(type(i) != int or i < 0 or i >= len(self.bytes_for) or i in (BOS, EOS) for i in pair):
                raise ValueError('invalid BPE pair')
            pair = tuple(pair)
            if pair in seen:
                raise ValueError('duplicate BPE pair')
            seen.add(pair)
            self.merges.append(pair)
            token_bytes = self.bytes_for[pair[0]] + self.bytes_for[pair[1]]
            if len(token_bytes) > 4096:
                raise ValueError('BPE token exceeds research size bound')
            self.bytes_for.append(token_bytes)

    @property
    def vocab_size(self):
        return len(self.bytes_for)

    @classmethod
    def fit(cls, records, n_merges=64):
        if not 0 <= n_merges <= 512:
            raise ValueError('merge count out of bounds')
        seqs = [list(s.encode('utf-8')) for s in records]
        merges = []
        for _ in range(n_merges):
            counts = Counter(p for t in seqs for p in zip(t, t[1:]))
            if not counts:
                break
            # Stable tie-breaking across runs and corpus order.
            pair, count = min(counts.items(), key=lambda pc: (-pc[1], pc[0]))
            if count < 2:
                break
            seqs = [merge_pair(s, pair, FIRST_MERGE + len(merges)) for s in seqs]
            merges.append(pair)
        return cls(merges)

    def encode(self, text, *, add_bos=False, add_eos=False):
        ids = list(text.encode('utf-8'))
        for i, pair in enumerate(self.merges):
            ids = merge_pair(ids, pair, FIRST_MERGE + i)
        return ([BOS] if add_bos else []) + ids + ([EOS] if add_eos else [])

    def decode(self, ids, errors='replace'):
        if any(i < 0 or i >= self.vocab_size for i in ids):
            raise ValueError('token outside vocabulary')
        return b''.join(self.bytes_for[i] for i in ids).decode('utf-8', errors=errors)

    def as_dict(self):
        return {'kind': 'veylqon-byte-bpe-v1', 'bos': BOS, 'eos': EOS, 'merges': self.merges}

    @classmethod
    def from_dict(cls, obj):
        if set(obj) != {'kind', 'bos', 'eos', 'merges'} or obj['kind'] != 'veylqon-byte-bpe-v1' or obj['bos'] != BOS or obj['eos'] != EOS:
            raise ValueError('unsupported tokenizer')
        return cls(obj['merges'])
