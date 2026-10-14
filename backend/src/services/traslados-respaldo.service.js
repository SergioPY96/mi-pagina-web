import { firmasDelDespacho, bloquearUsuarioDespacho } from './firmas.service.js';
export function conflicto(mensaje, status = 409) {
  return Object.assign(new Error(mensaje), { status });
}

export function nombreDependencia(dependencia) {
  return dependencia.tipo === 'Oficina Central' && !dependencia.nombre.startsWith('Oficina Central')
    ? `Oficina Central - ${dependencia.nombre}` : dependencia.nombre;
}

export async function obtenerSucursalActiva(cliente, id, mensaje, status = 400) {
  const resultado = await cliente.query('SELECT * FROM dependencias WHERE id = $1 FOR SHARE', [id]);
  const dependencia = resultado.rows[0];
  if (!dependencia || dependencia.activa !== true || dependencia.tipo !== 'Sucursal') {
    throw conflicto(mensaje, status);
  }
  return dependencia;
}

export async function registrarEventoTicket(cliente, ticketId, usuario, accion, detalle, ip, anterior = null, nuevo = null) {
  if (!ticketId) return;
  await cliente.query(`INSERT INTO ticket_historial
    (ticket_id, usuario_id, accion, detalle, ip_address, usuario_nombre_historico,
     usuario_cedula_historica, estado_anterior, estado_nuevo)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
  [ticketId, usuario.id, accion, detalle, ip, usuario.nombreCompleto, usuario.cedula, anterior, nuevo]);
}

// El llamador mantiene la transacción y bloquea usuario antes del equipo.
export async function iniciarTraslado(cliente, equipo, destinoId, ticketId, motivo, observacion, usuario, personalLogisticaId) {
  await bloquearUsuarioDespacho(cliente, usuario.id);
  if (equipo.estado !== 'Disponible') throw conflicto('Solo se pueden despachar equipos disponibles');
  const destino = await obtenerSucursalActiva(cliente, destinoId, 'El destino del envío debe ser una sucursal activa.');
  if (String(equipo.dependencia_actual_id) === String(destino.id)) throw conflicto('El destino debe ser distinto del origen', 400);
  const activo = await cliente.query("SELECT id FROM equipo_respaldo_traslados WHERE equipo_id = $1 AND estado IN ('En traslado','Pendiente de aprobación','Aprobado')", [equipo.id]);
  if (activo.rowCount) throw conflicto('El equipo ya tiene un traslado activo');
  const nombreDestino = nombreDependencia(destino);
  const logistica = await obtenerPersonalLogisticaActivo(cliente, personalLogisticaId);
  const firmas = await firmasDelDespacho(cliente, usuario.id, logistica.id);
  const resultadoTraslado = await cliente.query(`INSERT INTO equipo_respaldo_traslados
    (equipo_id, dependencia_origen_id, origen_nombre_historico, dependencia_destino_id,
     destino_nombre_historico, ticket_id, motivo, observacion, solicitado_por_id,
     despachado_por_id, solicitado_por_nombre_historico, despachado_por_nombre_historico,
     personal_logistica_id, personal_logistica_nombre_historico, firma_remitente_id, firma_logistica_id)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9,$10,$10,$11,$12,$13,$14) RETURNING *`,
  [equipo.id, equipo.dependencia_actual_id, equipo.ubicacion_actual, destino.id,
    nombreDestino, ticketId, motivo, observacion, usuario.id, usuario.nombreCompleto, logistica.id, logistica.nombre, firmas.remitenteId, firmas.logisticaId]);
  const traslado = resultadoTraslado.rows[0];
  await cliente.query("UPDATE equipos_respaldo SET estado = 'En traslado' WHERE id = $1", [equipo.id]);
  await cliente.query(`INSERT INTO equipo_respaldo_movimientos
    (equipo_id, traslado_id, tipo_movimiento, estado_anterior, estado_nuevo,
     ubicacion_anterior, ubicacion_nueva, dependencia_origen_id, dependencia_destino_id,
     ticket_relacionado, motivo, observacion, usuario_id, usuario_nombre_historico, usuario_cedula_historica)
    VALUES ($1,$2,'Envío',$3,'En traslado',$4,$4,$5,$6,
      (SELECT numero_ticket FROM tickets WHERE id = $7),$8,$9,$10,$11,$12)`,
  [equipo.id, traslado.id, equipo.estado, equipo.ubicacion_actual, equipo.dependencia_actual_id,
    destino.id, ticketId, motivo, observacion, usuario.id, usuario.nombreCompleto, usuario.cedula]);
  return traslado;
}

// FOR SHARE impide cambiar nombre/activo mientras se congela la identidad del despacho.
export async function obtenerPersonalLogisticaActivo(cliente, id) {
  if (!['string', 'number'].includes(typeof id) || (typeof id === 'number' && !Number.isSafeInteger(id)) || !/^[1-9]\d*$/.test(String(id)) || BigInt(id) > 9223372036854775807n) {
    throw conflicto('Seleccione Personal de Logística.', 400);
  }
  const { rows } = await cliente.query('SELECT id, nombre FROM public.personal_logistica WHERE id = $1 AND activo = TRUE FOR SHARE', [id]);
  if (!rows.length) throw conflicto('El personal de Logística seleccionado ya no está activo.', 409);
  return rows[0];
}
