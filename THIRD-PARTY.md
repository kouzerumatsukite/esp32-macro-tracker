# Credits and other licences

## Start-up code of the ESP8266 and ESP32 players

From [Minespclone](https://github.com/kouzerumatsukite/Minespclone), Copyright (c) 2026 Kouzerumatsukite, and [nosdk8266](https://github.com/cnlohr/nosdk8266), Copyright (c) 2016 CNLohr, both under the MIT License:

> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.

## LittleFS

`esp8266/src/littlefs/` is [LittleFS](https://github.com/littlefs-project/littlefs) 2.9.3, unchanged, under the BSD 3-Clause License. It is also part of the firmware images on the website.

> Copyright (c) 2022, The littlefs authors.
> Copyright (c) 2017, Arm Limited. All rights reserved.
>
> Redistribution and use in source and binary forms, with or without modification,
> are permitted provided that the following conditions are met:
>
> -  Redistributions of source code must retain the above copyright notice, this
>    list of conditions and the following disclaimer.
> -  Redistributions in binary form must reproduce the above copyright notice, this
>    list of conditions and the following disclaimer in the documentation and/or
>    other materials provided with the distribution.
> -  Neither the name of ARM nor the names of its contributors may be used to
>    endorse or promote products derived from this software without specific prior
>    written permission.
>
> THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
> ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
> WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
> DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR
> ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
> (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
> LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON
> ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
> (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
> SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

## ESP32 bootloader

`esp32/boot/` holds binaries from Espressif's [arduino-esp32](https://github.com/espressif/arduino-esp32) 2.0.17 and [ESP-IDF](https://github.com/espressif/esp-idf). The bootloader is under the [Apache License 2.0](LICENSES/Apache-2.0.txt), Copyright Espressif Systems (Shanghai) Co. Ltd. They are also part of the ESP32 firmware images on the website.

`bootloader-c3.bin`, `-s3`, `-c6`, `-h2` and `-s2` are ESP-IDF 5.1's bootloaders from Espressif's [esp32-arduino-libs](https://github.com/espressif/esp32-arduino-libs) (branch `idf-release/v5.1`), made into images with esptool. Same licence and copyright.

## Plugins

Plugins are separate programs with their own licenses. The tracker does not contain them. [esp32-macro-tracker-ftm](https://github.com/kouzerumatsukite/esp32-macro-tracker-ftm), which opens FamiTracker modules, is under the GNU GPL, version 3 or later.
