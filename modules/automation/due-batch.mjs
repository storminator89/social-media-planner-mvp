// Reserve one cleanup slot after an outage. Do not spend a whole tick expiring
// old jobs while a newer, still approved post is about to miss its deadline.
// The second read is only needed if the normal bounded result is congested.
// These reads confer no write authority. The provider claim is still required.
export async function dueBatch(read,expired,limit=5){
  const first=await read(false,limit);
  if(first.length<limit||first.filter(expired).length<2)return first;
  const live=await read(true,limit-1);
  const old=first.filter(expired);
  return [old[0],...live,...old.slice(1,limit-live.length)];
}
