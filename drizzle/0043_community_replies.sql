-- Only a digest and delivery state. A lost provider response must not trigger a retry.
CREATE TABLE community_replies (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=64),
  state TEXT NOT NULL CHECK(state IN ('pending','published','unconfirmed')),
  created_at_ms INTEGER NOT NULL
);
