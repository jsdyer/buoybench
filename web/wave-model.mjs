export function selectWaves(runs,station,lead,month='',cycle=''){
  const list=[];
  for(const run of runs){
    const point=run.stations[station],pair=point?.leads[lead];
    if(!pair || !pair.valid.startsWith(month) || !run.run.slice(11,13).startsWith(cycle)) continue;
    list.push({...pair,grid:point.grid,buoy:point.buoy,run:run.run,url:run.url,downloaded:run.downloaded,
      error:Number.isFinite(pair.measured)?pair.prediction-pair.measured:null});
  }
  const matched=list.filter(p=>p.error!==null);
  const n=matched.length;
  const mean=f=>n?matched.reduce((sum,row)=>sum+f(row.error),0)/n:null;
  return {list,matched,miss:mean(Math.abs),bias:mean(e=>e),within:matched.filter(p=>Math.abs(p.error)<=.2000001).length};
}
