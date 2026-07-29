INSERT INTO public.dependencias (
    tipo,
    codigo,
    nombre,
    activa
)
SELECT
    'Sucursal',
    CASE
        WHEN numero < 100
            THEN LPAD(numero::text, 2, '0')
        ELSE numero::text
    END,
    'Sucursal ' ||
    CASE
        WHEN numero < 100
            THEN LPAD(numero::text, 2, '0')
        ELSE numero::text
    END,
    true
FROM generate_series(1, 100) AS numero
ON CONFLICT (tipo, nombre)
DO UPDATE SET
    codigo = EXCLUDED.codigo,
    activa = true;
