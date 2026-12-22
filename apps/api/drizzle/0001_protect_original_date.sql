CREATE FUNCTION protect_original_due_on() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.original_due_on IS NOT NULL AND NEW.original_due_on IS DISTINCT FROM OLD.original_due_on THEN
    RAISE EXCEPTION 'original_due_on cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER protect_original_due_on BEFORE UPDATE ON deliverables
  FOR EACH ROW EXECUTE FUNCTION protect_original_due_on();
