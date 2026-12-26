-- The QA harness owns these two tables. They do not ship with Studio.
-- Admission and recording are one conditional write. Lost responses and
-- failures spend the slot permanently. Nothing can reset or refund it.
CREATE TABLE IF NOT EXISTS qa_permits(
 id INTEGER PRIMARY KEY CHECK (id = 1),
 purpose TEXT CHECK (purpose IN ('test','faq')),
 sealed INTEGER NOT NULL DEFAULT 0 CHECK (sealed IN (0,1)),
 field TEXT,
 requested INTEGER,
 sent INTEGER
);
INSERT OR IGNORE INTO qa_permits(id) VALUES(1);
CREATE TABLE IF NOT EXISTS qa_calls(
 attempt INTEGER PRIMARY KEY CHECK(attempt BETWEEN 1 AND 6),
 purpose TEXT NOT NULL, field TEXT NOT NULL, requested INTEGER NOT NULL CHECK(requested BETWEEN 1 AND 768), sent INTEGER NOT NULL
);
CREATE TRIGGER IF NOT EXISTS qa_log AFTER UPDATE ON qa_permits
WHEN OLD.purpose IS NOT NULL AND NEW.purpose IS NULL AND NEW.sealed = 0 BEGIN
 INSERT INTO qa_calls(purpose,field,requested,sent) VALUES(OLD.purpose, NEW.field, NEW.requested, NEW.sent);
END;
