-- Classes: a school (or tuition centre) has several classes (grades, subjects, groups).
-- Teachers are assigned to classes, students belong to classes, and every announcement or event is sent to one or more classes.
CREATE TABLE classes (
  id         TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  key        TEXT NOT NULL,                 -- 'kg', '10', 'chess', 'violin' ... (unique per school)
  name       TEXT NOT NULL,                 -- shown to people
  created_at INTEGER NOT NULL,
  UNIQUE (listing_id, key)
);
CREATE TABLE class_teachers (
  listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  class_key  TEXT NOT NULL,
  email      TEXT NOT NULL,
  PRIMARY KEY (listing_id, class_key, email)
);
CREATE TABLE class_students (
  listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  class_key  TEXT NOT NULL,
  email      TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'active',   -- active | pending (asked to join)
  created_at INTEGER NOT NULL,
  PRIMARY KEY (listing_id, class_key, email)
);
CREATE INDEX idx_class_students_email ON class_students (email);
ALTER TABLE announcements  ADD COLUMN audience TEXT NOT NULL DEFAULT '["*"]';   -- JSON list of class keys, or ["*"] for the whole school
ALTER TABLE schedule_items ADD COLUMN audience TEXT NOT NULL DEFAULT '["*"]';
-- Carry the old single "grade" values over so nothing disappears.
INSERT OR IGNORE INTO classes (id, listing_id, key, name, created_at)
  SELECT lower(hex(randomblob(16))), listing_id, grade, CASE WHEN grade = 'kg' THEN 'KG' ELSE 'Grade ' || grade END, 1
  FROM (SELECT listing_id, grade FROM listing_members WHERE role = 'student' AND grade != ''
        UNION SELECT listing_id, grade FROM announcements WHERE grade != ''
        UNION SELECT listing_id, grade FROM schedule_items WHERE grade != '');
INSERT OR IGNORE INTO class_students (listing_id, class_key, email, status, created_at)
  SELECT listing_id, grade, email, CASE WHEN status = 'active' THEN 'active' ELSE 'pending' END, created_at FROM listing_members WHERE role = 'student' AND grade != '';
UPDATE announcements  SET audience = json_array(grade) WHERE grade != '';
UPDATE schedule_items SET audience = json_array(grade) WHERE grade != '';
-- Teachers who existed before can keep working in every class that exists today.
INSERT OR IGNORE INTO class_teachers (listing_id, class_key, email)
  SELECT m.listing_id, c.key, m.email FROM listing_members m JOIN classes c ON c.listing_id = m.listing_id WHERE m.role = 'manager' AND m.status = 'active';
