BEGIN;
ALTER TABLE public.equipo_respaldo_traslados
  DROP CONSTRAINT equipo_respaldo_traslados_tipo_check,
  DROP CONSTRAINT equipo_respaldo_traslados_estado_check,
  ALTER COLUMN fecha_salida DROP NOT NULL,
  ALTER COLUMN despachado_por_nombre_historico DROP NOT NULL,
  ADD COLUMN aprobado_por_id BIGINT REFERENCES public.usuarios(id) ON DELETE SET NULL,
  ADD COLUMN aprobado_por_nombre_historico VARCHAR(150),
  ADD COLUMN fecha_aprobacion TIMESTAMPTZ,
  ADD COLUMN rechazado_por_id BIGINT REFERENCES public.usuarios(id) ON DELETE SET NULL,
  ADD COLUMN rechazado_por_nombre_historico VARCHAR(150),
  ADD COLUMN fecha_rechazo TIMESTAMPTZ,
  ADD COLUMN motivo_rechazo TEXT,
  ADD CONSTRAINT equipo_respaldo_traslados_tipo_check CHECK (tipo IN ('Envío','Devolución','Transferencia')),
  ADD CONSTRAINT equipo_respaldo_traslados_estado_check CHECK (estado IN ('Pendiente de aprobación','Rechazado','En traslado','Recibido','Cancelado')),
  ADD CONSTRAINT traslado_etapa_salida_check CHECK (
    (estado IN ('Pendiente de aprobación','Rechazado') AND tipo = 'Transferencia'
      AND fecha_salida IS NULL AND despachado_por_id IS NULL AND despachado_por_nombre_historico IS NULL)
    OR (estado IN ('En traslado','Recibido','Cancelado') AND fecha_salida IS NOT NULL AND despachado_por_nombre_historico IS NOT NULL)),
  ADD CONSTRAINT transferencia_decision_check CHECK (tipo <> 'Transferencia' OR (
    dependencia_origen_id IS NOT NULL AND ticket_id IS NULL AND (
      (estado = 'Pendiente de aprobación' AND fecha_aprobacion IS NULL AND fecha_rechazo IS NULL
        AND aprobado_por_id IS NULL AND aprobado_por_nombre_historico IS NULL
        AND rechazado_por_id IS NULL AND rechazado_por_nombre_historico IS NULL AND motivo_rechazo IS NULL)
      OR (estado = 'Rechazado' AND fecha_aprobacion IS NULL AND aprobado_por_id IS NULL
        AND aprobado_por_nombre_historico IS NULL AND fecha_rechazo IS NOT NULL
        AND rechazado_por_nombre_historico IS NOT NULL AND motivo_rechazo IS NOT NULL AND LENGTH(TRIM(motivo_rechazo)) > 0)
      OR (estado IN ('En traslado','Recibido','Cancelado') AND fecha_aprobacion IS NOT NULL
        AND aprobado_por_nombre_historico IS NOT NULL AND fecha_rechazo IS NULL
        AND rechazado_por_id IS NULL AND rechazado_por_nombre_historico IS NULL AND motivo_rechazo IS NULL)
    )));

-- Una solicitud pendiente reserva el equipo frente a cualquier salida incompatible.
DROP INDEX public.uq_respaldo_traslado_activo;
CREATE UNIQUE INDEX uq_respaldo_traslado_activo ON public.equipo_respaldo_traslados(equipo_id)
  WHERE estado IN ('Pendiente de aprobación','En traslado');
CREATE INDEX idx_respaldo_traslado_origen_estado ON public.equipo_respaldo_traslados(dependencia_origen_id, estado);
ALTER TABLE public.equipo_respaldo_movimientos DROP CONSTRAINT movimientos_tipo_check;
ALTER TABLE public.equipo_respaldo_movimientos ADD CONSTRAINT movimientos_tipo_check
  CHECK (tipo_movimiento IN ('Registro','Envío','Transferencia','Devolución','Cambio de estado',
    'Recepción','Devolución iniciada','Transferencia solicitada','Transferencia aprobada','Transferencia rechazada'));
COMMIT;
