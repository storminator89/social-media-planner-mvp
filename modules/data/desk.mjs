import {PlannerError,PLATFORMS,timezone} from './domain.mjs';

const channels=new Set(PLATFORMS.filter(id=>id!=='other'));
function requireValue(ok){
  if(!ok)throw new PlannerError(400,'INVALID_DESK','Kanalset oder Textfassung prüfen.');
}
function record(value,keys){
  requireValue(value&&typeof value==='object'&&!Array.isArray(value));
  requireValue(Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key)));
}
function text(value,limit){
  requireValue(typeof value==='string'&&value.length<=limit&&!value.includes('\0'));
}
function targets(list){
  requireValue(Array.isArray(list)&&list.every(id=>channels.has(id))&&new Set(list).size===list.length);
}
function validate(section,data){
  if(section==='pad'){
    if(data===null)return;
    record(data,['text','channels','variantTexts','day','minute','zone','setId']);
    text(data.text,20000);
    targets(data.channels);
    const variants=data.variantTexts;
    requireValue(variants&&typeof variants==='object'&&!Array.isArray(variants));
    for(const [key,value] of Object.entries(variants)){
      requireValue(data.channels.includes(key));
      text(value,20000);
    }
    text(data.day,10);
    requireValue(/^\d{4}-\d\d-\d\d$/.test(data.day)&&Number.isFinite(Date.parse(data.day))&&new Date(data.day).toISOString().slice(0,10)===data.day);
    requireValue(Number.isInteger(data.minute)&&data.minute>=0&&data.minute<1440);
    text(data.zone,100);
    timezone(data.zone);
    text(data.setId,60);
    return;
  }
  record(data,['items','favorite']);
  requireValue(Array.isArray(data.items)&&data.items.length<=12);
  const names=new Set(),ids=new Set();
  for(const item of data.items){
    record(item,['id','name','channels','signature','time']);
    text(item.id,60);
    requireValue(/^[a-zA-Z0-9_-]+$/.test(item.id)&&!ids.has(item.id));
    ids.add(item.id);
    text(item.name,40);
    const key=item.name.trim().toLowerCase();
    requireValue(key&&!names.has(key)&&!/[\r\n]/.test(item.name));
    names.add(key);
    targets(item.channels);
    requireValue(item.channels.length>0);
    text(item.signature,1200);
    text(item.time,5);
    requireValue(/^([01]\d|2[0-3]):[0-5]\d$/.test(item.time));
  }
  requireValue(data.favorite===''||ids.has(data.favorite));
}

// An opaque, account-specific initial precondition also protects a stale tab
// whose user changed before the first write. The principal always comes from Dispatch.
async function firstVersion(owner,section){
  const key=new TextEncoder().encode(JSON.stringify(['takt-desk',owner,section]));
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',key));
  return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
}
export async function deskDocument(db,owner,section,update){
  requireValue(section==='sets'||section==='pad');
  if(update===undefined){
    const row=await db.prepare('SELECT version,payload FROM planner_desk WHERE owner_id=? AND section=?').bind(owner,section).first();
    const scope=await firstVersion(owner,section);
    if(!row)return {scope,version:scope,data:section==='sets'?{items:[],favorite:''}:null};
    const data=JSON.parse(row.payload);
    validate(section,data);
    return {scope,version:row.version,data};
  }
  record(update,['version','data']);
  text(update.version,64);
  validate(section,update.data);
  const version=crypto.randomUUID(),payload=JSON.stringify(update.data);
  // Clearing writes a new revision with null payload. Old requests cannot
  // accidentally recreate a cleared text, even after a tab resumes.
  const result=update.version===await firstVersion(owner,section)
    ?await db.prepare('INSERT INTO planner_desk(owner_id,section,version,payload) VALUES(?,?,?,?) ON CONFLICT(owner_id,section) DO NOTHING').bind(owner,section,version,payload).run()
    :await db.prepare('UPDATE planner_desk SET version=?,payload=? WHERE owner_id=? AND section=? AND version=?').bind(version,payload,owner,section,update.version).run();
  if(result.meta?.changes!==1)throw new PlannerError(409,'DESK_CHANGED','Der Stand hat sich geändert. Bitte erneut prüfen.');
  return {version};
}
