-- Read-only. These are action counts for Forms, Alex and Placements.
-- Use node scripts/measurement/period.mjs to set both inclusive Chicago date ranges.
-- Outcomes needs a separate review of genuine projects, bookings and distinct visitors.
-- If there is no data, sums stay NULL. Verify coverage before treating a zero as measured.
WITH period(first_day, last_day) AS (VALUES ('2027-01-04', '2027-01-17')),
counts AS (
  SELECT * FROM lf_enquiry_daily, period WHERE day BETWEEN first_day AND last_day
)
SELECT
  COUNT(DISTINCT day) AS days_with_activity,
  SUM(CASE WHEN event IN ('form_saved', 'review_saved') AND page = 'contact' THEN total ELSE 0 END) AS project_forms,
  SUM(CASE WHEN event IN ('form_saved', 'review_saved') AND page = 'consultation' THEN total ELSE 0 END) AS email_consults,
  SUM(CASE WHEN event = 'voice_saved' THEN total ELSE 0 END) AS direct_voice_saves,
  SUM(CASE WHEN event = 'booking_confirmed' THEN total ELSE 0 END) AS accepted_bookings,
  SUM(CASE WHEN event = 'alex_opened' THEN total ELSE 0 END) AS alex_opened,
  SUM(CASE WHEN event = 'call_started' THEN total ELSE 0 END) AS call_started,
  SUM(CASE WHEN event = 'call_connected' THEN total ELSE 0 END) AS call_connected,
  SUM(CASE WHEN event = 'review_shown' THEN total ELSE 0 END) AS review_shown,
  SUM(CASE WHEN event = 'review_opened' THEN total ELSE 0 END) AS review_opened,
  SUM(CASE WHEN event = 'draft_filled' THEN total ELSE 0 END) AS draft_filled,
  SUM(CASE WHEN event = 'review_saved' THEN total ELSE 0 END) AS reviewed_saves,
  SUM(CASE WHEN event = 'form_started' THEN total ELSE 0 END) AS forms_started,
  SUM(CASE WHEN event = 'booking_attempt' THEN total ELSE 0 END) AS booking_tried,
  SUM(CASE WHEN event = 'alert_failed' THEN total ELSE 0 END) AS first_alert_failures
FROM counts;

-- The second result supplies Placements. Deliberately no summed "conversions":
-- accepted bookings and separately approved briefs can describe one project.
WITH period(first_day, last_day) AS (VALUES ('2027-01-04', '2027-01-17'))
SELECT page, placement, route, device,
  SUM(CASE WHEN event = 'cta_seen' THEN total ELSE 0 END) AS seen,
  SUM(CASE WHEN event = 'cta_selected' THEN total ELSE 0 END) AS selected
FROM lf_enquiry_daily, period
WHERE day BETWEEN first_day AND last_day AND event IN ('cta_seen','cta_selected')
GROUP BY page, placement, route, device
ORDER BY page, placement, route, device;
