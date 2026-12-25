import test from 'node:test';
import assert from 'node:assert/strict';
import {draftShelf,connectDraftShelf} from '../../public/calendar-drafts.js';
import {renderHomeOverview} from '../../public/home-overview.js';

const draft={status:'draft',id:'a',text:'Ein Clip',updatedAt:'2026-03-07T10:00:00Z',channels:['youtube']};
test('draft shelf only renders the three latest drafts with safe titles and does not reorder state',()=>{
  const posts=['a','b','c','d'].map((id,i)=>({...draft,id,title:'<script>',updatedAt:'2026-03-0'+(i+1)}));
  posts.push({...draft,status:'scheduled',id:'no'});
  const html=draftShelf(posts,()=>'');
  assert.deepEqual([...html.matchAll(/data-plan-draft="(.*?)"/g)].map(m=>m[1]),['d','c','b']);
  assert.equal(posts[0].id,'a');
  assert.match(html,/&lt;script&gt;/);
  assert.doesNotMatch(html,/<script\b|data-calendar-post/i);
  assert.equal(draftShelf([posts.at(-1)],()=>''),'');
});
test('dropping a draft offers an appointment in the workspace zone, rejecting external and stale drops',()=>{
  const handlers={},opened=[];
  const root={addEventListener:(name,fn)=>handlers[name]=fn,contains:()=>true};
  const source={isConnected:true,dataset:{planDraft:'a'}};
  const target={dataset:{calendarDay:'2041-03-20',calendarTime:'14:00'}};
  const context={range:'week',zone:'Europe/Berlin',posts:[draft]};
  connectDraftShelf(root,{context:()=>context,open:(...args)=>opened.push(args)});
  const data=new Map();
  const dataTransfer={clearData:()=>data.clear(),setData:(k,v)=>data.set(k,v),getData:k=>data.get(k),get types(){return [...data.keys()]}};
  const drag={target:{closest:()=>source},dataTransfer};
  const drop={target:{closest:()=>target},dataTransfer,preventDefault(){}};
  handlers.drop(drop);
  handlers.dragstart(drag);
  context.posts=[draft];
  handlers.drop(drop);
  handlers.dragstart(drag);
  dataTransfer.setData(dataTransfer.types[0],'external');
  handlers.drop(drop);
  assert.equal(opened.length,0);
  handlers.dragstart(drag);
  handlers.drop(drop);
  assert.deepEqual(opened,[['a','2041-03-20',false,{timeZone:'Europe/Berlin',appointment:{local:'2041-03-20T14:00'}}]]);
  assert.equal(draft.status,'draft');
  handlers.click(drag);
  assert.deepEqual(opened[1],['a']);
});
test('home can resume the latest draft and only requests previews from planner media',()=>{
  const posts=[{...draft,mediaItems:[{type:'video/mp4',url:'/api/planner/media/ok_2'}]},
    {...draft,id:'b',updatedAt:'2025-01-01',mediaItems:[{type:'image/png',url:'https://remote.example/photo.png'}]}];
  const html=renderHomeOverview({posts,channels:[],settings:{timezone:'Europe/Berlin'}},new Date('2026-03-07T12:00Z'));
  assert.match(html,/data-post-id="a">Weiterarbeiten/);
  assert.match(html,/data-poster-src="\/api\/planner\/media\/ok_2"/);
  assert.doesNotMatch(html,/remote.example|Kein Termin geplant/);
  assert.equal(html.match(/data-open-day=/g).length,7);
});
