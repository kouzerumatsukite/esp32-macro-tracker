#!/usr/bin/env node
// A FamiTracker module as a project file, the same as opening it in the tracker.
//   node tools/convert-ftm.mjs MODULE.ftm OUT.json [song number, from 1]
import {readFileSync, writeFileSync} from 'node:fs';
import {readFamiTracker, famiTrackerProject} from '../dist/ftm-import.mjs';
import {compactProject, tidyJSON} from '../dist/project-file.mjs';
const [input, output, song = 1] = process.argv.slice(2);
if (!output) {console.error('node tools/convert-ftm.mjs MODULE.ftm OUT.json [song number]'); process.exit(1);}
const module = readFamiTracker(new Uint8Array(readFileSync(input))), {project, notes} = famiTrackerProject(module, song - 1);
writeFileSync(output, tidyJSON(compactProject(project)) + '\n');
console.log([project.name, project.voiceCount + ' voices', project.patterns.length + ' patterns', project.macros.length + ' macros', ...notes].join(' · '));
