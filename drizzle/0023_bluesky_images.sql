ALTER TABLE bluesky_publications ADD COLUMN images_json TEXT NOT NULL DEFAULT '[]'
  CHECK (json_valid(images_json) AND json_type(images_json)='array' AND json_array_length(images_json)<=4);
--> statement-breakpoint
ALTER TABLE bluesky_publications ADD COLUMN images_digest TEXT NOT NULL DEFAULT ''
  CHECK (length(images_digest) IN (0,64));
