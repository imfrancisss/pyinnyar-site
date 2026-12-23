-- Several classes inside one grade (schools only): Grade 10 -> 10 A, 10 B ... A section is a classes row with `parent` = the key of its grade and `name` = only its own label ("A").
-- A student of a section keeps the row of the grade too, so everything sent to the grade reaches every section.
ALTER TABLE classes ADD COLUMN parent TEXT NOT NULL DEFAULT '';
-- What someone wrote when applying to a school or tuition (role: student | teacher). One per person and school; deleted when the application is turned down or the person leaves.
CREATE TABLE applications (
  listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  email      TEXT NOT NULL,
  role       TEXT NOT NULL,
  data       TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  PRIMARY KEY (listing_id, email)
);
