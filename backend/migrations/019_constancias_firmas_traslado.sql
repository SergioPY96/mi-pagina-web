BEGIN;
ALTER TABLE public.personal_logistica ADD COLUMN firma_actual_id BIGINT NULL REFERENCES public.firmas(id) ON DELETE RESTRICT;
ALTER TABLE public.equipo_respaldo_traslados
  ADD COLUMN firma_remitente_id BIGINT NULL REFERENCES public.firmas(id) ON DELETE RESTRICT,
  ADD COLUMN firma_logistica_id BIGINT NULL REFERENCES public.firmas(id) ON DELETE RESTRICT;

ALTER TABLE public.equipo_respaldo_recepciones
  ALTER COLUMN firma_id DROP NOT NULL,
  DROP CONSTRAINT equipo_respaldo_recepciones_metodo_check,
  ADD CONSTRAINT recepcion_metodo_firma_check CHECK (
    (metodo = 'FIRMA_REGISTRADA' AND firma_id IS NOT NULL)
    OR (metodo = 'FIRMA_MANUAL' AND firma_id IS NULL));

CREATE TABLE public.equipo_respaldo_constancias (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  traslado_id BIGINT NOT NULL REFERENCES public.equipo_respaldo_traslados(id) ON DELETE RESTRICT,
  version INTEGER NOT NULL CHECK (version > 0),
  etapa VARCHAR(20) NOT NULL CHECK (etapa IN ('SALIDA','RECEPCION')),
  version_plantilla VARCHAR(50) NOT NULL,
  datos_historicos JSONB NOT NULL CHECK (jsonb_typeof(datos_historicos) = 'object'),
  firma_remitente_id BIGINT NULL REFERENCES public.firmas(id) ON DELETE RESTRICT,
  firma_logistica_id BIGINT NULL REFERENCES public.firmas(id) ON DELETE RESTRICT,
  firma_receptor_id BIGINT NULL REFERENCES public.firmas(id) ON DELETE RESTRICT,
  emitido_por_id BIGINT NOT NULL REFERENCES public.usuarios(id) ON DELETE RESTRICT,
  emitido_por_nombre_historico VARCHAR(200) NOT NULL,
  fecha_emision TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (traslado_id, version),
  UNIQUE (traslado_id, etapa),
  CHECK (etapa <> 'SALIDA' OR firma_receptor_id IS NULL)
);
CREATE TRIGGER constancias_inmutables BEFORE UPDATE OR DELETE ON public.equipo_respaldo_constancias
  FOR EACH ROW EXECUTE FUNCTION public.impedir_modificacion_firma();
REVOKE ALL ON public.equipo_respaldo_constancias FROM PUBLIC;

CREATE FUNCTION public.proteger_firmas_despacho() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.fecha_salida IS NOT NULL AND
    (NEW.firma_remitente_id IS DISTINCT FROM OLD.firma_remitente_id
      OR NEW.firma_logistica_id IS DISTINCT FROM OLD.firma_logistica_id) THEN
    RAISE EXCEPTION 'Las firmas de un despacho ya realizado son inmutables';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER firmas_despacho_inmutables BEFORE UPDATE ON public.equipo_respaldo_traslados
  FOR EACH ROW EXECUTE FUNCTION public.proteger_firmas_despacho();
COMMIT;
