-- Optional, independent of the EmDash content schema. No PII, visitor key or payload.
-- Held/archived spam submissions (missing Origin header, honeypot, content screen or
-- burst quota) are excluded at insert time. Because this table stores daily aggregates
-- only, individual spam records cannot be identified or separated from totals after the fact.
CREATE TABLE IF NOT EXISTS lf_enquiry_daily (
  day TEXT NOT NULL,
  event TEXT NOT NULL,
  page TEXT NOT NULL,
  placement TEXT NOT NULL,
  route TEXT NOT NULL,
  device TEXT NOT NULL,
  total INTEGER NOT NULL CHECK (total >= 1),
  CHECK (placement <> 'server' OR (route IN ('write', 'meet') AND event IN ('form_saved', 'review_saved', 'alert_failed'))),
  PRIMARY KEY (day, event, page, placement, route, device)
) WITHOUT ROWID;
