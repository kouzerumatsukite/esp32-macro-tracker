import assert from 'node:assert/strict';
import {starterProject, newClock, advanceSong, clockAtSongRow, transportTimeline} from '../dist/engine.mjs';
import {theLongWayHome} from '../dist/claude-song.mjs';
for (let project of [starterProject(),theLongWayHome()]) {
  for (const tempo of [150,215,32]) {
    project={...project,tempo};
    const timeline=transportTimeline(project);
    const c=newClock();
    const checkpoints=new Set([0,Math.floor(timeline.rows.length/3),timeline.rows.length-1,...timeline.starts]);
    let i=0;
    for (let tick=0;tick<timeline.ticks;tick++){
      const f=advanceSong(c,project);
      if (f.frameInRow!==0) continue;
      const row=timeline.rows[i];
      assert.equal(row.tick,f.tick);
      assert.equal(row.row,f.row);
      assert.equal(row.orderIndex,f.orderIndex);
      if (checkpoints.has(i)) {
        const seek=clockAtSongRow(project,project.framesPerRow,row.orderIndex,row.row);
        assert.deepEqual(advanceSong(seek,project),f);
      }
      i++;
    }
    assert.equal(i,timeline.rows.length);
  }
}
console.log('PASS: exact seek across all order entries, repeated patterns and fractional tempo, carrying macro state');
