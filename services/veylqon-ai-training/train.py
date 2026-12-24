#!/usr/bin/env python3
"""Train a tiny randomly initialized causal transformer. No external downloads."""
import argparse
import json
import math
from pathlib import Path
import numpy as np
from corpus import HERE, LICENSE, BASE_VERSION, load_corpus, format_row, Tokenizer, sha256
from tiny_transformer import Transformer


def private_output_path(path):
    path = Path(path).expanduser().resolve()
    repo = HERE.parents[1]
    if path.is_relative_to(repo):
        raise ValueError('Keep generated training artifacts outside the repository')
    if path.exists():
        raise FileExistsError('Choose a new training output directory')
    return path


def evaluate(model, seqs):
    total = loss_sum = acc_sum = 0
    context = model.config['context']
    for seq in seqs:
        for i in range(0, len(seq) - 1, context):
            segment = np.asarray(seq[i:i + context + 1], dtype=np.int64)
            x, y = segment[:-1][None, :], segment[1:][None, :]
            loss, acc = model.loss(x, y)
            total += y.size
            loss_sum += loss * y.size
            acc_sum += acc * y.size
    return {'tokens': int(total), 'nll': loss_sum / total, 'perplexity': math.exp(loss_sum / total), 'next_token_accuracy': acc_sum / total}


def check_config(steps, batch, context, width, hidden, lr):
    if not (1 <= steps <= 10000 and 1 <= batch <= 32 and 4 <= context <= 128 and 4 <= width <= 128 and 4 <= hidden <= 512 and 0 < lr <= .05):
        raise ValueError('research bounds exceeded')


def run(corpus_path, output, steps=200, batch=6, context=48, width=32, hidden=64, lr=.003, seed=1340, merges=64):
    check_config(steps, batch, context, width, hidden, lr)
    path = private_output_path(output)
    # Validation corpus is never passed to tokenizer fitting or training sampler.
    corpus = load_corpus(corpus_path)
    tokenizer = Tokenizer.fit([format_row(row) for row in corpus['train']], merges)
    train = [tokenizer.encode(format_row(row), add_bos=True, add_eos=True) for row in corpus['train']]
    valid = [tokenizer.encode(format_row(row), add_bos=True, add_eos=True) for row in corpus['validation']]
    flat = np.asarray([token for row in train for token in row], dtype=np.int64)
    if flat.size < context + 1:
        raise ValueError('training corpus is shorter than context')
    model = Transformer(tokenizer.vocab_size, context, width, hidden, seed)
    before = evaluate(model, valid)
    train_before = evaluate(model, train)
    rng = np.random.default_rng(seed + 1)
    start_losses, end_losses = [], []
    for step in range(steps):
        starts = rng.integers(0, flat.size - context, size=batch)
        windows = flat[starts[:, None] + np.arange(context + 1)]
        loss, _, gradients = model.loss(windows[:, :-1], windows[:, 1:], gradients=True)
        if not math.isfinite(loss):
            raise ValueError('nonfinite training loss')
        if step < 10:
            start_losses.append(loss)
        if step >= steps - 10:
            end_losses.append(loss)
        model.update(gradients, lr)
        if (step + 1) % max(1, steps // 4) == 0:
            print(f'training step {step + 1}/{steps}: {loss:.4f}', flush=True)
    after = evaluate(model, valid)
    train_after = evaluate(model, train)
    path.mkdir(parents=True, mode=0o700, exist_ok=False)
    np.savez_compressed(path / 'weights.npz', **model.weights)
    np.savez_compressed(path / 'optimizer.npz', **{'m_' + k: v for k, v in model.m.items()}, **{'s_' + k: v for k, v in model.s.items()}, step=np.asarray(model.step))
    (path / 'tokenizer.json').write_text(json.dumps(tokenizer.as_dict(), indent=2) + '\n')
    metrics = {
        'held_out_before': before, 'held_out_after': after,
        'train_before': train_before, 'train_after': train_after,
        'first_batch_loss_mean': float(np.mean(start_losses)), 'last_batch_loss_mean': float(np.mean(end_losses)),
        'note': 'Synthetic next-token metrics only. Not evidence of assistant competence, reasoning or safe actions.'
    }
    (path / 'metrics.json').write_text(json.dumps(metrics, indent=2) + '\n')
    metadata = {
        'format': 'veylqon-tiny-checkpoint-v1', 'model_version': BASE_VERSION,
        'status': 'research-only-not-approved-for-production', 'initialization': 'random-no-pretrained-weights',
        'architecture': 'one pre-layernorm causal attention block, learned positions, tanh feedforward, final norm, language head, Adam',
        'config': model.config, 'parameters': model.parameter_count, 'seed': seed,
        'training': {'steps': steps, 'batch': batch, 'lr': lr, 'trained_token_predictions': steps * batch * context},
        'dataset': {'sha256': sha256(corpus_path), 'license': LICENSE, 'train_records': len(train), 'validation_records': len(valid)},
        'runtime': {'numpy': np.__version__},
        'files': {name: sha256(path / name) for name in ('weights.npz', 'optimizer.npz', 'tokenizer.json', 'metrics.json')},
        'approval': 'none; registry artifact only; never automatically publish'
    }
    (path / 'manifest.json').write_text(json.dumps(metadata, indent=2) + '\n')
    print(json.dumps({'parameters': model.parameter_count, 'held_out_before': before, 'held_out_after': after, 'train_before': train_before, 'train_after': train_after, 'checkpoint': str(path)}, indent=2), flush=True)
    return metadata, metrics


def load_checkpoint(path):
    path = Path(path)
    manifest = json.loads((path / 'manifest.json').read_text())
    if manifest.get('format') != 'veylqon-tiny-checkpoint-v1' or manifest.get('model_version') != BASE_VERSION or manifest.get('status') != 'research-only-not-approved-for-production' or manifest.get('initialization') != 'random-no-pretrained-weights':
        raise ValueError('not a supported research checkpoint')
    files = manifest['files']
    if set(files) != {'weights.npz', 'optimizer.npz', 'tokenizer.json', 'metrics.json'}:
        raise ValueError('incorrect checkpoint file set')
    for f, expected in files.items():
        if not (path / f).is_file() or sha256(path / f) != expected:
            raise ValueError(f'checksum mismatch: {f}')
    tok = Tokenizer.from_dict(json.loads((path / 'tokenizer.json').read_text()))
    config = manifest['config']
    if set(config) != {'vocab', 'context', 'width', 'hidden'} or config['vocab'] != tok.vocab_size:
        raise ValueError('invalid checkpoint configuration')
    model = Transformer(**config, seed=manifest['seed'])
    with np.load(path / 'weights.npz', allow_pickle=False) as weights:
        if set(weights.files) != set(model.weights) or any(weights[k].shape != model.weights[k].shape or weights[k].dtype != model.weights[k].dtype or not np.isfinite(weights[k]).all() for k in model.weights):
            raise ValueError('checkpoint weights have invalid shape, dtype or values')
        model.weights.update({k: weights[k].copy() for k in weights.files})
    return model, tok, manifest


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--corpus', type=Path, default=HERE / 'corpus.jsonl')
    p.add_argument('--output', required=True, type=Path)
    p.add_argument('--steps', type=int, default=200)
    p.add_argument('--batch', type=int, default=6)
    p.add_argument('--context', type=int, default=48)
    p.add_argument('--width', type=int, default=32)
    p.add_argument('--hidden', type=int, default=64)
    p.add_argument('--lr', type=float, default=.003)
    p.add_argument('--seed', type=int, default=1340)
    p.add_argument('--merges', type=int, default=64)
    a = p.parse_args()
    run(a.corpus, a.output, a.steps, a.batch, a.context, a.width, a.hidden, a.lr, a.seed, a.merges)

if __name__ == '__main__':
    main()
