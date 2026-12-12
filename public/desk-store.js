// Keep text recovery and channel preferences independent of the planner
// revision. An autosave must never invalidate a reviewed publication.
export async function deskRequest(section,update){
  const response=await fetch('/api/planner/desk/'+section,{
    method:update?'PUT':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',
    headers:{'X-Planner-Request':'1',...(update?{'Content-Type':'application/json'}:{})},
    signal:AbortSignal.timeout(10000),body:update?JSON.stringify(update):undefined
  });
  const result=await response.json();
  if(!response.ok||typeof result?.version!=='string'){
    throw Object.assign(Error('Stand nicht bestätigt.'),{conflict:response.status===409});
  }
  return result;
}

// One writer per tab. Edits arriving during a save are coalesced, never
// sent in parallel. Stale writers stop until the user resolves the conflict.
export function createPadStore({read=deskRequest,restore,onStatus,delay=650}){
  let scope,version,confirmed,latest,timer,running=false,stopped=false,status='loading';
  const key=value=>JSON.stringify(value);
  function emit(value){status=value;onStatus(status)}
  const pending=()=>latest!==undefined&&key(latest)!==key(confirmed);
  async function flush(){
    clearTimeout(timer);
    if(!version||running||stopped)return;
    if(!pending()){emit(confirmed?'saved':'empty');return}
    running=true;
    emit('saving');
    let reload=false;
    try{
      while(pending()){
        const data=latest;
        const result=await read('pad',{version,data});
        version=result.version;
        confirmed=data;
      }
      emit(confirmed?'saved':'empty');
    }catch(error){
      stopped=true;
      reload=error.conflict;
      if(!reload)emit('error');
    }finally{running=false}
    if(reload)return load();
  }
  async function load(){
    if(running||status==='conflict'||status==='account')return;
    running=true;
    emit('loading');
    try{
      const result=await read('pad');
      if(scope&&scope!==result.scope){
        stopped=true;
        emit('account');
        return;
      }
      const previous=version;
      scope=result.scope;
      version=result.version;
      confirmed=result.data;
      if(latest===undefined){
        latest=confirmed;
        restore(confirmed);
        emit(confirmed?'restored':'empty');
      }else if(pending()&&version!==previous&&(previous||confirmed!==null||version!==scope)){
        stopped=true;
        emit('conflict');
        return;
      }
      stopped=false;
    }catch{
      stopped=true;
      emit('error');
      return;
    }finally{running=false}
    if(pending())await flush();
    else if(status==='loading')emit(confirmed?'saved':'empty');
  }
  return {
    load,flush,
    get comparison(){
      if(status==='conflict')return structuredClone({local:latest,remote:confirmed});
    },
    resolve(choice){
      if(status!=='conflict'||!['local','remote'].includes(choice))return;
      stopped=false;
      if(choice==='remote'){
        latest=confirmed;
        restore(confirmed);
        emit(confirmed?'restored':'empty');
      }else return flush(); // still requires the version shown in the comparison
    },
    get status(){return status},
    get unsafe(){return running&&status==='saving'||pending()||stopped&&latest!==undefined},
    change(data,immediate=false){
      latest=data;
      clearTimeout(timer);
      if(stopped||!version||running)return;
      if(immediate)return flush();
      emit('saving');
      timer=setTimeout(flush,delay);
    }
  };
}
