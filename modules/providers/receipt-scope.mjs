// A long account history can hide earlier deliveries. Allow a bounded lookup
// of all receipts for the requested posts, irrespective of their dates. The
// normal owner/site filters and per-source history caps remain in force.
export async function receiptScope(request, db, owner) {
  const {searchParams: query, hash} = new URL(request.url);
  const raw = query.get('revision');
  const revision = Number(raw);
  const posts = (query.get('posts') ?? '').split(',');
  if (
    hash ||
    request.method !== 'GET' ||
    request.headers.get('X-Planner-Request') !== '1' ||
    query.size !== 2 ||
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    String(revision) !== raw ||
    posts.length > 64 ||
    new Set(posts).size !== posts.length ||
    posts.some(id => !/^[A-Za-z0-9_-]{1,100}$/.test(id))
  )
    return null;

  const found = await db
    .prepare(
      `SELECT count(*) AS total FROM planner_posts p
    JOIN planner_profiles a ON p.owner_id=a.owner_id
    WHERE a.owner_id=? AND a.revision=? AND p.id IN (SELECT value FROM json_each(?))`
    )
    .bind(owner, revision, JSON.stringify(posts))
    .first();
  return found?.total === posts.length ? {revision, posts} : null;
}
