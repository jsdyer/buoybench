import {buildPairs,atOffset,link,selection,demo,other,pacific} from './sea-model.mjs';
import {sourceUrl} from './model.mjs';
const $=id=>document.getElementById(id);
const fmt=n=>n.toLocaleString('en-CA');
const when=t=>'Dec '+Number(t.slice(6,8))+' · '+t.slice(8,10)+':'+t.slice(10)+' UTC';
const wind=x=>x.wind===null?'Wind unavailable':x.wind.toFixed(1)+' km/h'+(x.dir===null?'':' from '+x.dir+'°');
const height=x=>x.wave===null?'Height unavailable':x.wave.toFixed(1)+' m';
function svg(tag,attrs){
  const item=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v] of Object.entries(attrs))item.setAttribute(k,v);
  return item;
}
// Identical viewBox, trough-to-crest vertical scale and horizontal spacing.
function scene(elt,x,scale){
  elt.replaceChildren();
  elt.classList.toggle('empty',x.wave===null);
  if(x.wave===null)return;
  const art=svg('svg',{viewBox:'0 0 320 145',preserveAspectRatio:'none'});
  const amp=46*x.wave/scale,top=85-amp,low=85+amp;
  const crest='M0 '+low+' C46 '+low+' 48 '+top+' 92 '+top+' S137 '+low+' 182 '+low+' S231 '+top+' 272 '+top+' S312 '+low+' 350 '+low;
  const marker=svg('g',{transform:'translate(92 '+top+')'});
  marker.append(svg('path',{d:'M-10 0 L-4 -12 H4 L10 0 M0 -12 V-23',fill:'#ffae3a',stroke:'#112f3c','stroke-width':3}),
    svg('circle',{cx:0,cy:-24,r:4,fill:'#ff5939',stroke:'#ffdb98','stroke-width':2}));
  art.append(marker,svg('path',{d:crest+' V150H0Z',fill:'#066981'}));
  for(const y of [0,7,18,30,49])art.append(svg('path',{d:crest,fill:'none',stroke:y?'#42a8b7':'#ddfbe8','stroke-width':y?1.6:3,transform:'translate(0 '+y+')'}));
  const ticks='M104 '+top+' H210 M182 '+low+' H210';
  art.append(svg('path',{d:ticks,stroke:'#fff7bc','stroke-width':1.6,'stroke-dasharray':'5 3'}),
    svg('path',{d:'M196 '+top+'H214 M205 '+top+'V'+low+' M196 '+low+'H214',stroke:'#153a4a','stroke-width':5}),
    svg('path',{d:'M196 '+top+'H214 M205 '+top+'V'+low+' M196 '+low+'H214',stroke:'#ffdf88','stroke-width':2.5}));
  elt.append(art);
}
function reference(parent,label,href){
  const a=document.createElement('a');a.textContent=label;a.href=href;parent.append(' · ',a);
}
function render(data){
  const index=buildPairs(data);
  let {pair,back,filter,fallback}=selection(index,new URLSearchParams(location.search));
  const site=$('sea-site'),mode=$('sea-filter'),choice=$('sea-pair');
  const presets=[['sea-twin',demo],['sea-third',other],['sea-west',pacific]];
  for(const s of index.stations.values())site.add(new Option(s.name,s.id));
  function update(write=true){
    const [a,b]=atOffset(pair,back);
    $('sea-location').textContent=pair.site.name+(pair.site.id.startsWith('44')?' · N.S.':' · B.C.')+' · Dec 2026';
    $('sea-match').textContent=(back?'At the match, both reported ':'Both reports show ')+pair.a.wind.toFixed(1)+' km/h winds'+
      (pair.direction?' from '+pair.a.dir+'°.':'.')+(pair.clock?' Even the time of day matched.':'');
    const scale=Math.max(...[a.wave,b.wave,pair.a.wave,pair.b.wave].filter(Number.isFinite),1);
    $('sea-records').replaceChildren();
    for(const [i,x] of [[0,a],[1,b]]){
      const suffix=i?'b':'a';
      $('sea-time-'+suffix).textContent=when(x.time);
      $('sea-wind-'+suffix).textContent=wind(x);
      $('sea-height-'+suffix).textContent=height(x);
      scene($('sea-scene-'+suffix),x,scale);
      const row=document.createElement('p');
      row.textContent=when(x.time)+' · '+wind(x)+' · '+height(x);
      if(x.revision && Object.hasOwn(data.archived,x.revision))reference(row,'Saved ECCC XML','./data/swob/'+x.revision+'.xml');
      if(sourceUrl(x.url))reference(row,'ECCC file (may expire)',sourceUrl(x.url));
      $('sea-records').append(row);
    }
    const gap=a.wave===null||b.wave===null?null:Math.abs(b.wave-a.wave);
    $('sea-answer').textContent=gap===null?'One or both heights are missing.':gap===0?'The two wave heights matched.':
      'Significant wave height was '+gap.toFixed(1)+' m higher in '+(a.wave>b.wave?'the first':'the second')+' report.';
    $('sea-now').setAttribute('aria-pressed',String(!back));
    $('sea-earlier').setAttribute('aria-pressed',String(back===6));
    $('sea-offset').value=String(-back);
    $('sea-caption').textContent=back===0?'Matched times':back+' hour'+(back===1?'':'s')+' earlier';
    $('sea-offset').setAttribute('aria-valuetext',$('sea-caption').textContent);
    $('sea-note').textContent=fallback?'That pair is unavailable. Showing the featured comparison.':
      back?'These are the earlier reports. Each time is measured back from its own match. Compare the winds above.':'Waves can travel beyond the winds that formed them. Rewind both days and compare the earlier winds.';
    const href=link(pair,back,filter);
    $('sea-link').href=href;
    if(write)history.replaceState(null,'',href);
    for(const [id,key] of presets)$(id).setAttribute('aria-pressed',String(key===pair.key));
  }
  function refresh(current,write=true){
    site.value=current.id;
    for(const o of mode.options)o.disabled=o.value!=='speed'&&!current.pairs.some(p=>p[o.value]);
    if([...mode.options].some(o=>o.value===filter&&o.disabled))filter='speed';
    mode.value=filter;
    const matches=current.pairs.filter(p=>filter==='speed'||p[filter]);
    choice.replaceChildren(...matches.map(p=>new Option(p.a.time.slice(6,8)+' Dec '+p.a.time.slice(8,10)+':'+p.a.time.slice(10)+' / '+p.b.time.slice(6,8)+' Dec '+p.b.time.slice(8,10)+':'+p.b.time.slice(10)+' · '+p.gap.toFixed(1)+' m',p.key)));
    if(!matches.includes(pair))pair=matches[0];
    choice.value=pair.key;
    $('sea-count').textContent=fmt(matches.length)+' pairs · UTC · largest gap first';
    update(write);
  }
  site.onchange=()=>{back=0;refresh(index.stations.get(site.value))};
  mode.onchange=()=>{filter=mode.value;back=0;refresh(pair.site)};
  choice.onchange=()=>{pair=index.pairs.get(choice.value);back=0;update()};
  for(const [id,key] of presets){
    $(id).hidden=!index.pairs.has(key);
    $(id).onclick=()=>{pair=index.pairs.get(key);back=0;filter='speed';refresh(pair.site)};
  }
  $('sea-earlier').onclick=()=>{back=6;update()};
  $('sea-now').onclick=()=>{back=0;update()};
  $('sea-offset').oninput=e=>{back=-Number(e.target.value);update()};
  $('sea-method').textContent='This independent archive uses '+fmt(data.rows.length)+' buoy reports from December 1–24, 2026 UTC. We found '+fmt(index.pairs.size)+' pairs with the same wind speed at the same station and both wave readings available. An observation can occur in several pairs. No missing hour is filled in. Imported receipts do not alter this archive.';
  $('sea-receipt').href='https://github.com/jsdyer/buoybench/blob/'+data.commit+'/web/data/ledger.json';
  refresh(pair.site,false);
  fallback=false;
  function visible(){
    $('seas').hidden=location.hash.startsWith('#waves')||location.hash.split('?')[0]==='#month-end'||location.hash==='#observations';
    if(location.hash==='#seas')$('seas').scrollIntoView({block:'start'});
  }
  window.addEventListener('hashchange',visible);
  visible();
}
try{
  const response=await fetch('./data/seas.json');
  if(!response.ok)throw Error('No fixed edition');
  render(await response.json());
}catch{
  $('seas').hidden=true;
  if(location.hash==='#seas')$('sea-error').hidden=false;
}
