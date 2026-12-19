import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneTimeline,previewFrame,timecode} from '../../public/scene-player.js';

test('short preview follows the actual durations and switches exactly at the cut', () => {
  const timeline = sceneTimeline([{seconds:2},{seconds:6},{seconds:1}]);
  assert.equal(timeline.total,9);
  assert.deepEqual(timeline.cuts.map(item => item.start), [0,2,8]);
  assert.equal(previewFrame(timeline,1.99).index,0);
  assert.deepEqual(previewFrame(timeline,2),{index:1,elapsed:2,local:0,progress:0});
  assert.deepEqual(previewFrame(timeline,5),{index:1,elapsed:5,local:3,progress:.5});
  assert.equal(previewFrame(timeline,8).index,2);
});

test('scrubbing to either end keeps a valid frame, even on an unfinished storyboard', () => {
  assert.equal(previewFrame(sceneTimeline([]),0),null);
  const timeline = sceneTimeline([{seconds:3}]);
  assert.deepEqual(previewFrame(timeline,-.1),{index:0,elapsed:0,local:0,progress:0});
  for (const time of [3,3.8]) {
    assert.deepEqual(previewFrame(timeline,time),{index:0,elapsed:3,local:3,progress:1});
  }
});

test('preview timecodes roll over at a minute and preserve over-budget drafts', () => {
  const scenes = Array.from({length:8},()=>({seconds:15}));
  assert.equal(sceneTimeline(scenes).total,120);
  assert.deepEqual([.9,1,59.99,60,78.5,120].map(timecode),['00:00','00:01','00:59','01:00','01:18','02:00']);
});
