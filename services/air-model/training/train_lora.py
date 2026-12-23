"""Optional local LoRA starter for the AIR text-answer personality only.
Weights are NOT included or trained by this repository. --validate-only needs no
ML dependencies and checks the synthetic corpus without downloading anything.
"""
from pathlib import Path
from argparse import ArgumentParser
import json
import re

BASE = "Qwen/Qwen2.5-1.5B-Instruct"
SYSTEM = ("You are AIR, a concise, respectful VEYLQON text assistant. "
          "Speak in the requested language, address the user as sir when appropriate, "
          "do not invent current data or claim actions were done. No device access, "
          "private data or tools are available in this conversation.")
HERE = Path(__file__).resolve().parent

def load(path):
    rows = [json.loads(line) for line in Path(path).read_text(encoding="utf-8").splitlines() if line.strip()]
    seen = set()
    for row in rows:
        if set(row) != {"language", "user", "assistant"} or row["language"] not in ("en", "kn", "hi"):
            raise ValueError("Unsupported training example")
        for k in ("user", "assistant"):
            if not isinstance(row[k], str) or not 0 < len(row[k].strip()) <= 1200:
                raise ValueError("Invalid example text")
        prompt = row["user"].strip().casefold()
        if prompt in seen:
            raise ValueError("Duplicate prompt")
        seen.add(prompt)
    if len(rows) < 6:
        raise ValueError("Need at least six examples")
    return rows, seen

def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--train", type=Path, default=HERE / "train.jsonl")
    parser.add_argument("--validation", type=Path, default=HERE / "validation.jsonl")
    parser.add_argument("--validate-only", action="store_true")
    parser.add_argument("--base", default=BASE, help="Pinned local directory or official Qwen base model ID")
    parser.add_argument("--revision", help="Full 40-hex Hub commit SHA if downloading the official base")
    parser.add_argument("--output", type=Path, default=Path("air-lora-output"))
    parser.add_argument("--merge", action="store_true", help="Export merged unquantized weights with adapter")
    args = parser.parse_args()
    train, train_prompts = load(args.train)
    valid, valid_prompts = load(args.validation)
    if train_prompts & valid_prompts:
        raise ValueError("Training and validation prompts overlap")
    print(f"Validated {len(train)} training and {len(valid)} separate validation examples.")
    if args.validate_only:
        return
    if args.output.exists():
        raise ValueError("Choose a new output directory; never overwrite weights")
    is_local = Path(args.base).is_dir()
    if not is_local and (args.base != BASE or not re.fullmatch(r"[0-9a-f]{40}", args.revision or "")):
        raise ValueError("Use local model weights or specify official Qwen base and full pinned --revision")
    # Training dependencies are optional and installed on operator-owned hardware.
    import torch
    from datasets import Dataset
    from transformers import AutoModelForCausalLM, AutoTokenizer, Trainer, TrainingArguments, DataCollatorForSeq2Seq
    from peft import LoraConfig, TaskType, get_peft_model
    opts = dict(trust_remote_code=False, local_files_only=is_local)
    if not is_local:
        opts["revision"] = args.revision
    tok = AutoTokenizer.from_pretrained(args.base, **opts)
    tok.padding_side = "right"
    if tok.pad_token is None:
        tok.pad_token = tok.eos_token
    def encode(row):
        prompt = [{"role": "system", "content": SYSTEM + " Response language: " + row["language"]},
                  {"role": "user", "content": row["user"]}]
        prefix = tok.apply_chat_template(prompt, tokenize=True, add_generation_prompt=True)
        ids = tok.apply_chat_template(prompt + [{"role": "assistant", "content": row["assistant"]}], tokenize=True, add_generation_prompt=False)
        if ids[:len(prefix)] != prefix or len(ids) > 512 or len(ids) <= len(prefix):
            raise ValueError("Chat template prefix mismatch or training example too long")
        return dict(input_ids=ids, attention_mask=[1]*len(ids), labels=[-100]*len(prefix)+ids[len(prefix):])
    train_set = Dataset.from_list([encode(row) for row in train])
    valid_set = Dataset.from_list([encode(row) for row in valid])
    use_bf16 = torch.cuda.is_available() and torch.cuda.is_bf16_supported()
    model = AutoModelForCausalLM.from_pretrained(args.base, torch_dtype=torch.bfloat16 if use_bf16 else torch.float32, **opts)
    model.config.use_cache = False
    model = get_peft_model(model, LoraConfig(task_type=TaskType.CAUSAL_LM, r=8, lora_alpha=16, lora_dropout=0.05, target_modules=["q_proj","k_proj","v_proj","o_proj"]))
    model.print_trainable_parameters()
    params = TrainingArguments(output_dir=str(args.output/"checkpoints"), num_train_epochs=2, per_device_train_batch_size=1,
        per_device_eval_batch_size=1, gradient_accumulation_steps=8, learning_rate=1e-4, logging_steps=1,
        save_strategy="no", report_to=[], seed=1330, bf16=use_bf16, use_cpu=not torch.cuda.is_available())
    trainer = Trainer(model=model, args=params, train_dataset=train_set, eval_dataset=valid_set,
        data_collator=DataCollatorForSeq2Seq(tok, padding=True, label_pad_token_id=-100, return_tensors="pt"))
    before = trainer.evaluate()
    trainer.train()
    after = trainer.evaluate()
    trainer.model.save_pretrained(str(args.output/"adapter"))
    tok.save_pretrained(str(args.output/"adapter"))
    (args.output/"validation-loss.json").write_text(json.dumps({"before":before,"after":after,
        "model":args.base,"revision":args.revision,"note":"Tiny synthetic corpus; loss does not demonstrate answer quality or safety."},indent=2))
    if args.merge:
        merged = trainer.model.merge_and_unload()
        merged.config.use_cache = True
        merged.save_pretrained(str(args.output/"merged"), safe_serialization=True)
        tok.save_pretrained(str(args.output/"merged"))
    print("Candidate adapter saved. Evaluate real held-out answers before use.")

if __name__ == "__main__":
    main()
