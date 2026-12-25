#!/usr/bin/env bash
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
: "${ANDROID_HOME:?Set ANDROID_HOME}"
: "${ANDROID_NDK_HOME:?Set ANDROID_NDK_HOME to NDK 27.1.12297006}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
python "$here/scripts/prepare-air-wake.py" --out "$work/wake"
mkdir -p "$here/app/libs" "$here/app/src/main/assets/air-kws" "$here/app/src/main/assets/third-party" "$here/app/src/main/jniLibs/arm64-v8a"
cp "$work/wake/sherpa-onnx.aar" "$here/app/libs/"
cp "$work/wake/"{encoder.onnx,decoder.onnx,joiner.onnx,tokens.txt,keywords.txt,keywords-bare.txt,model-readme.txt} "$here/app/src/main/assets/air-kws/"
cp "$work/wake/"{sherpa-license.txt,onnx-license.txt,onnx-notices.txt} "$here/app/src/main/assets/third-party/"
if [ ! -e "$here/app/src/main/assets/air-voice" ]; then
  python "$here/scripts/prepare-air-voice.py" --out "$here/app/src/main/assets/air-voice"
fi
curl -fL --retry 2 --max-time 180 https://codeload.github.com/ggml-org/llama.cpp/tar.gz/refs/tags/b13681 -o "$work/llama.tar.gz"
echo 'a0fab4a8b5beef0e96a28581ea3a7726c732e956fa7c5b10256678d11bfe85b8  '"$work/llama.tar.gz" | sha256sum -c -
mkdir "$work/llama";tar xzf "$work/llama.tar.gz" --strip-components=1 -C "$work/llama"
cp "$work/llama/LICENSE" "$here/app/src/main/assets/third-party/llama-cpp-LICENSE"
cmake="$ANDROID_HOME/cmake/3.22.1/bin/cmake"
"$cmake" -S "$here/app/src/main/cpp" -B "$work/build" -G Ninja -DCMAKE_MAKE_PROGRAM="$ANDROID_HOME/cmake/3.22.1/bin/ninja" -DCMAKE_TOOLCHAIN_FILE="$ANDROID_NDK_HOME/build/cmake/android.toolchain.cmake" -DANDROID_ABI=arm64-v8a -DANDROID_PLATFORM=android-26 -DANDROID_STL=c++_static -DCMAKE_BUILD_TYPE=Release -DAIR_LLAMA_SOURCE="$work/llama"
"$cmake" --build "$work/build" -j 4
cp "$work/build/libair_local.so" "$here/app/src/main/jniLibs/arm64-v8a/"
"${ANDROID_NDK_HOME}/toolchains/llvm/prebuilt/linux-x86_64/bin/llvm-strip" --strip-unneeded "$here/app/src/main/jniLibs/arm64-v8a/libair_local.so"
