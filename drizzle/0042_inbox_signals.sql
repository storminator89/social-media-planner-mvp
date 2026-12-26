CREATE TABLE inbox_signals (
  site_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('facebook','instagram')),
  connection_id TEXT NOT NULL,
  version TEXT NOT NULL,
  PRIMARY KEY (site_id,owner_id,provider)
);
