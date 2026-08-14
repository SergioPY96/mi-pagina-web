BEGIN;

CREATE TABLE IF NOT EXISTS public.mantenimientos_equipos (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    bien_uso_id bigint NOT NULL,
    tipo_mantenimiento character varying(20) NOT NULL,
    fecha_mantenimiento date NOT NULL,
    tareas_realizadas text NOT NULL,
    resultado text NOT NULL,
    estado_equipo character varying(40) NOT NULL,
    proximo_mantenimiento date,
    observaciones text,
    tecnico_responsable_id bigint,
    tecnico_nombre_historico character varying(150) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT mantenimientos_tipo_check CHECK (
        tipo_mantenimiento IN ('Preventivo', 'Correctivo')
    ),
    CONSTRAINT mantenimientos_estado_check CHECK (
        estado_equipo IN (
            'Operativo',
            'Operativo con observaciones',
            'Fuera de servicio'
        )
    ),
    CONSTRAINT mantenimientos_bien_uso_fkey
        FOREIGN KEY (bien_uso_id)
        REFERENCES public.bienes_uso(id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,
    CONSTRAINT mantenimientos_tecnico_fkey
        FOREIGN KEY (tecnico_responsable_id)
        REFERENCES public.usuarios(id)
        ON UPDATE CASCADE
        ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_mantenimientos_bien_fecha
    ON public.mantenimientos_equipos (
        bien_uso_id,
        fecha_mantenimiento DESC
    );

CREATE INDEX IF NOT EXISTS idx_mantenimientos_fecha
    ON public.mantenimientos_equipos (fecha_mantenimiento DESC);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_trigger
        WHERE tgname = 'trg_mantenimientos_equipos_updated_at'
          AND NOT tgisinternal
    ) THEN
        CREATE TRIGGER trg_mantenimientos_equipos_updated_at
        BEFORE UPDATE ON public.mantenimientos_equipos
        FOR EACH ROW
        EXECUTE FUNCTION public.actualizar_fecha_modificacion();
    END IF;
END;
$$;

COMMIT;
