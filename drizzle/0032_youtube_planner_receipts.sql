-- Standalone and earlier uploads have no planner receipt. The source channel
-- is a planner channel ID, distinct from the verified YouTube channel_id.
ALTER TABLE planner_youtube_uploads ADD COLUMN planner_source TEXT CHECK (
  CASE
    WHEN planner_source IS NULL THEN 1
    WHEN typeof(planner_source) <> 'text' OR NOT json_valid(planner_source)
      OR instr(planner_source, char(0)) OR instr(planner_source, '\u0000') THEN 0
    ELSE json_type(planner_source) = 'object'
      AND json_type(planner_source, '$.postId') IS 'text'
      AND length(json_extract(planner_source, '$.postId')) BETWEEN 1 AND 100
      AND json_extract(planner_source, '$.postId') NOT GLOB '*[^A-Za-z0-9_-]*'
      AND json_type(planner_source, '$.channelId') IS 'text'
      AND length(json_extract(planner_source, '$.channelId')) BETWEEN 1 AND 100
      AND json_extract(planner_source, '$.channelId') NOT GLOB '*[^A-Za-z0-9_-]*'
      AND json_type(planner_source, '$.sourceHash') IS 'text'
      AND length(json_extract(planner_source, '$.sourceHash')) = 64
      AND json_extract(planner_source, '$.sourceHash') NOT GLOB '*[^a-f0-9]*'
      AND json_remove(planner_source, '$.postId', '$.channelId', '$.sourceHash') = '{}'
  END
);
--> statement-breakpoint
CREATE INDEX planner_youtube_uploads_planner_receipts
  ON planner_youtube_uploads(site_id, owner_id, connection_id, updated_at_ms DESC, operation_id)
  WHERE planner_source IS NOT NULL;
