#!/usr/bin/env bash
# Reproduce the shipped RGBA frames from the approved 1254x1254 Silk atlas
# supplied in the VEYLQON-AIR-Silk-Beta package. Requires ImageMagick 7.
set -euo pipefail
atlas=${1:?Provide the approved Silk-Sprite-Atlas.png}
out=${2:-assets/lumen}
test "$(magick identify -format '%wx%h' "$atlas")" = 1254x1254
mkdir -p "$out"
for i in $(seq 0 8); do
  x=$((i%3*418))
  y=$((i/3*418))
  n=$(printf '%02d' "$i")
  magick "$atlas" -crop "418x418+$x+$y" +repage -resize 236x236 -background none -gravity center -extent 256x256 "PNG32:$out/lumen_${n}.png"
done
