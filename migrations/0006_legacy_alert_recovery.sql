UPDATE flags
SET kind = 'technical'
WHERE kind = 'content'
  AND lower(reason) LIKE 'could not verify repository:%'
  AND (draft IS NULL OR draft IN ('null', ''));

UPDATE flags
SET recovered = 1
WHERE kind = 'technical'
  AND resolved = 0
  AND EXISTS (
    SELECT 1
    FROM outcomes o
    JOIN runs r ON r.id = o.run
    WHERE o.repo = flags.repo
      AND r.id <> substr(flags.id, 1, 36)
      AND r.started >= COALESCE(
        flags.first_seen,
        (SELECT started FROM runs WHERE runs.id = substr(flags.id, 1, 36))
      )
      AND o.outcome IN ('Ready to publish', 'Unchanged', 'Held for review')
  );
