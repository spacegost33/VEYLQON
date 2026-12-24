#!/usr/bin/env python3
"""Optional GPU-only AIR LoRA recipe for pinned Qwen, separate from scratch model."""
import argparse
import json
import math
import os
from pathlib import Path
from corpus import HERE, SYSTEM, load_corpus, sha256

BASE_ID = 'Qwen/Qwen3.5-4B'
BASE_REVISION = '851bf6e806efd8d0a36b00ddf55e13ccb7b8cd0a'


def encode_supervised(tokenizer, row, cap=512):
    messages = [{'role': 'system', 'content': SYSTEM + ' Language: ' + row['language']}, {'role': 'user', 'content': row['user']}]
    def encode(m, generation):
        prompt = tokenizer.apply_chat_template(m, tokenize=False, add_generation_prompt=generation, enable_thinking=False)
        return list(tokenizer(prompt, add_special_tokens=False)['input_ids'])
    prefix = encode(messages, True)
    full = encode(messages + [{'role': 'assistant', 'content': row['assistant']}], False)
    if len(full) > cap or full[:len(prefix)] != prefix or len(full) <= len(prefix):
        raise ValueError('Template/label boundary does not match or context limit exceeded; review model chat template')
    return {'input_ids': full, 'labels': [-100] * len(prefix) + full[len(prefix):]}, prefix


def validate_snapshot(path):
    path = Path(path).expanduser().resolve()
    # hf download without --local-dir returns the actual commit snapshot.
    # Require that reviewed pinned snapshot, rather than a mutable model tag.
    if path.name != BASE_REVISION or path.parent.name != 'snapshots' or path.parent.parent.name != 'models--Qwen--Qwen3.5-4B':
        raise ValueError('Expected the pinned Qwen3.5-4B Hugging Face cache snapshot; not GGUF or an arbitrary path')
    cfg = json.loads((path / 'config.json').read_text())
    if cfg.get('model_type') != 'qwen3_5' or cfg.get('auto_map'):
        raise ValueError('Unsupported model architecture or custom code')
    text = (path / 'LICENSE').read_text(encoding='utf-8')
    if 'Apache License' not in text or 'Version 2.0' not in text:
        raise ValueError('Base license must be reviewed Apache-2.0')
    shards = sorted(path.glob('*.safetensors'))
    if not shards:
        raise ValueError('Expected safetensors model weights; pickle/GGUF is not accepted')
    # Hash exact files for operator provenance. The hash manifest is not an
    # external authenticity signature; take the actual snapshot from upstream.
    files = sorted({p for p in path.iterdir() if p.is_file() and p.suffix in ('.json', '.jinja', '.txt', '.model', '.safetensors') } | {path / 'LICENSE'})
    return path, {p.name: sha256(p) for p in files}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--corpus', type=Path, default=HERE / 'corpus.jsonl')
    p.add_argument('--train', action='store_true', help='Explicitly run GPU training (default only validates synthetic corpus)')
    p.add_argument('--base', type=Path, help='Pinned local original safetensors snapshot')
    p.add_argument('--output', type=Path, help='New private path outside repo')
    p.add_argument('--steps', type=int, default=16, help='Bounded optimizer updates, not epochs')
    p.add_argument('--qlora', action='store_true', help='Experimental NF4 on an appropriate CUDA host')
    p.add_argument('--seed', type=int, default=1340)
    a = p.parse_args()
    rows = load_corpus(a.corpus)
    print(f"Validated {len(rows['train'])} training and {len(rows['validation'])} nonoverlapping validation records.")
    if not a.train:
        print('Data validation only. No download, GPU training, adapter, model change or publication.')
        return
    if a.base is None or a.output is None or not 1 <= a.steps <= 200:
        p.error('--train needs --base, --output and 1..200 steps')
    output = a.output.expanduser().resolve()
    if output.exists() or output.is_relative_to(HERE.parents[1]):
        p.error('Choose a new private output directory outside repository')
    base, hashes = validate_snapshot(a.base)
    # Only local, licensed, pinned safetensors. No remote code, telemetry or Hub uploads.
    os.environ.update(HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1', HF_HUB_DISABLE_TELEMETRY='1', TOKENIZERS_PARALLELISM='false')
    import random
    import torch
    import transformers
    import peft
    from transformers import AutoTokenizer, AutoModelForImageTextToText, BitsAndBytesConfig
    from peft import LoraConfig, TaskType, get_peft_model, prepare_model_for_kbit_training
    if not torch.cuda.is_available() or torch.cuda.device_count() != 1 or not torch.cuda.is_bf16_supported():
        raise RuntimeError('Select one CUDA GPU with bf16 support; this recipe does not run on the CPU development VM')
    memory = torch.cuda.get_device_properties(0).total_memory / (1024 ** 3)
    if memory < (11 if a.qlora else 22):
        raise RuntimeError('Insufficient GPU memory for this recipe’s initial estimate; actual use must be profiled')
    torch.manual_seed(a.seed)
    rng = random.Random(a.seed)
    tok = AutoTokenizer.from_pretrained(str(base), trust_remote_code=False, local_files_only=True)
    encoded = {split: [encode_supervised(tok, row) for row in records] for split, records in rows.items()}
    kwargs = dict(trust_remote_code=False, local_files_only=True, use_safetensors=True, dtype=torch.bfloat16, device_map={'': 0})
    if a.qlora:
        kwargs['quantization_config'] = BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type='nf4', bnb_4bit_use_double_quant=True, bnb_4bit_compute_dtype=torch.bfloat16)
    model = AutoModelForImageTextToText.from_pretrained(str(base), **kwargs)
    model.config.use_cache = False
    if a.qlora:
        model = prepare_model_for_kbit_training(model, use_gradient_checkpointing=True)
    else:
        model.gradient_checkpointing_enable(gradient_checkpointing_kwargs={'use_reentrant': False})
        model.enable_input_require_grads()
    # Only text self-attention projection adapters; exclude vision or model-wide weights.
    targets = [name for name, _ in model.named_modules() if name.endswith(('.q_proj', '.v_proj')) and all(x not in name.lower() for x in ('visual', 'vision'))]
    if not targets:
        raise ValueError('No reviewed text-attention projections match this architecture')
    model = get_peft_model(model, LoraConfig(task_type=TaskType.CAUSAL_LM, r=8, lora_alpha=16, lora_dropout=.05, bias='none', target_modules=targets))
    trainable = [param for param in model.parameters() if param.requires_grad]
    if not trainable or any('lora_' not in name for name, param in model.named_parameters() if param.requires_grad):
        raise RuntimeError('Unexpected trainable parameters; stop before optimizer')
    opt = torch.optim.AdamW(trainable, lr=1e-4)
    def tensors(example):
        return {name: torch.tensor([values], dtype=torch.long, device='cuda:0') for name, values in example.items()}
    @torch.no_grad()
    def evaluate():
        model.eval()
        n, total = 0, 0.
        for example, _ in encoded['validation']:
            nt = sum(v != -100 for v in example['labels'])
            loss = model(**tensors(example), use_cache=False).loss.item()
            if not math.isfinite(loss):
                raise RuntimeError('Nonfinite eval loss')
            n += nt
            total += loss * nt
        return {'tokens': n, 'assistant_only_nll': total / n}
    @torch.no_grad()
    def samples():
        model.eval()
        result = []
        for row, (_, prefix) in zip(rows['validation'], encoded['validation']):
            inputs = torch.tensor([prefix], dtype=torch.long, device='cuda:0')
            ids = model.generate(input_ids=inputs, attention_mask=torch.ones_like(inputs), do_sample=False, max_new_tokens=64, use_cache=True, pad_token_id=tok.pad_token_id or tok.eos_token_id)[0, len(prefix):]
            result.append({'id': row['id'], 'reference': row['assistant'], 'candidate': tok.decode(ids, skip_special_tokens=True)})
        return result
    before = evaluate()
    samples_before = samples()
    model.train()
    for step in range(a.steps):
        opt.zero_grad(set_to_none=True)
        for _ in range(4):
            example, _ = rng.choice(encoded['train'])
            loss = model(**tensors(example), use_cache=False).loss
            if not torch.isfinite(loss):
                raise RuntimeError('Nonfinite training loss')
            (loss / 4).backward()
        torch.nn.utils.clip_grad_norm_(trainable, 1., error_if_nonfinite=True)
        opt.step()
        print(f'Adapter update {step + 1}/{a.steps}', flush=True)
    after = evaluate()
    samples_after = samples()
    output.mkdir(parents=True, mode=0o700, exist_ok=False)
    adapter = output / 'adapter'
    model.save_pretrained(str(adapter), safe_serialization=True)
    # Keep upstream license and exact tokenizer/template for compatibility.
    (adapter / 'BASE-LICENSE.txt').write_bytes((base / 'LICENSE').read_bytes())
    tok.save_pretrained(str(adapter))
    (output / 'evaluation.json').write_text(json.dumps({'before': before, 'after': after, 'samples_before': samples_before, 'samples_after': samples_after}, ensure_ascii=False, indent=2) + '\n')
    artifacts = sorted(p for p in output.rglob('*') if p.is_file())
    manifest = {'format': 'veylqon-air-lora-v1', 'status': 'candidate-not-approved', 'base': BASE_ID, 'revision': BASE_REVISION,
                'license': 'Apache-2.0', 'base_files': hashes, 'data_sha256': sha256(a.corpus), 'trainable_parameters': sum(p.numel() for p in trainable),
                'training': {'seed': a.seed, 'steps': a.steps, 'qlora': a.qlora, 'rank': 8, 'targets': targets},
                'runtime': {'transformers': transformers.__version__, 'torch': torch.__version__, 'peft': peft.__version__},
                'files': {str(p.relative_to(output)): sha256(p) for p in artifacts},
                'note': 'Tiny synthetic dataset; before and after sample output requires independent human review and broader held-out evaluation. No deployment.'}
    (output / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
    print(json.dumps({'before': before, 'after': after, 'status': 'candidate-not-approved'}, indent=2))

if __name__ == '__main__':
    main()
