import {OAUTH_HTTP_HEADERS} from '../oauth/http-primitives.mjs';

// Only fetch public images from Meta's CDN or an operator-approved HTTPS
// origin. Never forward the Page token, follow redirects or accept client URLs.
async function bytes(url,transport,deadline,limit,types) {
  const request = new Request(url,{redirect:'manual',credentials:'omit',referrerPolicy:'no-referrer',signal:deadline.signal});
  const response = await deadline.run(transport(request));
  const type = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  if (response.status!==200 || !types.includes(type) || Number(response.headers.get('Content-Length'))>limit) {
    await response.body?.cancel();
    return null;
  }
  const reader=response.body.getReader(), chunks=[];
  let size=0;
  try {
    for (;;) {
      const {value,done}=await deadline.run(reader.read());
      if(done)break;
      size+=value.byteLength;
      if(size>limit)return null;
      chunks.push(value);
    }
    return size ? new Blob(chunks,{type}) : null;
  } finally { void reader.cancel().catch(()=>{}); }
}

async function linkPicture(text,origin,transport,deadline) {
  if(!origin || !/^https:\/\/[a-z0-9.-]+$/.test(origin))return null;
  const link=text.match(/https:\/\/[^\s<>"']+/i)?.[0];
  if(!link)return null;
  const page=new URL(link);
  if(page.origin!==origin || page.username || page.password || page.pathname!=='/' || page.search)return null;
  const html=await bytes(origin+'/',transport,deadline,1024*1024,['text/html']);
  if(!html)return null;
  const tag=(await html.text()).match(/<meta\b[^>]{0,2048}\bproperty=["']og:image["'][^>]{0,2048}>/i)?.[0];
  const src=tag?.match(/\bcontent=["']([^"']+)["']/i)?.[1];
  if(!src)return null;
  const image=new URL(src.replaceAll('&amp;','&'),origin);
  return image.origin===origin && !image.username && !image.password ? image : null;
}

export async function previewPicture({readGraph,postId,text,origin,transport,deadline}) {
  const image=async url=>{
    const file=await bytes(url,transport,deadline,8*1024*1024,['image/jpeg','image/webp','image/png']);
    return file && new Response(file,{headers:{...OAUTH_HTTP_HEADERS,'Content-Type':file.type}});
  };
  try {
    const post=await readGraph(postId,'',{params:{fields:'id,message,full_picture'}});
    if(post.id===postId && typeof post.message==='string')text=post.message;
    if(post.id===postId && post.full_picture){
      const url=new URL(post.full_picture);
      if(url.protocol==='https:' && !url.username && !url.password && !url.port &&
          /\.(fbcdn\.net|fbsbx\.com)$/.test(url.hostname)){
        const result=await image(url);
        if(result)return result;
      }
    }
  } catch { /* Link cards may exist even when Meta has no picture. */ }
  const fallback=await linkPicture(text,origin,transport,deadline);
  return fallback ? image(fallback) : null;
}
