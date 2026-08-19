BEGIN;

INSERT INTO public.dependencias (
    tipo,
    codigo,
    nombre,
    activa
)
VALUES
    ('Oficina Central', 'OF-GER', 'Gerencia', true),
    ('Oficina Central', 'OF-SAC', 'SAC', true),
    ('Oficina Central', 'OF-SUP', 'Supervisores', true)
ON CONFLICT (tipo, nombre)
DO UPDATE SET
    codigo = EXCLUDED.codigo,
    activa = true;

COMMIT;
