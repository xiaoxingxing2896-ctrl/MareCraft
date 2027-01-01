-- Wiki page tree ordering. Existing rows default to 0 and remain readable.
ALTER TABLE wiki_pages ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;

