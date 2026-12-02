ALTER TABLE meta_publications ADD COLUMN media_kind TEXT NOT NULL DEFAULT 'image'
  CHECK(media_kind = 'image' OR (media_kind = 'reel' AND provider = 'instagram' AND media_id IS NOT NULL));
