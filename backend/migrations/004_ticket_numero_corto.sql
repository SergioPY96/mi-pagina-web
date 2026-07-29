BEGIN;

CREATE SEQUENCE IF NOT EXISTS
ticket_numero_global_seq
AS bigint
START WITH 1
INCREMENT BY 1;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger
    WHERE tgname = 'trg_ticket_numero_corto'
      AND NOT tgisinternal
  ) THEN
    WITH tickets_numerados AS (
      SELECT
        id,
        ROW_NUMBER() OVER (
          ORDER BY fecha_creacion ASC, id ASC
        ) AS numero
      FROM tickets
    )
    UPDATE tickets t
    SET numero_ticket = n.numero::text
    FROM tickets_numerados n
    WHERE n.id = t.id;

    PERFORM setval(
      'ticket_numero_global_seq',
      GREATEST(
        (SELECT COUNT(*) FROM tickets),
        1
      ),
      EXISTS (SELECT 1 FROM tickets)
    );
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION asignar_numero_ticket_corto()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.numero_ticket :=
    nextval(
      'ticket_numero_global_seq'
    )::text;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ticket_numero_corto
ON tickets;

CREATE TRIGGER trg_ticket_numero_corto
BEFORE INSERT ON tickets
FOR EACH ROW
EXECUTE FUNCTION asignar_numero_ticket_corto();

COMMIT;
