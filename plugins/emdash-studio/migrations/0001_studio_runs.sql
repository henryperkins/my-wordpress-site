-- Dedicated Workflow database. The operator explicitly provisions a single
-- environment after applying this migration and before running the probe.
CREATE TABLE IF NOT EXISTS ms_control (
 scope TEXT PRIMARY KEY,
 deployment TEXT NOT NULL,
 identity TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 0,
 generation TEXT,
 policyGeneration TEXT,
 policyKey TEXT,
 heartbeat INTEGER,
 testedAt INTEGER,
 probeId TEXT,
 probeState TEXT,
 probeTime INTEGER,
 quarter INTEGER,
 lease INTEGER,
 backlog INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS ms_runs (
 admissionId TEXT PRIMARY KEY,
 scope TEXT NOT NULL,
 deployment TEXT NOT NULL,
 generation TEXT NOT NULL,
 policyGeneration TEXT,
 owner TEXT NOT NULL,
 requestId TEXT NOT NULL,
 digest TEXT NOT NULL,
 issued INTEGER NOT NULL,
 expires INTEGER NOT NULL,
 runId TEXT UNIQUE,
 name TEXT,
 version TEXT,
 mode TEXT,
 created INTEGER,
 updated INTEGER,
 state TEXT NOT NULL DEFAULT 'pending',
 revision INTEGER NOT NULL DEFAULT 0,
 cursor INTEGER NOT NULL DEFAULT 0,
 stepId TEXT,
 code TEXT,
 maxCalls INTEGER NOT NULL DEFAULT 0,
 maxTokens INTEGER NOT NULL DEFAULT 0,
 reservedCalls INTEGER NOT NULL DEFAULT 0,
 reservedTokens INTEGER NOT NULL DEFAULT 0,
 attempts INTEGER NOT NULL DEFAULT 0,
 usage TEXT,
 invocationId TEXT,
 claimedAt INTEGER,
 intent INTEGER NOT NULL DEFAULT 0,
 wake TEXT,
 deleted INTEGER NOT NULL DEFAULT 0,
 payload TEXT,
 UNIQUE(scope, owner, requestId)
);
CREATE INDEX IF NOT EXISTS ms_owner ON ms_runs(scope,owner,deleted,created DESC,runId DESC);
CREATE INDEX IF NOT EXISTS ms_expiry ON ms_runs(scope,expires);
CREATE INDEX IF NOT EXISTS ms_claims ON ms_runs(scope,state,claimedAt);
CREATE INDEX IF NOT EXISTS ms_progress ON ms_runs(scope,state,updated);
CREATE TABLE IF NOT EXISTS ms_blocked (
 scope TEXT NOT NULL, grantKey TEXT NOT NULL, pending INTEGER NOT NULL,
 PRIMARY KEY(scope, grantKey)
);
CREATE TABLE IF NOT EXISTS ms_scan (
 scope TEXT PRIMARY KEY,
 deployment TEXT NOT NULL,
 cutoff INTEGER NOT NULL,
 lastUpdated INTEGER NOT NULL,
 lastRun TEXT NOT NULL
);

-- Commit the exact grant block with the response. Cleanup in EmDash can
-- fail or stall without reopening this grant or erasing the usage record.
CREATE TRIGGER IF NOT EXISTS ms_retirement
AFTER UPDATE OF code ON ms_runs
WHEN OLD.state='dispatching' AND OLD.intent=1 AND NEW.state='failed'
 AND NEW.code='MODEL_RETIRED' AND json_type(NEW.payload,'$.draft.pin.grantKey')='text'
BEGIN
 INSERT OR IGNORE INTO ms_blocked(scope,grantKey,pending)
 VALUES (NEW.scope,json_extract(NEW.payload,'$.draft.pin.grantKey'),1);
END;
