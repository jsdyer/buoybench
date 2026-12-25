// This fixed comparison uses exact source speeds. Never group on rounded knots.
export const demo='4400150.202612082305.202612171405';
export const other='4400150.202612171405.202612242205';
export const pacific='4600146.202612100405.202612110405';

function stamp(t){
  const x=t.toISOString();
  return x.slice(0,16).replace(/[-T:]/g,'');
}
export function instant(t){
  return new Date(t.slice(0,4)+'-'+t.slice(4,6)+'-'+t.slice(6,8)+'T'+t.slice(8,10)+':'+t.slice(10)+'Z');
}
const valid=n=>Number.isFinite(n)&&n>=0;
export function buildPairs(data){
  const stations=new Map();
  for(const [id,name] of Object.entries(data.stations))stations.set(id,{id,name,rows:new Map(),pairs:[]});
  for(const [id,time,wind,dir,wave,revision,url] of data.rows){
    const site=stations.get(id);
    if(!site || !/^\d{12}$/.test(time) || stamp(instant(time))!==time || site.rows.has(time))throw Error('Unknown or repeated sample');
    site.rows.set(time,{id,time,wind:valid(wind)?wind:null,dir:valid(dir)&&dir<=360?dir:null,
      wave:valid(wave)?wave:null,revision,url});
  }
  const pairs=new Map();
  for(const site of stations.values()){
    const groups=new Map();
    for(const b of [...site.rows.values()].sort((a,b)=>a.time.localeCompare(b.time))){
      if(b.wind===null||b.wave===null)continue;
      const older=groups.get(b.wind)||[];
      for(const a of older){
        const key=site.id+'.'+a.time+'.'+b.time;
        const item={key,site,a,b,direction:b.dir!==null&&a.dir===b.dir,clock:a.time.slice(8)===b.time.slice(8),
          gap:Math.round(Math.abs(b.wave-a.wave)*1000)/1000};
        pairs.set(key,item);
        site.pairs.push(item);
      }
      older.push(b);
      groups.set(b.wind,older);
    }
    site.pairs.sort((a,b)=>b.gap-a.gap||a.key.localeCompare(b.key));
    if(!site.pairs.length)stations.delete(site.id);
  }
  return {stations,pairs};
}
export function atOffset(pair,hours){
  if(!Number.isInteger(hours)||hours<0||hours>6)throw Error('Invalid lookback');
  return [pair.a,pair.b].map(({time})=>{
    const key=stamp(new Date(instant(time).getTime()-hours*3600000));
    return pair.site.rows.get(key) || {time:key,wind:null,wave:null,dir:null};
  });
}
export function link(pair,back,filter){
  const p=new URLSearchParams({sea:pair.key});
  if(back)p.set('before',back);
  if((filter==='direction'||filter==='clock')&&pair[filter])p.set('with',filter);
  return '?'+p+'#seas';
}
export function selection(index,params){
  const requested=params.get('sea');
  const pair=index.pairs.get(requested)||index.pairs.get(demo)||index.pairs.values().next().value;
  if(!pair)throw Error('No matching pairs');
  const filter=params.get('with');
  const back=params.get('before');
  return {pair,back:/^[0-6]$/.test(back)?Number(back):0,
    filter:(filter==='direction'||filter==='clock')&&pair[filter]?filter:'speed',
    fallback:requested!==null&&requested!==pair.key};
}
