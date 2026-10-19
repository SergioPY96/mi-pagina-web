BEGIN;
CREATE TABLE public.bienes_uso_historial (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  bien_uso_id bigint NOT NULL REFERENCES public.bienes_uso(id) ON DELETE RESTRICT,
  accion text NOT NULL CHECK (accion IN ('BAJA','REACTIVACION_REASIGNACION')),
  fecha timestamptz NOT NULL DEFAULT now(),
  administrador_id bigint NOT NULL REFERENCES public.usuarios(id) ON DELETE RESTRICT,
  administrador_nombre text NOT NULL,
  motivo text NOT NULL CHECK (length(btrim(motivo)) BETWEEN 1 AND 2000),
  datos_anteriores jsonb NOT NULL,
  datos_nuevos jsonb NOT NULL
);
CREATE INDEX ON public.bienes_uso_historial(bien_uso_id, fecha DESC, id DESC);
COMMIT;
