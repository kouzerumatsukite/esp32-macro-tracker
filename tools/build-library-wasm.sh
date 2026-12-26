#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
out="${1:-dist/library-image.wasm}"
src=esp8266/src
"${CLANG:-clang}" --target=wasm32 -Os -std=c11 -ffreestanding -fno-builtin -nostdlib \
  -Itools/library-wasm -I"$src" -DLFS_NO_MALLOC -DLFS_NO_ASSERT -DLFS_NO_DEBUG -DLFS_NO_WARN -DLFS_NO_ERROR \
  tools/library-image.c tools/library-wasm/libc.c "$src/esptb.c" "$src/littlefs/lfs.c" "$src/littlefs/lfs_util.c" \
  -Wl,--no-entry -Wl,--export-memory -Wl,--initial-memory=2097152 -Wl,--max-memory=2097152 \
  -Wl,--export=library_input -Wl,--export=library_image -Wl,--export=library_size \
  -Wl,--export=library_init -Wl,--export=library_append -Wl,--export=library_used -Wl,--export=library_finish -o "$out"
