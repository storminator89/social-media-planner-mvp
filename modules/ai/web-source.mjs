// Use only the hosted Worker's public Internet transport. Never forward a
// browser request, cookies, account credentials or the OpenAI transport.
const hostname=/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const blocked=/(^|\.)(localhost|localhost6|local|localdomain|internal|corp|intranet|test|invalid|example|home|lan|arpa|onion|nip\.io|sslip\.io|localtest\.me)$/;
export function publicSource(value){
  if(typeof value!=='string'||value.length>1024||!/^https:\/\/[^/@]/i.test(value)||/[\\\s\u0000-\u001f?#]/.test(value))return null;
  let url;
  try{url=new URL(value)}catch{return null}
  if(url.protocol!=='https:'||url.port||url.username||url.password||url.hostname.length>253||!hostname.test(url.hostname)||blocked.test(url.hostname))return null;
  if(url.hostname==='github.com'||url.hostname==='www.github.com'){
    const parts=url.pathname.split('/').slice(1);
    if(parts.at(-1)==='')parts.pop();
    const [account,name,kind,ref,...path]=parts;
    if(!account||!name||!/^[a-z0-9-]{1,39}$/i.test(account)||!/^[a-z0-9_.-]{1,100}$/i.test(name))return null;
    const project=name.replace(/\.git$/i,'');
    if(!project||/^\.+$/.test(project))return null;
    const repo=account+'/'+project,link='https://github.com/'+repo,root='https://api.github.com/repos/'+repo;
    if(parts.length===2)return {link,repo,target:root+'/readme'};
    if(parts.length===4&&kind==='releases'&&ref==='latest')
      return {link:link+'/releases/latest',repo,release:true,target:root+'/releases/latest'};
    // A GitHub document is an explicit text file on a single branch or commit.
    // Avoid sending any caller-supplied query or path delimiters to the API.
    if(kind!=='blob'||!ref||!path.length||path.length>12||
       ![ref,...path].every(v=>/^[a-z0-9_.-]{1,128}$/i.test(v)&&!/^\.+$/.test(v))||
       !/\.(?:md|txt|markdown)$/i.test(path.at(-1)))return null;
    const file=path.join('/');
    return {link:link+'/blob/'+ref+'/'+file,repo,file,target:root+'/contents/'+file+'?ref='+ref};
  }
  return {link:url.href,target:url.href};
}

export function decode(text){
  const entities={amp:'&',lt:'<',gt:'>',nbsp:' ',quot:'"',apos:"'",ndash:'–',mdash:'—',auml:'ä',ouml:'ö',uuml:'ü',szlig:'ß',Auml:'Ä',Ouml:'Ö',Uuml:'Ü'};
  return text.replace(/&(#x[\da-f]{1,6}|#\d{1,7}|[a-z]{2,12});/gi,(all,key)=>{
    if(key[0]!=='#')return Object.hasOwn(entities,key)?entities[key]:all;
    const n=key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1));
    return n>0&&n<=0x10ffff?String.fromCodePoint(n):' ';
  });
}
export function extract(html,host){
  const title=html.match(/<title\b[^>]{0,512}>([^<]{1,512})<\/title>/i)?.[1];
  const start=html.search(/<main\b/i),end=html.toLowerCase().indexOf('</main>',start);
  const main=start>=0&&end>start?html.slice(start,end):html;
  const lines=[];
  let skip='',line='';
  function flush(){
    const clean=decode(line).replace(/\s+/gu,' ').trim();
    if(clean&&clean!==lines.at(-1))lines.push(clean);
    line='';
  }
  let comment=false;
  for(const [part] of main.matchAll(/<[^<>]{0,8192}>|[^<]+|</g)){
    if(part.startsWith('<!--')||part.startsWith('!--'))comment=true;
    if(comment){if(part.includes('-->'))comment=false;continue}
    if(!part.startsWith('<')){if(!skip)line+=part;continue}
    const tag=part.match(/^<(\/?[a-z0-9]+)/i)?.[1]?.toLowerCase();
    if(skip){if(tag==='/'+skip)skip='';continue}
    if(['head','script','style','nav','footer','noscript','form','svg','iframe','template','aside'].includes(tag)){skip=tag;continue}
    if(/^\/?(p|div|h[1-6]|li|article|section|tr|hr)$/.test(tag))flush();
    if(['br','/span','/strong','/a'].includes(tag))line+=' ';
    if(tag==='li')line='- ';
    if(/^h[1-6]$/.test(tag))line='## ';
  }
  flush();
  return {title:decode(title||host),body:lines.join('\n\n')};
}

async function readText(response){
  const limit=1024*1024;
  if(!response.body||Number(response.headers.get('Content-Length'))>limit)throw Error('size');
  const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
  let bytes=0,text='';
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)return text+decoder.decode();
      bytes+=value.byteLength;
      if(bytes>limit)throw Error('size');
      text+=decoder.decode(value,{stream:true});
    }
  }finally{void reader.cancel().catch(()=>{});reader.releaseLock()}
}

export async function fetchSource(source,origin,transport,feedReader=null){
  // Always derive the network destination from the visible link, even when
  // a caller hands us an already-parsed source with additional properties.
  source=publicSource(source?.link);
  if(!source)throw Error('source');
  const appHost=new URL(origin).hostname.replace(/^www\./,'');
  const control=new AbortController(),timer=setTimeout(()=>control.abort(),12000);
  let response,releaseList=false;
  try{
    for(let n=0;n<3;n++){
      const target=new URL(releaseList?source.target.replace(/\/latest$/,'?per_page=1'):source.target);
      if(target.hostname.replace(/^www\./,'')===appHost)throw Error('origin');
      response=await transport(new Request(target.href,{method:'GET',redirect:'manual',signal:control.signal,
        credentials:'omit',referrerPolicy:'no-referrer',
        headers:{Accept:source.release?'application/vnd.github+json':source.repo?'application/vnd.github.raw+json':feedReader?'application/rss+xml,application/atom+xml,application/xml,text/html,text/plain,text/markdown':'text/html,text/plain,text/markdown','User-Agent':'Takt-Knowledge/1.0'}}));
      if(response.redirected||response.url&&response.url!==target.href)throw Error('redirect');
      if(response.status===200)break;
      const status=response.status,location=response.headers.get('location');
      if(response.body)void response.body.cancel().catch(()=>{});
      response=null;
      // GitHub also returns 404 before the first stable release. Only the
      // radar may confirm that case, using a fixed public endpoint on GitHub.
      if(feedReader&&source.release&&n===0&&status===404){releaseList=true;continue}
      if(source.repo||!location||![301,302,303,307,308].includes(status))throw Error('status');
      const next=publicSource(new URL(location,target).href);
      if(!next||next.repo||new URL(next.target).hostname.replace(/^www\./,'')!==target.hostname.replace(/^www\./,''))throw Error('redirect');
      source=next;
    }
    if(response?.status!==200)throw Error('redirect');
    const mime=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
    const types=source.release?['application/json','application/vnd.github+json']:['text/html','text/markdown','text/plain','application/vnd.github.raw+json'];
    const xml=feedReader&&!source.repo&&['application/rss+xml','application/atom+xml','application/xml','text/xml'].includes(mime);
    if(!types.includes(mime)&&!xml)throw Error('type');
    const text=await readText(response),host=new URL(source.link).hostname;
    if(xml||feedReader&&!source.repo&&/^\s*(?:<\?xml[^>]*>\s*)?<(rss|feed)\b/i.test(text))
      return feedReader(text,source.link);
    let page;
    if(source.release){
      const item=JSON.parse(text);
      const tagged=v=>v?.draft===false&&typeof v.tag_name==='string'&&v.tag_name.trim();
      if(releaseList){
        if(!Array.isArray(item)||item.length>1||item.some(v=>!tagged(v)||v.prerelease!==true))throw Error('release');
        return {pages:[],waitingFor:'stable'};
      }
      if(!tagged(item)||item.prerelease!==false)throw Error('release');
      if(feedReader&&(item.body===null||typeof item.body==='string'&&!item.body.trim()))return {pages:[],waitingFor:'notes'};
      if(typeof item.body!=='string'||!item.body.trim())throw Error('release');
      const title=feedReader?source.repo+' · '+item.tag_name.trim():source.repo+' · Release';
      page={title,body:'# '+item.tag_name.trim()+'\n\n'+item.body.trim()};
      // Never reuse a moving "latest" link in a scheduled release post.
      // Derive the link from the validated repository, never from html_url.
      const tag=item.tag_name.trim();
      if(feedReader&&tag.length<=190&&tag.isWellFormed()&&!/^\.+$/.test(tag))
        page.tagUrl='https://github.com/'+source.repo+'/releases/tag/'+encodeURIComponent(tag);
    }else{
      const title=source.file?source.repo+' · '+source.file.split('/').at(-1):source.repo||host;
      page=mime==='text/html'?extract(text,host):{title,body:text};
    }
    const body=page.body.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').trim();
    if(!body)throw Error('empty');
    return {url:source.link,...(page.tagUrl?{tagUrl:page.tagUrl}:{}),title:page.title.replace(/\s+/g,' ').trim().slice(0,80).toWellFormed()||host,
      body:body.slice(0,12000).toWellFormed(),truncated:body.length>12000};
  }finally{
    clearTimeout(timer);
    control.abort();
    if(response?.body&&!response.bodyUsed)void response.body.cancel().catch(()=>{});
  }
}
