import {redditName,redditPostError,validRedditCommunity} from '../data/reddit-rules.mjs';
import {getRedditPublishingGrant} from '../oauth/social-http.mjs';
import {validateRedditUserAgent} from '../oauth/social-providers.mjs';
import {createDeadline} from '../oauth/deadline.mjs';
import {createHTTP} from '../oauth/provider-http.mjs';
import {textId} from '../providers/token-cipher.mjs';

const api = 'https://oauth.reddit.com';
const unavailable = () => Error('REDDIT_COMMUNITY_UNAVAILABLE');
const rateLimit = () => Error('REDDIT_RATE_LIMIT');
const blocked = () => Error('REDDIT_SEND_BLOCKED');
const record = value => !!value && typeof value === 'object' && !Array.isArray(value);
const remote = id => typeof id === 'string' && /^[a-z0-9]{1,20}$/.test(id);
const postFlairType = value => [undefined,'LINK_FLAIR','text','richtext'].includes(value);

function publicCommunity(response,name) {
  const sub = response.data;
  if (response.kind !== 't5' || typeof sub?.display_name !== 'string' ||
      sub.display_name.toLowerCase() !== name.toLowerCase() || sub.subreddit_type !== 'public' ||
      !['any','self'].includes(sub.submission_type) || typeof sub.over18 !== 'boolean' ||
      (sub.user_is_banned !== undefined && sub.user_is_banned !== false) ||
      (sub.quarantine !== undefined && sub.quarantine !== false) || sub.can_submit === false) throw unavailable();
  return sub;
}

function submissionRules({rules}) {
  if (!Array.isArray(rules) || rules.length > 15) throw unavailable();
  const result = [];
  for (const rule of rules) {
    if (rule?.kind === 'comment') continue;
    if (!record(rule) || !['all','link',undefined].includes(rule.kind)) throw unavailable();
    result.push({title:rule.short_name,description:rule.description ?? ''});
  }
  return result;
}

function requirements(data) {
  // Never run moderator-supplied regexes. If a text requirement cannot be
  // represented by the editor's rule set, leave submission to Reddit.
  for (const key of ['title_regexes','body_regexes','body_required_strings']) {
    const list = data[key] ?? [];
    if (!Array.isArray(list) || list.length) throw unavailable();
  }
  if (typeof data.is_flair_required !== 'boolean' || (data.body_text_min_length ?? 0) !== 0 ||
      (data.body_text_max_length != null && data.body_text_max_length !== 0 &&
       (!Number.isSafeInteger(data.body_text_max_length) || data.body_text_max_length < 20000))) throw unavailable();
  const policy = data.body_restriction_policy ?? 'none';
  if (!['none','required','notAllowed'].includes(policy)) throw unavailable();
  return {
    flairRequired:data.is_flair_required,
    titleMin:data.title_text_min_length === 0 ? 1 : data.title_text_min_length ?? 1,
    titleMax:data.title_text_max_length === 0 ? 300 : data.title_text_max_length ?? 300,
    body:policy === 'none' ? 'optional' : policy === 'notAllowed' ? 'forbidden' : 'required',
    titleRequired:data.title_required_strings ?? [],
    titleForbidden:data.title_blacklisted_strings ?? [],
    textForbidden:data.body_blacklisted_strings ?? []
  };
}

function postFlairs(rows,sub) {
  if (!Array.isArray(rows) || rows.length > 350) throw unavailable();
  if (sub.can_assign_link_flair === false || sub.link_flair_enabled === false) return [];
  const seen = new Set(), result = [];
  for (const row of rows) {
    if (!record(row) || typeof row.id !== 'string' || !/^[A-Za-z0-9_-]{1,36}$/.test(row.id)) continue;
    if (seen.has(row.id)) throw unavailable();
    seen.add(row.id);
    if (row.mod_only !== false || !postFlairType(row.type) || !postFlairType(row.flair_type) ||
        typeof row.text !== 'string' || !row.text.trim() || row.text.length > 64 ||
        /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(row.text)) continue;
    result.push({id:row.id,text:row.text});
  }
  return result;
}

function submission(post,community) {
  if (redditPostError(post,community) || Object.keys(post).some(key=>!['community','title','text','flairId','nsfw','spoiler'].includes(key))) throw blocked();
  const {title,text,flairId,nsfw,spoiler} = post;
  return new URLSearchParams({api_type:'json',kind:'self',sr:community.name,title,text,
    ...(flairId && {flair_id:flairId}),nsfw:String(nsfw),spoiler:String(spoiler),sendreplies:'true'}).toString();
}

function outcome(status,body,accessToken) {
  const {json} = body;
  const receipt = value => value.id !== undefined || value.name !== undefined || value.url !== undefined;
  if (receipt(body) || body.data !== undefined) return {state:'unconfirmed'};
  if (status === 200 && record(json) && Array.isArray(json.errors) && body.error === undefined &&
      body.errors === undefined && json.error === undefined && !receipt(json)) {
    const data = json.data;
    if (body.success !== false && json.success !== false && !json.errors.length &&
        record(data) && remote(data.id) && !data.id.includes(accessToken) &&
        (data.name === undefined || data.name === 't3_'+data.id) &&
        data.error === undefined && data.errors === undefined && data.success !== false) {
      return {state:'published',remoteId:data.id};
    }
    if (body.success !== true && json.success !== true && json.errors.length &&
        (data == null || (record(data) && !Object.keys(data).length)) &&
        json.errors.every(row=>Array.isArray(row) && row.length === 3 && typeof row[0] === 'string' &&
          !!row[0].trim() && typeof row[1] === 'string' && (row[2] === null || typeof row[2] === 'string'))) return {state:'rejected'};
  }
  if ([400,401,403,404,429].includes(status) && body.error === status && typeof body.message === 'string' &&
      body.message.trim() && body.json === undefined && body.success !== true) return {state:'rejected'};
  return {state:'unconfirmed'};
}

export async function redditTarget(env,{owner,siteOrigin,transport,clock=Date.now}) {
  const userAgent = env?.TAKT_REDDIT_USER_AGENT;
  if (!textId(owner) || owner.trim() !== owner || typeof transport !== 'function' ||
      typeof clock !== 'function' || !validateRedditUserAgent(userAgent)) return null;
  const grant = await getRedditPublishingGrant(env,{owner,siteOrigin,clock});
  if (!grant || !/^[a-z0-9]{1,32}$/.test(grant.subject) || !/^u\/[A-Za-z0-9_-]{1,32}$/.test(grant.label)) return null;
  const {siteId,connectionId,revision,subject,label,expiresAtMs} = grant;
  const headers = token => ({Authorization:'Bearer '+token,Accept:'application/json','Cache-Control':'no-store','User-Agent':userAgent});
  let resumeAt = 0, checkedCommunity = null;

  function checkTime() {
    const now = clock();
    if (!Number.isSafeInteger(now) || now < 0 || now >= expiresAtMs ||
        env.TAKT_REDDIT_PUBLISHING_ENABLED !== 'true' || env.TAKT_REDDIT_USER_AGENT !== userAgent) throw blocked();
    if (now < resumeAt) throw rateLimit();
    resumeAt = 0;
  }
  async function access(deadline) {
    checkTime();
    const token = await deadline.run(grant.readAccess());
    if (!token) throw blocked();
    checkTime();
    return token;
  }

  // Stop the current sequence when the remaining budget is exhausted. No retry
  // or background timer, in particular after a possibly successful submission.
  async function exchange(request) {
    const response = await transport(request);
    if (response instanceof Response && !response.redirected && response.url === request.url) {
      const remaining = response.headers.get('x-ratelimit-remaining');
      if (response.status === 429 || (remaining !== null && Number(remaining) < 1)) {
        const seconds = Number(response.headers.get('retry-after') ?? response.headers.get('x-ratelimit-reset'));
        resumeAt = clock() + (Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 60)*1000;
      }
    }
    return response;
  }

  async function community(name) {
    checkedCommunity = null;
    if (!name || redditName(name) !== name) throw unavailable();
    const deadline = createDeadline(12000);
    try {
      const get = createHTTP(exchange);
      let token;
      async function read(path,redditFlairList=false) {
        token = await access(deadline);
        const {status,body} = await get(api+path+'?raw_json=1',{method:'GET',headers:headers(token)},deadline,{redditFlairList});
        if (status !== 200 || body.error !== undefined || body.errors !== undefined || body.success === false) throw unavailable();
        return body;
      }
      const prefix = '/r/'+name;
      const sub = publicCommunity(await read(prefix+'/about'),name);
      const rules = submissionRules(await read(prefix+'/about/rules'));
      const limits = requirements(await read('/api/v1/'+name+'/post_requirements'));
      const flairs = postFlairs(await read(prefix+'/api/link_flair_v2',true),sub);
      const result = {name:sub.display_name,nsfw:sub.over18,rules,flairs,requirements:limits};
      if (!validRedditCommunity(result)) throw unavailable();
      const visible = JSON.stringify(result);
      if ([token,userAgent,env.TAKT_REDDIT_CLIENT_SECRET].some(value=>value && visible.includes(value))) throw unavailable();
      checkTime();
      checkedCommunity = structuredClone(result);
      return result;
    } catch {
      if (resumeAt) throw rateLimit();
      throw unavailable();
    } finally { deadline.close(); }
  }

  async function send({beforeSend,post}) {
    let attempted = false;
    const deadline = createDeadline(15000);
    try {
      if (typeof beforeSend !== 'function') throw blocked();
      const current = checkedCommunity ?? await community(post?.community);
      checkedCommunity = null;
      const data = submission(post,current);
      const token = await access(deadline);
      const submit = createHTTP(async request=>{
        if (await beforeSend() !== true) throw blocked();
        deadline.check();
        checkTime();
        attempted = true;
        return exchange(request);
      });
      const {status,body} = await submit(api+'/api/submit',{method:'POST',
        headers:{...headers(token),'Content-Type':'application/x-www-form-urlencoded'},body:data},deadline);
      return outcome(status,body,token);
    } catch {
      if (!attempted) throw blocked();
      return {state:'unconfirmed'};
    } finally { deadline.close(); }
  }

  return Object.freeze({siteId,connectionId,revision,subject,label,expiresAtMs,community,send});
}
