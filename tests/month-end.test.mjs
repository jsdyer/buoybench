import {test} from 'node:test';
import assert from 'node:assert/strict';
import {areaNames,fileLinks,report,stamp} from '../web/month-end-model.mjs';

const name='20261231T235135.005Z_MSC_MarineWeather_m0000011_en.xml';
const file={domain:'atlantic',language:'en',area:'Lurcher',areaId:'m0000011',
  sha256:'f'.repeat(64),path:'2026-12/'+'f'.repeat(64)+'.xml.txt',
  source:'https://dd.weather.gc.ca/20261231/WXO-DD/marine_weather/atlantic/23/'+name};

test('preserves impossible days in issued timestamps, even around leap years',()=>{
  assert.equal(stamp('202611310000'),'2026-11-31 00:00');
  assert.equal(stamp('202612320000'),'2026-12-32 00:00');
  assert.equal(stamp('202702290000'),'2027-02-29 00:00');
  assert.equal(stamp('202802290000'),'2028-02-29 00:00');
  assert.equal(stamp('20280230000000'),'2028-02-30 00:00:00');
});

test('limits downloads to the selected month and the exact checksum and source',()=>{
  assert.deepEqual(fileLinks('2026-12',file),{
    href:'./data/month-end/'+file.path,name,source:file.source});
  assert.equal(fileLinks('2027-01',file),null);
  for(const change of [{path:'../'+file.path},{sha256:'0'.repeat(64)},{language:'fr'},
    {source:'javascript:alert(1)'},{source:file.source.replace('ca/','ca.example.org/')},
    {source:file.source+'#'}, {source:file.source.replace('23/', '../')}])
    assert.equal(fileLinks('2026-12',{...file,...change}),null);
});

test('restores a saved filename without inventing an ECCC URL',()=>{
  const sample={...file,source:name,origin:'saved-file'};
  assert.deepEqual(fileLinks('2026-12',sample),{href:'./data/month-end/'+file.path,name,source:null});
  assert.equal(fileLinks('2026-12',{...sample,source:'../'+name}),null);
  assert.equal(fileLinks('2026-12',{...sample,source:file.source}),null);
  assert.equal(fileLinks('2026-12',{...file,source:name}),null);
  const view=report({status:'sample',checked:1,checkedAt:'2027-01-01T20:00:00Z',files:[sample]});
  assert.match(view.detail,/Historical sample/);
});

test('coverage describes all checked files, even with filters, gaps and repeated areas',()=>{
  const month={checked:7,checkedAt:'2027-01-01T01:30:00Z',pending:1,status:'partial',
    files:[file,{...file,language:'fr'},{...file,area:'Halifax Harbour',areaId:'m0000022'}]};
  const view=report(month,'m0000011','en');
  assert.deepEqual(view.files,[file]);
  assert.match(view.summary,/7 XML files checked · 3 affected across 2 areas/);
  assert.match(view.detail,/Partial coverage · 1 coverage gap.+Showing 1 file/);
  assert.match(report({...month,status:'checking'}).detail,/Check in progress/);
  const clean=report({...month,status:'complete',files:[],pending:0});
  assert.equal(clean.files.length,0);
  assert.match(clean.detail,/Check complete/);
});

test('one shared filter for bilingual editions, ordered by the English name',()=>{
  const french={...file,area:'Le Lurcher',language:'fr'};
  const files=[file,{...file,area:'Lighthouse',areaId:'m0000001'},french];
  assert.deepEqual([...areaNames(files).values()],['Lighthouse','Lurcher']);
  assert.deepEqual(report({files,checkedAt:'2027-01-01T03:00:00Z'}).files,[files[1],file,french]);
});

test('identical copies keep each original filename, different bytes stay separate',()=>{
  const earlier={...file,source:file.source.replace('235135','235119')};
  const different={...file,sha256:'e'.repeat(64),source:file.source.replace('235135','235115')};
  const view=report({files:[file,different,earlier],checked:5,checkedAt:'2027-01-01T01:30:00Z'});
  assert.deepEqual(view.files,[different,file]);
  assert.deepEqual(view.copies.get(file),[earlier]);
  assert.match(view.summary,/3 affected across 1 area · 2 distinct XMLs/);
});
