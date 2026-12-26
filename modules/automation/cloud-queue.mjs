import {cloudMinutes} from './cloud-config.mjs';
import {runSchedules} from '../../worker/schedules.mjs';

// No payload can specify a principal, grant, destination, clock or message.
// Both adapters use the existing guarded provider runners and atomic claims.
export async function cloudTick(env,{owner,origin,clock=Date.now,transport}) {
  if(!cloudMinutes(env)||!owner||owner!==env.TAKT_LINKEDIN_SETUP_OWNER||origin!==env.TAKT_SITE_ORIGIN||
     !origin.startsWith('https://')||!env.DB?.prepare)throw Error('QUEUE_DISABLED');
  const counts=await runSchedules(env,{owner,origin,clock,transport});
  if(!Object.keys(counts).length)throw Error('QUEUE_OFFLINE');
  return {checkedAt:new Date(clock()).toISOString(),examined:counts,more:Object.values(counts).some(n=>n>=5)};
}

// Sites Dispatch authenticates and consumes the service bearer on an owner-private
// deployment. No browser sessions, bodies or parameters are accepted on this path.
export async function serviceTick(request,env,{clock,transport}) {
  const url=new URL(request.url);
  if(!cloudMinutes(env)||url.origin!==env.TAKT_SITE_ORIGIN||url.protocol!=='https:'||
    request.method!=='POST'||url.search||request.headers.get('X-Takt-Queue')!=='tick-v1'||
    ['Origin','Sec-Fetch-Site','Cookie','oai-authenticated-user-id'].some(k=>request.headers.has(k)))
    return new Response(null,{status:403});
  // Dispatch may forward a zero-length stream instead of null. Check the
  // actual stream, rejecting the first byte without buffering the body.
  if(request.body) {
    const reader=request.body.getReader();
    try {
      for (;;) {
        const {done,value}=await reader.read();
        if(done)break;
        if(value?.length){await reader.cancel();return new Response(null,{status:403});}
      }
    } catch {return new Response(null,{status:403});}
    finally {reader.releaseLock();}
  }
  try {
    return Response.json(await cloudTick(env,{owner:env.TAKT_LINKEDIN_SETUP_OWNER,origin:url.origin,clock,transport}));
  } catch {
    return Response.json({error:'QUEUE_INCOMPLETE'},{status:503});
  }
}
