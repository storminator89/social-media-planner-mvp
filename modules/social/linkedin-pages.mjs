import {createDeadline} from '../oauth/deadline.mjs';
import {createHTTP} from '../oauth/provider-http.mjs';

export const pageHeaders={'LinkedIn-Version':'202609','X-Restli-Protocol-Version':'2.0.0'};
const unavailable=()=>Error('LINKEDIN_PAGE_UNAVAILABLE');
export async function organizations(transport,grant,id=null){
  const deadline=createDeadline(12000);
  const headers={...pageHeaders,Authorization:grant.authorization(),Accept:'application/json'};
  async function get(path){
    const {status,body}=await createHTTP(transport)('https://api.linkedin.com/rest/'+path,{method:'GET',headers},deadline);
    if(status!==200||body.error)throw unavailable();
    return body;
  }
  try{
    const ids=new Set();
    let subject=grant.subject;
    for(let start=0;start<500;){
      const {elements,paging}=await get('organizationAcls?q=roleAssignee&state=APPROVED&count=50&start='+start);
      if(!Array.isArray(elements)||elements.length>50)throw unavailable();
      for(const row of elements){
        const value=/^urn:li:organization:([1-9]\d{0,18})$/.exec(row.organization)?.[1];
        const person=/^urn:li:person:([A-Za-z0-9_-]{1,255})$/.exec(row.roleAssignee)?.[1];
        if(!person||subject&&person!==subject)throw unavailable();
        subject=person;
        if(value&&row.state==='APPROVED'&&
           ['ADMINISTRATOR','CONTENT_ADMIN'].includes(row.role)&&(!id||value===id))ids.add(value);
      }
      start+=elements.length;
      if(!elements.length||id&&ids.size||!(paging?.total>start||paging?.links?.some(link=>link.rel==='next')||elements.length===50))break;
    }
    if(id&&!ids.has(id))throw unavailable();
    const pages=[];
    for(const value of ids){
      if(pages.length>=30)throw unavailable();
      const page=await get('organizations/'+value);
      const name=page.localizedName;
      if(String(page.id)!==value||typeof name!=='string'||!name.trim()||name.length>200||
         /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(name)||name.includes(headers.Authorization.slice(7)))throw unavailable();
      pages.push({id:value,name:name.trim()});
    }
    if(!grant.subject){
      if(!subject||!pages.length)throw unavailable();
      return {pages,subject};
    }
    return pages;
  }catch{throw unavailable();}
  finally{deadline.close();}
}

export function organizationPost(author,text,image,alt){
  const special='\\|{}@[]()<>*_~';
  const commentary=Array.from(text,c=>special.includes(c)?'\\'+c:c).join('');
  return JSON.stringify({author,commentary,visibility:'PUBLIC',lifecycleState:'PUBLISHED',
    distribution:{feedDistribution:'MAIN_FEED',targetEntities:[],thirdPartyDistributionChannels:[]},
    ...(image?{content:{media:{id:image,...(alt?{altText:alt}:{})}}}:{})});
}
