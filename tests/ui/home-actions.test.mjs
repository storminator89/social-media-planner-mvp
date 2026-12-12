import test from 'node:test';
import assert from 'node:assert/strict';
import {createHomeActions,homeProviders} from '../../public/home-actions.js';
import {CHANNELS} from '../../public/data-client/planner-targets.mjs';

const timestamp=Date.parse('2026-07-07T10:00:00.000Z');
const due={id:'a',title:'<Hafen> & „Meer“',status:'scheduled',channels:['x'],tags:[],text:'Hallo!',
  scheduledInstant:'2026-07-07T09:00:00.000Z',scheduledAt:'2026-07-07T09:00',timeZone:'UTC'};
const state=(posts=[due])=>({channels:CHANNELS,settings:{timezone:'UTC'},posts});
const ready=plannerState=>({phase:'ready',plannerState,historyCoverage:{manual:true},errors:[]});
function element(){
  return {
    innerHTML:'',hidden:true,ownerDocument:{activeElement:null},contains:node=>!!node,
    setAttribute(name,value){this[name]=value;},
    querySelector(selector){return {focus:()=>{this.focused=selector;}};}
  };
}
function click(panel,plan,attribute,dataset={}){
  const button={hasAttribute:key=>key===attribute,dataset};
  panel.click({target:{closest:()=>button}},plan);
}
function init(custom={}){
  const opened=[];
  const panel=createHomeActions({readJournal:ready,now:()=>timestamp,onOpen:item=>opened.push(item),...custom});
  return {panel,node:element(),plan:state(),opened};
}

test('reads once per active service, including aliases, skipping archived, deleted and disabled channels',()=>{
  const plan=state([
    {...due,channels:['business','disabled','gone','custom','linkedin','business']},
    {...due,channels:['bluesky','linkedin'],status:'draft'},
    {...due,channels:['instagram'],status:'archived'}
  ]);
  plan.channels=[...CHANNELS,{id:'business',platform:'facebook'},{id:'disabled',platform:'x',enabled:false},{id:'custom'}];
  assert.deepEqual(homeProviders(plan),['facebook','linkedin','bluesky']);
  assert.deepEqual(homeProviders(state([{...due,channels:CHANNELS.map(c=>c.id)}])),CHANNELS.map(c=>c.id));
});

test('no work causes no reads, a local plan requests history only and escapes post titles',async()=>{
  let reads=0,accounts=0;
  const {panel,node,plan,opened}=init({readJournal:(p,ids)=>{
    assert.deepEqual(ids,['x']);
    reads++;
    return ready(p);
  },readAccounts:()=>{accounts++;return [];}});
  await panel.show(node,state([]));
  assert.equal(node.hidden,true);
  assert.equal(reads,0);
  await panel.show(node,plan);
  assert.equal(reads,1);
  assert.equal(accounts,0);
  assert.equal(node.hidden,false);
  assert.equal(node['aria-busy'],'false');
  assert.match(node.innerHTML,/&lt;Hafen&gt; &amp; „Meer“/);
  assert.doesNotMatch(node.innerHTML,/<Hafen>/);
  click(panel,plan,'data-home-task',{homeIndex:'0'});
  assert.equal(opened[0].channelId,'x');
  assert.equal(opened[0].postId,'a');
});

test('anonymous redraws reuse a short snapshot, refresh and return to Home always recheck',async()=>{
  let time=timestamp,reads=0;
  const {panel,node,plan}=init({now:()=>time,readJournal:p=>{reads++;return ready(p);}});
  await panel.show(node,plan);
  time+=59999;
  const next=element();
  await panel.show(next,plan);
  assert.equal(reads,1);
  assert.match(next.innerHTML,/Übergabe fällig/);
  time+=1;
  await panel.show(next,plan);
  assert.equal(reads,2);
  await panel.refresh();
  assert.equal(reads,3);
  panel.hide();
  await panel.show(node,plan);
  assert.equal(reads,4);
});

test('older results cannot replace a changed plan, stale buttons cannot open a task',async()=>{
  const pending=Promise.withResolvers();
  let signal;
  const {panel,node,plan,opened}=init({siteOrigin:'https://planner.example',
    readJournal:p=>p===plan?pending.promise:ready(p),
    readAccounts:(providers,options)=>{signal=options.signal;return [];}});
  const first=panel.show(node,plan);
  const old=signal;
  assert.equal(node['aria-busy'],'true');
  const current=state([{...due,title:'Neuer Text'}]);
  await panel.show(node,current);
  assert.equal(old.aborted,true);
  pending.resolve(ready(plan));
  await first;
  assert.match(node.innerHTML,/Neuer Text/);
  assert.doesNotMatch(node.innerHTML,/Hafen/);
  click(panel,plan,'data-home-task',{homeIndex:'0'});
  click(panel,current,'data-home-task',{homeIndex:'-1'});
  click(panel,current,'data-home-task',{homeIndex:'999'});
  assert.deepEqual(opened,[]);
});

test('a failed history keeps confirmed account actions and the journal shortcut available',async()=>{
  const {panel,node,plan,opened}=init({siteOrigin:'https://planner.example',
    readJournal:async()=>{throw Error('private upstream error');},
    readAccounts:()=>[{provider:'x',accountId:'x',state:'renew'}]});
  await panel.show(node,plan);
  assert.match(node.innerHTML,/data-home-incomplete/);
  assert.match(node.innerHTML,/Freigabe abgelaufen/);
  assert.doesNotMatch(node.innerHTML,/Übergabe fällig|private upstream/);
  click(panel,plan,'data-home-task',{homeIndex:'0'});
  click(panel,plan,'data-home-journal');
  assert.deepEqual(opened.map(item=>item.kind),['account','journal']);
  assert.equal(opened[0].accountId,'x');
});

test('concurrent refreshes coalesce and completion preserves keyboard focus on either tool',async()=>{
  for (const attr of ['data-home-journal','data-home-refresh']){
    let reads=0;
    const pending=Promise.withResolvers();
    const {panel,node,plan}=init({readJournal:()=>{reads++;return pending.promise;}});
    const first=panel.show(node,plan);
    await panel.refresh();
    assert.equal(reads,1);
    node.ownerDocument.activeElement={hasAttribute:key=>key===attr};
    pending.resolve(ready(plan));
    await first;
    assert.equal(node.focused,'['+attr+']');
  }
});
