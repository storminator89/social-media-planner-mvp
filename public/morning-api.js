export async function morningState(body){
  const res=await fetch('/api/ai/morning',{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',
    headers:{'X-Planner-Request':'1',...(body?{'Content-Type':'application/json'}:{})},
    signal:AbortSignal.timeout(12000),body:body?JSON.stringify(body):undefined});
  const data=await res.json().catch(()=>null);
  if(!res.ok||!data||typeof data.available!=='boolean'||data.available&&(!data.version||!Array.isArray(data.pending)))
    throw Error(data?.error?.message||'Morgenbriefing nicht verfügbar.');
  return data;
}

export async function resolveMorning(state,id){
  return morningState({action:'resolve',version:state.version,id});
}
