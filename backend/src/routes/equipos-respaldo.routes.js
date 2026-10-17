import { consultarMovimientos } from '../services/historial-respaldo.service.js';
import { consultarPendientes } from '../services/pendientes-respaldo.service.js';
import { iniciarTraslado, registrarEventoTicket } from "../services/traslados-respaldo.service.js";
import { bloquearUsuarioDespacho } from '../services/firmas.service.js';
import equiposUsuarioRoutes from "./equipos-respaldo-usuario.routes.js";
import { CONSULTA_TRANSFERENCIA_PENDIENTE } from "../services/transferencias-respaldo.service.js";
import { Router } from "express";
import pool from "../config/database.js";
import {
  requerirAutenticacion,
  requerirRol,
  requerirPasswordActualizada
} from "../middleware/auth.middleware.js";

const router = Router();
// Rutas acotadas del portal; el resto conserva los permisos administrativos.
router.use('/mis-equipos', equiposUsuarioRoutes);

const UBICACION_SOPORTE =
  "Oficina Central - Soporte IT";

const ESTADOS_VALIDOS = [
  "Disponible",
  "Enviado",
  "En reparación",
  "Baja"
];

const ESTADOS_FISICOS_VALIDOS = [
  "Bueno",
  "Regular",
  "Requiere revisión"
];

router.use(
  requerirAutenticacion,
  requerirPasswordActualizada,
  requerirRol("ADMINISTRADOR")
);

function limpiarTexto(valor) {
  const texto = String(valor ?? "").trim();

  return texto || null;
}

function obtenerId(valor) {
  const id = Number(valor);

  return Number.isSafeInteger(id) && id > 0
    ? id
    : null;
}

function formatearEquipo(equipo) {
  return {
    id: equipo.id,
    trasladoActivo: equipo.traslado_activo || null,
    solicitudTransferenciaPendiente: equipo.solicitud_transferencia_pendiente || null,
    codigoBienUso: equipo.codigo_bien_uso,
    tipoEquipo: equipo.tipo_equipo,
    marcaEquipo: equipo.marca,
    modeloEquipo: equipo.modelo,
    numeroSerie: equipo.numero_serie,
    estadoFisico: equipo.estado_fisico,
    estado: equipo.estado,
    ubicacionActual: equipo.ubicacion_actual,
    dependenciaActualId:
      equipo.dependencia_actual_id,
    observacionRegistro:
      equipo.observacion_registro,
    registradoPorId:
      equipo.registrado_por_id,
    registradoPorNombre:
      equipo.registrado_por_nombre,
    registradoPorCedula:
      equipo.registrado_por_cedula,
    fechaRegistro: equipo.created_at,
    actualizadoEn: equipo.updated_at,

    motivoBaja: equipo.motivo_baja,
    diagnosticoBaja: equipo.diagnostico_baja,
    autorizadoPorBaja:
      equipo.autorizado_por_baja,
    destinoFinalBaja:
      equipo.destino_final_baja,
    documentoBaja: equipo.documento_baja,
    borradoSeguroBaja:
      equipo.borrado_seguro_baja,
    equipoReemplazoId:
      equipo.equipo_reemplazo_id,

    equiposReemplazados:
      Array.isArray(equipo.equipos_reemplazados)
        ? equipo.equipos_reemplazados
        : [],

    fechaBaja: equipo.fecha_baja,

    ultimoMovimiento:
      equipo.ultimo_movimiento_at ||
      equipo.created_at
  };
}

function formatearMovimiento(movimiento) {
  return {
    id: movimiento.id,
    trasladoId: movimiento.traslado_id,
    equipoId: movimiento.equipo_id,
    tipo: movimiento.tipo_movimiento,
    personalLogisticaNombreHistorico: movimiento.personal_logistica_nombre_historico ?? null,
    estadoAnterior: movimiento.estado_anterior,
    estadoNuevo: movimiento.estado_nuevo,
    ubicacionAnterior:
      movimiento.ubicacion_anterior,
    ubicacionNueva:
      movimiento.ubicacion_nueva,
    dependenciaOrigenId:
      movimiento.dependencia_origen_id,
    dependenciaDestinoId:
      movimiento.dependencia_destino_id,
    ticketRelacionado:
      movimiento.ticket_relacionado,
    recibidoPor: movimiento.recibido_por,
    motivo: movimiento.motivo,
    observacion: movimiento.observacion,
    usuarioId: movimiento.usuario_id,
    usuarioNombre:
      movimiento.usuario_nombre,
    usuarioCedula:
      movimiento.usuario_cedula,
    fecha: movimiento.created_at,
    actor: { id: movimiento.usuario_id, nombre: movimiento.usuario_nombre, cedula: movimiento.usuario_cedula },
    traslado: movimiento.traslado ?? null,
    recepcion: movimiento.recepcion ?? null,
    baja: movimiento.baja ?? null,
    constancias: movimiento.constancias ?? { salida: null, recepcion: null }
  };
}

// Subconsulta indexada por equipo: forma parte de la misma consulta del inventario.
const CONSULTA_TRASLADO_ACTIVO = `(
  SELECT json_build_object(
    'id', t.id, 'tipo', t.tipo, 'estado', t.estado,
    'origenId', t.dependencia_origen_id, 'origenNombre', t.origen_nombre_historico,
    'destinoId', t.dependencia_destino_id, 'destinoNombre', t.destino_nombre_historico,
    'destinoEsSoporte', t.dependencia_destino_id = (
      SELECT MIN(d.id) FROM dependencias d
      WHERE d.tipo = 'Oficina Central' AND d.nombre = 'Soporte' AND d.activa = TRUE
      HAVING COUNT(*) = 1
    )
  ) FROM equipo_respaldo_traslados t
  WHERE t.equipo_id = e.id AND t.estado = 'En traslado'
) AS traslado_activo`;

async function consultarEquipo(
  ejecutor,
  equipoId,
  bloquear = false
) {
  const resultado = await ejecutor.query(
    `
      SELECT
        e.*,
        ${CONSULTA_TRASLADO_ACTIVO},
        ${CONSULTA_TRANSFERENCIA_PENDIENTE},
        COALESCE(
          NULLIF(e.registrado_por_nombre_historico, ''), u.nombre_completo
        ) AS registrado_por_nombre,
        COALESCE(
          NULLIF(e.registrado_por_cedula_historica, ''), u.cedula
        ) AS registrado_por_cedula,
        (
          SELECT MAX(m.created_at)
          FROM equipo_respaldo_movimientos m
          WHERE m.equipo_id = e.id
        ) AS ultimo_movimiento_at,

        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'id', anterior.id,
                'codigoBienUso',
                  anterior.codigo_bien_uso,
                'tipoEquipo',
                  anterior.tipo_equipo,
                'marcaEquipo',
                  anterior.marca,
                'modeloEquipo',
                  anterior.modelo
              )
              ORDER BY anterior.id
            )
            FROM equipos_respaldo anterior
            WHERE anterior.equipo_reemplazo_id = e.id
          ),
          '[]'::json
        ) AS equipos_reemplazados
      FROM equipos_respaldo e
      LEFT JOIN usuarios u
        ON u.id = e.registrado_por_id
      WHERE e.id = $1
      ${bloquear ? "FOR UPDATE OF e" : ""}
    `,
    [equipoId]
  );

  return resultado.rows[0] || null;
}

/*
 * GET /api/equipos-respaldo
 * Lista el inventario completo.
 */
router.get("/", async (req, res) => {
  try {
    const resultado = await pool.query(
      `
        SELECT
          e.*,
          ${CONSULTA_TRASLADO_ACTIVO},
          ${CONSULTA_TRANSFERENCIA_PENDIENTE},
          COALESCE(
            NULLIF(e.registrado_por_nombre_historico, ''), u.nombre_completo
          ) AS registrado_por_nombre,
          COALESCE(
            NULLIF(e.registrado_por_cedula_historica, ''), u.cedula
          ) AS registrado_por_cedula,
          (
            SELECT MAX(m.created_at)
            FROM equipo_respaldo_movimientos m
            WHERE m.equipo_id = e.id
          ) AS ultimo_movimiento_at,

          COALESCE(
            (
              SELECT json_agg(
                json_build_object(
                  'id', anterior.id,
                  'codigoBienUso',
                    anterior.codigo_bien_uso,
                  'tipoEquipo',
                    anterior.tipo_equipo,
                  'marcaEquipo',
                    anterior.marca,
                  'modeloEquipo',
                    anterior.modelo
                )
                ORDER BY anterior.id
              )
              FROM equipos_respaldo anterior
              WHERE anterior.equipo_reemplazo_id = e.id
            ),
            '[]'::json
          ) AS equipos_reemplazados
        FROM equipos_respaldo e
        LEFT JOIN usuarios u
          ON u.id = e.registrado_por_id
        ORDER BY e.id DESC
      `
    );

    res.json({
      equipos: resultado.rows.map(formatearEquipo)
    });
  } catch (error) {
    console.error(
      "Error al listar equipos de respaldo:",
      error
    );

    res.status(500).json({
      error:
        "No fue posible consultar los equipos de respaldo"
    });
  }
});

// Detrás de los mismos controles administrativos del inventario.
router.get('/pendientes', async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  try { res.json(await consultarPendientes(pool)); }
  catch (error) {
    res.status(error.status || 500).json({ error: error.status ? error.message : 'No fue posible consultar los pendientes.' });
  }
});

/*
 * POST /api/equipos-respaldo
 * Registra un equipo como disponible en Soporte IT.
 */
router.post("/", async (req, res) => {
  const codigoBienUso =
    limpiarTexto(req.body.codigoBienUso);

  const tipoEquipo =
    limpiarTexto(req.body.tipoEquipo);

  const marca =
    limpiarTexto(req.body.marcaEquipo);

  const modelo =
    limpiarTexto(req.body.modeloEquipo);

  const numeroSerie =
    limpiarTexto(req.body.numeroSerie);

  const estadoFisico =
    limpiarTexto(req.body.estadoFisico);

  const observacion =
    limpiarTexto(req.body.observacionRegistro);

  if (
    !codigoBienUso ||
    !tipoEquipo ||
    !marca ||
    !modelo ||
    !estadoFisico
  ) {
    return res.status(400).json({
      error:
        "Código de bien de uso, tipo, marca, modelo y estado físico son obligatorios"
    });
  }

  if (
    !ESTADOS_FISICOS_VALIDOS.includes(
      estadoFisico
    )
  ) {
    return res.status(400).json({
      error: "El estado físico no es válido"
    });
  }

  const cliente = await pool.connect();

  try {
    await cliente.query("BEGIN");

    const resultadoEquipo = await cliente.query(
      `
        INSERT INTO equipos_respaldo (
          codigo_bien_uso,
          tipo_equipo,
          marca,
          modelo,
          numero_serie,
          estado_fisico,
          estado,
          ubicacion_actual,
          observacion_registro,
          registrado_por_id,
          registrado_por_nombre_historico,
          registrado_por_cedula_historica
        )
        VALUES (
          $1, $2, $3, $4, $5, $6,
          'Disponible',
          $7,
          $8, $9, $10, $11
        )
        RETURNING id
      `,
      [
        codigoBienUso,
        tipoEquipo,
        marca,
        modelo,
        numeroSerie,
        estadoFisico,
        UBICACION_SOPORTE,
        observacion,
        req.usuario.id,
        req.usuario.nombreCompleto,
        req.usuario.cedula
      ]
    );

    const equipoId = resultadoEquipo.rows[0].id;

    await cliente.query(
      `
        INSERT INTO equipo_respaldo_movimientos (
          equipo_id,
          tipo_movimiento,
          estado_nuevo,
          ubicacion_nueva,
          observacion,
          usuario_id,
          usuario_nombre_historico,
          usuario_cedula_historica
        )
        VALUES (
          $1,
          'Registro',
          'Disponible',
          $2,
          $3,
          $4,
          $5,
          $6
        )
      `,
      [
        equipoId,
        UBICACION_SOPORTE,
        observacion ||
          "Equipo incorporado al inventario de Soporte IT.",
        req.usuario.id,
        req.usuario.nombreCompleto,
        req.usuario.cedula
      ]
    );

    const equipo = await consultarEquipo(
      cliente,
      equipoId
    );

    await cliente.query("COMMIT");

    res.status(201).json({
      mensaje:
        "Equipo registrado correctamente",
      equipo: formatearEquipo(equipo)
    });
  } catch (error) {
    await cliente.query("ROLLBACK");

    if (error.code === "23505") {
      return res.status(409).json({
        error:
          "Ya existe un equipo con ese código de bien de uso"
      });
    }

    console.error(
      "Error al registrar equipo de respaldo:",
      error
    );

    res.status(500).json({
      error:
        "No fue posible registrar el equipo"
    });
  } finally {
    cliente.release();
  }
});

/*
 * GET /api/equipos-respaldo/:id/movimientos
 * Devuelve el historial completo del equipo.
 */
router.get("/:id/movimientos", async (req, res) => {
  const equipoId = obtenerId(req.params.id);

  if (!equipoId) {
    return res.status(400).json({
      error: "El identificador del equipo no es válido"
    });
  }

  try {
    const equipo = await consultarEquipo(
      pool,
      equipoId
    );

    if (!equipo) {
      return res.status(404).json({
        error: "El equipo no existe"
      });
    }

    const movimientos = await consultarMovimientos(pool, equipoId);

    res.json({
      equipo: formatearEquipo(equipo),
      movimientos:
        movimientos.map(formatearMovimiento)
    });
  } catch (error) {
    console.error(
      "Error al consultar historial del equipo:",
      error
    );

    res.status(500).json({
      error:
        "No fue posible consultar el historial"
    });
  }
});

/*
 * POST /api/equipos-respaldo/:id/enviar
 * Inicia un traslado de un equipo disponible.
 */
router.post("/:id/enviar", async (req, res) => {
  const equipoId = obtenerId(req.params.id);
  const destinoId = obtenerId(req.body.dependenciaDestinoId);
  const motivo = limpiarTexto(req.body.motivoEnvio);
  const observacion = limpiarTexto(req.body.observacionEnvio);
  const referencia = limpiarTexto(req.body.ticketRelacionado);
  if (!equipoId || !destinoId || !motivo) return res.status(400).json({ error: 'Equipo, destino y motivo son obligatorios' });
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    await bloquearUsuarioDespacho(cliente, req.usuario.id);
    let ticketId = null;
    if (referencia) {
      const ticket = await cliente.query('SELECT id, dependencia_id FROM tickets WHERE numero_ticket = $1 FOR UPDATE', [referencia]);
      if (!ticket.rowCount || String(ticket.rows[0].dependencia_id) !== String(destinoId)) {
        await cliente.query('ROLLBACK');
        return res.status(400).json({ error: 'El ticket debe existir y pertenecer al destino seleccionado' });
      }
      ticketId = ticket.rows[0].id;
    }
    const equipo = await consultarEquipo(cliente, equipoId, true);
    if (!equipo) {
      await cliente.query('ROLLBACK');
      return res.status(404).json({ error: 'El equipo no existe' });
    }
    const traslado = await iniciarTraslado(cliente, equipo, destinoId, ticketId, motivo, observacion, req.usuario, req.body.personalLogisticaId);
    await registrarEventoTicket(cliente, ticketId, req.usuario, 'EQUIPO_RESPALDO_DESPACHADO',
      'Traslado #' + traslado.id + ': ' + equipo.codigo_bien_uso + ' · ' + equipo.tipo_equipo + ' ' + equipo.marca + ' ' + equipo.modelo + ' hacia ' + traslado.destino_nombre_historico, req.ip);
    const actualizado = await consultarEquipo(cliente, equipoId);
    await cliente.query('COMMIT');
    res.json({ mensaje: 'Equipo en traslado. La dependencia destino debe confirmar la recepción.', traslado, equipo: formatearEquipo(actualizado) });
  } catch (error) {
    await cliente.query('ROLLBACK');
    console.error('Error al iniciar traslado:', error);
    res.status(error.status || (error.code === '23505' ? 409 : 500)).json({ error: error.status ? error.message : 'No fue posible iniciar el traslado' });
  } finally {
    cliente.release();
  }
});

/*
 * POST /api/equipos-respaldo/:id/enviar-ticket
 * Envía un equipo disponible a la dependencia de un ticket.
 */
router.post("/:id/enviar-ticket", async (req, res) => {
  const equipoId = obtenerId(req.params.id);
  const ticketId = obtenerId(req.body.ticketId);
  const observacion =
    limpiarTexto(req.body.observacion);

  if (!equipoId || !ticketId) {
    return res.status(400).json({
      error:
        "Equipo y ticket son obligatorios"
    });
  }

  const cliente = await pool.connect();

  try {
    await cliente.query("BEGIN");

    await bloquearUsuarioDespacho(cliente, req.usuario.id);
    const ticketResultado = await cliente.query(
      `
        SELECT
          t.id,
          t.numero_ticket,
          t.estado,
          t.asistencia_en,
          t.tipo_asistencia,
          t.codigo_referencia,
          t.descripcion,
          t.datos_adicionales,
          t.dependencia_id,
          d.tipo AS tipo_dependencia,
          d.nombre AS dependencia
        FROM tickets t
        INNER JOIN dependencias d
          ON d.id = t.dependencia_id
        WHERE t.id = $1
        FOR UPDATE OF t
      `,
      [ticketId]
    );

    const ticket = ticketResultado.rows[0];

    if (!ticket) {
      await cliente.query("ROLLBACK");

      return res.status(404).json({
        error: "El ticket no existe"
      });
    }

    if (ticket.estado === "Finalizado") {
      await cliente.query("ROLLBACK");

      return res.status(409).json({
        error:
          "No se puede enviar un respaldo para un ticket finalizado"
      });
    }

    if (
      ticket.asistencia_en !==
        "Reparación de equipo informático" ||
      ticket.tipo_asistencia !==
        "Equipo bien de uso"
    ) {
      await cliente.query("ROLLBACK");

      return res.status(409).json({
        error:
          "El ticket no corresponde a un equipo de bien de uso"
      });
    }

    const tipoReportado = String(
      ticket.datos_adicionales
        ?.tipoEquipoReportado ||
      (
        /\bcpu\b/i.test(ticket.descripcion || "")
          ? "CPU"
          : ""
      )
    ).trim();

    const equipo = await consultarEquipo(
      cliente,
      equipoId,
      true
    );

    if (!equipo) {
      await cliente.query("ROLLBACK");

      return res.status(404).json({
        error: "El equipo de respaldo no existe"
      });
    }

    if (equipo.estado !== "Disponible") {
      await cliente.query("ROLLBACK");

      return res.status(409).json({
        error:
          "El equipo seleccionado ya no está disponible"
      });
    }

    const motivo = 'Respaldo para ticket ' + ticket.numero_ticket + '. Equipo afectado: ' + tipoReportado + ' (' + (ticket.codigo_referencia || 'sin código') + ').';
    const traslado = await iniciarTraslado(cliente, equipo, ticket.dependencia_id, ticketId, motivo, observacion, req.usuario, req.body.personalLogisticaId);

    const estadoNuevo = [
      "Pendiente",
      "Reabierto"
    ].includes(ticket.estado)
      ? "En proceso"
      : ticket.estado;

    await cliente.query(
      `
        UPDATE tickets
        SET
          estado = $1,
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
            END
        WHERE id = $5
      `,
      [
        estadoNuevo,
        req.usuario.id,
        req.usuario.nombreCompleto,
        req.usuario.cedula,
        ticketId
      ]
    );

    await registrarEventoTicket(cliente, ticketId, req.usuario, 'EQUIPO_RESPALDO_DESPACHADO',
      'Traslado #' + traslado.id + ': ' + equipo.codigo_bien_uso + ' · ' + equipo.tipo_equipo + ' ' + equipo.marca + ' ' + equipo.modelo + ' hacia ' + traslado.destino_nombre_historico,
      req.ip, ticket.estado, estadoNuevo);

    const equipoActualizado =
      await consultarEquipo(
        cliente,
        equipoId
      );

    await cliente.query("COMMIT");

    res.json({
      mensaje:
        `Equipo backup ${equipo.codigo_bien_uso} en traslado hacia ${traslado.destino_nombre_historico}`,
      equipo: formatearEquipo(
        equipoActualizado
      ),
      ticket: {
        id: ticketId,
        numeroTicket: ticket.numero_ticket,
        estado: estadoNuevo
      }
    });
  } catch (error) {
    await cliente.query("ROLLBACK");

    console.error(
      "Error al enviar respaldo desde ticket:",
      error
    );

    res.status(error.status || (error.code === "23505" ? 409 : 500)).json({
      error: error.status ? error.message :
        "No fue posible enviar el equipo de respaldo"
    });
  } finally {
    cliente.release();
  }
});

/*
 * PATCH /api/equipos-respaldo/:id/estado
 * Registra devolución, reparación o baja.
 */
router.patch("/:id/estado", async (req, res) => {
  const equipoId = obtenerId(req.params.id);

  const nuevoEstado =
    limpiarTexto(req.body.nuevoEstado);

  const gestionadoPor =
    limpiarTexto(req.body.gestionadoPor);

  const observacion =
    limpiarTexto(req.body.observacion);

  const motivoBaja =
    limpiarTexto(req.body.motivoBaja);

  const diagnosticoBaja =
    limpiarTexto(req.body.diagnosticoBaja);

  const autorizadoPorBaja =
    limpiarTexto(req.body.autorizadoPorBaja);

  const destinoFinalBaja =
    limpiarTexto(req.body.destinoFinalBaja);

  const documentoBaja =
    limpiarTexto(req.body.documentoBaja);

  const borradoSeguroBaja =
    limpiarTexto(req.body.borradoSeguroBaja);

  const equipoReemplazoId =
    req.body.equipoReemplazoId
      ? obtenerId(req.body.equipoReemplazoId)
      : null;

  const valoresBorradoSeguro = [
    "Sí",
    "No",
    "No aplica"
  ];

  if (!equipoId) {
    return res.status(400).json({
      error:
        "El identificador del equipo no es válido"
    });
  }

  if (
    !ESTADOS_VALIDOS.includes(nuevoEstado) ||
    nuevoEstado === "Enviado" ||
    !gestionadoPor ||
    !observacion
  ) {
    return res.status(400).json({
      error:
        "Estado, gestionado por y observación son obligatorios"
    });
  }

  if (
    nuevoEstado === "Baja" &&
    (
      !motivoBaja ||
      !diagnosticoBaja ||
      !autorizadoPorBaja ||
      !destinoFinalBaja ||
      !borradoSeguroBaja
    )
  ) {
    return res.status(400).json({
      error:
        "Para dar de baja el equipo debe completar motivo, diagnóstico, autorización, destino final y borrado seguro"
    });
  }

  if (
    nuevoEstado === "Baja" &&
    !valoresBorradoSeguro.includes(
      borradoSeguroBaja
    )
  ) {
    return res.status(400).json({
      error:
        "El valor de borrado seguro no es válido"
    });
  }

  if (
    equipoReemplazoId &&
    equipoReemplazoId === equipoId
  ) {
    return res.status(400).json({
      error:
        "Un equipo no puede reemplazarse a sí mismo"
    });
  }

  const cliente = await pool.connect();

  try {
    await cliente.query("BEGIN");

    const equipo = await consultarEquipo(
      cliente,
      equipoId,
      true
    );

    if (!equipo) {
      await cliente.query("ROLLBACK");

      return res.status(404).json({
        error: "El equipo no existe"
      });
    }

    if (["Baja", "En traslado", "En uso"].includes(equipo.estado)) {
      await cliente.query("ROLLBACK");

      return res.status(409).json({
        error:
          "No se puede cambiar directamente el estado de un equipo dado de baja, en traslado o en uso"
      });
    }

    let equipoReemplazo = null;

    if (equipoReemplazoId) {
      const resultadoReemplazo =
        await cliente.query(
          `
            SELECT
              id,
              codigo_bien_uso,
              estado
            FROM equipos_respaldo
            WHERE id = $1
          `,
          [equipoReemplazoId]
        );

      equipoReemplazo =
        resultadoReemplazo.rows[0] || null;

      if (!equipoReemplazo) {
        await cliente.query("ROLLBACK");

        return res.status(400).json({
          error:
            "El equipo de reemplazo seleccionado no existe"
        });
      }

      if (equipoReemplazo.estado === "Baja") {
        await cliente.query("ROLLBACK");

        return res.status(400).json({
          error:
            "El equipo de reemplazo no puede estar dado de baja"
        });
      }
    }

    let ubicacionNueva = UBICACION_SOPORTE;

    if (nuevoEstado === "En reparación") {
      ubicacionNueva =
        "Oficina Central - Soporte IT / Reparación";
    }

    if (nuevoEstado === "Baja") {
      ubicacionNueva = "Baja de inventario";
    }

    const tipoMovimiento =
      nuevoEstado === "Disponible"
        ? "Devolución"
        : "Cambio de estado";

    const observacionMovimiento =
      nuevoEstado === "Baja"
        ? [
            observacion,
            `Diagnóstico: ${diagnosticoBaja}`,
            `Autorizado por: ${autorizadoPorBaja}`,
            `Destino final: ${destinoFinalBaja}`,
            documentoBaja
              ? `Documento: ${documentoBaja}`
              : null,
            `Borrado seguro: ${borradoSeguroBaja}`,
            equipoReemplazo
              ? `Reemplazado por: ${equipoReemplazo.codigo_bien_uso}`
              : null
          ]
            .filter(Boolean)
            .join(" | ")
        : observacion;

    await cliente.query(
      `
        UPDATE equipos_respaldo
        SET
          estado = $1::varchar,
          ubicacion_actual = $2,
          dependencia_actual_id = NULL,

          motivo_baja =
            CASE
              WHEN $1::varchar = 'Baja' THEN $4
              ELSE motivo_baja
            END,

          diagnostico_baja =
            CASE
              WHEN $1::varchar = 'Baja' THEN $5
              ELSE diagnostico_baja
            END,

          autorizado_por_baja =
            CASE
              WHEN $1::varchar = 'Baja' THEN $6
              ELSE autorizado_por_baja
            END,

          destino_final_baja =
            CASE
              WHEN $1::varchar = 'Baja' THEN $7
              ELSE destino_final_baja
            END,

          documento_baja =
            CASE
              WHEN $1::varchar = 'Baja' THEN $8
              ELSE documento_baja
            END,

          borrado_seguro_baja =
            CASE
              WHEN $1::varchar = 'Baja' THEN $9
              ELSE borrado_seguro_baja
            END,

          equipo_reemplazo_id =
            CASE
              WHEN $1::varchar = 'Baja' THEN $10
              ELSE equipo_reemplazo_id
            END,

          fecha_baja =
            CASE
              WHEN $1::varchar = 'Baja' THEN NOW()
              ELSE fecha_baja
            END

        WHERE id = $3
      `,
      [
        nuevoEstado,
        ubicacionNueva,
        equipoId,
        motivoBaja,
        diagnosticoBaja,
        autorizadoPorBaja,
        destinoFinalBaja,
        documentoBaja,
        borradoSeguroBaja,
        equipoReemplazoId
      ]
    );

    await cliente.query(
      `
        INSERT INTO equipo_respaldo_movimientos (
          equipo_id,
          tipo_movimiento,
          estado_anterior,
          estado_nuevo,
          ubicacion_anterior,
          ubicacion_nueva,
          dependencia_origen_id,
          recibido_por,
          motivo,
          observacion,
          usuario_id,
          usuario_nombre_historico,
          usuario_cedula_historica
        )
        VALUES (
          $1, $2, $3, $4,
          $5, $6, $7, $8,
          $9, $10, $11, $12, $13
        )
      `,
      [
        equipoId,
        tipoMovimiento,
        equipo.estado,
        nuevoEstado,
        equipo.ubicacion_actual,
        ubicacionNueva,
        equipo.dependencia_actual_id,
        gestionadoPor,
        nuevoEstado === "Baja"
          ? motivoBaja
          : null,
        observacionMovimiento,
        req.usuario.id,
        req.usuario.nombreCompleto,
        req.usuario.cedula
      ]
    );

    const equipoActualizado =
      await consultarEquipo(
        cliente,
        equipoId
      );

    await cliente.query("COMMIT");

    res.json({
      mensaje:
        nuevoEstado === "Baja"
          ? "Equipo dado de baja correctamente"
          : "Estado del equipo actualizado correctamente",
      equipo: formatearEquipo(
        equipoActualizado
      )
    });
  } catch (error) {
    await cliente.query("ROLLBACK");

    console.error(
      "Error al cambiar estado del equipo:",
      error
    );

    res.status(500).json({
      error:
        "No fue posible actualizar el equipo"
    });
  } finally {
    cliente.release();
  }
});

export default router;
