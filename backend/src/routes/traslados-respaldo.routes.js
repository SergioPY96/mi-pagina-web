import { Router } from 'express';
import pool from '../config/database.js';
import { cargarUsuarioVigente, exigirPasswordVigente, exigirUsuarioSucursal } from '../middleware/usuario-sucursal.middleware.js';
import { conflicto, nombreDependencia, registrarEventoTicket } from '../services/traslados-respaldo.service.js';
import { iniciarDevolucion, recibirDevolucion, obtenerSoporte } from '../services/devoluciones-respaldo.service.js';
import { solicitarTransferencia, decidirTransferencia } from '../services/transferencias-respaldo.service.js';

const router = Router();
router.use(cargarUsuarioVigente, exigirPasswordVigente, (req, res, next) => {
  if (req.usuario.rol === 'USUARIO') return exigirUsuarioSucursal(req, res, next);
  if (['SOPORTE_IT', 'ADMINISTRADOR'].includes(req.usuario.rol)) return next();
  return res.status(403).json({ error: 'Rol no autorizado' });
});

const consulta = `SELECT t.*, e.codigo_bien_uso, e.tipo_equipo, e.marca, e.modelo, e.estado AS equipo_estado,
  tk.numero_ticket FROM equipo_respaldo_traslados t
  JOIN equipos_respaldo e ON e.id = t.equipo_id
  LEFT JOIN tickets tk ON tk.id = t.ticket_id`;
function formatear(t, usuario) {
  return {
    trasladoId: t.id, tipo: t.tipo, estado: t.estado, fechaSalida: t.fecha_salida,
    iniciadoPor: t.solicitado_por_nombre_historico,
    fechaSolicitud: t.fecha_solicitud, fechaAprobacion: t.fecha_aprobacion,
    aprobadoPor: t.aprobado_por_nombre_historico, fechaRechazo: t.fecha_rechazo,
    rechazadoPor: t.rechazado_por_nombre_historico, motivoRechazo: t.motivo_rechazo,
    fechaRecepcion: t.fecha_recepcion, motivo: t.motivo, observacion: t.observacion,
    recibidoPor: t.recibido_por_nombre_historico,
    equipo: { id: t.equipo_id, codigoBienUso: t.codigo_bien_uso, tipoEquipo: t.tipo_equipo, marca: t.marca, modelo: t.modelo, estado: t.equipo_estado },
    origen: { id: t.dependencia_origen_id, nombre: t.origen_nombre_historico },
    destino: { id: t.dependencia_destino_id, nombre: t.destino_nombre_historico },
    ticket: t.ticket_id ? { id: t.ticket_id, numeroTicket: t.numero_ticket } : null,
    accionesPermitidas: usuario.rol === 'USUARIO' && ['Envío', 'Transferencia'].includes(t.tipo) && String(t.dependencia_destino_id) === String(usuario.dependenciaId) && t.estado === 'En traslado' ? ['recepcionar'] :
      ['SOPORTE_IT', 'ADMINISTRADOR'].includes(usuario.rol) && t.tipo === 'Transferencia' && t.estado === 'Pendiente de aprobación' ? ['aprobar', 'rechazar'] : []
  };
}
function idValido(valor) { return Number.isSafeInteger(Number(valor)) && Number(valor) > 0; }

router.get('/mis-movimientos', async (req, res, next) => {
  try {
    if (req.usuario.rol !== 'USUARIO') return res.status(403).json({ error: 'Esta bandeja corresponde al portal de usuario' });
    const resultado = await pool.query(consulta + ` WHERE
      (t.estado = 'En traslado' AND ((t.tipo IN ('Envío','Transferencia') AND t.dependencia_destino_id = $1)
        OR (t.tipo = 'Devolución' AND t.dependencia_origen_id = $1)))
      OR (t.tipo = 'Transferencia' AND t.dependencia_origen_id = $1)
      ORDER BY t.fecha_solicitud DESC, t.id DESC`, [req.usuario.dependenciaId]);
    res.json({
      movimientos: resultado.rows.filter(t => ['Envío','Transferencia'].includes(t.tipo) && t.estado === 'En traslado' && String(t.dependencia_destino_id) === String(req.usuario.dependenciaId)).map(t => formatear(t, req.usuario)),
      devoluciones: resultado.rows.filter(t => t.tipo === 'Devolución').map(t => formatear(t, req.usuario)),
      transferenciasSalientes: resultado.rows.filter(t => t.tipo === 'Transferencia' && String(t.dependencia_origen_id) === String(req.usuario.dependenciaId)).map(t => formatear(t, req.usuario))
    });
  } catch (error) { next(error); }
});

router.get('/devoluciones-soporte', async (req, res, next) => {
  if (!['SOPORTE_IT', 'ADMINISTRADOR'].includes(req.usuario.rol)) return res.status(403).json({ error: 'Acceso exclusivo de Soporte' });
  try {
    const soporte = await obtenerSoporte(pool);
    const resultado = await pool.query(consulta + " WHERE t.tipo = 'Devolución' AND t.estado = 'En traslado' AND t.dependencia_destino_id = $1 ORDER BY t.fecha_salida, t.id", [soporte.id]);
    res.json({ devoluciones: resultado.rows.map(t => formatear(t, req.usuario)) });
  } catch (error) { next(error); }
});

router.post('/devolucion', async (req, res, next) => {
  if (req.usuario.rol !== 'USUARIO') return res.status(403).json({ error: 'La devolución se inicia desde la dependencia del usuario' });
  const motivo = String(req.body.motivo || '').trim();
  const observacion = String(req.body.observacion || '').trim() || null;
  if (!idValido(req.body.equipoId) || !motivo) return res.status(400).json({ error: 'Equipo y motivo son obligatorios' });
  if (Object.keys(req.body).some(campo => !['equipoId', 'motivo', 'observacion'].includes(campo))) return res.status(400).json({ error: 'El formulario contiene campos no permitidos' });
  let cliente;
  try {
    cliente = await pool.connect();
    await cliente.query('BEGIN');
    const traslado = await iniciarDevolucion(cliente, req.body.equipoId, motivo, observacion, req.usuario, req.ip);
    await cliente.query('COMMIT');
    res.status(201).json({ mensaje: 'Devolución iniciada hacia Soporte IT.', trasladoId: traslado.id });
  } catch (error) {
    if (cliente) await cliente.query('ROLLBACK');
    if (error.status || error.code === '23505') return res.status(error.status || 409).json({ error: error.status ? error.message : 'El equipo ya tiene un traslado activo' });
    next(error);
  } finally { cliente?.release(); }
});

router.post('/:id/recepcionar-soporte', async (req, res, next) => {
  if (!['SOPORTE_IT', 'ADMINISTRADOR'].includes(req.usuario.rol)) return res.status(403).json({ error: 'Solo Soporte puede recepcionar devoluciones' });
  const { estadoFinal, estadoFisico } = req.body;
  const observacion = String(req.body.observacion || '').trim() || null;
  if (!idValido(req.params.id) || !['Disponible', 'En reparación'].includes(estadoFinal) ||
      !['Bueno', 'Regular', 'Requiere revisión'].includes(estadoFisico) || (estadoFinal === 'En reparación' && !observacion)) {
    return res.status(400).json({ error: 'Seleccione estado final y físico. Para reparación, indique una observación.' });
  }
  let cliente;
  try {
    cliente = await pool.connect();
    await cliente.query('BEGIN');
    await recibirDevolucion(cliente, req.params.id, estadoFinal, estadoFisico, observacion, req.usuario, req.ip);
    await cliente.query('COMMIT');
    res.json({ mensaje: `Devolución recibida. Equipo ${estadoFinal.toLowerCase()} en Soporte IT.` });
  } catch (error) {
    if (cliente) await cliente.query('ROLLBACK');
    if (error.status) return res.status(error.status).json({ error: error.message });
    next(error);
  } finally { cliente?.release(); }
});

router.post('/transferencia', async (req, res, next) => {
  if (req.usuario.rol !== 'USUARIO') return res.status(403).json({ error: 'La solicitud corresponde al usuario de sucursal' });
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) return res.status(400).json({ error: 'Formulario inválido' });
  const { equipoId, dependenciaDestinoId } = req.body;
  const motivo = typeof req.body.motivo === 'string' ? req.body.motivo.trim() : '';
  const observacion = typeof req.body.observacion === 'string' ? req.body.observacion.trim() || null : null;
  if (!idValido(equipoId) || !idValido(dependenciaDestinoId) || !motivo ||
      Object.keys(req.body).some(k => !['equipoId','dependenciaDestinoId','motivo','observacion'].includes(k))) {
    return res.status(400).json({ error: 'Indique equipo, destino y motivo; no envíe campos adicionales' });
  }
  let cliente;
  try {
    cliente = await pool.connect();
    await cliente.query('BEGIN');
    const t = await solicitarTransferencia(cliente, { equipoId, dependenciaDestinoId, motivo, observacion }, req.usuario);
    await cliente.query('COMMIT');
    res.status(201).json({ mensaje: 'Solicitud enviada a Soporte. El equipo continúa En uso en su sucursal.', trasladoId: t.id });
  } catch (error) {
    if (cliente) await cliente.query('ROLLBACK');
    if (error.status || error.code === '23505') return res.status(error.status || 409).json({ error: error.status ? error.message : 'El equipo tiene una operación pendiente o activa' });
    next(error);
  } finally { cliente?.release(); }
});

for (const aprobar of [true, false]) {
  router.post(`/:id/${aprobar ? 'aprobar' : 'rechazar'}-transferencia`, async (req, res, next) => {
    if (!['SOPORTE_IT','ADMINISTRADOR'].includes(req.usuario.rol)) return res.status(403).json({ error: 'Solo Soporte puede resolver solicitudes' });
    const body = req.body || {};
    const motivo = typeof body.motivoRechazo === 'string' ? body.motivoRechazo.trim() : '';
    if (!idValido(req.params.id) || (!aprobar && !motivo) || Object.keys(body).some(k => aprobar || k !== 'motivoRechazo')) {
      return res.status(400).json({ error: 'Solicitud inválida. El rechazo requiere un motivo.' });
    }
    let cliente;
    try {
      cliente = await pool.connect();
      await cliente.query('BEGIN');
      await decidirTransferencia(cliente, req.params.id, aprobar, motivo, req.usuario);
      await cliente.query('COMMIT');
      res.json({ mensaje: aprobar ? 'Traslado aprobado. El equipo está En traslado.' : 'Solicitud rechazada. El equipo continúa En uso en origen.' });
    } catch (error) {
      if (cliente) await cliente.query('ROLLBACK');
      if (error.status || error.code === '23505') return res.status(error.status || 409).json({ error: error.status ? error.message : 'Existe otra operación incompatible' });
      next(error);
    } finally { cliente?.release(); }
  });
}

router.get('/:id', async (req, res, next) => {
  if (!idValido(req.params.id)) return res.status(400).json({ error: 'ID de traslado inválido' });
  try {
    const usuario = req.usuario.rol === 'USUARIO';
    const resultado = await pool.query(consulta + ' WHERE t.id = $1' + (usuario ? ` AND (
      (t.tipo = 'Envío' AND t.dependencia_destino_id = $2)
      OR (t.tipo = 'Devolución' AND t.dependencia_origen_id = $2)
      OR (t.tipo = 'Transferencia' AND (t.dependencia_origen_id = $2
        OR (t.dependencia_destino_id = $2 AND t.estado IN ('En traslado','Recibido')))))` : ''), usuario ? [req.params.id, req.usuario.dependenciaId] : [req.params.id]);
    if (!resultado.rowCount) return res.status(404).json({ error: 'Traslado no encontrado o sin permiso' });
    res.json({ traslado: formatear(resultado.rows[0], req.usuario) });
  } catch (error) { next(error); }
});

router.post('/:id/recepcionar', async (req, res, next) => {
  if (!idValido(req.params.id)) return res.status(400).json({ error: 'ID de traslado inválido' });
  if (req.usuario.rol !== 'USUARIO') return res.status(403).json({ error: 'La recepción corresponde al usuario destino' });
  let cliente;
  try {
    cliente = await pool.connect();
    await cliente.query('BEGIN');
    const resultado = await cliente.query('SELECT * FROM equipo_respaldo_traslados WHERE id = $1 AND dependencia_destino_id = $2 FOR UPDATE', [req.params.id, req.usuario.dependenciaId]);
    const traslado = resultado.rows[0];
    if (!traslado) throw conflicto('Traslado no encontrado o sin permiso', 404);
    if (!['Envío','Transferencia'].includes(traslado.tipo)) throw conflicto('Esta recepción solo admite envíos o transferencias hacia la dependencia');
    if (traslado.tipo === 'Transferencia' && !['En traslado','Recibido'].includes(traslado.estado)) throw conflicto('Traslado no encontrado o sin permiso', 404);
    const equipo = (await cliente.query('SELECT * FROM equipos_respaldo WHERE id = $1 FOR UPDATE', [traslado.equipo_id])).rows[0];
    if (traslado.estado !== 'En traslado' || equipo.estado !== 'En traslado') throw conflicto('El traslado ya fue recibido o no está disponible para recepción');
    if (String(equipo.dependencia_actual_id) !== String(traslado.dependencia_origen_id)) throw conflicto('La custodia del equipo no coincide con el origen');
    const destino = (await cliente.query('SELECT * FROM dependencias WHERE id = $1', [traslado.dependencia_destino_id])).rows[0];
    const ubicacion = nombreDependencia(destino);
    await cliente.query("UPDATE equipo_respaldo_traslados SET estado = 'Recibido', recibido_por_id = $2, recibido_por_nombre_historico = $3, fecha_recepcion = NOW() WHERE id = $1", [traslado.id, req.usuario.id, req.usuario.nombreCompleto]);
    await cliente.query("UPDATE equipos_respaldo SET estado = 'En uso', dependencia_actual_id = $2, ubicacion_actual = $3 WHERE id = $1", [equipo.id, destino.id, ubicacion]);
    await cliente.query(`INSERT INTO equipo_respaldo_movimientos
      (equipo_id, traslado_id, tipo_movimiento, estado_anterior, estado_nuevo,
       ubicacion_anterior, ubicacion_nueva, dependencia_origen_id, dependencia_destino_id,
       recibido_por, usuario_id, usuario_nombre_historico, usuario_cedula_historica, motivo, ticket_relacionado)
      VALUES ($1,$2,'Recepción','En traslado','En uso',$3,$4,$5,$6,$7,$8,$7,$9,$10,
        (SELECT numero_ticket FROM tickets WHERE id = $11))`,
    [equipo.id, traslado.id, equipo.ubicacion_actual, ubicacion, traslado.dependencia_origen_id,
      destino.id, req.usuario.nombreCompleto, req.usuario.id, req.usuario.cedula, traslado.motivo, traslado.ticket_id]);
    await registrarEventoTicket(cliente, traslado.ticket_id, req.usuario, 'EQUIPO_RESPALDO_RECIBIDO',
      `Traslado #${traslado.id}: ${equipo.codigo_bien_uso} · ${equipo.tipo_equipo} ${equipo.marca} ${equipo.modelo} recibido en ${ubicacion} por ${req.usuario.nombreCompleto}.`, req.ip);
    await cliente.query('COMMIT');
    res.json({ mensaje: 'Recepción confirmada. El equipo quedó en uso en su dependencia.' });
  } catch (error) {
    if (cliente) await cliente.query('ROLLBACK');
    if (error.status) return res.status(error.status).json({ error: error.message });
    next(error);
  } finally { cliente?.release(); }
});

router.use((error, req, res, next) => {
  console.error('Error en traslados de respaldo:', error);
  res.status(500).json({ error: 'No fue posible completar la operación de traslado' });
});
export default router;
