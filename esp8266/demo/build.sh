#!/usr/bin/env bash
# Build a demo for the ESP8266: esp8266/demo/build.sh [neon-tail|overture]   ->  build/NAME-demo.bin, flash it at 0x0
# PC=1 builds build/NAME/host instead: host VIDEO SOUND PLANES. The pictures come from the demo's gen.py (python3 with numpy, opencv, cairocffi).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; src="$here/../src"; name="${1:-neon-tail}"; demo="$here/$name"
case "$name" in neon-tail) song="Neon Tail";; overture) song="Overture for a Small Fox";; *) echo "no demo called $name" >&2; exit 1;; esac
top="${OUT_DIR:-$here/build}"; out="$top/$name"; mkdir -p "$out"
(cd "$here" && node -e 'import("../tools/songs-to-c.mjs").then(async({builtInSongs})=>{const s=(await builtInSongs()).find(s=>s.name===process.argv[2]);require("fs").writeFileSync(process.argv[1],JSON.stringify(s));})' "$out/song.json" "$song")
SIDES=1 node "$here/../tools/songs-to-c.mjs" "$out" "$out/song.json"
[ -f "$out/art.c" ] && [ -z "$(find "$demo" "$here/build.sh" -newer "$out/art.c" ! -name '*.c' ! -name '*.h' -print -quit)" ] || PYTHONDONTWRITEBYTECODE=1 python3 "$demo/gen.py" "$out" "$out/song.json"
if [ "${PC:-0}" = 1 ]; then
  gcc -O2 -g -Wall -Wextra ${SANITIZE:+-fsanitize=address,undefined} -I"$demo" -I"$here" -I"$src" -I"$out" -o "$out/host" "$here"/{host,sync,quant}.c "$demo/scenes.c" "$out"/{art,songs}.c "$src"/{player,font}.c
  exit
fi
cc="${XTENSA_CC:-xtensa-lx106-elf-gcc}"
flags=(-O2 -std=gnu11 -Wall -Wextra -mlongcalls -mtext-section-literals -ffreestanding -fno-builtin -fno-tree-loop-distribute-patterns
  -ffunction-sections -fdata-sections -I"$demo" -I"$here" -I"$src" -I"$out"
  -DTRACKER_SCRATCH_START=0 -DQUAD=0 -DSTEREO=0 -DOUTPUT_DAC=0 -DPDM_TABLE=1 -DVOLUME="${VOLUME:-100}" -DFLASH_MHZ="${FLASH_MHZ:-80}" -DOLED=1 ${GREY_SPI_DIV:+-DGREY_SPI_DIV="$GREY_SPI_DIV"} ${GREY_PLANE_US:+-DGREY_PLANE_US="$GREY_PLANE_US"} ${GREY_BITS:+-DGREY_BITS="$GREY_BITS"})
objects=()
for f in "$src"/{boot,audio,encode,oled,oled_port,font,player}.c "$here"/{main,sync,quant,grey}.c "$demo/scenes.c" "$out"/{art,songs}.c; do
  o="$out/$(basename "$f" .c).o"; "$cc" "${flags[@]}" -c "$f" -o "$o"; objects+=("$o"); done
# The player's memory map, and the instruction RAM that is left over for whole words.
sed 's/^  \.irom0\.text/  .spare (NOLOAD) : ALIGN(4) { *(.spare) } >iram : bss\n&/' "$src/player.ld" > "$out/demo.ld"
"$cc" -nostdlib -mlongcalls -Wl,--gc-sections -Wl,-Map="$out/demo.map" -T "$src/rom_addresses.ld" -T "$out/demo.ld" "${objects[@]}" -lgcc -o "$out/demo.elf"
esptool=esptool; command -v esptool >/dev/null || esptool=esptool.py
if [[ "$("$esptool" version 2>/dev/null)" =~ v?5\.[0-9] ]]; then image=(--flash-mode dio --flash-freq 40m --flash-size 4MB)
else image=(--flash_mode dio --flash_freq 40m --flash_size 4MB); fi
"$esptool" --chip esp8266 elf2image "${image[@]}" -o "$out/demo-" "$out/demo.elf" >/dev/null
node -e '
const fs = require("fs"), [a, b, out] = process.argv.slice(1), image = Buffer.alloc(0x10000 + fs.statSync(b).size, 255);
fs.readFileSync(a).copy(image); fs.readFileSync(b).copy(image, 0x10000); fs.writeFileSync(out, image);
console.log("\n" + out + "  " + (image.length / 1024).toFixed(0) + " KB, flash it at 0x0");' "$out/demo-0x00000.bin" "$out/demo-0x10000.bin" "$top/$name-demo.bin"
"${cc%gcc}size" -A "$out/demo.elf" | awk '/^\.(text|spare|irom0|data|bss)/ {printf "  %-12s %7d B\n", $1, $2}'
