BEGIN;

INSERT INTO public.dependencias (
    tipo,
    codigo,
    nombre,
    activa
)
VALUES
    ('Oficina Central', 'OF-TH', 'Talento Humano', true),
    ('Oficina Central', 'OF-ADM', 'Administración', true),
    ('Oficina Central', 'OF-AUD', 'Auditoría', true)
ON CONFLICT (tipo, nombre) DO NOTHING;

COMMIT;
