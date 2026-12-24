#!/usr/bin/env bash
# Build the bare-metal ESP8266 player.   ./build.sh [song.json ...]
# No songs given: every built-in example. Options: OUTPUT_DAC=1  VOLUME=100  FLASH_MHZ=80|40  OLED=0
# Needs node, esptool, and xtensa-lx106-elf-gcc (apt: gcc-xtensa-lx106, or the one from the Arduino ESP8266 core).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; out="${OUT_DIR:-$here/build}"
cc="${XTENSA_CC:-xtensa-lx106-elf-gcc}"
mkdir -p "$out"
node "$here/tools/songs-to-c.mjs" "$out" "$@"
flags=(-Os -std=gnu11 -Wall -Wextra -mlongcalls -mtext-section-literals -ffreestanding -fno-builtin -fno-tree-loop-distribute-patterns
  -ffunction-sections -fdata-sections -I"$here/src"
  -DOUTPUT_DAC="${OUTPUT_DAC:-0}" -DVOLUME="${VOLUME:-100}" -DFLASH_MHZ="${FLASH_MHZ:-80}" -DOLED="${OLED:-1}" -DRAIN="${RAIN:-2}" -DOLED_KHZ="${OLED_KHZ:-400}")
for f in boot main audio encode oled oled_port font; do "$cc" "${flags[@]}" -c "$here/src/$f.c" -o "$out/$f.o"; done
"$cc" "${flags[@]}" -O2 -c "$here/src/player.c" -o "$out/player.o"
"$cc" "${flags[@]}" -c "$out/songs.c" -o "$out/songs.o"
"$cc" -nostdlib -mlongcalls -Wl,--gc-sections -Wl,-Map="$out/player.map" -T "$here/src/rom_addresses.ld" -T "$here/src/player.ld" \
  "$out"/{boot,main,audio,encode,oled,oled_port,font,player,songs}.o -lgcc -o "$out/player.elf"
esptool=esptool; command -v esptool >/dev/null || esptool=esptool.py
# esptool 5 renamed its options
if [[ "$("$esptool" version 2>/dev/null)" =~ v?5\.[0-9] ]]; then image=(--flash-mode dio --flash-freq 40m --flash-size 4MB)
else image=(--flash_mode dio --flash_freq 40m --flash_size 4MB); fi
"$esptool" --chip esp8266 elf2image "${image[@]}" -o "$out/player-" "$out/player.elf" >/dev/null
# One file for address 0: 64 KiB with the RAM part, then the flash-mapped part.
node -e '
const fs = require("fs"), [a, b, out] = process.argv.slice(1), image = Buffer.alloc(0x10000 + fs.statSync(b).size, 255);
fs.readFileSync(a).copy(image); fs.readFileSync(b).copy(image, 0x10000); fs.writeFileSync(out, image);
console.log("\n" + out + "  " + (image.length / 1024).toFixed(0) + " KB, flash it at 0x0");' "$out/player-0x00000.bin" "$out/player-0x10000.bin" "$out/tracker8266.bin"
"${cc%gcc}size" -A "$out/player.elf" | awk '/^\.(text|irom0|data|bss)/ {printf "  %-12s %7d B\n", $1, $2}'
