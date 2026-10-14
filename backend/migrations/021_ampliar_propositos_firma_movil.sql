BEGIN;

ALTER TABLE public.firma_registro_tokens
  ALTER COLUMN traslado_id DROP NOT NULL,
  ADD COLUMN personal_logistica_id BIGINT NULL REFERENCES public.personal_logistica(id) ON DELETE RESTRICT,
  DROP CONSTRAINT firma_registro_tokens_proposito_check,
  ADD CONSTRAINT firma_registro_tokens_proposito_check CHECK (proposito IN
    ('REGISTRO_FIRMA_RECEPCION','REGISTRO_FIRMA_USUARIO','REGISTRO_FIRMA_LOGISTICA')),
  ADD CONSTRAINT firma_registro_tokens_titular_check CHECK (
    (proposito = 'REGISTRO_FIRMA_RECEPCION' AND traslado_id IS NOT NULL AND personal_logistica_id IS NULL)
    OR (proposito = 'REGISTRO_FIRMA_USUARIO' AND traslado_id IS NULL AND personal_logistica_id IS NULL)
    OR (proposito = 'REGISTRO_FIRMA_LOGISTICA' AND traslado_id IS NULL AND personal_logistica_id IS NOT NULL));

-- El índice de 020 continúa protegiendo recepciones. Estos índices cubren los
-- propósitos sin traslado y serializan Logística incluso entre dos autorizantes.
CREATE UNIQUE INDEX firma_registro_usuario_activo ON public.firma_registro_tokens (usuario_id)
  WHERE proposito = 'REGISTRO_FIRMA_USUARIO' AND estado IN ('PENDIENTE','FIRMA_RECIBIDA');
CREATE UNIQUE INDEX firma_registro_logistica_activo ON public.firma_registro_tokens (personal_logistica_id)
  WHERE proposito = 'REGISTRO_FIRMA_LOGISTICA' AND estado IN ('PENDIENTE','FIRMA_RECIBIDA');

COMMIT;
