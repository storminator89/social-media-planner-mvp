import test from 'node:test';
import assert from 'node:assert/strict';
import {highlights,readCues,stamp,subdivide,asVtt,clipCues} from '../../public/clip-highlights.js';
import {asWave,localAudioAllowed,speechBlock} from '../../public/clip-audio.js';

test('SRT and WebVTT are clipped and rebased, long lines are split without extending speech',()=>{
  const text='WEBVTT\n\n1\n00:01.200 --> 00:04.800 line:90%\nText & <keine Tags>\n\n2\n00:00:05,000 --> 00:00:09,000\nDas ist unser langer Satz, den wir teilen wollen.';
  const cues=readCues(text,7);
  assert.deepEqual(cues.map(c=>[c.start,c.end]),[[1.2,4.8],[5,7]]);
  assert.equal(clipCues(cues,4.9,6)[0].end,6);
  assert.match(asVtt(cues,2,6),/00:00:00.000 --> 00:00:02.800\nText &amp; &lt;keine Tags&gt;/);
  const split=subdivide(cues,12);
  assert.ok(split.length>cues.length);
  assert.equal(split.at(-1).end,7);
  assert.equal(split[0].start,1.2);
  assert.equal(stamp(3601.03),'01:00:01.030');
  assert.throws(()=>readCues('00:00:06,000 --> 00:00:04,000\nKaputt',9));
  assert.throws(()=>readCues('x'.repeat(2000001),100));
});

test('highlights prefer speech hooks, respect boundaries and avoid near duplicate ranges',()=>{
  const cues=Array.from({length:180},(_,i)=>({start:i*4,end:i*4+3.9,text:i===20?'Wie helfen 3 Schritte?':'Ein Beispiel.'}));
  const picks=highlights(cues,720,30);
  assert.equal(picks.length,5);
  assert.ok(picks.some(p=>p.title.includes('3 Schritte')));
  assert.ok(picks.every(p=>p.start>=0&&p.end-p.start<=30.001&&p.end<=720));
  assert.equal(highlights([],120,30,Array.from({length:120},(_,i)=>i>=90?1:0))[0].start>=60,true);
  assert.deepEqual(highlights([],Infinity,30),[]);
  assert.deepEqual(highlights([],120,80),[]);
  assert.equal(highlights([],8,15)[0].end,8);
});

test('audio is bounded before decoding and each PCM request is a mono 16 kHz WAV',async()=>{
  assert.equal(localAudioAllowed({size:270000000},25),false);
  assert.equal(localAudioAllowed({size:10000000},1900),false);
  const blob=asWave(new Float32Array([0,2,-2]));
  const header=new DataView(await blob.arrayBuffer());
  assert.equal(blob.type,'audio/wav');
  assert.equal(header.getUint16(22,true),1);
  assert.equal(header.getUint32(24,true),16000);
  assert.equal(header.getInt16(46,true),32767);
  assert.equal(header.getInt16(48,true),-32767);
  assert.ok(speechBlock*16000*2+44<20*1024*1024);
});
