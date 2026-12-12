import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';

const directory = new URL('../../drizzle/', import.meta.url);
const {entries} = JSON.parse(readFileSync(new URL('meta/_journal.json', directory), 'utf8'));
const migration = '0032_youtube_planner_receipts';
const source = {postId:'post_1', channelId:'youtube-A', sourceHash:'0123456789abcdef'.repeat(4)};

function apply(db, tag) {
  const sql = readFileSync(new URL(tag + '.sql', directory), 'utf8');
  for (const statement of sql.split('--> statement-breakpoint')) db.prepare(statement).run();
}

function oldDatabase(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('PRAGMA foreign_keys=ON');
  const index = entries.findIndex(entry => entry.tag === migration);
  assert.equal(index, 31);
  assert.equal(entries[index].idx, index);
  assert.ok(entries[index].when > entries[index - 1].when);
  for (const {tag} of entries.slice(0, index)) apply(db, tag);
  const hash = source.sourceHash, target = 'UC' + 'a'.repeat(22);
  db.prepare(`INSERT INTO planner_youtube_credentials(
    site_id,owner_id,provider,connection_id,config_fingerprint,context_fingerprint,expected_channel_id,created_at_ms,updated_at_ms
  ) VALUES('site','owner','youtube','conn',?,?,?,10,20)`)
    .run(hash, hash, target);
  db.prepare(`INSERT INTO planner_youtube_media(
    site_id,owner_id,media_id,connection_id,auth_epoch,object_key,sha256,byte_size,mime_type,filename,state,created_at_ms
  ) VALUES('site','owner','media','conn',1,'key',?,16,'video/mp4','test.mp4','ready',10)`)
    .run(hash);
  db.prepare(`INSERT INTO planner_youtube_uploads(
    site_id,owner_id,operation_id,connection_id,auth_epoch,channel_id,config_fingerprint,context_fingerprint,
    media_id,media_sha256,total_bytes,mime_type,operation_json,operation_fingerprint,content_fingerprint,
    attempt_id,state,created_at_ms,updated_at_ms,policy_ack
  ) VALUES('site','owner','op','conn',1,?,?,?,'media',?,16,'video/mp4','{}',?,?,'attempt','approved',10,20,'youtube-guidelines-v1')`)
    .run(target, hash, hash, hash, hash, hash);
  return db;
}

test('hosted receipt migration preserves earlier uploads and indexes only planner-linked uploads', t => {
  const db = oldDatabase(t);
  const before = db.prepare('SELECT * FROM planner_youtube_uploads').get();
  apply(db, migration);
  const after = db.prepare('SELECT * FROM planner_youtube_uploads').get();
  assert.deepEqual({...after}, {...before, planner_source:null});
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  const index = 'planner_youtube_uploads_planner_receipts';
  assert.equal(db.prepare('PRAGMA index_list(planner_youtube_uploads)').all().find(i => i.name === index).partial, 1);
  const keys = db.prepare('PRAGMA index_xinfo(' + index + ')').all().filter(i => i.key);
  assert.deepEqual(keys.map(i => [i.name,i.desc]), [
    ['site_id',0], ['owner_id',0], ['connection_id',0], ['updated_at_ms',1], ['operation_id',0]
  ]);
  const receipts = db.prepare(`SELECT planner_source FROM planner_youtube_uploads INDEXED BY ${index}
    WHERE site_id='site' AND owner_id='owner' AND connection_id='conn' AND planner_source IS NOT NULL
    ORDER BY updated_at_ms DESC, operation_id`);
  assert.equal(receipts.get(), undefined);
  const save = db.prepare('UPDATE planner_youtube_uploads SET planner_source=?');
  for (const value of [source,{sourceHash:'0'.repeat(64),channelId:'B'.repeat(100),postId:'z'}]) {
    save.run(JSON.stringify(value));
    assert.deepEqual(JSON.parse(receipts.get().planner_source), value);
  }
  save.run(null);
  assert.equal(receipts.get(), undefined);
});

test('receipt constraints reject malformed JSON, missing or duplicate fields, invalid IDs and hashes', t => {
  const db = oldDatabase(t);
  apply(db, migration);
  const save = db.prepare('UPDATE planner_youtube_uploads SET planner_source=?');
  const invalid = value => assert.throws(() => save.run(value), /CHECK constraint/);
  const valid = JSON.stringify(source);
  for (const value of ['', '{', '[]', '{}', '123', 'null', valid + '\0tail', Buffer.from(valid),
    '{"postId":"other",' + valid.slice(1), JSON.stringify({...source,extra:1})]) invalid(value);
  for (const key of Object.keys(source)) {
    for (const value of [undefined,null,123,true,{},[],'',' ','a'.repeat(101),source[key] + '\0tail']) {
      invalid(JSON.stringify({...source,[key]:value}));
    }
  }
  for (const sourceHash of ['f'.repeat(63), 'f'.repeat(65), 'g'.repeat(64), source.sourceHash.toUpperCase()]) {
    invalid(JSON.stringify({...source,sourceHash}));
  }
  assert.equal(db.prepare('SELECT planner_source FROM planner_youtube_uploads').get().planner_source, null);
});
