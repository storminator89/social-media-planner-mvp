ALTER TABLE meta_publications ADD COLUMN source_post_id TEXT;
--> statement-breakpoint
ALTER TABLE meta_publications ADD COLUMN source_variant_id TEXT;
--> statement-breakpoint
ALTER TABLE meta_publications ADD COLUMN source_channel_id TEXT;
--> statement-breakpoint
ALTER TABLE meta_publications ADD COLUMN source_revision INTEGER CHECK(source_revision IS NULL OR source_revision >= 0);
--> statement-breakpoint
ALTER TABLE meta_publications ADD COLUMN recorded_at_ms INTEGER CHECK(recorded_at_ms IS NULL OR recorded_at_ms >= 0);
--> statement-breakpoint
CREATE INDEX meta_publications_history ON meta_publications(site_origin,owner_id,recorded_at_ms DESC,id DESC)
  WHERE status <> 'review';
