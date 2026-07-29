ALTER TABLE public.tickets
    ADD COLUMN IF NOT EXISTS prioridad character varying(20)
        DEFAULT 'Media' NOT NULL,
    ADD COLUMN IF NOT EXISTS fecha_asignacion timestamp with time zone;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'tickets_prioridad_check'
          AND conrelid = 'public.tickets'::regclass
    ) THEN
        ALTER TABLE public.tickets
            ADD CONSTRAINT tickets_prioridad_check
            CHECK (
                prioridad IN (
                    'Baja',
                    'Media',
                    'Alta',
                    'Urgente'
                )
            );
    END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_tickets_prioridad
    ON public.tickets (prioridad);

CREATE INDEX IF NOT EXISTS idx_tickets_soporte_responsable
    ON public.tickets (soporte_responsable_id);
