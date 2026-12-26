#!/usr/bin/env bash
# Build the bare-metal ESP8266 player.   ./build.sh [song.esptm ...]
# No songs given: every built-in example. Options: QUAD=1 (stereo on D7/D6 and S3/S2)  QUAD_TEST=1 (the same, with a hardware test first)  OUTPUT_DAC=1  VOLUME=100  FLASH_MHZ=80|40  OLED=0  PDM_TABLE=0 (1-bit output bit by bit)
# Needs node, esptool, and xtensa-lx106-elf-gcc (apt: gcc-xtensa-lx106, or the one from the Arduino ESP8266 core).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; out="${OUT_DIR:-$here/build}"
cc="${XTENSA_CC:-xtensa-lx106-elf-gcc}"
mkdir -p "$out"
quad="${QUAD:-${QUAD_TEST:-0}}"; two=0; if [ "$quad" = 1 ] || [ "${OUTPUT_DAC:-0}" = 1 ]; then two=1; fi
if [ "${EMPTY_CATALOG:-0}" = 1 ]; then echo "ESP8266 empty library is not supported without explicit mapped scratch ownership" >&2; exit 1; fi
if [ "${QUAD_TEST:-0}" = 1 ]; then set -- "$here/tools/quad-check.json" "$@"; fi   # the sound of the test comes first
SIDES=$((1 + two)) node "$here/tools/songs-to-c.mjs" "$out" "$@"
flags=(-Os -std=gnu11 -Wall -Wextra -mlongcalls -mtext-section-literals -ffreestanding -fno-builtin -fno-tree-loop-distribute-patterns
  -ffunction-sections -fdata-sections -I"$here/src"
  -DTRACKER_SCRATCH_START="${TRACKER_SCRATCH_START:-0}" -DQUAD="$quad" -DSTEREO="$quad" -DQUAD_TEST="${QUAD_TEST:-0}" ${QUAD_DIV:+-DQUAD_DIV="$QUAD_DIV"} -DOUTPUT_DAC="${OUTPUT_DAC:-0}" -DPDM_TABLE="${PDM_TABLE:-1}" -DVOLUME="${VOLUME:-100}" -DFLASH_MHZ="${FLASH_MHZ:-$([ "$quad" = 1 ] && echo 40 || echo 80)}" -DOLED="${OLED:-1}" -DRAIN="${RAIN:-2}" -DOLED_KHZ="${OLED_KHZ:-400}")
audio=(audio); if [ "$quad" = 1 ]; then audio=(audio_quad quad); fi
objects=()
for f in boot main "${audio[@]}" encode files esptb oled oled_port font; do "$cc" "${flags[@]}" -c "$here/src/$f.c" -o "$out/$f.o"; objects+=("$out/$f.o"); done
"$cc" "${flags[@]}" -DLFS_READONLY -DLFS_NO_MALLOC -DLFS_NO_DEBUG -DLFS_NO_WARN -DLFS_NO_ERROR -DLFS_NO_ASSERT -c "$here/src/littlefs/lfs.c" -o "$out/lfs.o"
"$cc" "${flags[@]}" -DLFS_NO_MALLOC -c "$here/src/littlefs/lfs_util.c" -o "$out/lfs_util.o"; objects+=("$out/lfs.o" "$out/lfs_util.o")
name=tracker8266
"$cc" "${flags[@]}" -O2 -c "$here/src/player.c" -o "$out/player.o"
"$cc" "${flags[@]}" -c "$out/songs.c" -o "$out/songs.o"; objects+=("$out/player.o" "$out/songs.o")
if [ "${QUAD_TEST:-0}" = 1 ]; then name=quadtest8266
  "$cc" "${flags[@]}" -c "$here/src/quad_test.c" -o "$out/quad_test.o"; objects+=("$out/quad_test.o")
fi
"$cc" -nostdlib -mlongcalls -Wl,--gc-sections -Wl,-Map="$out/player.map" -T "$here/src/rom_addresses.ld" -T "$here/src/player.ld" \
  "${objects[@]}" -lgcc -o "$out/player.elf"
esptool=esptool; command -v esptool >/dev/null || esptool=esptool.py
# esptool 5 renamed its options
if [[ "$("$esptool" version 2>/dev/null)" =~ v?5\.[0-9] ]]; then image=(--flash-mode dio --flash-freq 40m --flash-size 4MB)
else image=(--flash_mode dio --flash_freq 40m --flash_size 4MB); fi
"$esptool" --chip esp8266 elf2image "${image[@]}" -o "$out/player-" "$out/player.elf" >/dev/null
# One file for address 0: 64 KiB with the RAM part, then the flash-mapped part.
node -e '
const fs = require("fs"), [a, b, out] = process.argv.slice(1), image = Buffer.alloc(0x10000 + fs.statSync(b).size, 255);
fs.readFileSync(a).copy(image); fs.readFileSync(b).copy(image, 0x10000); fs.writeFileSync(out, image);
console.log("\n" + out + "  " + (image.length / 1024).toFixed(0) + " KB, flash it at 0x0");' "$out/player-0x00000.bin" "$out/player-0x10000.bin" "$out/$name.bin"
"${cc%gcc}size" -A "$out/player.elf" | awk '/^\.(text|irom0|data|bss)/ {printf "  %-12s %7d B\n", $1, $2}'
