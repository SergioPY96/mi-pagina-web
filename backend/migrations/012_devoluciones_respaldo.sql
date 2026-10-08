BEGIN;
ALTER TABLE public.equipo_respaldo_traslados
    DROP CONSTRAINT equipo_respaldo_traslados_tipo_check;
ALTER TABLE public.equipo_respaldo_traslados
    ADD CONSTRAINT equipo_respaldo_traslados_tipo_check CHECK (tipo IN ('Envío', 'Devolución'));
ALTER TABLE public.equipo_respaldo_movimientos DROP CONSTRAINT movimientos_tipo_check;
ALTER TABLE public.equipo_respaldo_movimientos ADD CONSTRAINT movimientos_tipo_check
    CHECK (tipo_movimiento IN ('Registro', 'Envío', 'Transferencia', 'Devolución',
        'Cambio de estado', 'Recepción', 'Devolución iniciada'));
COMMIT;
