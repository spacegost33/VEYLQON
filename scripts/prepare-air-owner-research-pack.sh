#!/usr/bin/env bash
# Developer research only. Obtain model-license clearance and calibration before distribution.
# Explicitly run by developer; downloads public weights, no user audio or credentials.
set -euo pipefail
umask 077
out=${1:-"$PWD/VEYLQON-AIR-owner-research.zip"}
[[ "$out" = /* ]] || out="$PWD/$out"
[[ ! -e "$out" ]] || { printf 'Output already exists: %s\n' "$out" >&2; exit 1; }
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
curl --fail --location --retry 2 --proto '=https' -o campplus.onnx 'https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx'
curl --fail --location --retry 2 --proto '=https' -o whisper-tiny.tar.bz2 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-whisper-tiny.tar.bz2'
printf '%s\n' '98daf9bcf1c8abf3db374fec4c27a5eda7c58705bb3f180d057b085a72a88bb5  campplus.onnx' 'c46116994e539aa165266d96b325252728429c12535eb9d8b6a2b10f129e66b1  whisper-tiny.tar.bz2' | sha256sum -c -
tar xjf whisper-tiny.tar.bz2 --strip-components=1   sherpa-onnx-whisper-tiny/tiny-decoder.int8.onnx   sherpa-onnx-whisper-tiny/tiny-encoder.int8.onnx   sherpa-onnx-whisper-tiny/tiny-tokens.txt
printf '%s\n' 'd2fece8dd42771f1df975c6c0445770d0c292bf7547c2cae04a6c0cc57540925  tiny-decoder.int8.onnx' 'd24fb083ae3b1041fc24e97971d60e280c9342201fbb67b0ab428a8b4a51a434  tiny-encoder.int8.onnx' 'b34b360dbb493e781e479794586d661700670d65564001f23024971d1f2fa126  tiny-tokens.txt' | sha256sum -c -
zip -0 -q "$work/models.zip" campplus.onnx tiny-decoder.int8.onnx tiny-encoder.int8.onnx tiny-tokens.txt
unzip -tq "$work/models.zip"
mv -n "$work/models.zip" "$out"
[[ ! -e "$work/models.zip" ]] || { echo 'Output appeared; refusing overwrite.' >&2; exit 1; }
printf 'Research pack prepared: %s\n' "$out"
