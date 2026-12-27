import {BROWSER_HEADERS} from '../modules/security/http-policy.mjs';

export const SECURITY=Object.freeze({
  ...BROWSER_HEADERS,
  'Strict-Transport-Security':'max-age=31536000',
  'Vary':'oai-authenticated-user-id'
});

export function error(status,code,message){
  return Response.json({error:{code,message}},{status,headers:{
    ...SECURITY,'Content-Type':'application/json; charset=utf-8'
  }});
}

export function notFound(){
  return error(404,'NOT_FOUND','Endpunkt nicht vorhanden.');
}

export function secure(response,{publicResource=false}={}){
  const headers=new Headers(response.headers);
  for(const [key,value] of Object.entries(SECURITY)){
    if(publicResource && key==='Cross-Origin-Resource-Policy')continue;
    if(!headers.has(key))headers.set(key,value);
  }
  if(!publicResource && !/\bno-store\b/i.test(headers.get('Cache-Control')))headers.set('Cache-Control','private, no-store');
  return new Response(response.body,{status:response.status,headers});
}
