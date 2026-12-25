import test from 'node:test';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {draftSequence} from '../../public/draft-viewer.js';
import {renderMediaLibrary} from '../../public/editorial-dashboard.js';

test('planner and standalone pages mount exactly one shared navigation and landscape module',()=>{
  const base=new URL('../../public/',import.meta.url);
  for(const name of readdirSync(base).filter(name=>name.endsWith('.html'))){
    const html=readFileSync(new URL(name,base),'utf8');
    assert.equal(html.match(/src="\.\/panorama\.js"/g)?.length,1,name);
    assert.equal(html.match(/href="\.\/panorama\.css"/g)?.length,1,name);
    assert.match(html,/class="(?:page-heading|studio-heading|performance-heading|page-header)\b/,name);
    if(name==='index.html')assert.match(html,/id="network-lens" role="group" aria-label="Schnellfilter nach Kanal"/);
  }
});

test('preview respects the filtered card order and skips repeated memberships and stale results',()=>{
  const posts=['a','b','c'].map(id=>({id,status:'draft'}));
  posts.push({id:'scheduled',status:'scheduled'});
  const ids=['c','missing','c','scheduled','b','b'];
  assert.deepEqual(draftSequence(posts,ids),[posts[2],posts[1]]);
  assert.deepEqual(draftSequence(posts,[]),[]);
  assert.deepEqual(draftSequence([],ids),[]);
});

test('the poster loader receives only distinct, validated video URLs from the private library',()=>{
  const video={name:'Video.mp4',type:'video/mp4',id:'clip',alt:'',url:'/api/planner/media/clip'};
  const external={...video,id:'other',url:'https://example.com/other'};
  const post={id:'a',title:'Clip',status:'draft',mediaItems:[video,external],channelMediaItems:{instagram:[video]}};
  const html=renderMediaLibrary({posts:[post]},{kind:'video'});
  assert.deepEqual(html.match(/data-poster-src="[^"]*"/g),['data-poster-src="/api/planner/media/clip"']);
  assert.equal(html.includes(new URL(external.url).hostname),false);
});

test('landscape worker draws only bounded frames from its owning page',()=>{
  const script=readFileSync(new URL('../../public/horizon-worker.js',import.meta.url),'utf8');
  const origin='https://planner.example';
  class DedicatedWorkerGlobalScope {}
  const self=Object.assign(new DedicatedWorkerGlobalScope(),{location:{origin},postMessage(){}});
  const draws=[];
  vm.runInNewContext(script.slice(script.indexOf('const surface=')),{
    self,DedicatedWorkerGlobalScope,paintLandscape(_ctx,frame){draws.push(frame);},
    OffscreenCanvas:class{getContext(){return {}}transferToImageBitmap(){return {}}}
  });
  const data={w:800,h:600,x0:400,y0:300,scale:1,radius:180,minute:180};
  self.onmessage({origin:'https://other.example',data});
  self.onmessage({origin:'null',data});
  self.onmessage({origin,data:{...data,h:1e6}});
  self.onmessage({origin,data:{...data,scale:NaN}});
  assert.equal(draws.length,0);
  self.onmessage({origin:'',data});
  self.onmessage({origin,data});
  assert.deepEqual(draws,[data,data]);
});
