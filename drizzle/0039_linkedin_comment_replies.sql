CREATE TABLE linkedin_comment_replies (
  site_origin TEXT NOT NULL,
  site_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  organization TEXT NOT NULL,
  comment_urn TEXT NOT NULL,
  text_hash TEXT NOT NULL,
  remote_id TEXT,
  PRIMARY KEY(site_origin,site_id,owner_id,organization,comment_urn,text_hash)
) WITHOUT ROWID;
