-- Editable graphics are separate from post snapshots. Removing a design
-- never removes its exported files, a draft or an already published post.
CREATE TABLE planner_designs (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  version TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  name TEXT NOT NULL,
  size_json TEXT NOT NULL,
  page_count INTEGER NOT NULL CHECK (page_count BETWEEN 1 AND 10),
  product_photos TEXT NOT NULL DEFAULT '[]',
  document TEXT NOT NULL,
  PRIMARY KEY(owner_id,id)
);
--> statement-breakpoint
CREATE INDEX planner_designs_recent ON planner_designs(owner_id,updated_at DESC,id);
--> statement-breakpoint
CREATE TABLE planner_design_outputs (
  owner_id TEXT NOT NULL,
  media_id TEXT NOT NULL,
  design_id TEXT NOT NULL,
  version TEXT NOT NULL,
  page INTEGER NOT NULL CHECK (page BETWEEN 0 AND 9),
  PRIMARY KEY(owner_id,media_id),
  FOREIGN KEY(owner_id,design_id) REFERENCES planner_designs(owner_id,id) ON DELETE CASCADE,
  FOREIGN KEY(owner_id,media_id) REFERENCES planner_media(owner_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX planner_design_outputs_document ON planner_design_outputs(owner_id,design_id,version);
--> statement-breakpoint
CREATE TABLE planner_market_profiles (
  owner_id TEXT PRIMARY KEY NOT NULL,
  version TEXT NOT NULL,
  profile TEXT NOT NULL
);
