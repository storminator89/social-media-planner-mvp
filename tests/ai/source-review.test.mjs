import test from 'node:test';
import assert from 'node:assert/strict';
import {changes} from '../../public/ai-source-review.js';

test('review compares local Markdown with remote text and keeps unchanged paragraphs out',()=>{
  assert.deepEqual(changes('gleich','gleich'),[]);
  assert.deepEqual(changes('Titel\nAlt\nMitte\nEnde','Titel\nNeu\nMitte\nEnde\nZusatz'),[
    {old:'Alt\n',next:'Neu\n'},{old:'Ende',next:'Ende\nZusatz'}
  ]);
  assert.deepEqual(changes('a\nb','a\n\nb'),[{old:'',next:'\n'}]);
  assert.deepEqual(changes('abc',''),[{old:'abc',next:''}]);
  assert.deepEqual(changes('A\nA\nB','A\nB'),[{old:'A\n',next:''}]);
});

test('review bounds comparison of long sources while retaining all edits',()=>{
  const old='A\n'.repeat(6000),next='B\n'.repeat(6000);
  assert.deepEqual(changes(old,next),[{old,next}]);
});
