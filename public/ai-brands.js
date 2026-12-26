import {channelNames,metricLabels} from './report-channels.js';
// No "last brand" in storage, cookies, or a shared global. Each window, post
// and workflow starts independently. A persisted post is resolved by the server.
const instances=new WeakMap();
const off='Ohne Markenwissen';
export const withoutBrand=()=>({'X-Takt-Knowledge':'off'});
export function brandHeaders(id,postId){
  if(!id)return withoutBrand();
  return {'X-Takt-Brand':id,...(postId?{'X-Takt-Post':postId}:{})};
}

async function directory(postId,body){
  const res=await fetch('/api/ai/knowledge/brands',{
    method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',
    headers:{'X-Planner-Request':'1',...(postId?{'X-Takt-Post':postId}:{}),
      ...(body?{'Content-Type':'application/json'}:{})},
    signal:AbortSignal.timeout(12000),body:body?JSON.stringify(body):undefined
  });
  const result=await res.json().catch(()=>null);
  if(!res.ok||!Array.isArray(result?.brands)||!result.version)
    throw Object.assign(Error(result?.error?.message||'Marken nicht verfügbar.'),{code:result?.error?.code});
  return result;
}

export async function savedBrand(postId){return (await directory(postId)).brandId??null}

export function brandPicker(select,{postId=null,initial=null,changed=()=>{},warn=()=>{},manage=true}={}){
  let selected=null,version,change=0,busy=false,blocked=false,binding=false;
  const alive=()=>instances.get(select)===api;
  function paint(data,id){
    version=data.version;blocked=false;
    selected=id&&data.brands.some(brand=>brand.id===id)?id:null;
    select.replaceChildren(new Option(off,''),...data.brands.map(({id,name})=>new Option(name,id)));
    if(manage)select.append(new Option('Marken verwalten …','manage'));
    select.value=selected||'';
    select.title=select.selectedOptions[0].textContent;
    changed(selected);
  }
  async function load(seed=selected){
    const token=++change;
    busy=true;select.disabled=true;
    try{
      const data=await directory(postId);
      if(alive()&&token===change)paint(data,postId?data.brandId:seed);
    }catch(error){
      if(!alive()||token!==change)return;
      // On errors never pick the first brand or reuse an earlier draft’s scope.
      selected=version=null;
      blocked=error.code!=='AI_KNOWLEDGE_CONFIG'||!!seed;
      select.replaceChildren(new Option(off,''),new Option('Marken neu laden','retry'));
      if(blocked){
        const issue=new Option('Marken nicht geladen','unavailable');
        issue.disabled=true;select.prepend(issue);select.value=issue.value;
      }
      select.title=error.message;
      if(blocked&&(postId||seed))warn('Marken nicht geladen. Bitte neu laden oder „Ohne Markenwissen“ wählen.');
      changed(null);
    }finally{
      if(alive()&&token===change){busy=false;select.disabled=false}
    }
  }
  async function bind(ids,id=selected,adopt=true){
    if(!version||busy||!alive())throw Error('Marke bitte erneut auswählen.');
    binding=busy=true;select.disabled=true;
    const token=++change;
    try{
      const result=await directory(null,{action:'assign',brandId:id,postIds:ids,version});
      if(!alive()||token!==change)return;
      if(adopt&&ids.length===1)postId=ids[0];
      paint(result,id);
    }finally{
      if(alive()&&token===change){binding=busy=false;select.disabled=false}
    }
  }
  const api={
    get id(){return selected},
    get busy(){return busy},
    get binding(){return binding},
    get postId(){return postId},
    get name(){return select.selectedOptions[0]?.textContent||off},
    headers(){
      if(busy||!alive())throw Error('Bitte warten, bis die Marke geladen ist.');
      if(blocked)throw Error('Bitte Marken neu laden oder „Ohne Markenwissen“ wählen.');
      return brandHeaders(selected,postId);
    },
    bind,refresh:load
  };
  instances.set(select,api);
  select.replaceChildren(new Option('Marken laden …',''));
  select.onchange=async()=>{
    if(!alive()||busy)return;
    const id=select.value||null;
    select.value=selected||'';
    if(id==='retry')return load();
    if(id==='manage'){
      select.dispatchEvent(new CustomEvent('takt-manage-brands',{bubbles:true,detail:{picker:api}}));
      return;
    }
    if(blocked&&!id){
      blocked=false;select.title=off;changed(null);return;
    }
    if(id===selected)return;
    if(postId){
      if(!confirm('Marke für diesen Beitrag ändern und direkt speichern?'))return;
      try{await bind([postId],id)}
      catch(e){warn(e.message);await load()}
    }else{
      selected=id;
      select.value=id||'';
      select.title=select.selectedOptions[0].textContent;
      changed(id);
    }
  };
  void load(initial);
  return api;
}

export function evidenceLabel(evidence){
  if(!Array.isArray(evidence)||!evidence.length)return '';
  return 'KI-Kontext · '+evidence.map(({provider,goal,count})=>{
    return channelNames[provider]+' · '+metricLabels(provider)[goal]+' aus '+count+' Beiträgen';
  }).join(' / ');
}
