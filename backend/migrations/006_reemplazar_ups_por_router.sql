BEGIN;

UPDATE public.bienes_uso
SET tipo_equipo = 'Otro'
WHERE tipo_equipo = 'UPS';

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
            'Otro'
        )
    );

COMMIT;
