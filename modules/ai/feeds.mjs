import {decode,extract,publicSource} from './web-source.mjs';

// A small, bounded RSS 2 / Atom text reader. It never evaluates declarations,
// follows a feed link or expands user-defined entities.
const clean=(value,n)=>value.replace(/[\u0000-\u001f\u007f\s]+/gu,' ').trim().slice(0,n).toWellFormed();
function article(value,base){
  try{
    const url=new URL(value.trim(),base);
    if(url.protocol!=='https:'||url.username||url.password||url.port)return null;
    // Tracking parameters are not used in matching or submitted to OpenAI.
    url.hash=url.search='';
    return publicSource(url.href)?.link??null;
  }catch{return null}
}
function plain(value,n){
  const decoded=decode(value);
  return clean(decoded.includes('<')?extract(decoded,'').body:decoded,n);
}

export function readFeed(xml,url){
  if(/<!DOCTYPE\b|<!ENTITY\b/i.test(xml))throw Error('declaration');
  const pages=[],seen=new Set();
  let cursor=0,row=null,field='',steps=0;
  function collect(text){
    if(row&&field&&row[field].length<12000)row[field]+=text.slice(0,12000);
  }
  while(cursor<xml.length&&pages.length<8&&++steps<30000){
    const tag=xml.indexOf('<',cursor);
    if(tag<0)break;
    collect(xml.slice(cursor,tag));
    const comment=xml.startsWith('<!--',tag),cdata=xml.startsWith('<![CDATA[',tag);
    const end=xml.indexOf(comment?'-->':cdata?']]>':'>',tag+1);
    if(end<0)break;
    cursor=end+(comment||cdata?3:1);
    if(comment)continue;
    if(cdata){collect(xml.slice(tag+9,end));continue}
    const part=xml.slice(tag+1,Math.min(tag+4097,end));
    const name=part.match(/^\/?[\w:-]+/)?.[0]?.toLowerCase();
    if(name==='item'||name==='entry'){
      row={};field='';continue;
    }
    if(!row||!name)continue;
    if(name==='/item'||name==='/entry'){
      const title=plain(row.title||'',120);
      const link=article(row.href||decode(row.link||row.guid||''),url);
      const body=plain(row.description||row.summary||row.content||row['content:encoded']||title,3200);
      const date=Date.parse(row.pubdate||row.published||row.updated||'');
      if(title&&link&&!seen.has(link)){
        pages.push({title,url:link,body:body||title,date:Number.isFinite(date)?date:null});
        seen.add(link);
      }
      row=null;field='';continue;
    }
    if(name==='/'+field){field='';continue}
    if(name==='link'){
      const href=part.match(/\bhref\s*=\s*["']([^"']{1,1600})["']/i)?.[1];
      if(href&&!/\brel\s*=/i.test(part)||href&&/\brel\s*=\s*["']alternate["']/i.test(part))row.href=decode(href);
    }
    if(['title','link','description','summary','content','content:encoded','guid','pubdate','published','updated'].includes(name)&&!part.endsWith('/')){
      field=name;row[field]='';
    }else collect(' ');
  }
  if(!pages.length)throw Error('empty');
  return {pages};
}
