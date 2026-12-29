import {cloudMinutes} from './cloud-config.mjs';
import {runSchedules} from '../../worker/schedules.mjs';

// No payload can specify a principal, grant, destination, clock or message.
// Both adapters use the existing guarded provider runners and atomic claims.
export async function cloudTick(env,{owner,origin,clock=Date.now,transport,pushTransport,prepareMorning}) {
  if(!cloudMinutes(env)||!owner||owner!==env.TAKT_LINKEDIN_SETUP_OWNER||origin!==env.TAKT_SITE_ORIGIN||
     !origin.startsWith('https://')||!env.DB?.prepare)throw Error('QUEUE_DISABLED');
  // Both jobs finish even when one fails. A failed editorial review must
  // never turn a successful provider delivery into a retriable queue error.
  const [delivery]=await Promise.allSettled([
    runSchedules(env,{owner,origin,clock,transport,pushTransport}),
    Promise.resolve().then(()=>prepareMorning?.(env,{owner,origin}))
  ]);
  if(delivery.status==='rejected')throw delivery.reason;
  const counts=delivery.value;
  if(!Object.keys(counts).length)throw Error('QUEUE_OFFLINE');
  return {checkedAt:new Date(clock()).toISOString(),examined:counts,more:Object.values(counts).some(n=>n>=5)};
}

// Sites Dispatch authenticates and consumes the service bearer on an owner-private
// deployment. No browser sessions, bodies or parameters are accepted on this path.
async function acceptsServiceRequest(request,env,header,value) {
  const url=new URL(request.url);
  if(!cloudMinutes(env)||url.origin!==env.TAKT_SITE_ORIGIN||url.protocol!=='https:'||
    request.method!=='POST'||url.search||request.headers.get(header)!==value||
    ['Origin','Sec-Fetch-Site','Cookie','oai-authenticated-user-id'].some(k=>request.headers.has(k)))
    return false;
  // Dispatch may forward a zero-length stream instead of null. Check the
  // actual stream, rejecting the first byte without buffering the body.
  if(request.body) {
    const reader=request.body.getReader();
    try {
      for (;;) {
        const {done,value}=await reader.read();
        if(done)break;
        if(value?.length){await reader.cancel();return false;}
      }
    } catch {return false;}
    finally {reader.releaseLock();}
  }
  return true;
}

export async function serviceTick(request,env,{clock,transport,pushTransport,prepareMorning}) {
  if(!await acceptsServiceRequest(request,env,'X-Takt-Queue','tick-v1')||request.headers.has('X-Takt-Morning'))return new Response(null,{status:403});
  const url=new URL(request.url);
  try {
    return Response.json(await cloudTick(env,{owner:env.TAKT_LINKEDIN_SETUP_OWNER,origin:url.origin,clock,transport,pushTransport,prepareMorning}));
  } catch {
    return Response.json({error:'QUEUE_INCOMPLETE'},{status:503});
  }
}

// Non-sending deployment check. No timer job, planner or provider runner is
// passed to this endpoint. Keep check headers distinct from live delivery.
export async function serviceCheck(request,env,clock,check){
  if(!await acceptsServiceRequest(request,env,'X-Takt-Morning','check-v1')||request.headers.has('X-Takt-Queue'))
    return new Response(null,{status:403});
  try{
    const result=await check({env,owner:env.TAKT_LINKEDIN_SETUP_OWNER,origin:env.TAKT_SITE_ORIGIN,now:clock()});
    return Response.json(result,{headers:{'Cache-Control':'no-store'}});
  }catch{return Response.json({error:'CHECK_FAILED'},{status:503})}
}
