import {selectWaves} from './wave-model.mjs';
const $=id=>document.getElementById(id);
const node=(tag,t,cls)=>{const e=document.createElement(tag);e.textContent=t;if(cls)e.className=cls;return e};
const clock=t=>t.slice(0,16).replace('T',' ')+' UTC';
const metres=n=>n===null?'—':n.toFixed(2)+' m';
let archive;
function view(){
  const mode=location.hash.split('?')[0];
  const active=mode==='#waves';
  const month=mode==='#month-end';
  $('observations').hidden=active||month;
  $('waves').hidden=!active;
  $('month-end').hidden=!month;
  const selected=active||month?mode:'#observations';
  document.querySelectorAll('.modes a').forEach(a=>a.setAttribute('aria-current',a.hash===selected?'page':'false'));
  if(!active||!archive)return;
  const values=new URLSearchParams(location.hash.split('?')[1]);
  for(const name of ['buoy','month','cycle','lead']){
    const s=$('wave-'+name);
    if([...s.options].some(o=>o.value===values.get(name)))s.value=values.get(name);
  }
  render();
}
function render(){
  const [station,lead,month,cycle]=['buoy','lead','month','cycle'].map(k=>$('wave-'+k).value);
  const {list,matched,miss,bias,within}=selectWaves(archive.runs,station,lead,month,cycle);
  const n=matched.length;
  $('wave-note').textContent=n?archive.stations[station]+' · '+clock(matched[0].valid)+' to '+clock(matched.at(-1).valid)+' · '+(list.length-n)+' forecasts without a matching reading.':'No matched readings for these filters. Try another month or run.';
  $('wave-metrics').replaceChildren(...[
    ['Matched forecasts',n],['Average absolute miss',metres(miss)],['Forecast minus buoy',metres(bias)],['Within 20 cm',n?Math.round(100*within/n)+'%':'—']
  ].map(([title,value])=>{const el=node('div','','metric-card');el.append(node('span',title),node('div',value,'metric-value'));return el}));
  $('wave-panel').hidden=!n;
  if(!n)return;
  const slider=$('wave-index');
  slider.max=n-1;slider.value=n-1;
  const start=Date.parse(matched[0].valid),end=Date.parse(matched.at(-1).valid);
  const max=Math.ceil(Math.max(.5,...matched.flatMap(r=>[r.prediction,r.measured]))*2)/2;
  const graph=$('wave-graph'), canvas=document.createElement('canvas');
  canvas.style.width='100%';canvas.style.height='245px';graph.replaceChildren(canvas);
  canvas.width=canvas.clientWidth*2;canvas.height=490;
  const w=canvas.clientWidth,ctx=canvas.getContext('2d');ctx.scale(2,2);
  const px=r=>n===1?w/2:38+(Date.parse(r.valid)-start)/(end-start)*(w-52);
  const y=v=>213-193*v/max;
  function inspect(){
    const i=+slider.value,r=matched[i];
    ctx.clearRect(0,0,w,245);ctx.font='12px Arial';ctx.fillStyle='#17383f';
    for(let k=0;k<=4;k++){
      const v=k*max/4;
      ctx.fillText(v.toFixed(2),0,y(v)+4);
      ctx.fillRect(36,y(v),w-46,.35);
    }
    ctx.fillRect(px(r),10,1,211);
    ctx.fillText(matched[0].valid.slice(0,10),36,237);
    if(n>1)ctx.fillText(matched.at(-1).valid.slice(0,10),w-74,237);
    for(const [key,color] of [['prediction','#ad452b'],['measured','#14616a']]){
      ctx.fillStyle=ctx.strokeStyle=color;ctx.lineWidth=2;
      let last;
      for(const [index,item] of matched.entries()){
        const x=px(item),yy=y(item[key]);
        if(last && Date.parse(item.valid)-Date.parse(last.valid) <= (cycle?24:12)*3600000){
          ctx.beginPath();ctx.moveTo(px(last),y(last[key]));ctx.lineTo(x,yy);ctx.stroke();
        }
        ctx.beginPath();ctx.arc(x,yy,i===index?5:n>120?1:2.5,0,Math.PI*2);ctx.fill();
        last=item;
      }
    }
    const model=node('a','Forecast run'),obs=node('a','ECCC record');
    model.href=r.url;obs.href=r.source;
    const details=node('p','','small');
    details.append(model,' initialized '+clock(r.run)+' · downloaded '+clock(r.downloaded)+' · grid '+r.grid.join(', '),node('br',''),obs,' at '+clock(r.observed)+' · buoy '+r.buoy.join(', '));
    const line=clock(r.valid)+' · Model '+metres(r.prediction)+' · Buoy '+metres(r.measured)+' · '+(Math.abs(r.error)<.005?'Matched':metres(Math.abs(r.error))+(r.error>0?' too high':' too low'));
    $('wave-read').replaceChildren(node('strong',line),details);slider.setAttribute('aria-valuetext',line);
  }
  slider.oninput=inspect;
  canvas.onclick=e=>{slider.value=matched.reduce((best,row,i)=>Math.abs(px(row)-e.offsetX)<Math.abs(px(matched[best])-e.offsetX)?i:best,0);inspect()};
  $('wave-worst').onclick=()=>{slider.value=matched.reduce((best,row,i)=>Math.abs(row.error)>Math.abs(matched[best].error)?i:best,0);inspect()};
  $('wave-save').onclick=()=>{
    const csv=['station,run_utc,lead_hours,valid_utc,prediction_m,observed_utc,observed_m,error_m,downloaded_utc,forecast_url,observation_url',...list.map(r=>[station,r.run,lead,r.valid,r.prediction,r.observed,r.measured,r.error?.toFixed(3),r.downloaded,r.url,r.source].join(','))].join('\n');
    const a=node('a','');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='wave-comparison.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  };
  inspect();
}
window.addEventListener('hashchange',view);
let resize;
window.addEventListener('resize',()=>{clearTimeout(resize);resize=setTimeout(()=>{if(archive&&!$('waves').hidden)render()},150)});
view();
try{
  archive=await (await fetch('./data/waves.json')).json();
  for(const [id,name] of Object.entries(archive.stations))$('wave-buoy').add(new Option(name,id));
  $('wave-buoy').value=Object.keys(archive.runs.at(-1).stations)[0];
  const months=new Set(archive.runs.flatMap(r=>Object.values(r.stations).flatMap(s=>Object.values(s.leads).map(l=>l.valid.slice(0,7)))));
  $('wave-month').add(new Option('All months',''));
  [...months].sort().reverse().forEach(m=>$('wave-month').add(new Option(m,m)));
  for(const s of document.querySelectorAll('#waves select'))s.onchange=()=>{
    const args=new URLSearchParams();
    for(const el of document.querySelectorAll('#waves select'))if(el.value)args.set(el.id.slice(5),el.value);
    history.replaceState(null,'','#waves?'+args);render();
  };
  view();
}catch(e){$('wave-note').textContent='The wave archive could not load. The observations tab is separate.'}
