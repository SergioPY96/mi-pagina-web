--
-- PostgreSQL database dump
--

\restrict 8EgGrGsZnG1TXjSb1ems84A2FqFmVyCpUSefa10awQPPmb5d99zB1qzfM7tCwhZ

-- Dumped from database version 16.14 (Ubuntu 16.14-0ubuntu0.24.04.1)
-- Dumped by pg_dump version 16.14 (Ubuntu 16.14-0ubuntu0.24.04.1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: actualizar_fecha_modificacion(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.actualizar_fecha_modificacion() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: dependencias; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dependencias (
    id bigint NOT NULL,
    tipo character varying(30) NOT NULL,
    codigo character varying(30),
    nombre character varying(150) NOT NULL,
    activa boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT dependencias_tipo_check CHECK (((tipo)::text = ANY ((ARRAY['Sucursal'::character varying, 'Oficina Central'::character varying])::text[])))
);


--
-- Name: dependencias_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.dependencias ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.dependencias_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: equipo_respaldo_movimientos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.equipo_respaldo_movimientos (
    id bigint NOT NULL,
    equipo_id bigint NOT NULL,
    tipo_movimiento character varying(30) NOT NULL,
    estado_anterior character varying(30),
    estado_nuevo character varying(30),
    ubicacion_anterior character varying(200),
    ubicacion_nueva character varying(200),
    dependencia_origen_id bigint,
    dependencia_destino_id bigint,
    ticket_relacionado character varying(100),
    recibido_por character varying(150),
    motivo text,
    observacion text,
    usuario_id bigint,
    usuario_nombre_historico character varying(150),
    usuario_cedula_historica character varying(30),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT movimientos_tipo_check CHECK (((tipo_movimiento)::text = ANY ((ARRAY['Registro'::character varying, 'Envío'::character varying, 'Transferencia'::character varying, 'Devolución'::character varying, 'Cambio de estado'::character varying])::text[])))
);


--
-- Name: equipo_respaldo_movimientos_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.equipo_respaldo_movimientos ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.equipo_respaldo_movimientos_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: equipos_respaldo; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.equipos_respaldo (
    id bigint NOT NULL,
    codigo_bien_uso character varying(50) NOT NULL,
    tipo_equipo character varying(50) NOT NULL,
    marca character varying(100) NOT NULL,
    modelo character varying(100) NOT NULL,
    numero_serie character varying(100),
    estado_fisico character varying(30) NOT NULL,
    estado character varying(30) DEFAULT 'Disponible'::character varying NOT NULL,
    ubicacion_actual character varying(200) DEFAULT 'Oficina Central - Soporte IT'::character varying NOT NULL,
    dependencia_actual_id bigint,
    observacion_registro text,
    registrado_por_id bigint,
    registrado_por_nombre_historico character varying(150),
    registrado_por_cedula_historica character varying(30),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    motivo_baja character varying(50),
    diagnostico_baja text,
    autorizado_por_baja character varying(150),
    destino_final_baja character varying(80),
    documento_baja character varying(100),
    borrado_seguro_baja character varying(20),
    equipo_reemplazo_id bigint,
    fecha_baja timestamp with time zone,
    CONSTRAINT equipos_respaldo_borrado_seguro_baja_check CHECK (((borrado_seguro_baja IS NULL) OR ((borrado_seguro_baja)::text = ANY ((ARRAY['Sí'::character varying, 'No'::character varying, 'No aplica'::character varying])::text[])))),
    CONSTRAINT equipos_respaldo_estado_check CHECK (((estado)::text = ANY ((ARRAY['Disponible'::character varying, 'Enviado'::character varying, 'En reparación'::character varying, 'Baja'::character varying])::text[]))),
    CONSTRAINT equipos_respaldo_estado_fisico_check CHECK (((estado_fisico)::text = ANY ((ARRAY['Bueno'::character varying, 'Regular'::character varying, 'Requiere revisión'::character varying])::text[])))
);


--
-- Name: equipos_respaldo_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.equipos_respaldo ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.equipos_respaldo_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: sesiones; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sesiones (
    sid character varying NOT NULL,
    sess json NOT NULL,
    expire timestamp(6) without time zone NOT NULL
);


--
-- Name: ticket_comentarios; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ticket_comentarios (
    id bigint NOT NULL,
    ticket_id bigint NOT NULL,
    usuario_id bigint,
    tipo character varying(30) NOT NULL,
    comentario text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    usuario_nombre_historico character varying(150),
    usuario_cedula_historica character varying(30),
    CONSTRAINT ticket_comentarios_tipo_check CHECK (((tipo)::text = ANY ((ARRAY['USUARIO'::character varying, 'SOPORTE'::character varying, 'NO_CONFORMIDAD'::character varying, 'INTERNO'::character varying])::text[])))
);


--
-- Name: ticket_comentarios_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.ticket_comentarios ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.ticket_comentarios_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: ticket_historial; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ticket_historial (
    id bigint NOT NULL,
    ticket_id bigint NOT NULL,
    usuario_id bigint,
    accion character varying(100) NOT NULL,
    estado_anterior character varying(40),
    estado_nuevo character varying(40),
    detalle text,
    ip_address inet,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    usuario_nombre_historico character varying(150),
    usuario_cedula_historica character varying(30)
);


--
-- Name: ticket_historial_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.ticket_historial ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.ticket_historial_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: tickets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tickets (
    id bigint NOT NULL,
    numero_ticket character varying(40),
    usuario_creador_id bigint,
    dependencia_id bigint NOT NULL,
    asistencia_en character varying(150) NOT NULL,
    tipo_asistencia character varying(180) NOT NULL,
    tipo_codigo_referencia character varying(100),
    codigo_referencia character varying(120),
    descripcion text NOT NULL,
    estado character varying(40) DEFAULT 'Pendiente'::character varying NOT NULL,
    respuesta_soporte text,
    soporte_responsable_id bigint,
    observacion_conforme text,
    usuario_conforme_id bigint,
    datos_adicionales jsonb DEFAULT '{}'::jsonb NOT NULL,
    fecha_creacion timestamp with time zone DEFAULT now() NOT NULL,
    fecha_respuesta timestamp with time zone,
    fecha_conformidad timestamp with time zone,
    fecha_finalizacion timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    usuario_creador_nombre_historico character varying(150),
    usuario_creador_cedula_historica character varying(30),
    soporte_responsable_nombre_historico character varying(150),
    soporte_responsable_cedula_historica character varying(30),
    usuario_conforme_nombre_historico character varying(150),
    usuario_conforme_cedula_historica character varying(30),
    CONSTRAINT tickets_estado_check CHECK (((estado)::text = ANY ((ARRAY['Pendiente'::character varying, 'En proceso'::character varying, 'Pendiente de conformidad'::character varying, 'Reabierto'::character varying, 'Finalizado'::character varying])::text[])))
);


--
-- Name: tickets_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.tickets ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.tickets_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: usuario_historial_cambios; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.usuario_historial_cambios (
    id bigint NOT NULL,
    usuario_id bigint,
    usuario_cedula_historica character varying(30) NOT NULL,
    usuario_nombre_historico character varying(150) NOT NULL,
    tipo_cambio character varying(50) NOT NULL,
    campo_modificado character varying(50),
    valor_anterior text,
    valor_nuevo text,
    dependencia_anterior_id bigint,
    dependencia_nueva_id bigint,
    motivo text NOT NULL,
    realizado_por_id bigint,
    realizado_por_nombre_historico character varying(150) NOT NULL,
    realizado_por_cedula_historica character varying(30),
    detalles jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT historial_tipo_cambio_check CHECK (((tipo_cambio)::text = ANY ((ARRAY['CREACION'::character varying, 'MODIFICACION'::character varying, 'TRASLADO'::character varying, 'CAMBIO_ROL'::character varying, 'CAMBIO_ESTADO'::character varying, 'RESTABLECIMIENTO_PASSWORD'::character varying, 'ELIMINACION'::character varying])::text[])))
);


--
-- Name: usuario_historial_cambios_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.usuario_historial_cambios ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.usuario_historial_cambios_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: usuarios; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.usuarios (
    id bigint NOT NULL,
    cedula character varying(30) NOT NULL,
    nombre_completo character varying(150) NOT NULL,
    dependencia_id bigint,
    rol character varying(30) DEFAULT 'USUARIO'::character varying NOT NULL,
    estado character varying(20) DEFAULT 'ACTIVO'::character varying NOT NULL,
    password_hash text,
    external_subject character varying(255),
    debe_cambiar_password boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT usuarios_estado_check CHECK (((estado)::text = ANY ((ARRAY['ACTIVO'::character varying, 'INACTIVO'::character varying])::text[]))),
    CONSTRAINT usuarios_rol_check CHECK (((rol)::text = ANY ((ARRAY['USUARIO'::character varying, 'SOPORTE_IT'::character varying, 'ADMINISTRADOR'::character varying])::text[])))
);


--
-- Name: usuarios_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.usuarios ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.usuarios_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: dependencias dependencias_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dependencias
    ADD CONSTRAINT dependencias_pkey PRIMARY KEY (id);


--
-- Name: equipo_respaldo_movimientos equipo_respaldo_movimientos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipo_respaldo_movimientos
    ADD CONSTRAINT equipo_respaldo_movimientos_pkey PRIMARY KEY (id);


--
-- Name: equipos_respaldo equipos_respaldo_codigo_bien_uso_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipos_respaldo
    ADD CONSTRAINT equipos_respaldo_codigo_bien_uso_key UNIQUE (codigo_bien_uso);


--
-- Name: equipos_respaldo equipos_respaldo_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipos_respaldo
    ADD CONSTRAINT equipos_respaldo_pkey PRIMARY KEY (id);


--
-- Name: sesiones session_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sesiones
    ADD CONSTRAINT session_pkey PRIMARY KEY (sid);


--
-- Name: ticket_comentarios ticket_comentarios_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_comentarios
    ADD CONSTRAINT ticket_comentarios_pkey PRIMARY KEY (id);


--
-- Name: ticket_historial ticket_historial_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_historial
    ADD CONSTRAINT ticket_historial_pkey PRIMARY KEY (id);


--
-- Name: tickets tickets_numero_ticket_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_numero_ticket_key UNIQUE (numero_ticket);


--
-- Name: tickets tickets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_pkey PRIMARY KEY (id);


--
-- Name: dependencias uq_dependencia_tipo_nombre; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dependencias
    ADD CONSTRAINT uq_dependencia_tipo_nombre UNIQUE (tipo, nombre);


--
-- Name: usuario_historial_cambios usuario_historial_cambios_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuario_historial_cambios
    ADD CONSTRAINT usuario_historial_cambios_pkey PRIMARY KEY (id);


--
-- Name: usuarios usuarios_cedula_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuarios
    ADD CONSTRAINT usuarios_cedula_key UNIQUE (cedula);


--
-- Name: usuarios usuarios_external_subject_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuarios
    ADD CONSTRAINT usuarios_external_subject_key UNIQUE (external_subject);


--
-- Name: usuarios usuarios_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuarios
    ADD CONSTRAINT usuarios_pkey PRIMARY KEY (id);


--
-- Name: IDX_session_expire; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_session_expire" ON public.sesiones USING btree (expire);


--
-- Name: idx_equipos_respaldo_dependencia; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_equipos_respaldo_dependencia ON public.equipos_respaldo USING btree (dependencia_actual_id);


--
-- Name: idx_equipos_respaldo_estado; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_equipos_respaldo_estado ON public.equipos_respaldo USING btree (estado);


--
-- Name: idx_equipos_respaldo_tipo; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_equipos_respaldo_tipo ON public.equipos_respaldo USING btree (tipo_equipo);


--
-- Name: idx_movimientos_equipo_fecha; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_movimientos_equipo_fecha ON public.equipo_respaldo_movimientos USING btree (equipo_id, created_at DESC);


--
-- Name: idx_movimientos_tipo; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_movimientos_tipo ON public.equipo_respaldo_movimientos USING btree (tipo_movimiento);


--
-- Name: idx_ticket_comentarios_ticket; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ticket_comentarios_ticket ON public.ticket_comentarios USING btree (ticket_id);


--
-- Name: idx_ticket_historial_ticket; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ticket_historial_ticket ON public.ticket_historial USING btree (ticket_id);


--
-- Name: idx_tickets_dependencia; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tickets_dependencia ON public.tickets USING btree (dependencia_id);


--
-- Name: idx_tickets_estado; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tickets_estado ON public.tickets USING btree (estado);


--
-- Name: idx_tickets_fecha_creacion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tickets_fecha_creacion ON public.tickets USING btree (fecha_creacion DESC);


--
-- Name: idx_tickets_usuario_creador; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tickets_usuario_creador ON public.tickets USING btree (usuario_creador_id);


--
-- Name: idx_usuario_historial_cedula_fecha; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_usuario_historial_cedula_fecha ON public.usuario_historial_cambios USING btree (usuario_cedula_historica, created_at DESC);


--
-- Name: idx_usuario_historial_tipo; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_usuario_historial_tipo ON public.usuario_historial_cambios USING btree (tipo_cambio);


--
-- Name: idx_usuario_historial_usuario_fecha; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_usuario_historial_usuario_fecha ON public.usuario_historial_cambios USING btree (usuario_id, created_at DESC);


--
-- Name: idx_usuarios_dependencia; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_usuarios_dependencia ON public.usuarios USING btree (dependencia_id);


--
-- Name: idx_usuarios_estado; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_usuarios_estado ON public.usuarios USING btree (estado);


--
-- Name: dependencias trg_dependencias_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_dependencias_updated_at BEFORE UPDATE ON public.dependencias FOR EACH ROW EXECUTE FUNCTION public.actualizar_fecha_modificacion();


--
-- Name: equipos_respaldo trg_equipos_respaldo_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_equipos_respaldo_updated_at BEFORE UPDATE ON public.equipos_respaldo FOR EACH ROW EXECUTE FUNCTION public.actualizar_fecha_modificacion();


--
-- Name: tickets trg_tickets_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_tickets_updated_at BEFORE UPDATE ON public.tickets FOR EACH ROW EXECUTE FUNCTION public.actualizar_fecha_modificacion();


--
-- Name: usuarios trg_usuarios_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_usuarios_updated_at BEFORE UPDATE ON public.usuarios FOR EACH ROW EXECUTE FUNCTION public.actualizar_fecha_modificacion();


--
-- Name: equipos_respaldo equipos_respaldo_dependencia_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipos_respaldo
    ADD CONSTRAINT equipos_respaldo_dependencia_fkey FOREIGN KEY (dependencia_actual_id) REFERENCES public.dependencias(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: equipos_respaldo equipos_respaldo_equipo_reemplazo_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipos_respaldo
    ADD CONSTRAINT equipos_respaldo_equipo_reemplazo_fk FOREIGN KEY (equipo_reemplazo_id) REFERENCES public.equipos_respaldo(id) ON DELETE SET NULL;


--
-- Name: equipos_respaldo equipos_respaldo_usuario_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipos_respaldo
    ADD CONSTRAINT equipos_respaldo_usuario_fkey FOREIGN KEY (registrado_por_id) REFERENCES public.usuarios(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: usuario_historial_cambios historial_dependencia_anterior_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuario_historial_cambios
    ADD CONSTRAINT historial_dependencia_anterior_fk FOREIGN KEY (dependencia_anterior_id) REFERENCES public.dependencias(id) ON DELETE SET NULL;


--
-- Name: usuario_historial_cambios historial_dependencia_nueva_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuario_historial_cambios
    ADD CONSTRAINT historial_dependencia_nueva_fk FOREIGN KEY (dependencia_nueva_id) REFERENCES public.dependencias(id) ON DELETE SET NULL;


--
-- Name: usuario_historial_cambios historial_realizado_por_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuario_historial_cambios
    ADD CONSTRAINT historial_realizado_por_fk FOREIGN KEY (realizado_por_id) REFERENCES public.usuarios(id) ON DELETE SET NULL;


--
-- Name: usuario_historial_cambios historial_usuario_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuario_historial_cambios
    ADD CONSTRAINT historial_usuario_fk FOREIGN KEY (usuario_id) REFERENCES public.usuarios(id) ON DELETE SET NULL;


--
-- Name: equipo_respaldo_movimientos movimientos_dependencia_destino_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipo_respaldo_movimientos
    ADD CONSTRAINT movimientos_dependencia_destino_fkey FOREIGN KEY (dependencia_destino_id) REFERENCES public.dependencias(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: equipo_respaldo_movimientos movimientos_dependencia_origen_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipo_respaldo_movimientos
    ADD CONSTRAINT movimientos_dependencia_origen_fkey FOREIGN KEY (dependencia_origen_id) REFERENCES public.dependencias(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: equipo_respaldo_movimientos movimientos_equipo_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipo_respaldo_movimientos
    ADD CONSTRAINT movimientos_equipo_fkey FOREIGN KEY (equipo_id) REFERENCES public.equipos_respaldo(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: equipo_respaldo_movimientos movimientos_usuario_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipo_respaldo_movimientos
    ADD CONSTRAINT movimientos_usuario_fkey FOREIGN KEY (usuario_id) REFERENCES public.usuarios(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: ticket_comentarios ticket_comentarios_ticket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_comentarios
    ADD CONSTRAINT ticket_comentarios_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.tickets(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: ticket_comentarios ticket_comentarios_usuario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_comentarios
    ADD CONSTRAINT ticket_comentarios_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES public.usuarios(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: ticket_historial ticket_historial_ticket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_historial
    ADD CONSTRAINT ticket_historial_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.tickets(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: ticket_historial ticket_historial_usuario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_historial
    ADD CONSTRAINT ticket_historial_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES public.usuarios(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: tickets tickets_dependencia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_dependencia_id_fkey FOREIGN KEY (dependencia_id) REFERENCES public.dependencias(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: tickets tickets_soporte_responsable_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_soporte_responsable_id_fkey FOREIGN KEY (soporte_responsable_id) REFERENCES public.usuarios(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: tickets tickets_usuario_conforme_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_usuario_conforme_id_fkey FOREIGN KEY (usuario_conforme_id) REFERENCES public.usuarios(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: tickets tickets_usuario_creador_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_usuario_creador_id_fkey FOREIGN KEY (usuario_creador_id) REFERENCES public.usuarios(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: usuarios usuarios_dependencia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuarios
    ADD CONSTRAINT usuarios_dependencia_id_fkey FOREIGN KEY (dependencia_id) REFERENCES public.dependencias(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- PostgreSQL database dump complete
--

\unrestrict 8EgGrGsZnG1TXjSb1ems84A2FqFmVyCpUSefa10awQPPmb5d99zB1qzfM7tCwhZ
