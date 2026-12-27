import {OAUTH_HTTP_HEADERS,trustedRequestOwner} from '../oauth/http-primitives.mjs';
import {createDeadline} from '../oauth/deadline.mjs';
import {metaPostTitle} from '../meta/confirmed-posts.mjs';
import {postPatterns} from '../meta/post-patterns.mjs';
import {channels,activeAccount} from './accounts.mjs';
import {readChannel} from './readers.mjs';

const json=(data,status=200)=>Response.json(data,{headers:OAUTH_HTTP_HEADERS,status});
const fail=(status,code)=>json({error:{code}},status);
export const validTarget=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);

export async function channelReport(env,scope){
  const {provider,days,clock,timeoutMs=12000}=scope;
  const deadline=createDeadline(timeoutMs);
  try{
    const account=await deadline.run(activeAccount(env,scope));
    if(!account)return fail(409,'CHANNEL_CONNECTION_REQUIRED');
    const {rows,partial,hasMore}=await deadline.run(readChannel(env.DB,scope,account,deadline));
    const current=await deadline.run(activeAccount(env,{...scope,expectedTarget:account.id}));
    if(!current||JSON.stringify(current.version)!==JSON.stringify(account.version))return fail(409,'CHANNEL_CONNECTION_REQUIRED');
    const posts=rows.map(({id,recorded_at_ms,post_text,link,metrics})=>({
      id,date:new Date(recorded_at_ms).toISOString(),title:metaPostTitle(post_text),link,metrics
    }));
    const measuredAt=clock();
    return json({provider,days,measuredAt,account:account.label,targetId:account.id,choices:account.choices,
      posts,learning:postPatterns(provider,posts,rows,measuredAt),partial,hasMore});
  }catch{return fail(502,'CHANNEL_METRICS_UNAVAILABLE')}
  finally{deadline.close()}
}

export async function handlePerformance(request,env,{clock=Date.now,transport,loadPerformanceAccount}={}){
  const {origin,searchParams:q,pathname}=new URL(request.url);
  if(pathname!=='/api/providers/performance')return null;
  if(request.method!=='GET')return fail(405,'METHOD_NOT_ALLOWED');
  if(request.headers.get('X-Planner-Request')!=='1'||request.headers.get('Sec-Fetch-Site')==='cross-site'||
     request.headers.has('Origin')&&request.headers.get('Origin')!==origin||
     env.TAKT_SITE_ORIGIN&&env.TAKT_SITE_ORIGIN!==origin)return fail(403,'CROSS_ORIGIN_REQUEST');
  let owner;
  try{owner=trustedRequestOwner(request)}catch{return fail(401,'SIGN_IN_REQUIRED')}
  const provider=q.get('provider'),days=q.get('days'),expectedTarget=q.get('target');
  if(!channels.includes(provider)||!['7','30','90'].includes(days)||q.size!==(expectedTarget===null?2:3)||
     expectedTarget!==null&&(provider!=='linkedin'||!validTarget(expectedTarget)))return fail(400,'INVALID_REQUEST');
  if(provider==='x'&&request.headers.get('X-Takt-X-Read')!=='1')return fail(403,'READ_CONFIRMATION_REQUIRED');
  return channelReport(env,{provider,owner,siteOrigin:origin,clock,days:Number(days),transport,expectedTarget,loadPerformanceAccount});
}
