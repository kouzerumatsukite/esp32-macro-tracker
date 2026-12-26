#!/usr/bin/env bash
# Build the bare-metal ESP32 player.   ./build.sh [song.esptm ...]
# No songs given: every built-in example. Options: STEREO=1 (right side on GPIO27 and 14)  IDAC=1 (internal DAC)  OUTPUT_DAC=1 (I2S module)  VOLUME=100  LED="-DLED_PIN=5 -DLED_ON=0"  OLED=0  PDM_TABLE=0 (1-bit output bit by bit)
# Needs node, esptool, and xtensa-esp32-elf-gcc (from ESP-IDF, PlatformIO or the Arduino ESP32 core).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; shared="$here/../esp8266"; out="${OUT_DIR:-$here/build}"
if ! command -v "${XTENSA32_CC:-xtensa-esp32-elf-gcc}" >/dev/null; then
  for dir in "$HOME"/.platformio/packages/toolchain-xtensa*/bin "$HOME"/.espressif/tools/xtensa-esp*/*/*/bin \
      "$HOME"/.arduino15/packages/esp32/tools/*/*/bin "${LOCALAPPDATA:-/none}"/Arduino15/packages/esp32/tools/*/*/bin; do
    if [ -x "$dir/xtensa-esp32-elf-gcc" ] || [ -x "$dir/xtensa-esp32-elf-gcc.exe" ]; then PATH="$dir:$PATH"; break; fi
  done
fi
cc="${XTENSA32_CC:-xtensa-esp32-elf-gcc}"
mkdir -p "$out"
two=0; for option in "${STEREO:-0}" "${IDAC:-0}" "${OUTPUT_DAC:-0}"; do if [ "$option" = 1 ]; then two=1; fi; done
SIDES=$((1 + two)) node "$shared/tools/songs-to-c.mjs" "$out" "$@"
flags=(-Os -std=gnu11 -Wall -Wextra -mlongcalls -mtext-section-literals -ffreestanding -fno-builtin
  -ffunction-sections -fdata-sections -I"$here/src" -I"$shared/src" -DESP32=1 -DTRACKER_LIBRARY_ONLY="${EMPTY_CATALOG:-0}"
  -DSTEREO="${STEREO:-0}" -DOUTPUT_DAC="${OUTPUT_DAC:-0}" -DPDM_TABLE="${PDM_TABLE:-1}" -DOUTPUT_IDAC="${IDAC:-0}" -DVOLUME="${VOLUME:-$([ "${IDAC:-0}" = 1 ] && echo 100 || echo 250)}" -DOLED="${OLED:-1}" -DRAIN="${RAIN:-2}" -DOLED_KHZ="${OLED_KHZ:-400}" ${LED:-} ${PINS:-})
objects=()
for f in "$here"/src/{boot32,audio32,oled_port32}.c "$shared"/src/{main,files,esptb,encode,oled,font}.c "$out/songs.c"; do
  "$cc" "${flags[@]}" -c "$f" -o "$out/$(basename "$f" .c).o"; objects+=("$out/$(basename "$f" .c).o")
done
"$cc" "${flags[@]}" -DLFS_READONLY -DLFS_NO_MALLOC -DLFS_NO_DEBUG -DLFS_NO_WARN -DLFS_NO_ERROR -DLFS_NO_ASSERT -c "$shared/src/littlefs/lfs.c" -o "$out/lfs.o"
"$cc" "${flags[@]}" -DLFS_NO_MALLOC -c "$shared/src/littlefs/lfs_util.c" -o "$out/lfs_util.o"; objects+=("$out/lfs.o" "$out/lfs_util.o")
"$cc" "${flags[@]}" -O2 -c "$shared/src/player.c" -o "$out/player.o"
"$cc" -nostdlib -mlongcalls -Wl,--gc-sections -Wl,-Map="$out/player.map" -T "$here/src/player32.ld" \
  "${objects[@]}" "$out/player.o" -lgcc -o "$out/player.elf"
esptool=esptool; command -v esptool >/dev/null || esptool=esptool.py
if [[ "$("$esptool" version 2>/dev/null)" =~ v?5\.[0-9] ]]; then image=(--flash-mode dio --flash-freq 40m --flash-size 4MB)
else image=(--flash_mode dio --flash_freq 40m --flash_size 4MB); fi
"$esptool" --chip esp32 elf2image "${image[@]}" -o "$out/app.bin" "$out/player.elf" >/dev/null
# One file for address 0: Espressif's bootloader, the usual Arduino partition table, and the player.
node -e '
const fs = require("fs"), [boot, app, out] = process.argv.slice(1), size = fs.statSync(app).size;
if (size > 0x140000) throw new Error("too many songs: the player does not fit its 1.25 MB partition");
const image = Buffer.alloc(0x10000 + size, 255);
for (const [name, at] of [[boot + "/bootloader.bin", 0x1000], [boot + "/partitions.bin", 0x8000], [boot + "/boot_app0.bin", 0xE000], [app, 0x10000]])
  fs.readFileSync(name).copy(image, at);
fs.writeFileSync(out, image);
console.log("\n" + out + "  " + (image.length / 1024).toFixed(0) + " KB, flash it at 0x0");' "$here/boot" "$out/app.bin" "$out/tracker32.bin"
"${cc%gcc}size" -A "$out/player.elf" | awk '/^\.(iram0|dram0|flash)/ {printf "  %-14s %7d B\n", $1, $2}'
