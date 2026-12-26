import {encryptedRecord} from './openai-account.mjs';

export const exactFields=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&
  Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
export const validLine=(value,n)=>typeof value==='string'&&value.isWellFormed()&&value.length<=n&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value);
export function editorialRecord(env,owner,origin,kind){
  const key=JSON.stringify([env.TAKT_SITE_ID??'',origin,owner,kind]);
  return encryptedRecord(env,key,'editorial');
}
