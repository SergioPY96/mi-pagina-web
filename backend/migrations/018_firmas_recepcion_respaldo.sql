BEGIN;

CREATE TABLE public.firmas (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  contenido BYTEA NOT NULL,
  tipo_mime VARCHAR(40) NOT NULL CHECK (tipo_mime = 'image/png'),
  tamano_bytes INTEGER NOT NULL CHECK (tamano_bytes BETWEEN 1 AND 262144 AND tamano_bytes = octet_length(contenido)),
  ancho INTEGER NOT NULL CHECK (ancho BETWEEN 100 AND 1200),
  alto INTEGER NOT NULL CHECK (alto BETWEEN 50 AND 600),
  hash_sha256 CHAR(64) NOT NULL CHECK (hash_sha256 ~ '^[0-9a-f]{64}$'),
  fecha_registro TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  registrado_por_id BIGINT NOT NULL REFERENCES public.usuarios(id) ON DELETE RESTRICT,
  clase VARCHAR(40) NOT NULL CHECK (clase = 'FIRMA_REGISTRADA'),
  titular_tipo VARCHAR(30) NOT NULL,
  titular_usuario_id BIGINT REFERENCES public.usuarios(id) ON DELETE RESTRICT,
  titular_personal_logistica_id BIGINT REFERENCES public.personal_logistica(id) ON DELETE RESTRICT,
  CHECK ((titular_tipo = 'USUARIO' AND titular_usuario_id IS NOT NULL AND titular_personal_logistica_id IS NULL)
    OR (titular_tipo = 'PERSONAL_LOGISTICA' AND titular_personal_logistica_id IS NOT NULL AND titular_usuario_id IS NULL))
);
ALTER TABLE public.usuarios ADD COLUMN firma_actual_id BIGINT NULL REFERENCES public.firmas(id) ON DELETE RESTRICT;

CREATE TABLE public.equipo_respaldo_recepciones (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  traslado_id BIGINT NOT NULL UNIQUE REFERENCES public.equipo_respaldo_traslados(id) ON DELETE RESTRICT,
  firma_id BIGINT NOT NULL REFERENCES public.firmas(id) ON DELETE RESTRICT,
  recibido_por_id BIGINT NOT NULL REFERENCES public.usuarios(id) ON DELETE RESTRICT,
  recibido_por_nombre_historico VARCHAR(200) NOT NULL,
  dependencia_id BIGINT NOT NULL REFERENCES public.dependencias(id) ON DELETE RESTRICT,
  dependencia_nombre_historico VARCHAR(250) NOT NULL,
  fecha_recepcion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  metodo VARCHAR(40) NOT NULL CHECK (metodo = 'FIRMA_REGISTRADA'),
  firma_autorizada_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  firma_autorizada_por_id BIGINT NOT NULL REFERENCES public.usuarios(id) ON DELETE RESTRICT,
  CHECK (firma_autorizada_por_id = recibido_por_id)
);

-- Las versiones y evidencias históricas nunca se sobrescriben ni se eliminan.
CREATE FUNCTION public.impedir_modificacion_firma() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Las firmas y evidencias de recepción son inmutables';
END;
$$;
CREATE TRIGGER firmas_inmutables BEFORE UPDATE OR DELETE ON public.firmas
  FOR EACH ROW EXECUTE FUNCTION public.impedir_modificacion_firma();
CREATE TRIGGER recepciones_inmutables BEFORE UPDATE OR DELETE ON public.equipo_respaldo_recepciones
  FOR EACH ROW EXECUTE FUNCTION public.impedir_modificacion_firma();
REVOKE ALL ON public.firmas, public.equipo_respaldo_recepciones FROM PUBLIC;

COMMIT;
