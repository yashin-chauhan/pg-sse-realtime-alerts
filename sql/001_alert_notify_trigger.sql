-- Transactional PostgreSQL notification trigger for real-time alerts.
-- Fires AFTER INSERT only upon COMMIT, keeping payloads minimal (no PII).

CREATE OR REPLACE FUNCTION notify_alert_change()
RETURNS trigger AS $$
DECLARE
  target_user text := NULL;
BEGIN
  IF TG_TABLE_NAME = 'alert_reads' THEN
    target_user := NEW.user_id::text;
  END IF;

  PERFORM pg_notify(
    'app_alert_stream',
    json_build_object(
      'schema', TG_TABLE_SCHEMA,
      'table', TG_TABLE_NAME,
      'user', target_user
    )::text
  );

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_alerts_notify ON alerts;
CREATE TRIGGER trg_alerts_notify
AFTER INSERT ON alerts
FOR EACH ROW
EXECUTE FUNCTION notify_alert_change();

DROP TRIGGER IF EXISTS trg_alert_reads_notify ON alert_reads;
CREATE TRIGGER trg_alert_reads_notify
AFTER INSERT ON alert_reads
FOR EACH ROW
EXECUTE FUNCTION notify_alert_change();
