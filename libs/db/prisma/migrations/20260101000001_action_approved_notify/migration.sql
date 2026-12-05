-- Emit a Postgres NOTIFY on the "action_approved" channel whenever an action's
-- status transitions INTO 'APPROVED'. The sender service LISTENs on this
-- channel (with a 60s polling fallback) and executes the approved action.
-- Payload is the action id.

CREATE OR REPLACE FUNCTION notify_action_approved() RETURNS trigger AS $$
BEGIN
  PERFORM pg_notify('action_approved', NEW.id::text);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER action_approved_notify
AFTER UPDATE OF status ON actions
FOR EACH ROW
WHEN (NEW.status = 'APPROVED' AND OLD.status IS DISTINCT FROM 'APPROVED')
EXECUTE FUNCTION notify_action_approved();
