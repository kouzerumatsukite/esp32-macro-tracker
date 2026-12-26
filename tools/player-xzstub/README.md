# Vendored ESPemu xz stub source

The C, header, linker script, Makefile and host-test files are verbatim from
[ESPemu commit 36cf93e187708d45432b8f45af5c003bf91d7c97](https://github.com/kouzerumatsukite/espemu/tree/36cf93e187708d45432b8f45af5c003bf91d7c97/tools/xzstub).
Copyright (c) 2026 digitake and contributors, MIT (LICENSE).
The bundled `dist/player-flash-xz-stub.mjs` is the exact upstream generated
machine code, with only JavaScript export/attribution changes. The adapted
embed.py regenerates it as an ES module. Build with:

    make -C tools/player-xzstub
    python3 tools/player-xzstub/embed.py

Requires the Xtensa LX106 compiler and binutils. Host decoder test:

    make -C tools/player-xzstub host-test

The tracker intentionally uses strict mode only: no skipped sectors, no
flash scan, no full-chip erase. Readback of each programmed sector plus
stream CRC is checked as described in the upstream README. Do not use the
stub for unverified partition writes.
