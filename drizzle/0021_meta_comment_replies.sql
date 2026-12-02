CREATE TABLE meta_comment_replies (
  site_origin TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  provider TEXT NOT NULL CHECK(provider IN ('facebook','instagram')),
  target_id TEXT NOT NULL,
  comment_id TEXT NOT NULL,
  text_hash TEXT NOT NULL,
  remote_id TEXT,
  PRIMARY KEY(site_origin,owner_id,provider,target_id,comment_id,text_hash)
) WITHOUT ROWID;
