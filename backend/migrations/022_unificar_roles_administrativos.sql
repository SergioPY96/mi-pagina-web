BEGIN;

INSERT INTO public.usuario_historial_cambios
 (usuario_id,usuario_cedula_historica,usuario_nombre_historico,tipo_cambio,campo_modificado,
 valor_anterior,valor_nuevo,motivo,realizado_por_nombre_historico)
SELECT id,cedula,nombre_completo,'CAMBIO_ROL','rol','SOPORTE_IT','ADMINISTRADOR',
 'Unificación de rol SOPORTE_IT a ADMINISTRADOR','Migración 022'
FROM public.usuarios WHERE rol='SOPORTE_IT';

DELETE FROM public.sesiones WHERE sess->'usuario'->>'rol'='SOPORTE_IT'
 OR sess->'usuario'->>'id' IN (SELECT id::text FROM public.usuarios WHERE rol='SOPORTE_IT');
UPDATE public.usuarios SET rol='ADMINISTRADOR' WHERE rol='SOPORTE_IT';
ALTER TABLE public.usuarios DROP CONSTRAINT usuarios_rol_check;
ALTER TABLE public.usuarios ADD CONSTRAINT usuarios_rol_check CHECK (rol IN ('USUARIO','ADMINISTRADOR'));
ALTER TABLE public.usuarios ADD COLUMN email varchar(254) NULL;
ALTER TABLE public.usuarios ADD CONSTRAINT usuarios_email_normalizado CHECK
 (email IS NULL OR (email=lower(btrim(email)) AND email<>'' AND email !~ E'[\\r\\n]'));

CREATE TABLE public.recuperacion_password_tokens (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 usuario_id bigint NOT NULL REFERENCES public.usuarios(id) ON UPDATE CASCADE ON DELETE CASCADE,
 token_hash char(64) NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
 email_destino varchar(254) NOT NULL,
 expires_at timestamptz NOT NULL,
 used_at timestamptz,
 revoked_at timestamptz,
 sent_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (expires_at>created_at)
);
CREATE INDEX recuperacion_password_usuario ON public.recuperacion_password_tokens(usuario_id);
COMMIT;
