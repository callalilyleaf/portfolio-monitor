ALTER TABLE flags ADD COLUMN kind TEXT NOT NULL DEFAULT 'technical';
ALTER TABLE flags ADD COLUMN issue_key TEXT;
ALTER TABLE flags ADD COLUMN occurrence_count INTEGER NOT NULL DEFAULT 1;
ALTER TABLE flags ADD COLUMN first_seen INTEGER;
ALTER TABLE flags ADD COLUMN last_seen INTEGER;
ALTER TABLE flags ADD COLUMN recovered INTEGER NOT NULL DEFAULT 0;

UPDATE flags
SET kind = CASE
  WHEN (draft IS NOT NULL AND draft NOT IN ('null', ''))
    OR lower(reason) LIKE 'low:%'
    OR lower(reason) LIKE 'moderate:%' OR lower(reason) LIKE 'high:%'
    OR lower(reason) LIKE 'none:%'
  THEN 'content'
  ELSE 'technical'
END;

UPDATE flags
SET first_seen = (
  SELECT started FROM runs WHERE runs.id = substr(flags.id, 1, 36)
), last_seen = (
  SELECT started FROM runs WHERE runs.id = substr(flags.id, 1, 36)
);
