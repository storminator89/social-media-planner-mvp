// Shared by the editor and Worker. Community-supplied strings are literals, never code or regexes.
const record=value=>!!value && typeof value==='object' && !Array.isArray(value);
const plain=(value,limit)=>typeof value==='string' && value.length<=limit && value.isWellFormed() &&
  !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value);
const label=(value,limit)=>plain(value,limit) && !!value.trim() && !/[\t\r\n\u202a-\u202e\u2066-\u2069]/.test(value);
const strings=items=>Array.isArray(items) && items.length<=200 && items.every(item=>plain(item,300) && item.length>0);
const lower=value=>value.normalize('NFC').toLowerCase();
const includesAny=(value,items)=>items.some(item=>value.includes(lower(item)));

export function redditName(value) {
  if (typeof value!=='string' || value.length>100) return null;
  const name=value.trim().replace(/^\/?r\//i,'');
  return /^[A-Za-z0-9][A-Za-z0-9_]{1,20}$/.test(name)?name:null;
}

export function redditTitleOnlyAllowed(items,title) {
  return Array.isArray(items) && !items.length && label(title,200);
}

export function validRedditCommunity(value) {
  if (!record(value) || !value.name || redditName(value.name)!==value.name || typeof value.nsfw!=='boolean') return false;
  const {rules,flairs,requirements:r}=value;
  if (!Array.isArray(rules) || rules.length>15 ||
      !rules.every(item=>record(item) && label(item.title,200) && plain(item.description,4000))) return false;
  if (!Array.isArray(flairs) || flairs.length>350 ||
      !flairs.every(item=>record(item) && typeof item.id==='string' && /^[A-Za-z0-9_-]{1,36}$/.test(item.id) && label(item.text,64)) ||
      new Set(flairs.map(item=>item.id)).size!==flairs.length) return false;
  return record(r) && typeof r.flairRequired==='boolean' && (!r.flairRequired || flairs.length>0) &&
    Number.isInteger(r.titleMin) && Number.isInteger(r.titleMax) && r.titleMin>=1 &&
    r.titleMin<=r.titleMax && r.titleMax<=300 && ['required','optional','forbidden'].includes(r.body) &&
    strings(r.titleRequired) && strings(r.titleForbidden) && strings(r.textForbidden);
}

export function redditPostError(post,community) {
  if (!validRedditCommunity(community) || !record(post) || typeof post.community!=='string' ||
      lower(post.community)!==lower(community.name)) return 'REDDIT_COMMUNITY_UNAVAILABLE';
  const {title,text,flairId,nsfw,spoiler}=post;
  const rule=community.requirements;
  if (!label(title,rule.titleMax) || title!==title.trim() || Array.from(title).length<rule.titleMin ||
      (rule.titleRequired.length && !includesAny(lower(title),rule.titleRequired)) ||
      includesAny(lower(title),rule.titleForbidden)) return 'REDDIT_TITLE_INVALID';
  if (!plain(text,20000) || (rule.body==='required' && !text.trim()) ||
      (rule.body==='forbidden' && text!=='') || includesAny(lower(text),rule.textForbidden)) return 'REDDIT_TEXT_INVALID';
  if (flairId===null ? rule.flairRequired : !community.flairs.some(item=>item.id===flairId)) return 'REDDIT_FLAIR_INVALID';
  if (typeof nsfw!=='boolean' || (community.nsfw && !nsfw)) return 'REDDIT_NSFW_REQUIRED';
  if (typeof spoiler!=='boolean') return 'INVALID_REQUEST';
  return null;
}
