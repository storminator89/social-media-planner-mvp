-- Editable revisions inherit the design's owner and lifetime. They hold
-- source references only, never additional copies of uploaded photographs.
CREATE TABLE planner_design_history (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id TEXT NOT NULL,
  design_id TEXT NOT NULL,
  version TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived_at TEXT NOT NULL,
  name TEXT NOT NULL,
  size_json TEXT NOT NULL,
  page_count INTEGER NOT NULL CHECK (page_count BETWEEN 1 AND 10),
  document TEXT NOT NULL,
  label TEXT CHECK (label IS NULL OR length(label) BETWEEN 1 AND 60),
  checkpoint INTEGER NOT NULL DEFAULT 0 CHECK (checkpoint IN (0,1)),
  FOREIGN KEY(owner_id,design_id) REFERENCES planner_designs(owner_id,id) ON DELETE CASCADE,
  UNIQUE(owner_id,design_id,version)
);
--> statement-breakpoint
CREATE INDEX planner_history_design ON planner_design_history(owner_id,design_id,seq DESC);
--> statement-breakpoint
CREATE INDEX planner_history_automatic ON planner_design_history(owner_id,seq DESC) WHERE label IS NULL;
--> statement-breakpoint
CREATE INDEX planner_history_pinned ON planner_design_history(owner_id,design_id) WHERE label IS NOT NULL;
