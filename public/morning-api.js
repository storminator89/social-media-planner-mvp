import {requestAI} from './ai-request.js';
export async function morningState(body){
  const data=await requestAI('morning',{data:body,timeoutMs:12000,fallback:'Morgenbriefing nicht verfügbar.'});
  if(!data||typeof data.available!=='boolean'||data.available&&(!data.version||!Array.isArray(data.pending)))
    throw Error(data?.error?.message||'Morgenbriefing nicht verfügbar.');
  return data;
}

export async function resolveMorning(state,id){
  return morningState({action:'resolve',version:state.version,id});
}
