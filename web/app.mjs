import {timeline,METRICS,validateLedger,observationsAt,forecastsAt,afterCapture,metricValue,range,csv,officialUrl,sourceUrl} from './model.mjs';
const $=id=>document.getElementById(id),el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
let inspectedTime = null;
let ledger,config={},shown=[],availableForecasts=[];
const formatDate=s=>new Intl.DateTimeFormat('en-CA',{dateStyle:'medium',timeStyle:'short',timeZone:'UTC'}).format(new Date(s))+' UTC';
const fmt=(n,d=1)=>n===null||n===undefined?'—':Number(n).toFixed(d);
function option(value,label){const e=el('option',label);e.value=value;return e;}
function download(data,name,type){const url=URL.createObjectURL(new Blob([data],{type}));const a=el('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function populate(){inspectedTime = null;const keep=$('station').value;const cutoff=$('capture').value;const captureList=[...ledger.captures].sort((a,b)=>b.capturedAt.localeCompare(a.capturedAt));$('capture').replaceChildren(...captureList.map(c=>option(c.capturedAt,formatDate(c.capturedAt))));if(captureList.some(c=>c.capturedAt===cutoff))$('capture').value=cutoff;const stationList=[...ledger.stations].sort((a,b)=>a.name.localeCompare(b.name));$('station').replaceChildren(...stationList.map(s=>option(s.id,s.name)));$('compare').replaceChildren(option('','No comparison'),...stationList.map(s=>option(s.id,s.name)));$('station').value=stationList.some(s=>s.id===keep)?keep:(stationList.some(s=>s.id===config.defaultStation)?config.defaultStation:stationList[0].id);$('compare').value=stationList.some(s=>s.id===config.compareStation)?config.compareStation:'';render();}
function render(){syncSteps();const cutoff=$('capture').value,station=ledger.stations.find(s=>s.id===$('station').value),other=ledger.stations.find(s=>s.id===$('compare').value);if(!station)return;const all=observationsAt(ledger,station.id,cutoff);const from=$('hours').value==='all'?-Infinity:Date.parse(cutoff)-Number($('hours').value)*3600000;shown=all.filter(o=>Date.parse(o.observedAt)>=from);const comparison=other&&other.id!==station.id?observationsAt(ledger,other.id,cutoff).filter(o=>Date.parse(o.observedAt)>=from):[];const latest=shown.at(-1),second=comparison.at(-1);
 $('coverage').textContent=`${ledger.captures.find(c=>c.capturedAt===cutoff)?.stationIds?.length||ledger.stations.length} watched buoys · ${ledger.observations.filter(o=>o.capturedAt<=cutoff).length.toLocaleString()} retained observation revisions · ${ledger.forecasts.filter(f=>f.capturedAt<=cutoff).length} forecast editions`;$('captured').textContent='Capture: '+formatDate(cutoff);$('station-id').textContent=(station.coast||'Canadian waters')+' / '+station.id;$('station-name').textContent=station.name;$('station-detail').textContent=latest?`${latest.latitude.toFixed(3)}°, ${latest.longitude.toFixed(3)}° · Observed ${formatDate(latest.observedAt)}`:'No observation in this capture and window.';$('official').href=officialUrl(station);
 $('status').textContent=latest?`Showing ${shown.length} observations in the selected window. ${Date.parse(cutoff)-Date.parse(latest.observedAt)>6*3600000?'The newest reading was already more than six hours old at capture.':''}`:'No readings were captured for this station and window. Try a longer window or an earlier capture.';
 const notices=ledger.captures.find(c=>c.capturedAt===cutoff)?.dateIssues;
 if(Array.isArray(notices)){
  const skips=notices.filter(n=>n?.action==='skipped');
  if(skips.some(n=>n.areaId===station.forecastId&&n.areaId))$('status').textContent+=' This capture skipped a forecast with an invalid date. Check the issue time on the retained edition.';
  if(skips.some(n=>n.stationId===station.id||n.stationId===other?.id&&n.stationId))$('status').textContent+=' This capture omitted buoy readings with invalid dates.';
 }
 if(Date.now()-Date.parse(ledger.capturedAt)>18*3600000)$('status').textContent+=' The published collection is over 18 hours old; check the official source for current conditions.';
 $('metrics').replaceChildren(...['windKmh','waveM','waterC','airC'].map(key=>{const m=METRICS[key],card=el('div',undefined,'metric-card');card.append(el('p',m.label));const value=el('span',undefined,'metric-value');value.append(document.createTextNode(fmt(metricValue(latest,key))+' '),el('small',m.unit));card.append(value,el('p',other&&other.id!==station.id?`${other.name}: ${fmt(metricValue(second,key))} ${m.unit}`:'Latest available measurement','comparison'));return card;}));
 $('series-caption').textContent=comparison.length?`Each buoy keeps its own observation times. ${other.name}: latest ${formatDate(second.observedAt)}.`:'Readings belong to this point station, not an entire marine area.';
 drawChart(shown,comparison,station,other);
 const prev=$('forecast').value;availableForecasts=forecastsAt(ledger,station,cutoff);$('forecast').replaceChildren(...availableForecasts.map(f=>option(f.id,formatDate(f.issuedAt)+' · '+f.id.slice(0,5))));if(availableForecasts.some(f=>f.id===prev))$('forecast').value=prev;if(!availableForecasts.length)$('forecast').append(option('','No forecast retained for this station'));renderForecast();
 $('rows').replaceChildren(...shown.slice(-200).reverse().map(o=>{const row=el('tr');for(const v of [formatDate(o.observedAt),fmt(metricValue(o,'windKmh')),fmt(metricValue(o,'waveM')),fmt(metricValue(o,'waterC'))])row.append(el('td',v));const td=el('td'),u=sourceUrl(o.source);if(u){const a=el('a','ECCC XML');a.href=u;td.append(a);}else td.textContent='Imported record';row.append(td);return row;}));
}
function attachInspector(svg, first, second, station, other, key, x, y) {
  const {points, lowest, highest} = timeline(first, second, key);
  const slider = $('instant'), metric = METRICS[key], last = points.length - 1;
  const stations = other && station.id !== other.id ? [station, other] : [station];
  const marker = document.createElementNS(svg.namespaceURI, 'g');
  svg.append(marker);
  function add(tag, attrs) {
    const item = document.createElementNS(svg.namespaceURI, tag);
    for (const [key, value] of Object.entries(attrs)) item.setAttribute(key, value);
    marker.append(item);
  }
  function select(i) {
    const {time, readings} = points[i];
    inspectedTime = time;
    slider.value = i;
    $('prev-reading').disabled = i === 0;
    $('next-reading').disabled = i === last;
    const label = formatDate(time);
    $('at').textContent = label;
    const descriptions = [label];
    marker.replaceChildren();
    add('line', {x1:x(time), x2:x(time), y1:26, y2:250, stroke:'#3c5764', 'stroke-dasharray':'4 3'});
    $('readings').replaceChildren(...stations.map((buoy, index) => {
      const obs = readings[index], value = metricValue(obs, key);
      const reading = value === null ? (obs ? 'Measurement missing' : 'No reading at this time') : fmt(value) + ' ' + metric.unit;
      const card = el('div');
      card.append(el('span', buoy.name), el('strong', reading));
      descriptions.push(buoy.name + ' ' + reading);
      const source = sourceUrl(obs?.source);
      if (source) {
        const link = el('a', 'ECCC XML');
        link.href = source;
        link.setAttribute('aria-label', 'ECCC XML for ' + buoy.name + ' at ' + label);
        card.append(link);
      }
      if (value !== null) add('circle', {cx:x(time), cy:y(value), r:6, fill:index ? '#ad452b' : '#14616a', stroke:'white', 'stroke-width':2});
      return card;
    }));
    slider.setAttribute('aria-valuetext', descriptions.join(' · '));
  }
  $('inspect').hidden = false;
  slider.max = last;
  slider.disabled = !last;
  slider.oninput = () => select(+slider.value);
  $('prev-reading').onclick = () => select(+slider.value - 1);
  $('next-reading').onclick = () => select(+slider.value + 1);
  $('highest').disabled = $('lowest').disabled = lowest === -1;
  $('highest').onclick = () => select(highest);
  $('lowest').onclick = () => select(lowest);
  $('extrema-note').textContent = lowest === -1
    ? 'No usable ' + metric.label.toLowerCase() + ' readings from ' + station.name + ' in this window.'
    : 'Lowest and highest use ' + station.name + ' in this window. Times must match exactly to show both buoys together.';
  svg.onclick = event => {
    const pixel = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse()).x;
    select(points.reduce((a, p, i) => Math.abs(x(p.time) - pixel) < Math.abs(x(points[a].time) - pixel) ? i : a, 0));
  };
  const restored = points.findIndex(p => p.time === inspectedTime);
  select(restored < 0 ? last : restored);
}

function drawChart(first,second,station,other){const key=$('metric').value,m=METRICS[key],rows=[...first,...second];$('legend').replaceChildren(el('span',station.name),...(second.length?[el('span',other.name)]:[]));const values=rows.map(o=>metricValue(o,key)).filter(n=>n!==null);if(!values.length){$('inspect').hidden=true;$('chart').replaceChildren(el('p','No usable '+m.label.toLowerCase()+' readings in this window. Missing data is not zero.','empty'));return;}const ns='http://www.w3.org/2000/svg';const s=(tag,attrs,text)=>{const e=document.createElementNS(ns,tag);for(const[k,v]of Object.entries(attrs))e.setAttribute(k,v);if(text)e.textContent=text;return e;};const width=Math.max(285,$('chart').clientWidth),left=58,right=width-12,ticks=width<600?2:4;const svg=s('svg',{viewBox:`0 0 ${width} 300`,role:'img','aria-label':`${m.label} in ${m.unit} over observation time`});const title=s('title',{},`${m.label}: ${station.name}${second.length?' and '+other.name:''}`);svg.append(title);const times=rows.map(o=>Date.parse(o.observedAt)),minTime=Math.min(...times),maxTime=Math.max(...times),low=Math.min(...values),high=Math.max(...values),pad=Math.max(.5,(high-low)*.12),bottom=low-pad,top=high+pad;const x=t=>minTime===maxTime?(left+right)/2:left+(t-minTime)/Math.max(1,maxTime-minTime)*(right-left),y=v=>245-(v-bottom)/(top-bottom)*210;
 for(let i=0;i<5;i++){const value=bottom+(top-bottom)*i/4,yy=y(value);svg.append(s('line',{x1:left,y1:yy,x2:right,y2:yy,stroke:'#d9e5e7'}),s('text',{x:left-10,y:yy+5,'text-anchor':'end'},fmt(value)));}
 svg.append(s('text',{x:left,y:18},m.unit));for(let i=0;i<(maxTime===minTime?1:ticks);i++){const t=minTime+(maxTime-minTime)*i/(ticks-1);const label=new Intl.DateTimeFormat('en-CA',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'UTC',hour12:false}).format(new Date(t));svg.append(s('text',{x:x(t),y:278,'text-anchor':maxTime===minTime?'middle':i===0?'start':i===ticks-1?'end':'middle'},label));}
 for(const[list,color]of [[first,'#14616a'],[second,'#ad452b']]){let path='',prev=null;for(const o of list){const v=metricValue(o,key),t=Date.parse(o.observedAt);if(v===null){prev=null;continue;}path+=(prev!==null&&t-prev<=10800000?'L':'M')+x(t).toFixed(2)+','+y(v).toFixed(2)+' ';const point=s('circle',{cx:x(t),cy:y(v),r:3.2,fill:color});point.append(s('title',{},`${formatDate(o.observedAt)}: ${fmt(v)} ${m.unit}`));svg.append(point);prev=t;}svg.prepend(s('path',{d:path,fill:'none',stroke:color,'stroke-width':2.5}));} $('chart').replaceChildren(svg);
 attachInspector(svg,first,second,station,other,key,x,y);
}
function renderForecast(){const f=availableForecasts.find(f=>f.id===$('forecast').value),station=ledger.stations.find(s=>s.id===$('station').value);const box=$('forecast-text'),out=$('outcome');box.replaceChildren();out.replaceChildren();if(!f){box.append(el('p','No forecast edition was retained for this buoy at the selected capture.'));$('outcome-title').textContent='No forecast to compare';return;}box.append(el('h3',f.name),el('p','Issued '+formatDate(f.issuedAt),'forecast-meta'),el('p','First saved '+formatDate(f.capturedAt),'forecast-meta'));
 if(Array.isArray(f.issueTimeEvidence)){
  for(const note of f.issueTimeEvidence){
   const label={regularForecast:'Marine forecast',waveForecast:'Waves',extendedForecast:'Extended outlook'}[note?.section];
   if(label && Number.isFinite(Date.parse(note.resolvedUtc))){
    box.append(el('p',`${label} issued ${formatDate(note.resolvedUtc)} using the local time and UTC offset in the same file. ECCC supplied an invalid UTC date (${note.rawUtc}).`,'forecast-meta'));
   }
  }
 }
 const u=sourceUrl(f.source);if(u){const a=el('a','Original ECCC forecast XML');a.href=u;box.append(a);}let sections=f.sections.filter(s=>!station.forecastLocation||!s.location||s.location===station.forecastLocation);if(!sections.length)sections=f.sections;for(const section of sections){box.append(el('h4',({'regularForecast':'Marine forecast','waveForecast':'Waves','extendedForecast':'Extended outlook'}[section.kind]||section.kind)+(section.location?' · '+section.location:'')));if(section.issuedAt&&section.issuedAt!==f.issuedAt)box.append(el('p','Issued '+formatDate(section.issuedAt),'forecast-meta'));for(const block of section.blocks)box.append(el('p',(block.period?block.period+': ':'')+block.text,block.field==='periodOfCoverage'?'period':undefined));}
 const subsequent=afterCapture(observationsAt(ledger,station.id,$('capture').value),f);$('outcome-title').textContent=subsequent.length?`${subsequent.length} later observations`:'Waiting for later observations';if(!subsequent.length){out.append(el('p','This forecast is saved. Future scheduled captures can add observations made after it was saved. Come back after the next collection.'));return;}out.append(el('p',`${formatDate(subsequent[0].observedAt)} to ${formatDate(subsequent.at(-1).observedAt)}`,'small'));for(const key of ['windKmh','waveM','waterC']){const r=range(subsequent,key),row=el('div',undefined,'range-row');row.append(el('span',METRICS[key].label),el('strong',r?`${fmt(r.min)}–${fmt(r.max)} ${METRICS[key].unit}`:'No usable readings'));out.append(row);}out.append(el('p','These ranges include all later observations retained in this capture, which may extend beyond the narrative forecast period. They are evidence for manual review, not matched forecast errors.','small'));
}
function syncSteps() {
  const capture = $('capture');
  $('earlier').disabled = capture.selectedIndex >= capture.options.length - 1;
  $('later').disabled = $('latest').disabled = capture.selectedIndex <= 0;
  $('swap').disabled = !$('compare').value || $('compare').value === $('station').value;
}
for (const id of ['earlier', 'later', 'latest']) {
  $(id).onclick = () => {
    const capture = $('capture');
    capture.selectedIndex = id === 'latest' ? 0 : capture.selectedIndex + (id === 'earlier' ? 1 : -1);
    inspectedTime = null;
    render();
  };
}
$('swap').onclick = () => {
  const from = $('station').value;
  $('station').value = $('compare').value;
  $('compare').value = from;
  render();
};
for (const id of ['station','compare','capture','hours','metric']) {
  $(id).addEventListener('change', () => {
    if (id !== 'metric') inspectedTime = null;
    render();
  });
}
$('forecast').addEventListener('change',renderForecast);$('save').addEventListener('click',()=>{if(ledger)download(JSON.stringify(ledger,null,2),'buoybench-receipt.json','application/json');});$('export').addEventListener('click',()=>download(csv(shown),'buoybench-observations.csv','text/csv'));$('import').addEventListener('change',async()=>{try{const file=$('import').files[0];if(!file)return;if(file.size>12000000)throw Error('Receipt exceeds 12 MB.');const next=validateLedger(JSON.parse(await file.text()));ledger=next;populate();$('status').textContent='Imported receipt. It stays in this tab only. '+$('status').textContent;}catch(e){$('status').textContent=e.message+' Existing data is unchanged.';}finally{$('import').value='';}});
try{const responses=await Promise.all([fetch('./config.json'),fetch('./data/ledger.json')]);if(responses.some(r=>!r.ok))throw Error('The published data could not load.');[config,ledger]=await Promise.all(responses.map(r=>r.json()));ledger=validateLedger(ledger);populate();}catch(e){$('status').textContent=e.message+' Reload later or follow the official source links.';}

let resizeTimer;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(ledger)render();},150);});

// Redraw a chart that may have been laid out while the waves tab was visible.
window.addEventListener('hashchange', () => requestAnimationFrame(() => {
  if (ledger && !$('observations').hidden) render();
}));
