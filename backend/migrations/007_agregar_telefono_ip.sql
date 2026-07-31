BEGIN;

ALTER TABLE public.bienes_uso
    DROP CONSTRAINT IF EXISTS bienes_uso_tipo_equipo_check;

ALTER TABLE public.bienes_uso
    ADD CONSTRAINT bienes_uso_tipo_equipo_check
    CHECK (
        tipo_equipo IN (
            'CPU',
            'Notebook',
            'Impresora',
            'Monitor',
            'Router',
            'Teléfono IP',
            'Otro'
        )
    );

COMMIT;
