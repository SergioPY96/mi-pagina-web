BEGIN;

CREATE TABLE public.firma_registro_tokens (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  token_hash CHAR(64) NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  sesion_hash CHAR(64) NOT NULL CHECK (sesion_hash ~ '^[0-9a-f]{64}$'),
  usuario_id BIGINT NOT NULL REFERENCES public.usuarios(id) ON DELETE RESTRICT,
  traslado_id BIGINT NOT NULL REFERENCES public.equipo_respaldo_traslados(id) ON DELETE RESTRICT,
  proposito VARCHAR(40) NOT NULL CHECK (proposito = 'REGISTRO_FIRMA_RECEPCION'),
  estado VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE'
    CHECK (estado IN ('PENDIENTE','FIRMA_RECIBIDA','CONSUMIDO','REVOCADO')),
  fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  fecha_expiracion TIMESTAMPTZ NOT NULL CHECK (fecha_expiracion > fecha_creacion),
  fecha_firma_recibida TIMESTAMPTZ,
  fecha_consumo TIMESTAMPTZ,
  fecha_revocacion TIMESTAMPTZ,
  firma_temporal BYTEA,
  tipo_mime VARCHAR(40),
  tamano_bytes INTEGER,
  ancho INTEGER,
  alto INTEGER,
  hash_sha256 CHAR(64),
  creado_por_id BIGINT NOT NULL REFERENCES public.usuarios(id) ON DELETE RESTRICT,
  CHECK (creado_por_id = usuario_id),
  CHECK ((estado = 'FIRMA_RECIBIDA' AND firma_temporal IS NOT NULL
    AND tipo_mime IS NOT NULL AND tipo_mime = 'image/png'
    AND tamano_bytes IS NOT NULL AND tamano_bytes BETWEEN 1 AND 262144
    AND tamano_bytes = octet_length(firma_temporal)
    AND ancho IS NOT NULL AND ancho BETWEEN 100 AND 1200
    AND alto IS NOT NULL AND alto BETWEEN 50 AND 600
    AND hash_sha256 IS NOT NULL AND hash_sha256 ~ '^[0-9a-f]{64}$'
    AND fecha_firma_recibida IS NOT NULL)
    OR (estado <> 'FIRMA_RECIBIDA' AND firma_temporal IS NULL
      AND tipo_mime IS NULL AND tamano_bytes IS NULL AND ancho IS NULL AND alto IS NULL AND hash_sha256 IS NULL)),
  CHECK ((estado = 'CONSUMIDO') = (fecha_consumo IS NOT NULL)),
  CHECK ((estado = 'REVOCADO') = (fecha_revocacion IS NOT NULL))
);
CREATE UNIQUE INDEX firma_registro_un_token_activo
  ON public.firma_registro_tokens (usuario_id, proposito, traslado_id)
  WHERE estado IN ('PENDIENTE','FIRMA_RECIBIDA');
CREATE INDEX firma_registro_expiracion ON public.firma_registro_tokens (fecha_expiracion)
  WHERE estado IN ('PENDIENTE','FIRMA_RECIBIDA');
REVOKE ALL ON public.firma_registro_tokens FROM PUBLIC;

COMMIT;
