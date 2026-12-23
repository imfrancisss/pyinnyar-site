-- One account for everyone. What a person is (student, teacher, manager, guardian) is decided per school, not per account.
-- users.role stays in the table but is no longer used.
ALTER TABLE users ADD COLUMN occupation       TEXT NOT NULL DEFAULT '';   -- student | teacher | guardian | ... | other
ALTER TABLE users ADD COLUMN occupation_other TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN study_level      TEXT NOT NULL DEFAULT '';   -- only for students: preschool ... university
ALTER TABLE users ADD COLUMN qualification    TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN is_child         INTEGER NOT NULL DEFAULT 0; -- 1 = a child's profile run by a guardian; it has no real email and can never sign in
UPDATE users SET occupation = role;
UPDATE users SET study_level = CASE WHEN grades LIKE '%"high"%' THEN 'high' WHEN grades LIKE '%"middle"%' THEN 'middle' WHEN grades LIKE '%"primary"%' THEN 'primary' WHEN grades LIKE '%"kg"%' OR grades LIKE '%"preschool"%' THEN 'preschool' ELSE '' END WHERE role = 'student';

-- Guardians and children.
CREATE TABLE guardians (
  child_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  guardian_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (child_id, guardian_id)
);
CREATE INDEX idx_guardians_guardian ON guardians (guardian_id);
CREATE TABLE guardian_codes (              -- one live code per student, shown once, works for 24 hours
  child_id   TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  code_hash  TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

-- Subjects inside a class, each with its own teachers. Every student of the class takes every subject unless listed in subject_skips.
CREATE TABLE class_subjects (
  listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  class_key  TEXT NOT NULL,
  name       TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (listing_id, class_key, name)
);
CREATE TABLE subject_teachers (
  listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  class_key  TEXT NOT NULL,
  subject    TEXT NOT NULL,
  email      TEXT NOT NULL,
  PRIMARY KEY (listing_id, class_key, subject, email)
);
CREATE TABLE subject_skips (
  listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  class_key  TEXT NOT NULL,
  subject    TEXT NOT NULL,
  email      TEXT NOT NULL,
  PRIMARY KEY (listing_id, class_key, subject, email)
);
-- everyone who teaches in a class: its class teachers and its subject teachers
CREATE VIEW class_staff AS SELECT listing_id, class_key, email FROM class_teachers UNION SELECT listing_id, class_key, email FROM subject_teachers;

-- One exam ("Monthly test") can hold marks for several subjects: one exams row per subject, tied together by `sheet`.
ALTER TABLE exams ADD COLUMN sheet TEXT NOT NULL DEFAULT '';
UPDATE exams SET sheet = id;
CREATE INDEX idx_exams_sheet ON exams (sheet);
INSERT OR IGNORE INTO class_subjects (listing_id, class_key, name, created_at) SELECT listing_id, class_key, subject, created_at FROM exams;
-- which student an automatic mark message is about (a guardian gets a copy); dm_messages.exam_id now holds the sheet
ALTER TABLE dm_messages ADD COLUMN student_email TEXT NOT NULL DEFAULT '';
