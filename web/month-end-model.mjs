// Preserve the day exactly as ECCC wrote it. Date normalization could hide the defect.
export function stamp(raw){
  return String(raw||'Unavailable').replace(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)?$/,
    (_,year,month,day,hour,minute,second)=>`${year}-${month}-${day} ${hour}:${minute}${second?':'+second:''}`);
}

export function fileLinks(month,file){
  const saved=file.origin==='saved-file';
  const url=/^https:\/\/dd\.weather\.gc\.ca\/\d{8}\/WXO-DD\/marine_weather\/(atlantic|pacific)\/\d\d\/([^/]+)$/.exec(file.source);
  if(!saved&&(!url||url[1]!==file.domain))return null;
  const name=saved?file.source:url[2];
  const match=/^\d{8}T\d{6}(?:\.\d+)?Z_MSC_MarineWeather_(m\d{7})_(en|fr)\.xml$/.exec(name);
  if(!match||match[1]!==file.areaId||match[2]!==file.language)return null;
  if(!/^\d{4}-\d\d$/.test(month)||!/^[a-f0-9]{64}$/.test(file.sha256)||
     file.path!==`${month}/${file.sha256}.xml.txt`)return null;
  return {href:'./data/month-end/'+file.path,name,source:saved?null:file.source};
}

const count=(n,label)=>`${n} ${label}${n===1?'':'s'}`;

// Pair the two languages by area ID even where ECCC translates the name.
export function areaNames(files){
  const names=new Map();
  for(const f of files)if(f.language==='en'||!names.has(f.areaId))names.set(f.areaId,f.area);
  return new Map([...names].sort((a,b)=>a[1].localeCompare(b[1],'en')));
}

export function report(month,area='',language=''){
  const names=areaNames(month.files);
  // ECCC can publish identical bytes under several filenames. Keep each
  // source and make the latest name the primary download for these bytes.
  const groups=new Map();
  for(const f of month.files){
    const key=[f.areaId,f.language,f.sha256].join('/');
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(f);
  }
  const copies=new Map();
  for(const list of groups.values()){
    list.sort((a,b)=>b.source.localeCompare(a.source));
    copies.set(list[0],list.slice(1));
  }
  const files=[...copies.keys()].filter(f=>(!area||area===f.areaId)&&(!language||language===f.language))
    .sort((a,b)=>names.get(a.areaId).localeCompare(names.get(b.areaId),'en')||
      a.language.localeCompare(b.language)||a.source.localeCompare(b.source));
  const distinct=groups.size<month.files.length?' · '+count(groups.size,'distinct XML'):'';
  const summary=`${count(month.checked,'XML file')} checked · ${month.files.length} affected across ${count(names.size,'area')}${distinct}`;
  const state=month.status==='sample'?'Historical sample · Only saved files available':
    month.status==='checking'?'Check in progress':
    month.status==='complete'&&!month.pending?'Check complete':'Partial coverage';
  const pending=month.pending&&month.status!=='sample'?' · '+count(month.pending,'coverage gap'):'';
  const shown=area||language?` · Showing ${count(files.length,'file')}`:'';
  return {files,copies,summary,detail:`${state}${pending} · Last check ${month.checkedAt.replace('T',' ').replace('Z',' UTC')}${shown}`};
}
