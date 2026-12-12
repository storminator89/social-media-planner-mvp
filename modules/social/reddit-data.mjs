import {redditName,redditPostError,validRedditCommunity} from '../data/reddit-rules.mjs';
import {OAuthHttpError} from '../oauth/http-primitives.mjs';

const reject=(code,status=409)=>{throw new OAuthHttpError(status,code);};
const normalized=value=>value.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu,' ');
async function digest(values) {
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(values)));
  return Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
}

export async function redditPolicy(target,name) {
  if (!name || redditName(name)!==name) reject('REDDIT_COMMUNITY_UNAVAILABLE',400);
  const community=await target.community(name);
  if (!validRedditCommunity(community) || community.name.toLowerCase()!==name.toLowerCase()) {
    reject('REDDIT_COMMUNITY_UNAVAILABLE');
  }
  // Approval belongs to the exact account, visible rules, allowed flairs and submission restrictions.
  // Never persist the community's rules in the publication ledger.
  const policyId=await digest(['reddit-policy-v1',target.siteId,target.connectionId,target.revision,target.subject,community]);
  return {community,policyId};
}

async function currentPolicy(target,post,policyId) {
  if (typeof policyId!=='string' || !/^[a-f0-9]{64}$/.test(policyId)) reject('INVALID_REQUEST',400);
  const current=await redditPolicy(target,post.community);
  if (current.policyId!==policyId) reject('REDDIT_POLICY_CHANGED');
  const error=redditPostError(post,current.community);
  if (error) reject(error,400);
  return current.community;
}

export async function prepareReddit(target,body,variant) {
  const {title,community,flairId,nsfw,spoiler,policyId}=body;
  const text=variant?variant.text:body.text;
  if (typeof title!=='string' || title.length>300 || !title.trim() || title!==title.trim() ||
      !title.isWellFormed() || /[\x00-\x1f\x7f]/.test(title)) reject('REDDIT_TITLE_INVALID',400);
  if (typeof text!=='string' || text.length>20000 || !text.isWellFormed() ||
      /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)) reject('REDDIT_TEXT_INVALID',400);
  if (flairId!==null && (typeof flairId!=='string' || !/^[A-Za-z0-9_-]{1,36}$/.test(flairId))) reject('REDDIT_FLAIR_INVALID',400);
  if (typeof nsfw!=='boolean' || typeof spoiler!=='boolean') reject('INVALID_REQUEST',400);
  const post={community,title,text,flairId,nsfw,spoiler};
  const policy=await currentPolicy(target,post,policyId);
  const flairText=policy.flairs.find(item=>item.id===flairId)?.text??null;
  const postDigest=await digest(['reddit-post-v1',normalized(title),normalized(text)]);
  return {...post,community:policy.name,flairText,policyId,postDigest};
}

export function reviewedReddit(row) {
  return {community:row.community,title:row.post_title,text:row.post_text,flairId:row.flair_id,
    flairText:row.flair_text,nsfw:!!row.nsfw,spoiler:!!row.spoiler};
}

export async function redditRequest(row,target) {
  const {flairText,...post}=reviewedReddit(row);
  const policy=await currentPolicy(target,post,row.policy_id);
  if ((policy.flairs.find(item=>item.id===post.flairId)?.text??null)!==flairText) reject('REDDIT_POLICY_CHANGED');
  return {post};
}
