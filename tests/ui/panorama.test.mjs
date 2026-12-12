import test from 'node:test';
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
  assert.doesNotMatch(html,/example\.com/);
});
