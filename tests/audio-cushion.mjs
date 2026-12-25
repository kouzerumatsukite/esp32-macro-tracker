import assert from 'node:assert/strict';
import {AudioCushion} from '../dist/audio-buffer.mjs';

const stream={underruns:0};
const desktop=new AudioCushion(false), phone=new AudioCushion(true);
assert.equal(desktop.lookahead(stream),.25);
assert.equal(phone.lookahead(stream),.75);
assert.equal(phone.lookahead(stream,true),3,'hidden playback keeps three seconds');

stream.underruns=1;
assert.equal(desktop.lookahead(stream),.5,'a dropout doubles the cushion');
assert.equal(stream.underruns,0,'each dropout counts once');
assert.equal(desktop.lookahead(stream),.5,'and it stays without another one');
for(let i=0;i<6;i++){stream.underruns=1;desktop.lookahead(stream);}
assert.equal(desktop.lookahead(stream),1.5,'up to 1.5 seconds');
stream.underruns=2;
assert.equal(phone.lookahead(stream,true),3);
assert.equal(phone.lookahead(stream),1.5,'dropouts while hidden count too');
console.log('PASS: audio cushion sizes, growth, limit and hidden playback');
