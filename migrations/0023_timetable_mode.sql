-- Tuition lessons can be mixed: each one says if it is in person or online. Empty = not said.
ALTER TABLE timetable ADD COLUMN mode TEXT NOT NULL DEFAULT '';
