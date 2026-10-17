import { notificarTicket } from '../services/ticket-notificaciones.service.js';
import { programarCorreos } from '../services/ticket-notificacion-correos.service.js';
import { Router } from "express";
import pool from "../config/database.js";
import { cargarUsuarioVigente, exigirPasswordVigente } from "../middleware/usuario-sucursal.middleware.js";
import {
  requerirAutenticacion,
  requerirRol,
  requerirPasswordActualizada
} from "../middleware/auth.middleware.js";

const router = Router();
router.use(
  requerirAutenticacion,
  requerirPasswordActualizada
);


// Límite por proceso; para varias instancias se requiere almacenamiento compartido.
const comentariosLimites = new Map();
function limitarComentarios(req,res,next) {
 const ahora=Date.now();
 for(const [k,v] of comentariosLimites) if(v.fin<=ahora)comentariosLimites.delete(k);
 const clave=String(req.usuario.id), v=comentariosLimites.get(clave)||{n:0,fin:ahora+60000};
 if(comentariosLimites.size>=10000 && !comentariosLimites.has(clave))return res.status(429).json({error:'Intente nuevamente más tarde.'});
 v.n++;comentariosLimites.set(clave,v);
 if(v.n>20)return res.status(429).json({error:'Espere un minuto antes de agregar más comentarios.'});
 next();
}

const PRIORIDADES_VALIDAS = [
  "Baja",
  "Media",
  "Alta",
  "Urgente"
];

function limpiarTextoOpcional(valor) {
  const texto = String(valor ?? "").trim();

  return texto || null;
}

async function registrarHistorial(
  ejecutor,
  {
    ticketId,
    usuarioId,
    accion,
    estadoAnterior = null,
    estadoNuevo = null,
    detalle = null,
    ipAddress = null
  }
) {
  const resultadoHistorial = await ejecutor.query(
    `
      INSERT INTO ticket_historial (
        ticket_id,
        usuario_id,
        accion,
        estado_anterior,
        estado_nuevo,
        detalle,
        ip_address,
        usuario_nombre_historico,
        usuario_cedula_historica
      )
      SELECT
        $1, $2, $3, $4, $5, $6, $7,
        u.nombre_completo,
        u.cedula
      FROM (SELECT 1) AS base
      LEFT JOIN usuarios u
        ON u.id = $2
      RETURNING id
    `,
    [
      ticketId,
      usuarioId,
      accion,
      estadoAnterior,
      estadoNuevo,
      detalle,
      ipAddress
    ]
  );
  return resultadoHistorial.rows[0].id;
}

/*
 * GET /api/tickets
 * Lista los tickets visibles para el usuario autenticado.
 */
router.get(
  "/",
  requerirAutenticacion,
  async (req, res) => {
    try {
      const esSoporte = [
        "ADMINISTRADOR"
      ].includes(req.usuario.rol);

      const parametros = [];
      let filtro = "";

      if (!esSoporte) {
        parametros.push(req.usuario.dependenciaId);
        filtro = `
          WHERE t.dependencia_id = $1
        `;
      }

      const resultado = await pool.query(
        `
          SELECT
            t.id,
            t.numero_ticket,
            t.usuario_creador_id,
            COALESCE(
              uc.cedula,
              t.usuario_creador_cedula_historica
            ) AS usuario_creador_cedula,
            COALESCE(
              uc.nombre_completo,
              t.usuario_creador_nombre_historico
            ) AS usuario_creador,
            t.dependencia_id,
            d.tipo AS tipo_dependencia,
            d.codigo AS codigo_dependencia,
            d.nombre AS dependencia,
            t.asistencia_en,
            t.tipo_asistencia,
            t.bien_uso_id,
            t.tipo_codigo_referencia,
            t.codigo_referencia,
            t.descripcion,
            t.estado,
            t.prioridad,
            t.respuesta_soporte,
            t.soporte_responsable_id,
            COALESCE(
              sr.nombre_completo,
              t.soporte_responsable_nombre_historico
            ) AS soporte_responsable,
            COALESCE(
              sr.cedula,
              t.soporte_responsable_cedula_historica
            ) AS soporte_responsable_cedula,
            t.observacion_conforme,
            t.usuario_conforme_id,
            COALESCE(
              uf.cedula,
              t.usuario_conforme_cedula_historica
            ) AS usuario_conforme_cedula,
            COALESCE(
              uf.nombre_completo,
              t.usuario_conforme_nombre_historico
            ) AS usuario_conforme,
            t.datos_adicionales,
            t.fecha_creacion,
            t.fecha_asignacion,
            t.fecha_respuesta,
            t.fecha_conformidad,
            t.fecha_finalizacion,
            t.updated_at
          FROM tickets t
          LEFT JOIN usuarios uc
            ON uc.id = t.usuario_creador_id
          INNER JOIN dependencias d
            ON d.id = t.dependencia_id
          LEFT JOIN usuarios sr
            ON sr.id = t.soporte_responsable_id
          LEFT JOIN usuarios uf
            ON uf.id = t.usuario_conforme_id
          ${filtro}
          ORDER BY t.fecha_creacion DESC
        `,
        parametros
      );

      res.status(200).json({
        total: resultado.rowCount,
        tickets: resultado.rows
      });
    } catch (error) {
      console.error(
        "Error al consultar tickets:",
        error
      );

      res.status(500).json({
        error: "No fue posible consultar los tickets"
      });
    }
  }
);
/*
 * GET /api/tickets/:id
 * Consulta un ticket específico.
 */
router.get(
  "/:id",
  requerirAutenticacion,
  async (req, res) => {
    try {
      const ticketId = Number(req.params.id);

      if (!Number.isInteger(ticketId) || ticketId <= 0) {
        return res.status(400).json({
          error: "El ID del ticket no es válido"
        });
      }

      const esSoporte = [
        "ADMINISTRADOR"
      ].includes(req.usuario.rol);

      const parametros = [ticketId];
      let filtroUsuario = "";

      if (!esSoporte) {
        parametros.push(req.usuario.dependenciaId);
        filtroUsuario = `
          AND t.dependencia_id = $2
        `;
      }

      const resultado = await pool.query(
        `
          SELECT
            t.id,
            t.numero_ticket,
            t.usuario_creador_id,
            COALESCE(
              uc.cedula,
              t.usuario_creador_cedula_historica
            ) AS usuario_creador_cedula,
            COALESCE(
              uc.nombre_completo,
              t.usuario_creador_nombre_historico
            ) AS usuario_creador,
            t.dependencia_id,
            d.tipo AS tipo_dependencia,
            d.codigo AS codigo_dependencia,
            d.nombre AS dependencia,
            t.asistencia_en,
            t.tipo_asistencia,
            t.bien_uso_id,
            t.tipo_codigo_referencia,
            t.codigo_referencia,
            t.descripcion,
            t.estado,
            t.prioridad,
            t.respuesta_soporte,
            t.soporte_responsable_id,
            COALESCE(
              sr.nombre_completo,
              t.soporte_responsable_nombre_historico
            ) AS soporte_responsable,
            COALESCE(
              sr.cedula,
              t.soporte_responsable_cedula_historica
            ) AS soporte_responsable_cedula,
            t.observacion_conforme,
            t.usuario_conforme_id,
            COALESCE(
              uf.cedula,
              t.usuario_conforme_cedula_historica
            ) AS usuario_conforme_cedula,
            COALESCE(
              uf.nombre_completo,
              t.usuario_conforme_nombre_historico
            ) AS usuario_conforme,
            t.datos_adicionales,
            t.fecha_creacion,
            t.fecha_asignacion,
            t.fecha_respuesta,
            t.fecha_conformidad,
            t.fecha_finalizacion,
            t.updated_at
          FROM tickets t
          LEFT JOIN usuarios uc
            ON uc.id = t.usuario_creador_id
          INNER JOIN dependencias d
            ON d.id = t.dependencia_id
          LEFT JOIN usuarios sr
            ON sr.id = t.soporte_responsable_id
          LEFT JOIN usuarios uf
            ON uf.id = t.usuario_conforme_id
          WHERE t.id = $1
          ${filtroUsuario}
        `,
        parametros
      );

      if (resultado.rowCount === 0) {
        return res.status(404).json({
          error: "Ticket no encontrado"
        });
      }

      res.status(200).json({
        ticket: resultado.rows[0]
      });
    } catch (error) {
      console.error(
        "Error al consultar el ticket:",
        error
      );

      res.status(500).json({
        error: "No fue posible consultar el ticket"
      });
    }
  }
);
/*
 * POST /api/tickets
 * Crea un nuevo ticket para el usuario autenticado.
 */
router.post(
  "/",
  cargarUsuarioVigente,
  exigirPasswordVigente,
  requerirAutenticacion,
  requerirRol("USUARIO"),
  async (req, res) => {
    const cliente = await pool.connect();
    let confirmado = false;
    const eventos = [];
    try {
      await cliente.query("BEGIN");
      const {
        asistenciaEn,
        tipoAsistencia,
        bienUsoId,
        codigoBienUsoManual,
        tipoEquipoReportado: tipoEquipoManual,
        tipoCodigoReferencia,
        codigoReferencia,
        descripcion,
        datosAdicionales
      } = req.body;

      const asistenciaLimpia =
        String(asistenciaEn ?? "").trim();

      const tipoAsistenciaLimpio =
        String(tipoAsistencia ?? "").trim();

      const descripcionLimpia =
        String(descripcion ?? "").trim();

      if (
        !asistenciaLimpia ||
        !tipoAsistenciaLimpio ||
        !descripcionLimpia
      ) {
        return res.status(400).json({
          error:
            "Asistencia, tipo de asistencia y descripción son obligatorios"
        });
      }

      const datosNormalizadosBase =
        datosAdicionales ?? {};

      if (
        typeof datosNormalizadosBase !== "object" ||
        Array.isArray(datosNormalizadosBase)
      ) {
        return res.status(400).json({
          error:
            "Los datos adicionales deben ser un objeto"
        });
      }

      const datosNormalizados = {
        ...datosNormalizadosBase
      };

      const requiereTipoEquipo =
        asistenciaLimpia ===
          "Reparación de equipo informático" &&
        tipoAsistenciaLimpio ===
          "Equipo bien de uso";

      let bienUsoSeleccionado = null;
      let bienUsoIdNormalizado = null;
      let codigoReferenciaNormalizado =
        limpiarTextoOpcional(codigoReferencia);
      let tipoCodigoNormalizado =
        limpiarTextoOpcional(tipoCodigoReferencia);

      if (requiereTipoEquipo && (!req.usuario.dependenciaActiva ||
          !["Sucursal", "Oficina Central"].includes(req.usuario.tipoDependencia))) {
        return res.status(403).json({ error: "Debe tener una dependencia activa habilitada para esta solicitud" });
      }

      if (requiereTipoEquipo && req.usuario.tipoDependencia === "Oficina Central") {
        if (Object.prototype.hasOwnProperty.call(req.body, "bienUsoId")) {
          return res.status(400).json({ error: "Para Oficina Central debe informar el código manual, sin seleccionar un bien registrado" });
        }
        if (typeof codigoBienUsoManual !== "string" || !codigoBienUsoManual.trim()) {
          return res.status(400).json({ error: "Ingrese el código del bien de uso" });
        }
        if (codigoBienUsoManual.trim().length > 80) {
          return res.status(400).json({ error: "El código no puede superar 80 caracteres" });
        }
        codigoReferenciaNormalizado = codigoBienUsoManual.trim();
        tipoCodigoNormalizado = "Código de bien de uso";
        delete datosNormalizados.bienUso;
        datosNormalizados.tipoEquipoReportado = typeof tipoEquipoManual === "string" ? tipoEquipoManual.trim() : "";
      }

      if (requiereTipoEquipo && req.usuario.tipoDependencia === "Sucursal") {
        if (Object.prototype.hasOwnProperty.call(req.body, "codigoBienUsoManual")) {
          return res.status(400).json({ error: "Seleccione un bien de uso registrado; no se admite un código manual para Sucursal" });
        }
        bienUsoIdNormalizado = Number(bienUsoId);

        if (
          !Number.isInteger(bienUsoIdNormalizado) ||
          bienUsoIdNormalizado <= 0
        ) {
          return res.status(400).json({
            error:
              "Debe seleccionar un bien de uso registrado"
          });
        }

        const resultadoBien = await cliente.query(
          `
            SELECT
              id,
              codigo,
              tipo_equipo,
              descripcion,
              observacion
            FROM bienes_uso
            WHERE id = $1
              AND dependencia_id = $2
              AND activo = TRUE
          `,
          [
            bienUsoIdNormalizado,
            req.usuario.dependenciaId
          ]
        );

        if (resultadoBien.rowCount === 0) {
          return res.status(400).json({
            error:
              "El bien seleccionado no pertenece a su dependencia o ya no está disponible"
          });
        }

        bienUsoSeleccionado = resultadoBien.rows[0];
        codigoReferenciaNormalizado =
          bienUsoSeleccionado.codigo;
        tipoCodigoNormalizado =
          "Código de bien de uso";
        datosNormalizados.bienUso = {
          id: bienUsoSeleccionado.id,
          codigo: bienUsoSeleccionado.codigo,
          tipoEquipo:
            bienUsoSeleccionado.tipo_equipo,
          descripcion:
            bienUsoSeleccionado.descripcion,
          observacion:
            bienUsoSeleccionado.observacion || null
        };
        datosNormalizados.tipoEquipoReportado =
          bienUsoSeleccionado.tipo_equipo;
      }

      let tipoEquipoReportado = String(
        datosNormalizados.tipoEquipoReportado ??
        ""
      ).trim();

      if (
        requiereTipoEquipo &&
        req.usuario.tipoDependencia !== "Oficina Central" &&
        !tipoEquipoReportado &&
        /\bcpu\b/i.test(descripcionLimpia)
      ) {
        tipoEquipoReportado = "CPU";
        datosNormalizados.tipoEquipoReportado =
          "CPU";
      }

      const tiposEquipoPermitidos = [
        "CPU",
        "Notebook",
        "Monitor",
        "Impresora",
        "Router",
        "Teléfono IP",
        "Otro"
      ];

      if (
        requiereTipoEquipo &&
        !tiposEquipoPermitidos.includes(
          tipoEquipoReportado
        )
      ) {
        return res.status(400).json({
          error:
            "Debe indicar el equipo afectado"
        });
      }

      const resultado = await cliente.query(
        `
          INSERT INTO tickets (
            usuario_creador_id,
            usuario_creador_nombre_historico,
            usuario_creador_cedula_historica,
            dependencia_id,
            asistencia_en,
            tipo_asistencia,
            bien_uso_id,
            tipo_codigo_referencia,
            codigo_referencia,
            descripcion,
            datos_adicionales
          )
          VALUES (
              $1, $2, $3, $4, $5,
              $6, $7, $8, $9, $10,
              $11
            )
          RETURNING
            id,
            numero_ticket,
            usuario_creador_id,
            dependencia_id,
            asistencia_en,
            tipo_asistencia,
            bien_uso_id,
            tipo_codigo_referencia,
            codigo_referencia,
            descripcion,
            estado,
            prioridad,
            datos_adicionales,
            fecha_creacion,
            updated_at
        `,
        [
            req.usuario.id,
            req.usuario.nombreCompleto,
            req.usuario.cedula,
            req.usuario.dependenciaId,
            asistenciaLimpia,
            tipoAsistenciaLimpio,
            bienUsoIdNormalizado,
            tipoCodigoNormalizado,
            codigoReferenciaNormalizado,
            descripcionLimpia,
            datosNormalizados
          ]
      );

const historialId = await registrarHistorial(cliente, {
  ticketId: resultado.rows[0].id,
  usuarioId: req.usuario.id,
  accion: "CREACION_TICKET",
  estadoAnterior: null,
  estadoNuevo: resultado.rows[0].estado,
  detalle: "El usuario creó el ticket",
  ipAddress: req.ip
});

      { const evento = await notificarTicket(cliente, {ticketId:resultado.rows[0].id, historialId, tipo:'TICKET_CREADO', actorId:req.usuario.id, extracto:descripcionLimpia}); if(evento)eventos.push(evento); }
      await cliente.query('COMMIT');
      confirmado = true;
      programarCorreos(pool,eventos);

      res.status(201).json({
        mensaje: "Ticket creado correctamente",
        ticket: resultado.rows[0]
      });
    } catch (error) {
      console.error(
        "Error al crear el ticket:",
        error
      );

      res.status(500).json({
        error: "No fue posible crear el ticket"
      });
    } finally {
      try { if(!confirmado) await cliente.query('ROLLBACK'); } finally { cliente.release(); }
    }
  }
);

/*
 * PATCH /api/tickets/:id/gestion
 * Actualiza la prioridad y el técnico responsable.
 */
router.patch(
  "/:id/gestion",
  requerirRol("ADMINISTRADOR"),
  async (req, res) => {
    const cliente = await pool.connect();
    const eventos = [];

    try {
      const ticketId = Number(req.params.id);
      const prioridad = String(
        req.body.prioridad ?? ""
      ).trim();

      const responsableRecibido =
        req.body.soporteResponsableId;

      const soporteResponsableId =
        responsableRecibido === null ||
        responsableRecibido === ""
          ? null
          : Number(responsableRecibido);

      if (
        !Number.isInteger(ticketId) ||
        ticketId <= 0
      ) {
        return res.status(400).json({
          error: "El ID del ticket no es válido"
        });
      }

      if (!PRIORIDADES_VALIDAS.includes(prioridad)) {
        return res.status(400).json({
          error: "La prioridad indicada no es válida"
        });
      }

      if (
        soporteResponsableId !== null &&
        (
          !Number.isInteger(soporteResponsableId) ||
          soporteResponsableId <= 0
        )
      ) {
        return res.status(400).json({
          error: "El técnico indicado no es válido"
        });
      }

      await cliente.query("BEGIN");

      const ticketResultado = await cliente.query(
        `
          SELECT
            id,
            estado,
            prioridad,
            soporte_responsable_id
          FROM tickets
          WHERE id = $1
          FOR UPDATE
        `,
        [ticketId]
      );

      if (ticketResultado.rowCount === 0) {
        await cliente.query("ROLLBACK");

        return res.status(404).json({
          error: "Ticket no encontrado"
        });
      }

      const ticketAnterior =
        ticketResultado.rows[0];

      if (ticketAnterior.estado === "Finalizado") {
        await cliente.query("ROLLBACK");

        return res.status(409).json({
          error:
            "No se puede modificar la gestión de un ticket finalizado"
        });
      }

      let responsable = null;

      if (soporteResponsableId !== null) {
        const responsableResultado =
          await cliente.query(
            `
              SELECT
                id,
                cedula,
                nombre_completo,
                rol
              FROM usuarios
              WHERE id = $1
                AND estado = 'ACTIVO'
                AND rol IN (
                  'ADMINISTRADOR'
                )
            `,
            [soporteResponsableId]
          );

        if (responsableResultado.rowCount === 0) {
          await cliente.query("ROLLBACK");

          return res.status(400).json({
            error:
              "El técnico debe ser una cuenta activa de soporte"
          });
        }

        responsable =
          responsableResultado.rows[0];
      }

      const resultado = await cliente.query(
        `
          UPDATE tickets
          SET
            prioridad = $1,
            fecha_asignacion =
              CASE
                WHEN $2::bigint IS NULL
                  THEN NULL
                WHEN soporte_responsable_id
                  IS DISTINCT FROM $2::bigint
                  THEN NOW()
                ELSE fecha_asignacion
              END,
            soporte_responsable_id = $2,
            soporte_responsable_nombre_historico = $3,
            soporte_responsable_cedula_historica = $4
          WHERE id = $5
          RETURNING
            id,
            numero_ticket,
            estado,
            prioridad,
            soporte_responsable_id,
            fecha_asignacion,
            updated_at
        `,
        [
          prioridad,
          responsable?.id || null,
          responsable?.nombre_completo || null,
          responsable?.cedula || null,
          ticketId
        ]
      );

      if (ticketAnterior.prioridad !== prioridad) {
        await registrarHistorial(cliente, {
          ticketId,
          usuarioId: req.usuario.id,
          accion: "CAMBIO_PRIORIDAD",
          estadoAnterior: ticketAnterior.estado,
          estadoNuevo: ticketAnterior.estado,
          detalle:
            `Prioridad: ${ticketAnterior.prioridad} → ${prioridad}`,
          ipAddress: req.ip
        });
      }

      const responsableAnteriorId =
        ticketAnterior.soporte_responsable_id === null
          ? null
          : Number(
              ticketAnterior.soporte_responsable_id
            );

      if (
        responsableAnteriorId !==
        soporteResponsableId
      ) {
        const historialId = await registrarHistorial(cliente, {
          ticketId,
          usuarioId: req.usuario.id,
          accion: soporteResponsableId
            ? "ASIGNACION_TECNICO"
            : "DESASIGNACION_TECNICO",
          estadoAnterior: ticketAnterior.estado,
          estadoNuevo: ticketAnterior.estado,
          detalle: responsable
            ? `Técnico responsable: ${responsable.nombre_completo}`
            : "El ticket quedó sin técnico asignado",
          ipAddress: req.ip
        });
        if(soporteResponsableId) { const e = await notificarTicket(cliente,{ticketId,historialId,tipo:'ASIGNACION_RESPONSABLE',actorId:req.usuario.id}); if(e)eventos.push(e); }
      }

      await cliente.query("COMMIT");
      programarCorreos(pool,eventos);

      res.status(200).json({
        mensaje: "Gestión del ticket actualizada",
        ticket: resultado.rows[0],
        responsable: responsable
          ? {
              id: responsable.id,
              cedula: responsable.cedula,
              nombreCompleto:
                responsable.nombre_completo,
              rol: responsable.rol
            }
          : null
      });
    } catch (error) {
      await cliente.query("ROLLBACK");

      console.error(
        "Error al actualizar la gestión del ticket:",
        error
      );

      res.status(500).json({
        error:
          "No fue posible actualizar la gestión del ticket"
      });
    } finally {
      cliente.release();
    }
  }
);

/*
 * PATCH /api/tickets/:id/responder
 * Permite a soporte responder y actualizar el estado.
 */
router.patch(
  "/:id/responder",
  requerirRol("ADMINISTRADOR"),
  async (req, res) => {
    const cliente = await pool.connect();
    let confirmado = false;
    const eventos = [];
    try {
      await cliente.query("BEGIN");
      const ticketId = Number(req.params.id);

      const respuestaSoporte = String(
        req.body.respuestaSoporte ?? ""
      ).trim();

      const estado = String(
        req.body.estado ?? ""
      ).trim();

      const estadosPermitidos = [
        "En proceso",
        "Pendiente de conformidad",
        "Finalizado"
      ];

      if (!Number.isInteger(ticketId) || ticketId <= 0) {
        return res.status(400).json({
          error: "El ID del ticket no es válido"
        });
      }

      if (!respuestaSoporte) {
        return res.status(400).json({
          error: "La respuesta de soporte es obligatoria"
        });
      }

      if (respuestaSoporte.length < 10) {
        return res.status(400).json({
          error:
            "La solución debe tener al menos 10 caracteres"
        });
      }

      if (respuestaSoporte.length > 2000) {
        return res.status(400).json({
          error:
            "La solución no puede superar 2000 caracteres"
        });
      }

      if (!estadosPermitidos.includes(estado)) {
        return res.status(400).json({
          error: "El estado indicado no es válido"
        });
      }

const ticketAnterior = await cliente.query(
  `
    SELECT estado
    FROM tickets
    WHERE id = $1
    FOR UPDATE
  `,
  [ticketId]
);

      const resultado = await cliente.query(
        `
          UPDATE tickets
          SET
            respuesta_soporte = $1,
            fecha_asignacion =
              COALESCE(fecha_asignacion, NOW()),
            soporte_responsable_id =
              COALESCE(soporte_responsable_id, $2),
            soporte_responsable_nombre_historico =
              CASE
                WHEN soporte_responsable_id IS NULL
                  THEN $3
                ELSE soporte_responsable_nombre_historico
              END,
            soporte_responsable_cedula_historica =
              CASE
                WHEN soporte_responsable_id IS NULL
                  THEN $4
                ELSE soporte_responsable_cedula_historica
              END,
            estado = $5::character varying,
            fecha_respuesta = NOW(),
            fecha_finalizacion =
              CASE
                WHEN $5::character varying = 'Finalizado'
                  THEN NOW()
                ELSE NULL
              END
          WHERE id = $6
          RETURNING
            id,
            numero_ticket,
            estado,
            respuesta_soporte,
            soporte_responsable_id,
            fecha_respuesta,
            fecha_finalizacion,
            updated_at
        `,
        [
          respuestaSoporte,
          req.usuario.id,
          req.usuario.nombreCompleto,
          req.usuario.cedula,
          estado,
          ticketId
        ]
      );

      if (resultado.rowCount === 0) {
        return res.status(404).json({
          error: "Ticket no encontrado"
        });
      }

const historialId = await registrarHistorial(cliente, {
  ticketId,
  usuarioId: req.usuario.id,
  accion: "RESPUESTA_SOPORTE",
  estadoAnterior: ticketAnterior.rows[0].estado,
  estadoNuevo: resultado.rows[0].estado,
  detalle: respuestaSoporte,
  ipAddress: req.ip
});

      { const evento = await notificarTicket(cliente, {ticketId:ticketId, historialId, tipo:({ 'En proceso':'RESPUESTA_SOPORTE','Pendiente de conformidad':'PENDIENTE_CONFORMIDAD','Finalizado':'FINALIZACION_SOPORTE' })[estado], actorId:req.usuario.id, extracto:respuestaSoporte}); if(evento)eventos.push(evento); }
      await cliente.query('COMMIT');
      confirmado = true;
      programarCorreos(pool,eventos);

      res.status(200).json({
        mensaje: "Ticket actualizado correctamente",
        ticket: resultado.rows[0]
      });
    } catch (error) {
      console.error(
        "Error al responder el ticket:",
        error
      );

      res.status(500).json({
        error: "No fue posible actualizar el ticket"
      });
    } finally {
      try { if(!confirmado) await cliente.query('ROLLBACK'); } finally { cliente.release(); }
    }
  }
);

/*
 * PATCH /api/tickets/:id/conformidad
 * Permite al creador confirmar la solución del ticket.
 */
router.patch(
  "/:id/conformidad",
  requerirAutenticacion,
  async (req, res) => {
    const cliente = await pool.connect();
    let confirmado = false;
    const eventos = [];
    try {
      await cliente.query("BEGIN");
      const ticketId = Number(req.params.id);

      const observacionConforme =
        limpiarTextoOpcional(
          req.body.observacionConforme
        );

      if (!Number.isInteger(ticketId) || ticketId <= 0) {
        return res.status(400).json({
          error: "El ID del ticket no es válido"
        });
      }
	const ticketAnterior = await cliente.query(
  `
    SELECT estado
    FROM tickets
    WHERE id = $1
    FOR UPDATE
  `,
  [ticketId]
);

      const resultado = await cliente.query(
        `
          UPDATE tickets
          SET
            observacion_conforme = $4,
            usuario_conforme_id = $2,
            usuario_conforme_nombre_historico = $5,
            usuario_conforme_cedula_historica = $6,
            estado = 'Finalizado',
            fecha_conformidad = NOW(),
            fecha_finalizacion = NOW()
          WHERE id = $1
            AND dependencia_id = $3
            AND estado = 'Pendiente de conformidad'
          RETURNING
            id,
            numero_ticket,
            estado,
            observacion_conforme,
            usuario_conforme_id,
            fecha_conformidad,
            fecha_finalizacion,
            updated_at
        `,
        [
          ticketId,
          req.usuario.id,
          req.usuario.dependenciaId,
          observacionConforme,
          req.usuario.nombreCompleto,
          req.usuario.cedula
        ]
      );

      if (resultado.rowCount === 0) {
        const verificacion = await cliente.query(
          `
            SELECT
              dependencia_id,
              estado
            FROM tickets
            WHERE id = $1
          `,
          [ticketId]
        );

        if (verificacion.rowCount === 0) {
          return res.status(404).json({
            error: "Ticket no encontrado"
          });
        }

        const ticket = verificacion.rows[0];

        if (
          String(ticket.dependencia_id) !==
          String(req.usuario.dependenciaId)
        ) {
          return res.status(403).json({
            error:
              "No puede confirmar un ticket de otra dependencia"
          });
        }

        return res.status(409).json({
          error:
            "El ticket no está pendiente de conformidad"
        });
      }

	const historialId = await registrarHistorial(cliente, {
  ticketId,
  usuarioId: req.usuario.id,
  accion: "CONFORMIDAD_USUARIO",
  estadoAnterior: ticketAnterior.rows[0].estado,
  estadoNuevo: resultado.rows[0].estado,
  detalle:
    observacionConforme ??
    "El usuario confirmó la solución del ticket",
  ipAddress: req.ip
});

      { const evento = await notificarTicket(cliente, {ticketId:ticketId, historialId, tipo:'CONFORMIDAD_USUARIO', actorId:req.usuario.id, extracto:observacionConforme}); if(evento)eventos.push(evento); }
      await cliente.query('COMMIT');
      confirmado = true;
      programarCorreos(pool,eventos);

      res.status(200).json({
        mensaje:
          "Conformidad registrada correctamente",
        ticket: resultado.rows[0]
      });
    } catch (error) {
      console.error(
        "Error al registrar la conformidad:",
        error
      );

      res.status(500).json({
        error:
          "No fue posible registrar la conformidad"
      });
    } finally {
      try { if(!confirmado) await cliente.query('ROLLBACK'); } finally { cliente.release(); }
    }
  }
);

/*
 * GET /api/tickets/:id/historial
 * Consulta el historial de movimientos de un ticket.
 */
router.get(
  "/:id/historial",
  requerirAutenticacion,
  async (req, res) => {
    try {
      const ticketId = Number(req.params.id);

      if (!Number.isInteger(ticketId) || ticketId <= 0) {
        return res.status(400).json({
          error: "El ID del ticket no es válido"
        });
      }

      const esSoporte = [
        "ADMINISTRADOR"
      ].includes(req.usuario.rol);

      const parametros = [ticketId];
      let filtroUsuario = "";

      if (!esSoporte) {
        parametros.push(req.usuario.dependenciaId);

        filtroUsuario = `
          AND t.dependencia_id = $2
        `;
      }

      const ticketResultado = await pool.query(
        `
          SELECT
            t.id,
            t.numero_ticket,
            t.usuario_creador_id,
            t.estado
          FROM tickets t
          WHERE t.id = $1
          ${filtroUsuario}
        `,
        parametros
      );

      if (ticketResultado.rowCount === 0) {
        return res.status(404).json({
          error:
            "Ticket no encontrado o sin permiso de acceso"
        });
      }

const filtroInterno = esSoporte
  ? ""
  : "AND h.accion <> 'COMENTARIO_INTERNO'";

      const historialResultado = await pool.query(
        `
          SELECT
            h.id,
            h.ticket_id,
            h.usuario_id,
            COALESCE(
              u.nombre_completo,
              h.usuario_nombre_historico
            ) AS usuario,
            COALESCE(
              u.cedula,
              h.usuario_cedula_historica
            ) AS usuario_cedula,
            u.rol,
            h.accion,
            h.estado_anterior,
            h.estado_nuevo,
            h.detalle,
            h.ip_address,
            h.created_at
          FROM ticket_historial h
          LEFT JOIN usuarios u
            ON u.id = h.usuario_id
          WHERE h.ticket_id = $1
          ${filtroInterno}
          ORDER BY h.created_at ASC, h.id ASC
        `,
        [ticketId]
      );

      res.status(200).json({
        ticket: ticketResultado.rows[0],
        total: historialResultado.rowCount,
        historial: historialResultado.rows
      });
    } catch (error) {
      console.error(
        "Error al consultar el historial:",
        error
      );

      res.status(500).json({
        error:
          "No fue posible consultar el historial"
      });
    }
  }
);

/*
 * GET /api/tickets/:id/comentarios
 * Lista los comentarios visibles de un ticket.
 */
router.get(
  "/:id/comentarios",
  requerirAutenticacion,
  async (req, res) => {
    try {
      const ticketId = Number(req.params.id);

      if (!Number.isInteger(ticketId) || ticketId <= 0) {
        return res.status(400).json({
          error: "El ID del ticket no es válido"
        });
      }

      const esSoporte = [
        "ADMINISTRADOR"
      ].includes(req.usuario.rol);

      const parametrosTicket = [ticketId];
      let filtroUsuario = "";

      if (!esSoporte) {
        parametrosTicket.push(req.usuario.dependenciaId);

        filtroUsuario = `
          AND t.dependencia_id = $2
        `;
      }

      const ticketResultado = await pool.query(
        `
          SELECT
            t.id,
            t.numero_ticket,
            t.usuario_creador_id,
            t.estado
          FROM tickets t
          WHERE t.id = $1
          ${filtroUsuario}
        `,
        parametrosTicket
      );

      if (ticketResultado.rowCount === 0) {
        return res.status(404).json({
          error:
            "Ticket no encontrado o sin permiso de acceso"
        });
      }

      const filtroInterno = esSoporte
        ? ""
        : "AND c.tipo <> 'INTERNO'";

      const comentariosResultado = await pool.query(
        `
          SELECT
            c.id,
            c.ticket_id,
            c.usuario_id,
            COALESCE(
              u.nombre_completo,
              c.usuario_nombre_historico
            ) AS usuario,
            COALESCE(
              u.cedula,
              c.usuario_cedula_historica
            ) AS usuario_cedula,
            u.rol,
            c.tipo,
            c.comentario,
            c.created_at
          FROM ticket_comentarios c
          LEFT JOIN usuarios u
            ON u.id = c.usuario_id
          WHERE c.ticket_id = $1
          ${filtroInterno}
          ORDER BY c.created_at ASC, c.id ASC
        `,
        [ticketId]
      );

      res.status(200).json({
        ticket: ticketResultado.rows[0],
        total: comentariosResultado.rowCount,
        comentarios: comentariosResultado.rows
      });
    } catch (error) {
      console.error(
        "Error al consultar los comentarios:",
        error
      );

      res.status(500).json({
        error:
          "No fue posible consultar los comentarios"
      });
    }
  }
);

/*
 * POST /api/tickets/:id/comentarios
 * Registra un comentario en un ticket.
 */
router.post(
  "/:id/comentarios",
  requerirAutenticacion,
  limitarComentarios,
  async (req, res) => {
    const cliente = await pool.connect();
    let confirmado = false;
    const eventos = [];
    try {
      await cliente.query("BEGIN");
      const ticketId = Number(req.params.id);

      const comentario = String(
        req.body.comentario ?? ""
      ).trim();

      const tipoSolicitado = String(
        req.body.tipo ?? ""
      ).trim().toUpperCase();

      if (!Number.isInteger(ticketId) || ticketId <= 0) {
        return res.status(400).json({
          error: "El ID del ticket no es válido"
        });
      }

      if (!comentario) {
        return res.status(400).json({
          error: "El comentario es obligatorio"
        });
      }

      const esSoporte = [
        "ADMINISTRADOR"
      ].includes(req.usuario.rol);

      const parametrosTicket = [ticketId];
      let filtroUsuario = "";

      if (!esSoporte) {
        parametrosTicket.push(req.usuario.dependenciaId);

        filtroUsuario = `
          AND dependencia_id = $2
        `;
      }

      const ticketResultado = await cliente.query(
        `
          SELECT
            id,
            usuario_creador_id,
            estado
          FROM tickets
          WHERE id = $1
          ${filtroUsuario}
          FOR UPDATE
        `,
        parametrosTicket
      );

      if (ticketResultado.rowCount === 0) {
        return res.status(404).json({
          error:
            "Ticket no encontrado o sin permiso de acceso"
        });
      }

      let tipoComentario;

      if (esSoporte) {
        tipoComentario =
          tipoSolicitado === "INTERNO"
            ? "INTERNO"
            : "SOPORTE";
      } else {
        tipoComentario =
          tipoSolicitado === "NO_CONFORMIDAD"
            ? "NO_CONFORMIDAD"
            : "USUARIO";
      }

      let estadoNuevo = ticketResultado.rows[0].estado;

      if (tipoComentario === "NO_CONFORMIDAD") {
        if (
          ticketResultado.rows[0].estado !==
          "Pendiente de conformidad"
        ) {
          return res.status(409).json({
            error:
              "El ticket no está pendiente de conformidad"
          });
        }

        const actualizacionEstado = await cliente.query(
          `
            UPDATE tickets
            SET
              estado = 'Reabierto',
              updated_at = NOW()
            WHERE id = $1
              AND dependencia_id = $2
              AND estado = 'Pendiente de conformidad'
            RETURNING estado
          `,
          [
            ticketId,
            req.usuario.dependenciaId
          ]
        );

        if (actualizacionEstado.rowCount === 0) {
          return res.status(409).json({
            error:
              "No fue posible reabrir el ticket"
          });
        }

        estadoNuevo =
          actualizacionEstado.rows[0].estado;
      }

      const resultado = await cliente.query(
        `
          INSERT INTO ticket_comentarios (
            ticket_id,
            usuario_id,
            tipo,
            comentario,
            usuario_nombre_historico,
            usuario_cedula_historica
          )
          VALUES ($1, $2, $3, $4, $5, $6)
          RETURNING
            id,
            ticket_id,
            usuario_id,
            tipo,
            comentario,
            created_at
        `,
        [
            ticketId,
            req.usuario.id,
            tipoComentario,
            comentario,
            req.usuario.nombreCompleto,
            req.usuario.cedula
          ]
      );

      const historialId = await registrarHistorial(cliente, {
        ticketId,
        usuarioId: req.usuario.id,
        accion:
          tipoComentario === "INTERNO"
            ? "COMENTARIO_INTERNO"
            : tipoComentario === "NO_CONFORMIDAD"
              ? "NO_CONFORMIDAD_USUARIO"
              : "COMENTARIO_AGREGADO",
        estadoAnterior:
          ticketResultado.rows[0].estado,
        estadoNuevo,
        detalle: comentario,
        ipAddress: req.ip
      });

      if(tipoComentario !== 'INTERNO') { const evento = await notificarTicket(cliente, {ticketId:ticketId, historialId, tipo:({USUARIO:'COMENTARIO_USUARIO',SOPORTE:'COMENTARIO_SOPORTE',NO_CONFORMIDAD:'NO_CONFORMIDAD'})[tipoComentario], actorId:req.usuario.id, extracto:comentario}); if(evento)eventos.push(evento); }
      await cliente.query('COMMIT');
      confirmado = true;
      programarCorreos(pool,eventos);

      res.status(201).json({
        mensaje: "Comentario registrado correctamente",
        comentario: resultado.rows[0]
      });
    } catch (error) {
      console.error(
        "Error al registrar el comentario:",
        error
      );

      res.status(500).json({
        error:
          "No fue posible registrar el comentario"
      });
    } finally {
      try { if(!confirmado) await cliente.query('ROLLBACK'); } finally { cliente.release(); }
    }
  }
);

export default router;
