#!/usr/bin/env bash
# Download one pinned, checksum-verified model and official CPU runtime.
# Run only on an operator-owned x86_64 Linux inference host; not on Android.
# Does not start anything, configure Cloudflare, install packages or use keys.
set -euo pipefail
umask 077

if [[ "$(uname -s)" != Linux || "$(uname -m)" != x86_64 ]]; then
  echo 'This pinned setup supports Linux x86_64 only. See the model host guide for other hosts.' >&2
  exit 1
fi
for c in curl sha256sum stat tar df awk find sort xargs; do
  command -v "$c" >/dev/null || { echo "Missing command: $c" >&2; exit 1; }
done
variant=4b
if [[ "${1:-}" == --small ]]; then variant=small; shift; fi
if [[ $# -gt 1 ]]; then echo "Usage: $0 [--small] [private-model-directory]" >&2; exit 1; fi
script_dir="$(cd -- "$(dirname -- "$0")" && pwd -P)"
repo="$(cd -- "$script_dir/../.." && pwd -P)"
destination="${1:-$HOME/.local/share/veylqon-air/model-host}"
mkdir -p -- "$destination"
destination="$(cd -- "$destination" && pwd -P)"
case "$destination/" in "$repo/"*) echo 'Use model storage outside the VEYLQON Git checkout.' >&2; exit 1 ;; esac
cd -- "$destination"

if [[ "$variant" == small ]]; then
  revision=1c0b5292de5ccd62235595d1557c0d70d46c3d9d
  model_file=Qwen3.5-0.8B-Q4_0.gguf
  model_size=563036064
  model_sha=57d1997790d1744fba5b40a7317df71ea5e2acee28c47e78f0cce39c0703f8cf
  model_url="https://huggingface.co/ggml-org/Qwen3.5-0.8B-GGUF/resolve/$revision/$model_file"
  license_url="https://huggingface.co/Qwen/Qwen3.5-0.8B/resolve/2fc06364715b967f1860aea9cf38778875588b17/LICENSE"
  license_file=Qwen3.5-0.8B-LICENSE
else
  revision=8d43d974efc48399cb58957ad49c8b26bf5a109c
  model_file=Qwen3.5-4B-Q4_K_M.gguf
  model_size=3032091584
  model_sha=217002fa8008ef4fc6d548353a3aebef055a96e6ff8e0e2c0953ef8254a89c14
  model_url="https://huggingface.co/ggml-org/Qwen3.5-4B-GGUF/resolve/$revision/$model_file"
  license_url="https://huggingface.co/Qwen/Qwen3.5-4B/resolve/851bf6e806efd8d0a36b00ddf55e13ccb7b8cd0a/LICENSE"
  license_file=Qwen3.5-LICENSE
fi
release=b13681
runtime_tar="llama-$release-bin-ubuntu-x64.tar.gz"
runtime_size=24819567
runtime_sha=1d016eb3f2836426cbc9460136f80ae291d3780bd240757db7f193b89773ed47
runtime_url="https://github.com/ggml-org/llama.cpp/releases/download/$release/$runtime_tar"
runtime_dir="llama-$release"
manifest="$runtime_dir.files.sha256"

verify(){
  local file="$1" size="$2" hash="$3"
  [[ -f "$file" && ! -L "$file" && "$(stat -c %s -- "$file")" == "$size" ]] || { echo "Unexpected file size or type: $file" >&2; return 1; }
  printf '%s  %s\n' "$hash" "$file" | sha256sum --check -
}
download(){
  local url="$1" file="$2" size="$3" hash="$4"
  if [[ -e "$file" || -L "$file" ]]; then
    verify "$file" "$size" "$hash"
    return
  fi
  local partial="$file.part" present=0 available
  if [[ -e "$partial" || -L "$partial" ]]; then
    [[ -f "$partial" && ! -L "$partial" ]] || { echo "Unexpected partial file: $partial" >&2; exit 1; }
    present="$(stat -c %s -- "$partial")"
    (( present <= size )) || { echo "Unexpected partial size: $partial" >&2; exit 1; }
  fi
  available="$(df -Pk -- . | awk 'END {print $4}')"
  # Allow at least 256 MiB of spare space for runtime extraction and filesystem overhead.
  (( available >= (size-present+1023)/1024 + 262144 )) || { echo 'Insufficient private model storage.' >&2; exit 1; }
  if (( present < size )); then
    curl --fail --location --proto '=https' --proto-redir '=https' --retry 2 \
      --connect-timeout 30 --max-time 7200 --max-filesize "$size" \
      --continue-at - --output "$partial" "$url"
  fi
  verify "$partial" "$size" "$hash"
  mv -- "$partial" "$file"
}

download "$model_url" "$model_file" "$model_size" "$model_sha"
download "$license_url" "$license_file" 11544 bbedc3fda3305820b977265f01b8619d87570a6739de3a5582c3464840f1e57a
if [[ -d "$runtime_dir" && ! -L "$runtime_dir" && -f "$manifest" && ! -L "$manifest" ]]; then
  sha256sum --check --quiet "$manifest"
  [[ -x "$runtime_dir/llama-server" ]] || { echo 'Pinned launcher unavailable.' >&2; exit 1; }
elif [[ -e "$runtime_dir" || -L "$runtime_dir" || -e "$manifest" || -L "$manifest" ]]; then
  echo 'Partial runtime installation exists. Inspect it before retrying; it was not overwritten.' >&2
  exit 1
else
  download "$runtime_url" "$runtime_tar" "$runtime_size" "$runtime_sha"
  work="$(mktemp -d .llama-extract.XXXXXXXX)"
  trap 'rm -rf -- "$work"' EXIT
  tar -xzf "$runtime_tar" -C "$work"
  [[ -x "$work/$runtime_dir/llama-server" ]] || { echo 'Unexpected runtime archive.' >&2; exit 1; }
  mv -- "$work/$runtime_dir" "$runtime_dir"
  find "$runtime_dir" -type f -print0 | sort -z | xargs -0 sha256sum > "$manifest"
  rm -- "$runtime_tar"
fi
cat <<RESULT
Verified private model storage:
  $destination/$model_file
  $destination/$runtime_dir/llama-server
The model and runtime are local-only, not part of the AIR APK or Git.
No service has been started. See docs/VEYLQON-AIR-LOCAL-MODEL.md.
RESULT
