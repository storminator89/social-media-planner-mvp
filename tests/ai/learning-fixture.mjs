import {origin,weeklyFixture} from './weekly-fixture.mjs';
import {handleAIRequest} from '../../modules/ai/http.mjs';
import {handleMetaPerformance} from '../../modules/meta/performance-http.mjs';

export const day=86400000;
export async function learningFixture(){
  let now=Date.parse('2026-12-13T21:40:00Z');
  const clock=()=>now;
  const f=await weeklyFixture({clock});
  const {env}=f;
  Object.assign(env,{TAKT_META_ENABLED:'true',TAKT_META_APP_SECRET:'test-secret'});
  const connection={pageId:'123',pageName:'Atelier',instagramAccountId:'456',instagramUsername:'atelier',
    connectionId:'test',revision:1,apiVersion:'v26.0',pageAccessToken:'test-token'};
  const loadConnection=async(_env,{owner})=>owner==='alice'?connection:null;
  const reads=[],prompts=[];
  const comments=[2,1,16,20,12];
  const titles=['Neues aus dem Atelier','Offene Werkstatt am Samstag','Wie entsteht unser Papier?',
    'Welche Farben sollen wir als Nächstes drucken?','Was steckt in deinem Skizzenbuch?'];
  for(const provider of ['facebook','instagram']){
    for(const [i,title] of titles.entries()){
      const fb=provider==='facebook',id=(fb?'123_':'')+(100+i);
      env.DB.sql.prepare(`INSERT INTO meta_publications (id,owner_id,site_origin,provider,connection_id,connection_revision,
        target_id,target_label,post_text,fingerprint,expires_at_ms,status,remote_id,recorded_at_ms)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id,'alice',origin,provider,'test',1,fb?'123':'456','Atelier',
        title,'fingerprint',now,'published',id,now-(i+1)*day);
    }
  }
  async function graph(req){
    const id=new URL(req.url).pathname.split('/').pop();
    reads.push(req.method);
    const n=comments[Number(id.at(-1))];
    const response=Response.json(id.includes('_')?{id,comments:{summary:{total_count:n}},reactions:{summary:{total_count:3}}}:
      {id,comments_count:n,like_count:3});
    Object.defineProperty(response,'url',{value:req.url});
    return response;
  }
  async function ai(req){
    const input=JSON.parse((await req.json()).input);
    prompts.push(input);
    const reply=input.kind==='plan'?{posts:Array.from({length:input.count},(_,i)=>({title:'Motiv '+i,text:'Beitrag '+i}))}:{text:'Entwurf'};
    return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(reply)}]}]});
  }
  const route=async req=>await handleMetaPerformance(req,env,{clock,loadConnection,transport:graph})||
    await handleAIRequest(req,env,{clock,loadConnection,oauthTransport:graph,transport:ai});
  const create=async name=>{
    const {version}=await (await f.send(undefined,'alice',{},'knowledge/brands')).json();
    return (await (await f.send({action:'create',version,name},'alice',{},'knowledge/brands')).json()).brandId;
  };
  const brand=await create('Druckwerkstatt'),other=await create('Galerie');
  const request=(body,path='knowledge/learning',headers={'X-Takt-Brand':brand})=>route(new Request(origin+'/api/ai/'+path,{
    method:body===undefined?'GET':'POST',body:JSON.stringify(body),headers:{'oai-authenticated-user-id':'alice',
      Origin:origin,'X-Planner-Request':'1','Content-Type':'application/json',...headers}}));
  return {...f,route,request,connection,reads,prompts,comments,brand,other,advance:()=>{now+=day}};
}
