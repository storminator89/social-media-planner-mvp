import test from 'node:test';
import assert from 'node:assert/strict';
import {publicSource,fetchSource} from '../../modules/ai/web-source.mjs';
import {sourceSelection,sourceLinks,releaseLink} from '../../public/ai-web-import.js';

const project='https://github.com/acme/demo';
const prefix='https://api.github.com/repos/acme/demo';
const file=project+'/blob/main/docs/guide.md';
const latest=project+'/releases/latest';
const origin='https://planner.example';

test('GitHub files use a bounded public GitHub API URL and no credentials',async()=>{
  for(const path of ['/blob/main/docs/sample.txt','/blob/v1.1/readme.markdown','/blob/main/docs/guide.md']){
    const source=publicSource(project+path),doc=await fetchSource(source,origin,async req=>{
      assert.equal(req.url,prefix+'/contents/'+source.file+'?ref='+path.split('/')[2]);
      assert.equal(req.credentials,'omit');
      assert.equal(req.headers.has('authorization'),false);
      assert.equal(req.redirect,'manual');
      return new Response('## Titel');
    });
    assert.equal(doc.url,project+path);
    assert.equal(doc.body,'## Titel');
  }
  for(const path of ['/tree/main','/blob/main/api.js','/blob/main/a.md?token=x','/blob/main/foo%2Fbar.md','/blob/main/.env','/releases/draft','/blob/main/docs/guide.md#headline'])
    assert.equal(publicSource(project+path),null);
  await assert.rejects(fetchSource(publicSource(file),origin,async()=>Response.redirect('https://other.example/')));
});

test('release imports only use a stable, public release body and tag',async()=>{
  const read=overrides=>fetchSource(publicSource(latest),origin,async req=>{
    assert.equal(req.url,prefix+'/releases/latest');
    assert.equal(req.headers.get('Accept'),'application/vnd.github+json');
    return Response.json({tag_name:'v2',body:'Neu',author:'ignored',prerelease:false,draft:false,...overrides});
  });
  assert.deepEqual(await read({}),{url:latest,title:'acme/demo · Release',body:'# v2\n\nNeu',truncated:false});
  for(const fields of [{draft:true},{prerelease:true},{body:null},{tag_name:1}])await assert.rejects(read(fields));
});

test('multi-source review only accepts selected documents, preserves edits until confirmed, resets KI consent',()=>{
  const before=Object.freeze({url:file,body:'alt',title:'Handbuch',active:true});
  const docs=Object.freeze([before]);
  const fresh={url:latest,title:'Release',body:'v2',selected:true};
  const replacement={...before,body:'neu',selected:true};
  assert.deepEqual(sourceLinks('github.com/acme/demo\r\n'+project+'\n'+file),[project,file]);
  assert.throws(()=>sourceLinks(Array.from({length:13},(_,i)=>'example.org/'+i).join('\n')));
  assert.deepEqual(sourceSelection(docs,[{...before,selected:true},fresh]).changes.map(c=>c.index),[-1]);
  const result=sourceSelection(docs,[replacement,fresh,{url:project,selected:false}]);
  assert.equal(result.chars,5);
  assert.deepEqual(result.changes.map(c=>c.doc.active),[false,false]);
  assert.equal(docs[0].body,'alt');
  assert.throws(()=>sourceSelection(docs,[fresh,fresh]));
  assert.throws(()=>sourceSelection(docs,[{...fresh,body:' '}]));
  assert.throws(()=>sourceSelection(Array(12).fill(before),[fresh]));
  assert.throws(()=>sourceSelection(Array(4).fill({...before,body:'x'.repeat(12000)}),[fresh]));
});

test('release helper never invents a target for non-repository URLs',()=>{
  assert.equal(releaseLink(project+'.git'),latest);
  assert.equal(releaseLink(project+'\n'+latest),null);
  for(const target of [file,latest,'https://github.com.acme.org/demo/foo',project+'?key=x','http://github.com/demo/foo'])
    assert.equal(releaseLink(target),null);
});
