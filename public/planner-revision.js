export async function plannerRevision(fetcher,signal) {
  const response=await fetcher('/api/planner/revision',{
    signal,credentials:'same-origin',cache:'no-store',redirect:'error',
    headers:{Accept:'application/json','X-Planner-Request':'1'}
  });
  if (response.status!==200 || response.redirected ||
      response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json') return null;
  const body=await response.json();
  return Number.isSafeInteger(body?.revision) && body.revision>=0 && Object.keys(body).length===1 ? body.revision : null;
}
