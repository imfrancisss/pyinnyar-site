-- Exam marks. One row per exam of one class, one row per student's mark. A student only ever sees their own marks, and only after the exam is sent.
CREATE TABLE exams (
  id           TEXT PRIMARY KEY,
  listing_id   TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  class_key    TEXT NOT NULL,
  class_name   TEXT NOT NULL DEFAULT '',      -- kept, so old marks still make sense if the class is renamed or deleted
  subject      TEXT NOT NULL,                 -- a category key (maths, chess ...) or free text
  title        TEXT NOT NULL,
  kind         TEXT NOT NULL DEFAULT 'number',-- number (out of max_score) | grade (A, B+ ...)
  max_score    INTEGER NOT NULL DEFAULT 100,
  exam_date    TEXT NOT NULL DEFAULT '',
  status       TEXT NOT NULL DEFAULT 'draft', -- draft | sent
  author_email TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  sent_at      INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_exams_listing ON exams (listing_id, created_at);
CREATE TABLE exam_marks (
  exam_id    TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  email      TEXT NOT NULL,
  score      TEXT NOT NULL,
  note       TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (exam_id, email)
);
CREATE INDEX idx_exam_marks_email ON exam_marks (email);
-- A message that was sent automatically because of a mark.
ALTER TABLE dm_messages ADD COLUMN exam_id TEXT NOT NULL DEFAULT '';
