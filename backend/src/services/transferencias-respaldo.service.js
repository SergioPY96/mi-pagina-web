import { firmasDelDespacho, bloquearUsuarioDespacho } from './firmas.service.js';
import { conflicto, nombreDependencia, obtenerSucursalActiva, obtenerPersonalLogisticaActivo } from './traslados-respaldo.service.js';

export async function despacharTransferencia(cliente, id, usuarioId, personalLogisticaId) {
  await bloquearUsuarioDespacho(cliente, usuarioId);
  const traslado = (await cliente.query('SELECT * FROM equipo_respaldo_traslados WHERE id = $1 FOR UPDATE', [id])).rows[0];
  if (!traslado) throw conflicto('Traslado no encontrado', 404);
  const equipo = (await cliente.query('SELECT * FROM equipos_respaldo WHERE id = $1 FOR UPDATE', [traslado.equipo_id])).rows[0];
  const usuario = (await cliente.query(`SELECT u.id, u.rol, u.estado, u.debe_cambiar_password,
    u.dependencia_id AS "dependenciaId", u.nombre_completo AS "nombreCompleto", u.cedula,
    d.tipo, d.activa FROM usuarios u JOIN dependencias d ON d.id = u.dependencia_id
    WHERE u.id = $1 FOR SHARE OF u, d`, [usuarioId])).rows[0];
  if (!usuario || usuario.rol !== 'USUARIO' || usuario.estado !== 'ACTIVO' || usuario.debe_cambiar_password ||
      usuario.tipo !== 'Sucursal' || !usuario.activa || String(usuario.dependenciaId) !== String(traslado.dependencia_origen_id)) {
    throw conflicto('Solo la sucursal de origen puede despachar la transferencia.', 403);
  }
  if (traslado.tipo !== 'Transferencia' || traslado.estado !== 'Aprobado' || traslado.fecha_salida) {
    throw conflicto('La transferencia no está aprobada o ya fue despachada.');
  }
  if (!equipo || equipo.estado !== 'En uso' || String(equipo.dependencia_actual_id) !== String(traslado.dependencia_origen_id)) {
    throw conflicto('El equipo ya no está En uso en la sucursal de origen.');
  }
  await validarDestino(cliente, traslado.dependencia_destino_id, traslado.dependencia_origen_id);
  const logistica = await obtenerPersonalLogisticaActivo(cliente, personalLogisticaId);
  const firmas = await firmasDelDespacho(cliente, usuario.id, logistica.id);
  await cliente.query(`UPDATE equipo_respaldo_traslados SET estado = 'En traslado',
    despachado_por_id = $2, despachado_por_nombre_historico = $3, fecha_salida = NOW(),
    personal_logistica_id = $4, personal_logistica_nombre_historico = $5, firma_remitente_id = $6, firma_logistica_id = $7 WHERE id = $1`,
  [id, usuario.id, usuario.nombreCompleto, logistica.id, logistica.nombre, firmas.remitenteId, firmas.logisticaId]);
  await cliente.query("UPDATE equipos_respaldo SET estado = 'En traslado' WHERE id = $1", [equipo.id]);
  await registrarMovimiento(cliente, equipo, traslado, 'Transferencia despachada', 'En traslado', usuario,
    `Despachado por ${usuario.nombreCompleto}. Transporta: ${logistica.nombre}. Destino: ${traslado.destino_nombre_historico}.`);
}

export const CONSULTA_TRANSFERENCIA_PENDIENTE = `(SELECT json_build_object(
  'id', p.id, 'tipo', p.tipo, 'estado', p.estado, 'origenId', p.dependencia_origen_id,
  'origenNombre', p.origen_nombre_historico, 'destinoId', p.dependencia_destino_id,
  'destinoNombre', p.destino_nombre_historico, 'motivo', p.motivo, 'fechaSolicitud', p.fecha_solicitud)
  FROM equipo_respaldo_traslados p WHERE p.equipo_id = e.id
    AND p.tipo = 'Transferencia' AND p.estado IN ('Pendiente de aprobación','Aprobado')) AS solicitud_transferencia_pendiente`;

async function validarDestino(cliente, destinoId, origenId) {
  const destino = await obtenerSucursalActiva(cliente, destinoId, 'Seleccione otra sucursal activa como destino', 409);
  if (String(destino.id) === String(origenId)) {
    throw conflicto('Seleccione otra sucursal activa como destino', 409);
  }
  return destino;
}

async function registrarMovimiento(cliente, equipo, traslado, tipo, estadoNuevo, usuario, observacion) {
  await cliente.query(`INSERT INTO equipo_respaldo_movimientos
    (equipo_id, traslado_id, tipo_movimiento, estado_anterior, estado_nuevo,
     ubicacion_anterior, ubicacion_nueva, dependencia_origen_id, dependencia_destino_id,
     motivo, observacion, usuario_id, usuario_nombre_historico, usuario_cedula_historica)
    VALUES ($1,$2,$3,$4,$5,$6,$6,$7,$8,$9,$10,$11,$12,$13)`,
  [equipo.id, traslado.id, tipo, equipo.estado, estadoNuevo, equipo.ubicacion_actual,
    traslado.dependencia_origen_id, traslado.dependencia_destino_id, traslado.motivo,
    observacion, usuario.id, usuario.nombreCompleto, usuario.cedula]);
}

// El llamador abre/termina la transacción. Todas las salidas bloquean el equipo.
export async function solicitarTransferencia(cliente, datos, usuario) {
  const equipo = (await cliente.query('SELECT * FROM equipos_respaldo WHERE id = $1 FOR UPDATE', [datos.equipoId])).rows[0];
  if (usuario.rol !== 'USUARIO' || !usuario.dependenciaId || !equipo ||
      String(equipo.dependencia_actual_id) !== String(usuario.dependenciaId)) throw conflicto('Equipo no encontrado o sin permiso', 404);
  if (equipo.estado !== 'En uso') throw conflicto('El equipo debe estar En uso');
  const origen = await obtenerSucursalActiva(cliente, usuario.dependenciaId, 'La solicitud corresponde a una sucursal activa', 403);
  const incompatible = await cliente.query(`SELECT id FROM equipo_respaldo_traslados
    WHERE equipo_id = $1 AND estado IN ('En traslado','Pendiente de aprobación','Aprobado')`, [equipo.id]);
  if (incompatible.rowCount) throw conflicto('El equipo tiene un traslado activo o una solicitud pendiente');
  const destino = await validarDestino(cliente, datos.dependenciaDestinoId, equipo.dependencia_actual_id);
  const traslado = (await cliente.query(`INSERT INTO equipo_respaldo_traslados
    (equipo_id,tipo,estado,dependencia_origen_id,origen_nombre_historico,dependencia_destino_id,
     destino_nombre_historico,motivo,observacion,solicitado_por_id,solicitado_por_nombre_historico,
     fecha_salida,ticket_id)
    VALUES ($1,'Transferencia','Pendiente de aprobación',$2,$3,$4,$5,$6,$7,$8,$9,NULL,NULL) RETURNING *`,
  [equipo.id, origen.id, nombreDependencia(origen), destino.id, nombreDependencia(destino),
    datos.motivo, datos.observacion, usuario.id, usuario.nombreCompleto])).rows[0];
  await registrarMovimiento(cliente, equipo, traslado, 'Transferencia solicitada', equipo.estado, usuario, datos.observacion);
  return traslado;
}

export async function decidirTransferencia(cliente, id, aprobar, motivoRechazo, usuario) {
  if (!['SOPORTE_IT','ADMINISTRADOR'].includes(usuario.rol)) throw conflicto('Solo Soporte puede decidir solicitudes', 403);
  const traslado = (await cliente.query('SELECT * FROM equipo_respaldo_traslados WHERE id = $1 FOR UPDATE', [id])).rows[0];
  if (!traslado) throw conflicto('Solicitud no encontrada', 404);
  if (traslado.tipo !== 'Transferencia' || traslado.estado !== 'Pendiente de aprobación') throw conflicto('La solicitud ya fue resuelta o no es una transferencia pendiente');
  const equipo = (await cliente.query('SELECT * FROM equipos_respaldo WHERE id = $1 FOR UPDATE', [traslado.equipo_id])).rows[0];
  if (!equipo || equipo.estado !== 'En uso' || String(equipo.dependencia_actual_id) !== String(traslado.dependencia_origen_id)) {
    throw conflicto('El equipo ya no está En uso en la sucursal origen');
  }
  if (aprobar) {
    await obtenerSucursalActiva(cliente, traslado.dependencia_origen_id, 'El origen debe seguir siendo una sucursal activa', 409);
    await validarDestino(cliente, traslado.dependencia_destino_id, traslado.dependencia_origen_id);
    const otros = await cliente.query(`SELECT id FROM equipo_respaldo_traslados WHERE equipo_id = $1
      AND id <> $2 AND estado IN ('En traslado','Pendiente de aprobación','Aprobado')`, [equipo.id, id]);
    if (otros.rowCount) throw conflicto('Existe otra operación incompatible para este equipo');
    await cliente.query(`UPDATE equipo_respaldo_traslados SET estado = 'Aprobado',
      aprobado_por_id = $2, aprobado_por_nombre_historico = $3, fecha_aprobacion = NOW()
      WHERE id = $1`, [id, usuario.id, usuario.nombreCompleto]);
    await registrarMovimiento(cliente, equipo, traslado, 'Transferencia aprobada', equipo.estado, usuario, traslado.observacion);
  } else {
    if (!motivoRechazo?.trim()) throw conflicto('Indique el motivo del rechazo', 400);
    await cliente.query(`UPDATE equipo_respaldo_traslados SET estado = 'Rechazado',
      rechazado_por_id = $2, rechazado_por_nombre_historico = $3, fecha_rechazo = NOW(), motivo_rechazo = $4 WHERE id = $1`,
    [id, usuario.id, usuario.nombreCompleto, motivoRechazo]);
    await registrarMovimiento(cliente, equipo, traslado, 'Transferencia rechazada', equipo.estado, usuario, motivoRechazo);
  }
}
