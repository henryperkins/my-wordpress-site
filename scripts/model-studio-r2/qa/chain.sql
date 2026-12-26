-- One two-step trial. Both debits use the original six-slot ledger.
CREATE TABLE IF NOT EXISTS qa_chain (
 id INTEGER PRIMARY KEY CHECK (id = 1),
 admissionId TEXT UNIQUE NOT NULL, firstSlot INTEGER CHECK(firstSlot BETWEEN 1 AND 5)
);
