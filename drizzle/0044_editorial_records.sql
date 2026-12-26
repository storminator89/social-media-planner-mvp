-- Authenticated and encrypted per owner, origin and type of editorial record.
CREATE TABLE ai_editorial_records (
  owner_id TEXT PRIMARY KEY NOT NULL,
  version TEXT NOT NULL,
  sealed TEXT
);
