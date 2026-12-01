import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

const directory = new URL('../../drizzle/', import.meta.url);
const { entries } = JSON.parse(readFileSync(new URL('meta/_journal.json', directory), 'utf8'));
const repairTag = '0012_mastodon_publishing_repair';
const readMigration = tag => readFileSync(new URL(`${tag}.sql`, directory), 'utf8');

// Match Drizzle's journal delimiter and its D1 adapter's prepare per chunk.
function applyMigration(db, sql) {
  for (const statement of sql.split('--> statement-breakpoint')) db.prepare(statement).run();
}

function publishingTables(db) {
  return db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name GLOB 'mastodon_pub*' ORDER BY name")
    .all().map(row => row.name);
}

test('hosted journal restores missing Mastodon tables under one prepared statement per Drizzle chunk', t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const repairIndex = entries.findIndex(entry => entry.tag === repairTag);
  assert.ok(repairIndex > 0);
  for (const { tag } of entries.slice(0, repairIndex)) applyMigration(db, readMigration(tag));
  assert.deepEqual(publishingTables(db), ['mastodon_publishing_grants']);
  db.prepare('INSERT INTO mastodon_publishing_grants VALUES (?, ?, ?, ?)').run('site', 'owner', 1, 'fixture-grant');

  applyMigration(db, readMigration(entries[repairIndex].tag));

  assert.deepEqual(publishingTables(db), ['mastodon_publications', 'mastodon_publishing_grants', 'mastodon_publishing_previews']);
  assert.equal(db.prepare('SELECT envelope FROM mastodon_publishing_grants').get().envelope, 'fixture-grant');
  db.prepare('INSERT INTO mastodon_publishing_previews VALUES (?, ?, ?, ?)').run('site', 'owner', 1, 'fixture-preview');
  db.prepare("INSERT INTO mastodon_publications (site_id,owner_id,review_id,state) VALUES (?, ?, ?, 'outcome_unknown')")
    .run('site', 'owner', 'review');
  assert.throws(() => db.prepare("UPDATE mastodon_publications SET state='published'").run(), /CHECK constraint/);
  db.prepare("UPDATE mastodon_publications SET state='published', provider_id='123' WHERE review_id='review'").run();
  assert.equal(db.prepare('SELECT provider_id FROM mastodon_publications').get().provider_id, '123');
});

test('the Mastodon repair preserves an existing complete publishing schema and its contents', t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(readMigration('0010_mastodon_publishing'));
  db.prepare('INSERT INTO mastodon_publishing_grants VALUES (?, ?, ?, ?)').run('site', 'owner', 2, 'fixture-grant');
  db.prepare('INSERT INTO mastodon_publishing_previews VALUES (?, ?, ?, ?)').run('site', 'owner', 3, 'fixture-preview');
  db.prepare("INSERT INTO mastodon_publications VALUES (?, ?, ?, 'outcome_unknown', NULL)").run('site', 'owner', 'review');
  const tables = publishingTables(db);
  const readRows = db.prepare(`SELECT sql FROM sqlite_master WHERE name GLOB 'mastodon_pub*' ORDER BY name`);
  const schema = readRows.all();
  const records = tables.map(table => db.prepare(`SELECT * FROM ${table}`).all());

  for (let pass = 0; pass < 2; pass++) applyMigration(db, readMigration(repairTag));

  assert.deepEqual(publishingTables(db), tables);
  assert.deepEqual(readRows.all(), schema);
  assert.deepEqual(tables.map(table => db.prepare(`SELECT * FROM ${table}`).all()), records);
});
