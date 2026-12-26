import assert from 'node:assert/strict';
import {settings,zone} from './weekly-fixture.mjs';

export const now=Date.now();
export const dated=diff=>new Date(now-diff*86400000).toISOString().slice(0,10);
export const original='Jede Woche eine neue Idee für die Werkstatt.';

export async function fillBriefing(app){
  const read=async(path,body,owner='alice')=>{
    const response=await app.send(body,owner,{},path);
    const data=await response.json();
    assert.equal(response.status,200,JSON.stringify(data.error));return data;
  };
  const draft={id:'p1',stage:'draft',title:'Die offene Werkstatt',body:'Interne Notiz',tags:['Vorschlag '+dated(4)+' 12:00'],timezone:zone,scheduleBinding:null,
    variants:[{id:'v1',channelId:'facebook',body:original,inheritsBody:false}]};
  await app.repo.save('alice',{revision:0,schemaVersion:3,settings:{timezone:zone},
    channels:[{id:'facebook',platform:'facebook',name:'Facebook',postingSchedule:null}],posts:[draft]});
  const create={action:'create',post:'p1',channel:'facebook',campaign:'Frühjahr',url:'https://atelier.de/lernen?lang=de'};
  const one=await read('results',{...create,version:(await read('results')).version});
  const two=await read('results',{...create,version:one.version});
  const row={code:one.links[0].code,visits:55,sales:0,signups:0,leads:1};
  await read('results',{action:'import',version:two.version,rows:[
    {...row,day:dated(1)},{...row,day:dated(2),code:two.links[0].code},{...row,day:dated(41),leads:5}]});
  const data={name:'Ateliertage',goal:'Mehr Anfragen',metric:'leads',target:15,count:21,brandId:null,entries:[{id:'p1',format:'Frage'}]};
  await read('campaigns',{action:'save',id:'spring',version:(await read('campaigns')).version,data});
  const client=await read('teams',{action:'create',name:'Buchladen',alias:'Berni',brandId:null},'bob');
  const invite=await read('teams',{action:'invite',name:'Alex',role:'reviewer',space:client.id,version:client.version},'bob');
  const member=await read('teams',{action:'join',code:invite.code});
  await read('teams',{action:'submit',title:'Start',channel:'facebook',text:'Vertraulicher Inhalt',space:client.id,version:member.version},'bob');
  const weekly=await read('weekly',{action:'enable',version:(await read('weekly')).version,settings});
  await read('weekly',{action:'prepare',version:weekly.version});
  return {read,client,draft};
}
