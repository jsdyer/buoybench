import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildPairs,selection,link,atOffset,demo,other,pacific} from '../web/sea-model.mjs';

const edition=JSON.parse(readFileSync(new URL('../web/data/seas.json',import.meta.url)));
const index=buildPairs(edition);

test('Atlantic readings match on speed and direction, with different heights and earlier conditions',()=>{
  const pair=index.pairs.get(demo);
  assert.equal(pair.direction,true);
  assert.deepEqual([pair.a.wind,pair.b.wind,pair.a.dir,pair.b.dir],[42.5,42.5,282,282]);
  assert.deepEqual([pair.a.wave,pair.b.wave,pair.gap],[3.9,7.5,3.6]);
  assert.deepEqual(atOffset(pair,6).map(x=>x.wind),[46.4,72.4]);
  assert.equal(index.pairs.get(other).gap,5.6);
  assert.equal(index.pairs.get(pacific).clock,true);
  assert.equal(index.pairs.get(pacific).gap,1.1);
  for(const id of [demo,other,pacific])for(let i=0;i<=6;i++){
    for(const x of atOffset(index.pairs.get(id),i))assert.ok(edition.archived[x.revision]);
  }
});

test('each retained pair round trips and shares a site, source speed, and two valid heights',()=>{
  assert.equal(index.pairs.size,5162);
  for(const pair of index.pairs.values()){
    assert.equal(pair.a.id,pair.b.id);
    assert.equal(pair.a.wind,pair.b.wind);
    assert.ok(Number.isFinite(pair.a.wind)&&Number.isFinite(pair.a.wave)&&Number.isFinite(pair.b.wave));
    assert.ok(pair.a.time<pair.b.time);
    const filter=pair.direction?'direction':pair.clock?'clock':'speed';
    const p=new URL(link(pair,6,filter),'https://coolcode.ca/buoybench/');
    const restored=selection(index,p.searchParams);
    assert.equal(restored.pair.key,pair.key);assert.equal(restored.back,6);assert.equal(restored.filter,filter);
  }
});

test('absent earlier hours are blank, zero is valid, and similar rounded winds do not match',()=>{
  const data={stations:{1:'One',2:'Two'},rows:[
    ['1','202612010005',0,null,0],['1','202612020005',0,null,2],['1','202612030005',.01,270,0],
    ['2','202612040005',0,270,0],['1','202612050005',0,0,null],['1','202612060005',null,0,0]
  ]};
  const d=buildPairs(data);
  assert.equal(d.pairs.size,1);
  const view=selection(d,new URLSearchParams('sea=missing&before=-1&with=direction'));
  assert.equal(view.fallback,true);assert.equal(view.filter,'speed');assert.equal(view.back,0);
  assert.equal(view.pair.gap,2);
  assert.deepEqual(atOffset(view.pair,1).map(x=>x.wave),[null,null]);
  assert.throws(()=>atOffset(view.pair,7));
  data.rows.push(data.rows[0]);
  assert.throws(()=>buildPairs(data));
});
