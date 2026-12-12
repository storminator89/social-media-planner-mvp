CREATE TABLE planner_desk (
  owner_id TEXT NOT NULL,
  section TEXT NOT NULL CHECK (section IN ('pad','sets')),
  version TEXT NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY(owner_id, section)
);
