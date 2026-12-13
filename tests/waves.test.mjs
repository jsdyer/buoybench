import {test} from 'node:test';
import assert from 'node:assert/strict';
import {selectWaves} from '../web/wave-model.mjs';
test('Zero measurements count, unmatched forecasts and missing locations stay out',()=>{
  const runs=[0,1,null].map((measured,i)=>({run:'2026-11-30T12:00:00Z',stations:{a:{leads:{24:{prediction:i?0:2,valid:'2026-12-01T12:00:00Z',measured}}}}}));
  const r=selectWaves(runs,'a',24,'2026-12','12');
  assert.equal(r.bias,.5);assert.equal(r.miss,1.5);
  assert.equal(r.matched.length,2);
  assert.equal(selectWaves(runs,'a',24,'2026-11').matched.length,0);
  assert.equal(selectWaves(runs,'b',24).miss,null);
});
