// node esp32/tests/registers.mjs path/to/esp-idf   (v5.1; needs only its components folder, and gcc)
import {spawnSync} from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import {fileURLToPath} from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), idf = process.argv[2] || process.env.IDF_PATH;
if (!idf) { console.log('no ESP-IDF given: nothing compared'); process.exit(0); }
const parts = path.join(idf, fs.existsSync(path.join(idf, 'components')) ? 'components' : ''), out = fs.mkdtempSync(path.join(os.tmpdir(), 'registers-'));
let failed = false;
// The three small headers that the register headers take from other components.
fs.writeFileSync(path.join(out, 'esp_assert.h'), ''); fs.writeFileSync(path.join(out, 'sdkconfig.h'), '');
fs.writeFileSync(path.join(out, 'esp_bit_defs.h'), '#pragma once\n#define BIT(n) (1UL << (n))\n' + Array.from({length: 64}, (_, i) => `#define BIT${i} (1U${i < 32 ? "" : "L"}L << ${i})\n`).join(''));
for (const chip of ['C3', 'S3', 'C6', 'H2', 'S2'])
  for (const option of ['OUTPUT_DAC=0', 'OUTPUT_DAC=1', ...(chip === 'S3' ? ['STEREO=1'] : [])]) {
    const name = 'esp32' + chip.toLowerCase(), program = path.join(out, name + option);
    const built = spawnSync(process.env.CC || 'gcc', ['-std=gnu11', '-O1', '-w', '-DREGISTER_TEST', '-DESP32=1', '-DOUTPUT_IDAC=0', `-DCHIP_${chip}=1`, '-D' + option,
      '-I' + path.join(here, '../src'), '-I' + path.join(here, '../../esp8266/src'), '-I' + path.join(parts, 'soc', name, 'include'), '-I' + path.join(parts, 'soc/include'),
      '-I' + out, path.join(here, 'registers.c'), '-o', program], {encoding: 'utf8'});
    if (built.status) { console.error(built.stderr.slice(0, 3000)); failed = true; continue; }
    const run = spawnSync(program, {encoding: 'utf8'}); process.stdout.write(run.stdout);
    if (run.status) failed = true;
  }
fs.rmSync(out, {recursive: true});
process.exit(failed ? 1 : 0);
