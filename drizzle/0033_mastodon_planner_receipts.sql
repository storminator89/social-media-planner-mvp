-- Keep standalone publication fences unchanged. Planner references are sealed
-- with the Mastodon cipher before reservation, including for uncertain sends.
ALTER TABLE mastodon_publications ADD COLUMN planner_source TEXT CHECK (
  CASE
    WHEN planner_source IS NULL THEN 1
    WHEN typeof(planner_source) <> 'text' OR length(planner_source) > 262144
      OR NOT json_valid(planner_source) OR instr(planner_source, char(0)) OR instr(planner_source, '\u0000') THEN 0
    ELSE json_type(planner_source) = 'object'
      AND json_type(planner_source, '$.v') IS 'integer' AND json_extract(planner_source, '$.v') = 1
      AND json_type(planner_source, '$.k') IS 'text'
      AND length(json_extract(planner_source, '$.k')) BETWEEN 1 AND 40
      AND json_extract(planner_source, '$.k') NOT GLOB '*[^A-Za-z0-9_-]*'
      AND json_type(planner_source, '$.iv') IS 'text'
      AND length(json_extract(planner_source, '$.iv')) = 16
      AND json_extract(planner_source, '$.iv') NOT GLOB '*[^A-Za-z0-9+/]*'
      AND json_type(planner_source, '$.data') IS 'text'
      AND length(json_extract(planner_source, '$.data')) >= 24
      AND length(json_extract(planner_source, '$.data')) % 4 = 0
      AND rtrim(json_extract(planner_source, '$.data'), '=') NOT GLOB '*[^A-Za-z0-9+/]*'
      AND json_extract(planner_source, '$.data') NOT GLOB '*==='
      AND json_remove(planner_source, '$.v', '$.k', '$.iv', '$.data') = '{}'
  END
);
--> statement-breakpoint
ALTER TABLE mastodon_publications ADD COLUMN planner_recorded_at INTEGER CHECK (
  (planner_source IS NULL AND planner_recorded_at IS NULL) OR
  (planner_source IS NOT NULL AND typeof(planner_recorded_at) = 'integer'
    AND planner_recorded_at BETWEEN 0 AND 8640000000000000)
);
--> statement-breakpoint
ALTER TABLE mastodon_publications ADD COLUMN planner_variant TEXT CHECK (
  (planner_source IS NULL AND planner_variant IS NULL) OR
  (planner_source IS NOT NULL AND typeof(planner_variant) = 'text' AND length(planner_variant) = 64
    AND instr(planner_variant, char(0)) = 0 AND planner_variant NOT GLOB '*[^a-f0-9]*')
);
--> statement-breakpoint
ALTER TABLE mastodon_publications ADD COLUMN planner_key TEXT CHECK (
  (planner_source IS NULL AND planner_key IS NULL) OR
  (planner_source IS NOT NULL AND typeof(planner_key) = 'text' AND length(planner_key) = 64
    AND instr(planner_key, char(0)) = 0 AND planner_key NOT GLOB '*[^a-f0-9]*')
);
--> statement-breakpoint
CREATE INDEX mastodon_publications_planner_receipts
  ON mastodon_publications(site_id, owner_id, planner_recorded_at DESC, review_id)
  WHERE planner_source IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX mastodon_publications_planner_variant
  ON mastodon_publications(site_id, owner_id, planner_variant)
  WHERE planner_variant IS NOT NULL;
--> statement-breakpoint
CREATE INDEX mastodon_publications_planner_pending
  ON mastodon_publications(site_id, owner_id, planner_key)
  WHERE planner_key IS NOT NULL AND state='outcome_unknown';
