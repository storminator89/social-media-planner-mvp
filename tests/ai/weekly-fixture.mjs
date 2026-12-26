import {readFileSync} from 'node:fs';
import {encryptedRecord} from '../../modules/ai/openai-account.mjs';
import {D1TestAdapter} from '../data/support.mjs';
import {PlannerRepository} from '../../modules/data/repository.mjs';
import {createSitesHandler} from '../../worker/handler.mjs';

export const origin='https://planner.example',zone='Europe/Berlin';
export const settings={prompt:'Beispiele aus unserer Druckwerkstatt',targets:['facebook'],zone,days:[1,3,5],time:'10:00',brandId:null,model:'gpt-5.4-mini'};

export async function weeklyFixture({before=async()=>{},clock=Date.now,publicTransport,mediaTransport,postAt,resultFor}={}){
  const DB=new D1TestAdapter();
  for(const {tag} of JSON.parse(readFileSync(new URL('../../drizzle/meta/_journal.json',import.meta.url))).entries.slice(8))
    DB.sql.exec(readFileSync(new URL('../../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  const env={DB,TAKT_SITE_ID:'demo',TAKT_SITE_ORIGIN:origin,
    TAKT_AI_VAULT_KEY:Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64')};
  const profile={key:'sk-test-'+crypto.randomUUID(),selected:{text:'gpt-5.4',image:null,voice:null,transcribe:null},
    choices:{text:['gpt-5.4',settings.model],image:[],voice:[],transcribe:[]},brand:''};
  await (await encryptedRecord(env,'alice')).save(profile);
  const calls=[];
  const handler=createSitesHandler({
    clock,publicTransport:publicTransport??(async()=>{throw Error('No web access')}),oauthTransport:async()=>{throw Error('No social access')},
    async aiTransport(req){
      if(new URL(req.url).pathname!=='/v1/responses'){
        if(mediaTransport)return mediaTransport(req);
        throw Error('No other AI endpoints');
      }
      const body=await req.json();
      calls.push(body);
      await before(body);
      const posts=resultFor?[]:Array.from({length:JSON.parse(body.input).count},(_,i)=>postAt?postAt(calls.length,i,body):({title:'Motiv '+(i+1),text:'Neues aus dem Atelier '+(i+1)}));
      return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(resultFor?resultFor(body):{posts})}]}]});
    }
  });
  const fetch=request=>handler.fetch(request,env);
  const send=(data,user='alice',headers={},path='weekly')=>fetch(new Request(origin+'/api/ai/'+path,{
    method:data===undefined?'GET':'POST',body:JSON.stringify(data),headers:{'oai-authenticated-user-id':user,
      Origin:origin,'X-Planner-Request':'1','Content-Type':'application/json',...headers}}));
  const repo=new PlannerRepository(DB);
  const load=()=>repo.load('alice');
  return {env,fetch,send,repo,load,calls,profile,close:()=>DB.sql.close()};
}
