-- A lesson can be on certain dates only. Empty = every week on that weekday.
ALTER TABLE timetable ADD COLUMN on_date TEXT NOT NULL DEFAULT '';
