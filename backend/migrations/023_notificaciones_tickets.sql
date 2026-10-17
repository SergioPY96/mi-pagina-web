BEGIN;
CREATE TABLE ticket_notificacion_eventos (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 clave_evento varchar(150) NOT NULL UNIQUE,
 ticket_id bigint REFERENCES tickets(id) ON DELETE SET NULL,
 numero_ticket_historico varchar(100) NOT NULL,
 dependencia_id bigint REFERENCES dependencias(id) ON DELETE SET NULL,
 dependencia_nombre_historico varchar(200) NOT NULL,
 tipo varchar(50) NOT NULL CHECK (tipo IN ('TICKET_CREADO','COMENTARIO_USUARIO','NO_CONFORMIDAD','ASIGNACION_RESPONSABLE','CONFORMIDAD_USUARIO','COMENTARIO_SOPORTE','RESPUESTA_SOPORTE','PENDIENTE_CONFORMIDAD','FINALIZACION_SOPORTE')),
 estado_ticket_historico varchar(40) NOT NULL,
 actor_usuario_id bigint REFERENCES usuarios(id) ON DELETE SET NULL,
 actor_nombre_historico varchar(150) NOT NULL,
 titulo varchar(200) NOT NULL,
 mensaje text NOT NULL,
 motivo_sin_destinatario varchar(80),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ticket_eventos_ticket ON ticket_notificacion_eventos(ticket_id);
CREATE TABLE ticket_notificaciones (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 evento_id bigint NOT NULL REFERENCES ticket_notificacion_eventos(id) ON DELETE RESTRICT,
 destinatario_usuario_id bigint NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
 fecha_lectura timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(evento_id,destinatario_usuario_id)
);
CREATE INDEX ticket_notificaciones_destinatario ON ticket_notificaciones(destinatario_usuario_id,created_at DESC,id DESC);
CREATE INDEX ticket_notificaciones_no_leidas ON ticket_notificaciones(destinatario_usuario_id) WHERE fecha_lectura IS NULL;
CREATE TABLE ticket_notificacion_correos (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 evento_id bigint NOT NULL REFERENCES ticket_notificacion_eventos(id) ON DELETE RESTRICT,
 destinatario_clave varchar(150) NOT NULL,
 destinatario_usuario_id bigint REFERENCES usuarios(id) ON DELETE SET NULL,
 destinatario_email varchar(254),
 estado varchar(20) NOT NULL CHECK (estado IN ('PENDIENTE','ENVIANDO','ENVIADO','ERROR','OMITIDO','INCIERTO')),
 intentos integer NOT NULL DEFAULT 0 CHECK(intentos>=0),
 motivo_omision varchar(80),
 ultimo_error_codigo varchar(80),
 fecha_ultimo_intento timestamptz,
 fecha_envio timestamptz,
 message_id varchar(255) NOT NULL UNIQUE,
 bloqueado_hasta timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(evento_id,destinatario_clave),
 CHECK (estado <> 'ENVIADO' OR fecha_envio IS NOT NULL),
 CHECK (estado <> 'ENVIANDO' OR bloqueado_hasta IS NOT NULL),
 CHECK (estado <> 'OMITIDO' OR motivo_omision IS NOT NULL)
);
CREATE INDEX ticket_correos_pendientes ON ticket_notificacion_correos(estado,created_at) WHERE estado IN ('PENDIENTE','ERROR');
COMMIT;
