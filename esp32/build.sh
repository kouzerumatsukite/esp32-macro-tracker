#!/usr/bin/env bash
# Build the bare-metal ESP32 player.   ./build.sh [song.esptm ...]
# CHIP=esp32 (the classic one, if you say nothing), esp32c3, esp32s3, esp32c6, esp32h2 or esp32s2
# No songs given: every built-in example. Options: STEREO=1 (right side on GPIO27 and 14)  IDAC=1 (internal DAC)  OUTPUT_DAC=1 (I2S module)  VOLUME=100  LED="-DLED_PIN=5 -DLED_ON=0"  OLED=0  PDM_TABLE=0 (1-bit output bit by bit)
# Needs node, esptool, and xtensa-esp32-elf-gcc (xtensa-esp32s3-elf-gcc and so on, riscv32-esp-elf-gcc for C3, C6 and H2) from ESP-IDF, PlatformIO or the Arduino ESP32 core.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; shared="$here/../esp8266"; out="${OUT_DIR:-$here/build}"
chip="${CHIP:-esp32}"; letter="${chip#esp32}"
case "$chip" in
  esp32|esp32s2|esp32s3) cc="xtensa-$chip-elf-gcc";;
  esp32c3|esp32c6|esp32h2) cc=riscv32-esp-elf-gcc;;
  *) echo "CHIP is one of esp32 esp32c3 esp32s3 esp32c6 esp32h2 esp32s2" >&2; exit 1;;
esac
cc="${XTENSA32_CC:-$cc}"
if ! command -v "$cc" >/dev/null; then
  for dir in "$HOME"/.platformio/packages/toolchain-{xtensa,riscv32}*/bin "$HOME"/.espressif/tools/{xtensa,riscv32}-esp*/*/*/bin \
      "$HOME"/.arduino15/packages/esp32/tools/*/*/bin "${LOCALAPPDATA:-/none}"/Arduino15/packages/esp32/tools/*/*/bin; do
    if [ -x "$dir/$cc" ] || [ -x "$dir/$cc.exe" ]; then PATH="$dir:$PATH"; break; fi
  done
fi
# RISC-V code, or Xtensa code. The H2 has another sound clock, so its pitches are other numbers.
machine=(-mlongcalls -mtext-section-literals); parts=(boot32 audio32 oled_port32); script=player32.ld; hz=
if [ -n "$letter" ]; then parts=(boot_chips audio_chips audio32 oled_port32); script="$chip.ld"; machine+=("-DCHIP_${letter^^}=1"); fi
if [[ "$chip" = esp32c3 || "$chip" = esp32c6 || "$chip" = esp32h2 ]]; then machine=(-march=rv32imc_zicsr_zifencei -mabi=ilp32 -mno-relax -msmall-data-limit=0 "-DCHIP_${letter^^}=1"); fi
if [ "$chip" = esp32h2 ]; then hz=47619.047619047618; fi
if [ "$chip" != esp32 ] && [ "${IDAC:-0}" != 0 ]; then echo "IDAC is supported only by classic ESP32" >&2; exit 1; fi
if [ "${STEREO:-0}" != 0 ] && [[ "$chip" != esp32 && "$chip" != esp32s3 ]]; then echo "Differential stereo requires classic ESP32 or ESP32-S3" >&2; exit 1; fi
mkdir -p "$out"
two=0; for option in "${STEREO:-0}" "${IDAC:-0}" "${OUTPUT_DAC:-0}"; do if [ "$option" = 1 ]; then two=1; fi; done
AUDIO_HZ="$hz" SIDES=$((1 + two)) node "$shared/tools/songs-to-c.mjs" "$out" "$@"
flags=(-Os -std=gnu11 -Wall -Wextra "${machine[@]}" -ffreestanding -fno-builtin
  -ffunction-sections -fdata-sections -I"$here/src" -I"$shared/src" -DESP32=1 -DTRACKER_LIBRARY_ONLY="${EMPTY_CATALOG:-0}"
  -DSTEREO="${STEREO:-0}" -DOUTPUT_DAC="${OUTPUT_DAC:-0}" -DPDM_TABLE="${PDM_TABLE:-1}" -DOUTPUT_IDAC="${IDAC:-0}" -DVOLUME="${VOLUME:-$([ "${IDAC:-0}" = 1 ] && echo 100 || echo 250)}" -DOLED="${OLED:-1}" -DRAIN="${RAIN:-2}" -DOLED_KHZ="${OLED_KHZ:-400}" ${LED:-} ${PINS:-})
objects=()
for f in "${parts[@]/#/$here/src/}" "$shared"/src/{main,files,esptb,encode,oled,font}.c "$here"/src/{link,pins}.c "$out/songs.c"; do
  f="${f%.c}.c"
  "$cc" "${flags[@]}" -c "$f" -o "$out/$(basename "$f" .c).o"; objects+=("$out/$(basename "$f" .c).o")
done
"$cc" "${flags[@]}" -DLFS_NO_MALLOC -DLFS_NO_DEBUG -DLFS_NO_WARN -DLFS_NO_ERROR -DLFS_NO_ASSERT -c "$shared/src/littlefs/lfs.c" -o "$out/lfs.o"
"$cc" "${flags[@]}" -DLFS_NO_MALLOC -c "$shared/src/littlefs/lfs_util.c" -o "$out/lfs_util.o"; objects+=("$out/lfs.o" "$out/lfs_util.o")
"$cc" "${flags[@]}" -O2 -c "$shared/src/player.c" -o "$out/player.o"
"$cc" -nostdlib "${machine[@]}" -Wl,--gc-sections -Wl,-Map="$out/player.map" -L "$here/src" -T "$here/src/$script" \
  "${objects[@]}" "$out/player.o" -lgcc -o "$out/player.elf"
esptool=esptool; command -v esptool >/dev/null || esptool=esptool.py
mhz=40; if [ "$chip" = esp32s3 ]; then mhz=80; elif [ "$chip" = esp32h2 ]; then mhz=16; fi
if [[ "$("$esptool" version 2>/dev/null)" =~ v?5\.[0-9] ]]; then image=(--flash-mode dio --flash-freq "${mhz}m" --flash-size 4MB)
else image=(--flash_mode dio --flash_freq "${mhz}m" --flash_size 4MB); fi
"$esptool" --chip "$chip" elf2image "${image[@]}" -o "$out/app.bin" "$out/player.elf" >/dev/null
# One file for address 0: Espressif's bootloader, the usual Arduino partition table, and the player.
node "$here/tools/merge-image.mjs" "$chip" "$here/boot" "$out/app.bin" "$out/tracker32$letter.bin"
"${cc%gcc}size" -A "$out/player.elf" | awk '/^\.(iram0|dram0|flash)/ {printf "  %-14s %7d B\n", $1, $2}'
