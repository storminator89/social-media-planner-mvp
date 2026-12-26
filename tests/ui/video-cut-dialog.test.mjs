import test from 'node:test';
import assert from 'node:assert/strict';
import {createVideoCutDialog} from '../../public/video-cut-dialog.js';

for(const [mode, title, direction] of [
  ['mp4-start', 'MP4-Anfang kürzen (ohne Ton)', 'Anfang'],
  ['mp4-tail', 'MP4-Ende kürzen', 'Ende'],
  ['webm-tail', 'WebM-Ende kürzen', 'Ende']
]){
  test(`${mode} keeps codec requirements optional but loss warning and status outside the disclosure`,()=>{
    let mounted;
    const doc={
      body:{append:element=>{mounted=element;}},
      createElement:()=>({setAttribute(key,value){this[key]=value;}})
    };
    const {dialog, boundary}=createVideoCutDialog(doc,mode);
    assert.equal(dialog,mounted);
    assert.equal(boundary,direction);
    assert.ok(dialog.innerHTML.includes(`<h2 id="${dialog['aria-labelledby']}">${title}</h2>`));
    const details=dialog.innerHTML.match(/<details>.*?<\/details>/s)?.[0];
    assert.match(details,mode==='webm-tail'?/VP8/:/H\.264/);
    const primary=dialog.innerHTML.replace(details,'');
    assert.match(primary,/data-tail="status" role="status"/);
    assert.match(primary,/ersetzt das Video/);
    assert.match(primary,/data-tail="apply"[^>]*disabled/);
    assert.match(primary,/data-tail="cancel"/);
    assert.doesNotMatch(primary,/VP8|H\.264|Tonspur|Paketgrenzen|Schlüsselbilder/);
  });
}
