-- People now pick school levels (grades column: preschool, kg, primary, middle, high) and subjects they teach or want to learn.
ALTER TABLE users ADD COLUMN subjects TEXT NOT NULL DEFAULT '[]';
