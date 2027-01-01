import {areaNames, fileLinks, report, stamp} from './month-end-model.mjs';

const $=id=>document.getElementById(id);
const node=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text});
const date=$('month-date'), area=$('month-area'), language=$('month-language');
const sections={regularForecast:'Regular',waveForecast:'Wave',extendedForecast:'Extended'};
const utc=value=>value.replace('T',' ').replace('Z',' UTC');
let loading=false, months;

function evidence(issue){
  const row=document.createElement('dl');
  const local=issue.local?[stamp(issue.local),issue.zone,issue.utcOffset!=null?'(UTC'+issue.utcOffset+')':''].join(' '):'Unavailable';
  const label=issue.section==='warning'?(issue.event||'Marine warning'):(sections[issue.section]||'Marine')+' forecast';
  row.append(node('dt',label),
    node('dd','Invalid UTC date'),
    node('dt','UTC in XML'),node('dd',stamp(issue.rawUtc)),
    node('dt','Local time in XML'),node('dd',local),
    node('dt','UTC from local time'),node('dd',issue.resolvedUtc?utc(issue.resolvedUtc):'Could not resolve'));
  return row;
}

function sourceLabel(links){
  if(!links.source)return node('span',links.name);
  const source=node('a',links.name);
  source.href=links.source;
  return source;
}

function card(file,copies){
  const item=document.createElement('article');
  const heading=file.area+' · '+(file.language==='fr'?'French':'English');
  const top=document.createElement('div');
  top.append(node('h3',heading));
  const links=fileLinks(date.value,file);
  if(links){
    const download=node('a','Download XML');
    download.href=links.href;
    download.download=links.name;
    download.setAttribute('aria-label','Download XML for '+heading+' · '+links.name);
    top.append(download);
  }
  item.append(top);
  if(links){
    const time=stamp(links.name.slice(0,15).replace('T',''));
    item.append(node('p','Filename time '+time+' UTC'+(copies.length?' · '+(1+copies.length)+' identical copies':'')));
  }
  item.append(...file.issues.map(evidence));
  const details=document.createElement('details');
  details.append(node('summary','Source and checksum'),
    node('p',file.areaId+(file.origin==='saved-file'?' · Imported ':' · Saved ')+utc(file.savedAt)));
  for(const issue of file.issues){
    details.append(node('p',issue.section+' · UTC '+issue.rawUtc+' · Local '+(issue.local||'unavailable')));
  }
  if(links){
    details.append(sourceLabel(links),links.source?' (ECCC link may expire)':' (original filename)');
    if(!links.source)details.append(node('p','The original download URL and retrieval time are unknown.'));
    for(const other of copies){
      const alt=fileLinks(date.value,other);
      if(!alt)continue;
      const label=node('p','Identical copy · ');
      const save=node('a','Download this copy');
      save.href=alt.href;
      save.download=alt.name;
      label.append(sourceLabel(alt),document.createElement('br'),save);
      details.append(label);
    }
  }else details.append('Source or download link could not be verified.');
  details.append(node('p','SHA-256 · '+file.sha256));
  item.append(details);
  return item;
}

function render(){
  const month=months.find(m=>m.month===date.value);
  const view=report(month,area.value,language.value);
  $('month-summary').textContent=view.summary;
  $('month-check').textContent=view.detail;
  $('month-audit').href='./data/month-end/'+encodeURIComponent(month.month)+'/audit.json';
  $('month-files').replaceChildren(...view.files.map(file=>card(file,view.copies.get(file))));
  if(!view.files.length){
    const message=month.files.length?'No files match these filters.':
      month.checked?'No invalid UTC dates found in the files checked so far.':
      'No XML files have been checked for this month.';
    $('month-files').append(node('p',message));
  }
}

function chooseMonth(){
  const month=months.find(m=>m.month===date.value);
  const options=[...areaNames(month.files)];
  area.replaceChildren(new Option('All affected areas',''),...options.map(([id,name])=>new Option(name,id)));
  language.value='';
  language.disabled=area.disabled=!month.files.length;
  render();
}

function selectFromHash(){
  const requested=new URLSearchParams(location.hash.split('?')[1]).get('month');
  const selected=months.find(m=>m.month===requested)||months[0];
  if(!selected)return;
  date.value=selected.month;
  chooseMonth();
}

async function load(){
  if(location.hash.split('?')[0]!=='#month-end'||loading)return;
  if(months)return selectFromHash();
  loading=true;
  try{
    const result=await fetch('./data/month-end/index.json');
    if(!result.ok)throw Error('Missing archive');
    ({months}=await result.json());
    if(!months.length){
      $('month-summary').textContent='No month-end checks recorded yet.';
      return;
    }
    date.replaceChildren(...months.map(m=>new Option(m.lastDay,m.month)));
    selectFromHash();
    $('month-filters').hidden=false;
  }catch{
    months=null;
    $('month-summary').textContent='Could not load the month-end archive. Reopen this view to retry.';
  }finally{loading=false}
}

date.onchange=()=>{
  history.replaceState(null,'','#month-end?month='+encodeURIComponent(date.value));
  chooseMonth();
};
area.onchange=language.onchange=render;
window.addEventListener('hashchange',load);
load();
