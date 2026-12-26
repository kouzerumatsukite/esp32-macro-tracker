#!/usr/bin/env node
// Song files for a LittleFS partition, the same as Export → Song for the chip in the tracker.
//   node esp8266/tools/song-files.mjs OUT_DIR a.esptm b.esptm    writes OUT_DIR/a.esptb, OUT_DIR/b.esptb
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {basename, join} from 'node:path';
import {songFile} from '../../dist/song-data.mjs';

const [outDir, ...files] = process.argv.slice(2);
if (!files.length) {console.error('usage: song-files.mjs OUT_DIR song.esptm ...'); process.exit(1);}
mkdirSync(outDir, {recursive: true});
for (const file of files) {
  const bytes = songFile(JSON.parse(readFileSync(file, 'utf8'))), name = basename(file).replace(/\.(esptm|json)$/i, '') + '.esptb';
  writeFileSync(join(outDir, name), bytes);
  console.log((bytes.length / 1024).toFixed(1).padStart(6) + ' KB  ' + name);
}
