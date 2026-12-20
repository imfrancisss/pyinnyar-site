-- People can verify with an ID card or a passport.
ALTER TABLE id_cards ADD COLUMN doc_type TEXT NOT NULL DEFAULT 'id';
