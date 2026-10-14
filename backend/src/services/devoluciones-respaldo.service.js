import { firmasDelDespacho, bloquearTitular, registrarFirmaRecepcion, bloquearUsuarioDespacho } from './firmas.service.js';
import { emitirConstancia } from './constancias-respaldo.service.js';
import { conflicto, registrarEventoTicket, obtenerPersonalLogisticaActivo } from './traslados-respaldo.service.js';

export const UBICACION_SOPORTE = 'Oficina Central - Soporte IT';

export async function obtenerSoporte(cliente) {
  // Catálogo local verificado: Oficina Central / Soporte. No se fija un ID.
  const resultado = await cliente.query(`SELECT id FROM dependencias
    WHERE tipo = 'Oficina Central' AND nombre = 'Soporte' AND activa = TRUE FOR SHARE`);
  if (resultado.rowCount !== 1) throw conflicto('No se pudo identificar una única dependencia activa de Soporte IT');
  return resultado.rows[0];
}

export async function iniciarDevolucion(cliente, equipoId, motivo, observacion, usuario, ip, personalLogisticaId) {
  await bloquearUsuarioDespacho(cliente, usuario.id);
  const equipo = (await cliente.query('SELECT * FROM equipos_respaldo WHERE id = $1 FOR UPDATE', [equipoId])).rows[0];
  if (!usuario.dependenciaId || !equipo || String(equipo.dependencia_actual_id) !== String(usuario.dependenciaId)) {
    throw conflicto('Equipo no encontrado o sin permiso de acceso', 404);
  }
  if (equipo.estado !== 'En uso') throw conflicto('Solo puede devolver equipos en uso');
  const activos = await cliente.query("SELECT id FROM equipo_respaldo_traslados WHERE equipo_id = $1 AND estado IN ('En traslado','Pendiente de aprobación','Aprobado')", [equipoId]);
  if (activos.rowCount) throw conflicto('El equipo tiene un traslado activo o una solicitud pendiente');
  const soporte = await obtenerSoporte(cliente);
  if (String(soporte.id) === String(equipo.dependencia_actual_id)) throw conflicto('El equipo ya se encuentra en Soporte');
  // Vincular únicamente si el último evento es la recepción del envío a esta dependencia.
  const origenTicket = await cliente.query(`SELECT t.ticket_id
    FROM equipo_respaldo_movimientos m
    JOIN equipo_respaldo_traslados t ON t.id = m.traslado_id
    WHERE m.id = (SELECT id FROM equipo_respaldo_movimientos WHERE equipo_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1)
      AND m.tipo_movimiento = 'Recepción' AND t.tipo = 'Envío' AND t.estado = 'Recibido'
      AND t.equipo_id = $1 AND t.dependencia_destino_id = $2`, [equipoId, usuario.dependenciaId]);
  const ticketId = origenTicket.rows[0]?.ticket_id || null;
  const logistica = await obtenerPersonalLogisticaActivo(cliente, personalLogisticaId);
  const firmas = await firmasDelDespacho(cliente, usuario.id, logistica.id);
  const traslado = (await cliente.query(`INSERT INTO equipo_respaldo_traslados
    (equipo_id, tipo, dependencia_origen_id, origen_nombre_historico, dependencia_destino_id,
     destino_nombre_historico, ticket_id, motivo, observacion, solicitado_por_id, despachado_por_id,
     solicitado_por_nombre_historico, despachado_por_nombre_historico, personal_logistica_id, personal_logistica_nombre_historico, firma_remitente_id, firma_logistica_id)
    VALUES ($1,'Devolución',$2,$3,$4,$5,$6,$7,$8,$9,$9,$10,$10,$11,$12,$13,$14) RETURNING *`,
  [equipoId, equipo.dependencia_actual_id, equipo.ubicacion_actual, soporte.id, UBICACION_SOPORTE,
    ticketId, motivo, observacion, usuario.id, usuario.nombreCompleto, logistica.id, logistica.nombre, firmas.remitenteId, firmas.logisticaId])).rows[0];
  await cliente.query("UPDATE equipos_respaldo SET estado = 'En traslado' WHERE id = $1", [equipoId]);
  await cliente.query(`INSERT INTO equipo_respaldo_movimientos
    (equipo_id, traslado_id, tipo_movimiento, estado_anterior, estado_nuevo, ubicacion_anterior,
     ubicacion_nueva, dependencia_origen_id, dependencia_destino_id, motivo, observacion,
     usuario_id, usuario_nombre_historico, usuario_cedula_historica, ticket_relacionado)
    VALUES ($1,$2,'Devolución iniciada','En uso','En traslado',$3,$3,$4,$5,$6,$7,$8,$9,$10,
      (SELECT numero_ticket FROM tickets WHERE id = $11))`,
  [equipoId, traslado.id, equipo.ubicacion_actual, equipo.dependencia_actual_id, soporte.id, motivo,
    observacion, usuario.id, usuario.nombreCompleto, usuario.cedula, ticketId]);
  await registrarEventoTicket(cliente, ticketId, usuario, 'EQUIPO_RESPALDO_DEVOLUCION_INICIADA',
    `Devolución #${traslado.id}: equipo ${equipo.codigo_bien_uso} desde ${equipo.ubicacion_actual} hacia ${UBICACION_SOPORTE}. Motivo: ${motivo}`, ip);
  return traslado;
}

export async function recibirDevolucion(cliente, trasladoId, estadoFinal, estadoFisico, observacion, usuario, ip, autorizacion) {
  if (autorizacion?.autorizarFirma !== true || Object.keys(autorizacion).some(k => k !== 'autorizarFirma')) {
    throw conflicto('Confirme expresamente el uso de su firma para esta recepción.', 400);
  }
  // Mismo orden que el registro de firmas: titular primero, luego operación.
  // El llamador mantiene toda la recepción y su constancia en una transacción.
  const titular = await bloquearTitular(cliente, usuario.id, true);
  if (!['SOPORTE_IT', 'ADMINISTRADOR'].includes(titular.rol)) throw conflicto('Solo Soporte puede recepcionar devoluciones', 403);
  usuario = { id: titular.id, rol: titular.rol, nombreCompleto: titular.nombre_completo, cedula: titular.cedula };
  const traslado = (await cliente.query('SELECT * FROM equipo_respaldo_traslados WHERE id = $1 FOR UPDATE', [trasladoId])).rows[0];
  if (!traslado) throw conflicto('Traslado no encontrado', 404);
  const equipo = (await cliente.query('SELECT * FROM equipos_respaldo WHERE id = $1 FOR UPDATE', [traslado.equipo_id])).rows[0];
  const soporte = await obtenerSoporte(cliente);
  if (traslado.tipo !== 'Devolución' || traslado.estado !== 'En traslado' ||
      String(traslado.dependencia_destino_id) !== String(soporte.id) || !equipo || equipo.estado !== 'En traslado' ||
      String(equipo.dependencia_actual_id) !== String(traslado.dependencia_origen_id)) {
    throw conflicto('La devolución ya fue recibida o no está disponible para recepción en Soporte');
  }
  // La dependencia de la evidencia es el destino efectivo de esta recepción.
  await registrarFirmaRecepcion(cliente, traslado, { ...titular, dependencia_id: soporte.id,
    dependencia: { nombre: UBICACION_SOPORTE } }, autorizacion);
  await cliente.query(`UPDATE equipo_respaldo_traslados SET estado = 'Recibido', recibido_por_id = $2,
    recibido_por_nombre_historico = $3, fecha_recepcion = NOW() WHERE id = $1`, [trasladoId, usuario.id, usuario.nombreCompleto]);
  await cliente.query(`UPDATE equipos_respaldo SET estado = $2, estado_fisico = $3,
    dependencia_actual_id = $4, ubicacion_actual = $5 WHERE id = $1`,
  [equipo.id, estadoFinal, estadoFisico, soporte.id, UBICACION_SOPORTE]);
  await cliente.query(`INSERT INTO equipo_respaldo_movimientos
    (equipo_id, traslado_id, tipo_movimiento, estado_anterior, estado_nuevo, ubicacion_anterior,
     ubicacion_nueva, dependencia_origen_id, dependencia_destino_id, motivo, observacion,
     recibido_por, usuario_id, usuario_nombre_historico, usuario_cedula_historica, ticket_relacionado)
    VALUES ($1,$2,'Recepción','En traslado',$3,$4,$5,$6,$7,$8,$9,$10,$11,$10,$12,
      (SELECT numero_ticket FROM tickets WHERE id = $13))`,
  [equipo.id, trasladoId, estadoFinal, equipo.ubicacion_actual, UBICACION_SOPORTE,
    traslado.dependencia_origen_id, soporte.id, 'Devolución recibida en Soporte IT',
    `Estado físico: ${estadoFisico}. Estado final: ${estadoFinal}.${observacion ? ' ' + observacion : ''}`,
    usuario.nombreCompleto, usuario.id, usuario.cedula, traslado.ticket_id]);
  await registrarEventoTicket(cliente, traslado.ticket_id, usuario, 'EQUIPO_RESPALDO_DEVUELTO',
    `Devolución #${trasladoId}: equipo ${equipo.codigo_bien_uso} recibido en ${UBICACION_SOPORTE}. Estado: ${estadoFinal}. Estado físico: ${estadoFisico}.`, ip);
  await emitirConstancia(cliente, traslado.id, 'RECEPCION', usuario);
}
