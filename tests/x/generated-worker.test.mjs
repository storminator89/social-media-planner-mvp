import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
import {webcrypto} from 'node:crypto';
import {input,OWNER} from './support.mjs';
test('generated Worker cannot activate X with credentials or an arbitrary environment hook',async()=>{
 let calls=0,writes=0;
 const context=createContext({crypto:webcrypto,Request,Response,Headers,URL,URLSearchParams,TextEncoder,TextDecoder,Uint8Array,AbortController,performance,setTimeout,clearTimeout,atob,btoa,fetch(){calls++;throw new Error('Unexpected network');}});
 const source=readFileSync(new URL('../../dist/server/index.js',import.meta.url),'utf8');
 runInContext(source.replace('export default ','globalThis.worker = '),context);
 const env={DB:{prepare(){writes++;throw new Error('Unexpected DB access');},batch(){writes++;throw new Error('Unexpected DB access');}},TAKT_X_ENABLED:'true',TAKT_X_CONFIGURATION:JSON.stringify(input),TAKT_X_CLIENT_SECRET:'fixture-secret',TAKT_X_KEYRING_JSON:JSON.stringify({activeKeyId:'fixture',keys:{fixture:Buffer.alloc(32,9).toString('base64')}}),xAuthorizeAction:()=>true};
 const request=(path,method='GET',owner=OWNER)=>context.worker.fetch(new Request(input.siteOrigin+'/api/providers/x/'+path,{method,headers:{'oai-authenticated-user-id':owner,Origin:input.siteOrigin,'Content-Type':'application/json','X-Planner-Request':'1'},...(method==='POST'?{body:'{}'}:{})}),env);
 const readiness=await request('oauth/readiness');assert.equal(readiness.status,200);const dto=await readiness.json();assert.equal(dto.connected,false);assert.equal(dto.canStart,false);assert.equal(dto.canPublish,false);assert.equal(dto.canRefresh,false);assert.equal(dto.canDisconnect,false);
 for(const path of ['oauth/start','refresh','disconnect'])assert.equal((await request(path,'POST')).status,503);
 assert.equal((await request('oauth/callback?state=fixture&code=fixture')).status,503);
 assert.equal((await request('oauth/readiness','GET','')).status,401);
 assert.equal(calls,0);assert.equal(writes,0);
 assert.equal(runInContext('typeof process + ":" + typeof Buffer',context),'undefined:undefined');
});

test('generated Worker connects only the operator-approved X profile without a custom hook',async t=>{
 const {D1TestAdapter}=await import('../data/support.mjs');
 const {callback,response,grantBody}=await import('./support.mjs');
 const DB=new D1TestAdapter();
 DB.sql.exec(readFileSync(new URL('../../drizzle/0027_x_oauth.sql',import.meta.url),'utf8'));
 t.after(()=>DB.sql.close());
 const calls=[];
 const context=createContext({crypto:webcrypto,Request,Response,Headers,URL,URLSearchParams,TextEncoder,TextDecoder,Uint8Array,AbortController,performance,setTimeout,clearTimeout,atob,btoa,
  fetch(req){
   calls.push(req.url);
   if(req.url==='https://api.x.com/2/users/me')return response(req.url,{data:{id:'7654',username:'studio_nord'}});
   if(req.url==='https://api.x.com/2/oauth2/token')return response(req.url,grantBody({scope:'tweet.read users.read offline.access'}));
   throw Error('Unexpected request');
  }
 });
 const source=readFileSync(new URL('../../dist/server/index.js',import.meta.url),'utf8');
 runInContext(source.replace('export default ','globalThis.worker = '),context);
 const {siteId,siteOrigin,clientId,appConfigVersion,offlineAccess}=input;
 const env={DB,TAKT_X_ENABLED:'true',TAKT_X_CONFIGURATION:JSON.stringify(input),
  TAKT_X_ACCESS_POLICY:JSON.stringify({siteId,clientId,appConfigVersion,offlineAccess,ownerId:OWNER,profileAccess:true,storeCredentials:true,apiCostsApproved:true}),
  TAKT_X_CLIENT_SECRET:'fixture-secret',TAKT_X_KEYRING_JSON:JSON.stringify({activeKeyId:'k',keys:{k:Buffer.alloc(32,9).toString('base64')}})};
 const start=await context.worker.fetch(new Request(siteOrigin+'/api/providers/x/oauth/start',{method:'POST',
  headers:{'oai-authenticated-user-id':OWNER,Origin:siteOrigin,'Content-Type':'application/json','X-Planner-Request':'1'},body:'{}'}),env);
 assert.equal(start.status,200);
 const {authorizationUrl}=await start.json();
 assert.equal(new URL(authorizationUrl).searchParams.get('scope'),'tweet.read users.read offline.access');
 const result=await context.worker.fetch(new Request(callback(authorizationUrl),{
  headers:{'oai-authenticated-user-id':OWNER,Cookie:start.headers.get('Set-Cookie').split(';')[0],'Sec-Fetch-Site':'cross-site','Sec-Fetch-Mode':'navigate','Sec-Fetch-Dest':'document'}
 }),env);
 assert.equal(result.headers.get('Location'),siteOrigin+'/?x=linked#connections');
 const status=await context.worker.fetch(new Request(siteOrigin+'/api/providers/x/oauth/readiness',{headers:{'oai-authenticated-user-id':OWNER}}),env);
 const dto=await status.json();
 assert.equal(dto.connection.username,'studio_nord');
 assert.equal(dto.connected,true);
 assert.equal(dto.canPublish,false);
 assert.deepEqual(calls,['https://api.x.com/2/oauth2/token','https://api.x.com/2/users/me']);
});
