BEGIN;

ALTER TABLE public.equipos_respaldo DROP CONSTRAINT equipos_respaldo_estado_check;
ALTER TABLE public.equipos_respaldo ADD CONSTRAINT equipos_respaldo_estado_check
    CHECK (estado IN ('Disponible', 'Enviado', 'En traslado', 'En uso', 'En reparación', 'Baja'));

CREATE TABLE public.equipo_respaldo_traslados (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    equipo_id bigint NOT NULL REFERENCES public.equipos_respaldo(id) ON DELETE RESTRICT,
    tipo varchar(20) NOT NULL DEFAULT 'Envío' CHECK (tipo = 'Envío'),
    estado varchar(30) NOT NULL DEFAULT 'En traslado' CHECK (estado IN ('En traslado', 'Recibido', 'Cancelado')),
    dependencia_origen_id bigint REFERENCES public.dependencias(id) ON DELETE RESTRICT,
    origen_nombre_historico varchar(200) NOT NULL,
    dependencia_destino_id bigint NOT NULL REFERENCES public.dependencias(id) ON DELETE RESTRICT,
    destino_nombre_historico varchar(200) NOT NULL,
    ticket_id bigint REFERENCES public.tickets(id) ON DELETE RESTRICT,
    motivo text NOT NULL CHECK (length(btrim(motivo)) > 0),
    observacion text,
    solicitado_por_id bigint REFERENCES public.usuarios(id) ON DELETE SET NULL,
    despachado_por_id bigint REFERENCES public.usuarios(id) ON DELETE SET NULL,
    recibido_por_id bigint REFERENCES public.usuarios(id) ON DELETE SET NULL,
    solicitado_por_nombre_historico varchar(150) NOT NULL,
    despachado_por_nombre_historico varchar(150) NOT NULL,
    recibido_por_nombre_historico varchar(150),
    fecha_solicitud timestamptz NOT NULL DEFAULT now(),
    fecha_salida timestamptz NOT NULL DEFAULT now(),
    fecha_recepcion timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (dependencia_origen_id IS NULL OR dependencia_origen_id <> dependencia_destino_id),
    CHECK ((estado = 'Recibido' AND fecha_recepcion IS NOT NULL AND recibido_por_nombre_historico IS NOT NULL)
        OR (estado <> 'Recibido' AND fecha_recepcion IS NULL AND recibido_por_id IS NULL AND recibido_por_nombre_historico IS NULL))
);

-- Los equipos históricos en Soporte pueden no tener dependencia_id.
-- Se conserva su origen textual sin alterar registros anteriores.
CREATE UNIQUE INDEX uq_respaldo_traslado_activo
    ON public.equipo_respaldo_traslados(equipo_id) WHERE estado = 'En traslado';
CREATE INDEX idx_traslados_destino_estado ON public.equipo_respaldo_traslados(dependencia_destino_id, estado);
CREATE INDEX idx_traslados_ticket ON public.equipo_respaldo_traslados(ticket_id);
CREATE TRIGGER trg_traslados_updated_at BEFORE UPDATE ON public.equipo_respaldo_traslados
    FOR EACH ROW EXECUTE FUNCTION public.actualizar_fecha_modificacion();

ALTER TABLE public.equipo_respaldo_movimientos ADD COLUMN traslado_id bigint
    REFERENCES public.equipo_respaldo_traslados(id) ON DELETE RESTRICT;
CREATE INDEX idx_movimientos_traslado ON public.equipo_respaldo_movimientos(traslado_id);
ALTER TABLE public.equipo_respaldo_movimientos DROP CONSTRAINT movimientos_tipo_check;
ALTER TABLE public.equipo_respaldo_movimientos ADD CONSTRAINT movimientos_tipo_check
    CHECK (tipo_movimiento IN ('Registro', 'Envío', 'Transferencia', 'Devolución', 'Cambio de estado', 'Recepción'));

COMMIT;
