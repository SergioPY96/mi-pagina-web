BEGIN;

ALTER TABLE public.equipo_respaldo_traslados
    ADD COLUMN personal_logistica_id BIGINT NULL
        REFERENCES public.personal_logistica(id) ON DELETE RESTRICT,
    ADD COLUMN personal_logistica_nombre_historico VARCHAR(150) NULL;

COMMIT;
