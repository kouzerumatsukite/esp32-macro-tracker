#!/usr/bin/env bash
# Builds for the chip, runs all three minutes in the emulator and checks what a real panel would show:
#   ESPEMU=/path/to/esp8266emu ./chip.sh          (takes about 6 minutes)
# ESPEMU must be built from github.com/kouzerumatsukite/espemu with espemu-log-the-panel.patch: it writes every byte for the panel to olog.bin.
set -euo pipefail; cd "$(dirname "$0")"; mkdir -p out
[ -x "${ESPEMU:?set ESPEMU to the emulator, with its full path}" ] || { echo "no emulator at $ESPEMU" >&2; exit 1; }
OUT_DIR="$PWD/out" ../../build.sh overture; gcc -O2 -o out/beam beam.c -lm
cd out; python3 -c "
b=open('overture-demo.bin','rb').read(); open('flash.bin','wb').write(b+b'\xff'*(4194304-len(b)))"; rm -f olog.bin uart.txt
"$ESPEMU" --flash flash.bin --no-stdin --speed 0 --max-seconds "${SECONDS_TO_RUN:-181}" --uart-log uart.txt --ssd1306-out oled.ppm --ssd1306-sda 13 --ssd1306-scl 12 >/dev/null 2>&1 || true
[ -s olog.bin ] || { echo "the emulator wrote no olog.bin: is the patch in?" >&2; exit 1; }
for hz in 102 105 112; do echo "panel at $hz Hz: $(./beam olog.bin $hz 2 $((${SECONDS_TO_RUN:-181}-3)) beam.bin)"; done
tr -d '\r' < uart.txt | grep pictures | grep -oE "pictures [0-9]+/s|[(][0-9]+ late|picture [0-9]+|gaps [0-9]+" | awk '/pictures/{p[$2]++} /late/{gsub("[(]","");l+=$1} /^picture /{if($2>m)m=$2} /gaps/{g=$2} END{for(i in p)print p[i]" reports with "i" pictures"; print l+0" late planes, slowest picture "m" us of 30000, "g+0" gaps in the sound"}'
