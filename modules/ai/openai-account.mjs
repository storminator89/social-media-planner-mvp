// The server's wrapping key never doubles as a provider credential.
// Profiles are bound to the identity supplied by Sites and a random revision.
const encode=value=>new TextEncoder().encode(value);
function b64(data){
  const buffer=new Uint8Array(data);
  let binary='';
  for(let i=0;i<buffer.length;i+=8192)binary+=String.fromCharCode(...buffer.subarray(i,i+8192));
  return btoa(binary);
}
const bytes=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
const models={
  text:['gpt-6-luna','gpt-6.1-terra','gpt-6.2-sol','gpt-6.3-astra','gpt-5.4-mini','gpt-5.4-nano','gpt-5.4','gpt-5.5','gpt-5.2','gpt-5.1','gpt-5','gpt-5-mini','gpt-5-nano','gpt-4.1-mini','gpt-4.1','gpt-4.1-nano','gpt-4o-mini','gpt-4o'],
  image:['gpt-image-2.6-flare','gpt-image-2.6-sunburst','gpt-image-2.5-flare','gpt-image-2.5-sunburst','gpt-image-2','gpt-image-1.5','gpt-image-1-mini','gpt-image-1'],
  voice:['gpt-realtime-2.1-mini','gpt-realtime-2.1','gpt-4o-mini-tts'],
  transcribe:['gpt-transcribe','gpt-4o-mini-transcribe','gpt-4o-transcribe','whisper-1']
};
function assert(ok){if(!ok)throw Error('Invalid settings')}
function settings(data,available){
  assert(typeof data.brand==='string'&&data.brand.length<=1500&&!data.brand.includes('\0'));
  const selected={};
  for(const kind of Object.keys(models)){
    const id=data.selected?.[kind];
    assert(id===null&&!available[kind].length||available[kind].includes(id));
    selected[kind]=id;
  }
  return {brand:data.brand.trim(),selected};
}
function summary(available,version,profile){
  return {available,version,connected:!!profile,...(profile?{
    choices:profile.choices,selected:profile.selected,brand:profile.brand
  }:{})};
}
export async function encryptedRecord(env,owner,kind=false){
  if(!env.DB?.prepare||!env.TAKT_AI_VAULT_KEY)return null;
  const raw=bytes(env.TAKT_AI_VAULT_KEY);
  assert(raw.length===32);
  const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
  const purpose=kind==='editorial'?'takt/editorial/v1':kind==='learning'?'takt/learning/v1':kind==='weekly'?'takt/weekly/v1':kind?'takt/knowledge/v1':'takt/openai/v1';
  const context=version=>encode(JSON.stringify([purpose,owner,version]));
  const table=kind==='editorial'?'ai_editorial_records':kind==='learning'?'ai_post_learning':kind==='weekly'?'ai_weekly_plans':kind?'ai_knowledge':'openai_profiles';
  const row=await env.DB.prepare(`SELECT version,sealed FROM ${table} WHERE owner_id=?`).bind(owner).first();
  const version=row?.version??b64(await crypto.subtle.digest('SHA-256',context('empty')));
  let profile=null;
  if(row?.sealed){
    const [nonce,payload]=row.sealed.split('.');
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(nonce),additionalData:context(version)},key,bytes(payload));
    profile=JSON.parse(new TextDecoder().decode(plain));
  }
  return {profile,version,
    async save(next){
      const id=crypto.randomUUID();
      let sealed=null;
      if(next){
        const iv=crypto.getRandomValues(new Uint8Array(12));
        const payload=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:context(id)},key,encode(JSON.stringify(next)));
        sealed=b64(iv)+'.'+b64(payload);
      }
      const result=row?
        await env.DB.prepare(`UPDATE ${table} SET version=?,sealed=? WHERE owner_id=? AND version=?`).bind(id,sealed,owner,version).run():
        await env.DB.prepare(`INSERT INTO ${table}(owner_id,version,sealed) VALUES(?,?,?) ON CONFLICT(owner_id) DO NOTHING`).bind(owner,id,sealed).run();
      return result.meta?.changes===1?id:null;
    }
  };
}
export async function accountVault(env,owner){
  const record=await encryptedRecord(env,owner);
  if(!record)return null;
  const {profile,version}=record;
  return {
    profile,version,summary:()=>summary(true,version,profile),
    async write(data,inventory){
      let next=null;
      if(data.action==='connect'){
        const ids=new Set(inventory.data.map(item=>item.id));
        const choices={},selected={};
        for(const [kind,list] of Object.entries(models)){
          choices[kind]=list.filter(id=>ids.has(id));
          selected[kind]=choices[kind].includes(profile?.selected[kind])?profile.selected[kind]:choices[kind][0]??null;
        }
        if(!Object.values(selected).some(Boolean))return {unsupported:true};
        next={key:data.key,choices,selected,brand:profile?.brand??''};
      }else if(data.action==='preferences'&&profile){
        next={...profile,...settings(data,profile.choices)};
      }else assert(data.action==='remove'&&profile);
      const id=await record.save(next);
      return id?summary(true,id,next):null;
    }
  };
}
