import { conflicto, nombreDependencia, registrarEventoTicket } from './traslados-respaldo.service.js';
import { bloquearTitular, registrarFirmaRecepcion, validarAutorizacion } from './firmas.service.js';
import { emitirConstancia } from './constancias-respaldo.service.js';

// El llamador controla BEGIN/COMMIT/ROLLBACK. Ningún paso confirma por separado.
export async function recibirEnSucursal(cliente, trasladoId, usuarioId, body, ip) {
  validarAutorizacion(body);
  const titular = await bloquearTitular(cliente, usuarioId);
  const usuario = { id: titular.id, dependenciaId: titular.dependencia_id,
    nombreCompleto: titular.nombre_completo, cedula: titular.cedula };
  const resultado = await cliente.query('SELECT * FROM equipo_respaldo_traslados WHERE id = $1 AND dependencia_destino_id = $2 FOR UPDATE', [trasladoId, usuario.dependenciaId]);
  const traslado = resultado.rows[0];
  if (!traslado) throw conflicto('Traslado no encontrado o sin permiso', 404);
  if (!['Envío','Transferencia'].includes(traslado.tipo)) throw conflicto('Esta recepción solo admite envíos o transferencias hacia la dependencia');
  if (traslado.tipo === 'Transferencia' && !['En traslado','Recibido'].includes(traslado.estado)) throw conflicto('El equipo todavía no fue despachado por la sucursal de origen.', 409);
  const equipo = (await cliente.query('SELECT * FROM equipos_respaldo WHERE id = $1 FOR UPDATE', [traslado.equipo_id])).rows[0];
  if (!equipo || traslado.estado !== 'En traslado' || equipo.estado !== 'En traslado') throw conflicto('El traslado ya fue recibido o no está disponible para recepción');
  if (String(equipo.dependencia_actual_id) !== String(traslado.dependencia_origen_id)) throw conflicto('La custodia del equipo no coincide con el origen');
  const destino = (await cliente.query('SELECT * FROM dependencias WHERE id = $1', [traslado.dependencia_destino_id])).rows[0];
  if (!destino || !destino.activa || destino.tipo !== 'Sucursal') throw conflicto('Destino no habilitado.', 403);
  const ubicacion = nombreDependencia(destino);
  await registrarFirmaRecepcion(cliente, traslado, titular, body);
  await cliente.query("UPDATE equipo_respaldo_traslados SET estado = 'Recibido', recibido_por_id = $2, recibido_por_nombre_historico = $3, fecha_recepcion = NOW() WHERE id = $1", [traslado.id, usuario.id, usuario.nombreCompleto]);
  await cliente.query("UPDATE equipos_respaldo SET estado = 'En uso', dependencia_actual_id = $2, ubicacion_actual = $3 WHERE id = $1", [equipo.id, destino.id, ubicacion]);
  await cliente.query(`INSERT INTO equipo_respaldo_movimientos
    (equipo_id, traslado_id, tipo_movimiento, estado_anterior, estado_nuevo,
     ubicacion_anterior, ubicacion_nueva, dependencia_origen_id, dependencia_destino_id,
     recibido_por, usuario_id, usuario_nombre_historico, usuario_cedula_historica, motivo, ticket_relacionado)
    VALUES ($1,$2,'${traslado.tipo === 'Transferencia' ? 'Transferencia recibida' : 'Recepción'}','En traslado','En uso',$3,$4,$5,$6,$7,$8,$7,$9,$10,
      (SELECT numero_ticket FROM tickets WHERE id = $11))`,
  [equipo.id, traslado.id, equipo.ubicacion_actual, ubicacion, traslado.dependencia_origen_id,
    destino.id, usuario.nombreCompleto, usuario.id, usuario.cedula, traslado.motivo, traslado.ticket_id]);
  await registrarEventoTicket(cliente, traslado.ticket_id, usuario, 'EQUIPO_RESPALDO_RECIBIDO',
    `Traslado #${traslado.id}: ${equipo.codigo_bien_uso} · ${equipo.tipo_equipo} ${equipo.marca} ${equipo.modelo} recibido en ${ubicacion} por ${usuario.nombreCompleto}.`, ip);
  // Regla común para QR, firma vigente, PNG y manual. Mismo cliente, antes del COMMIT.
  // La emisión congela firma_id desde la evidencia, nunca desde el puntero vigente.
  await emitirConstancia(cliente, traslado.id, 'RECEPCION', {
    ...usuario, rol: titular.rol, tipoDependencia: titular.dependencia.tipo,
    dependenciaActiva: titular.dependencia.activa
  });
}
