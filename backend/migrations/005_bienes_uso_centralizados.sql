BEGIN;

CREATE TABLE IF NOT EXISTS public.bienes_uso (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    dependencia_id bigint NOT NULL,
    codigo character varying(80) NOT NULL,
    tipo_equipo character varying(40) NOT NULL,
    descripcion character varying(200) NOT NULL,
    observacion text,
    registrado_por_id bigint,
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT bienes_uso_tipo_equipo_check CHECK (
        tipo_equipo IN (
            'CPU',
            'Notebook',
            'Impresora',
            'Monitor',
            'UPS',
            'Otro'
        )
    ),
    CONSTRAINT bienes_uso_dependencia_fkey
        FOREIGN KEY (dependencia_id)
        REFERENCES public.dependencias(id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,
    CONSTRAINT bienes_uso_registrado_por_fkey
        FOREIGN KEY (registrado_por_id)
        REFERENCES public.usuarios(id)
        ON UPDATE CASCADE
        ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_bienes_uso_codigo_normalizado
    ON public.bienes_uso (LOWER(BTRIM(codigo)));

CREATE INDEX IF NOT EXISTS idx_bienes_uso_dependencia_activo
    ON public.bienes_uso (dependencia_id, activo);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_trigger
        WHERE tgname = 'trg_bienes_uso_updated_at'
          AND NOT tgisinternal
    ) THEN
        CREATE TRIGGER trg_bienes_uso_updated_at
        BEFORE UPDATE ON public.bienes_uso
        FOR EACH ROW
        EXECUTE FUNCTION public.actualizar_fecha_modificacion();
    END IF;
END;
$$;

ALTER TABLE public.tickets
    ADD COLUMN IF NOT EXISTS bien_uso_id bigint;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'tickets_bien_uso_fkey'
          AND conrelid = 'public.tickets'::regclass
    ) THEN
        ALTER TABLE public.tickets
            ADD CONSTRAINT tickets_bien_uso_fkey
            FOREIGN KEY (bien_uso_id)
            REFERENCES public.bienes_uso(id)
            ON UPDATE CASCADE
            ON DELETE SET NULL;
    END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_tickets_bien_uso
    ON public.tickets (bien_uso_id);

COMMIT;
