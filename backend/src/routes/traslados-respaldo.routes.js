import { recibirEnSucursal } from '../services/recepciones-respaldo.service.js';
import { Router } from 'express';
import { confirmarMovil, revocarOperacion } from '../services/firma-movil.service.js';
import { bloquearTitular } from '../services/firmas.service.js';
import pool from '../config/database.js';
import { cargarUsuarioVigente, exigirPasswordVigente, exigirUsuarioSucursal } from '../middleware/usuario-sucursal.middleware.js';
import { iniciarDevolucion, recibirDevolucion, obtenerSoporte } from '../services/devoluciones-respaldo.service.js';
import { solicitarTransferencia, decidirTransferencia, despacharTransferencia } from '../services/transferencias-respaldo.service.js';

const router = Router();
router.use(cargarUsuarioVigente, exigirPasswordVigente, (req, res, next) => {
  if (req.usuario.rol === 'USUARIO') return exigirUsuarioSucursal(req, res, next);
  if (['SOPORTE_IT', 'ADMINISTRADOR'].includes(req.usuario.rol)) return next();
  return res.status(403).json({ error: 'Rol no autorizado' });
});

const consulta = `SELECT t.*, e.codigo_bien_uso, e.tipo_equipo, e.marca, e.modelo, e.estado AS equipo_estado,
  tk.numero_ticket,
  EXISTS (SELECT 1 FROM public.equipo_respaldo_recepciones r WHERE r.traslado_id = t.id AND r.metodo = 'FIRMA_REGISTRADA') AS firma_registrada
  FROM equipo_respaldo_traslados t
  JOIN equipos_respaldo e ON e.id = t.equipo_id
  LEFT JOIN tickets tk ON tk.id = t.ticket_id`;
function formatear(t, usuario) {
  return {
    trasladoId: t.id, tipo: t.tipo, estado: t.estado, fechaSalida: t.fecha_salida,
    iniciadoPor: t.solicitado_por_nombre_historico,
    despachadoPor: t.despachado_por_nombre_historico,
    personalLogisticaId: t.personal_logistica_id ?? null,
    personalLogisticaNombreHistorico: t.personal_logistica_nombre_historico ?? null,
    fechaSolicitud: t.fecha_solicitud, fechaAprobacion: t.fecha_aprobacion,
    aprobadoPor: t.aprobado_por_nombre_historico, fechaRechazo: t.fecha_rechazo,
    rechazadoPor: t.rechazado_por_nombre_historico, motivoRechazo: t.motivo_rechazo,
    fechaRecepcion: t.fecha_recepcion, motivo: t.motivo, observacion: t.observacion,
    recibidoPor: t.recibido_por_nombre_historico, firmaRegistrada: t.firma_registrada === true,
    equipo: { id: t.equipo_id, codigoBienUso: t.codigo_bien_uso, tipoEquipo: t.tipo_equipo, marca: t.marca, modelo: t.modelo, estado: t.equipo_estado },
    origen: { id: t.dependencia_origen_id, nombre: t.origen_nombre_historico },
    destino: { id: t.dependencia_destino_id, nombre: t.destino_nombre_historico },
    ticket: t.ticket_id ? { id: t.ticket_id, numeroTicket: t.numero_ticket } : null,
    accionesPermitidas: usuario.rol === 'USUARIO' && t.tipo === 'Transferencia' && t.estado === 'Aprobado' && String(t.dependencia_origen_id) === String(usuario.dependenciaId) ? ['despachar'] :
      usuario.rol === 'USUARIO' && ['Envío', 'Transferencia'].includes(t.tipo) && String(t.dependencia_destino_id) === String(usuario.dependenciaId) && t.estado === 'En traslado' ? ['recepcionar'] :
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

router.get('/personal-logistica-activo', async (req, res, next) => {
  if (req.usuario.rol !== 'USUARIO') return res.status(403).json({ error: 'Consulta exclusiva del portal de sucursal.' });
  try {
    const { rows } = await pool.query('SELECT id, nombre FROM public.personal_logistica WHERE activo = TRUE ORDER BY nombre, id');
    res.json(rows);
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
  if (Object.keys(req.body).some(campo => !['equipoId', 'motivo', 'observacion', 'personalLogisticaId'].includes(campo))) return res.status(400).json({ error: 'El formulario contiene campos no permitidos' });
  let cliente;
  try {
    cliente = await pool.connect();
    await cliente.query('BEGIN');
    const traslado = await iniciarDevolucion(cliente, req.body.equipoId, motivo, observacion, req.usuario, req.ip, req.body.personalLogisticaId);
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
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) || req.body.autorizarFirma !== true ||
      Object.keys(req.body).some(k => !['estadoFinal', 'estadoFisico', 'observacion', 'autorizarFirma'].includes(k))) {
    return res.status(400).json({ error: 'Autorice el uso de su firma registrada; no envíe firmas ni campos adicionales.' });
  }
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
    await recibirDevolucion(cliente, req.params.id, estadoFinal, estadoFisico, observacion, req.usuario, req.ip, { autorizarFirma: req.body.autorizarFirma });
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
      res.json({ mensaje: aprobar ? 'Transferencia aprobada. Pendiente de despacho por la sucursal de origen.' : 'Solicitud rechazada. El equipo continúa En uso en origen.' });
    } catch (error) {
      if (cliente) await cliente.query('ROLLBACK');
      if (error.status || error.code === '23505') return res.status(error.status || 409).json({ error: error.status ? error.message : 'Existe otra operación incompatible' });
      next(error);
    } finally { cliente?.release(); }
  });
}

router.post('/:id/despachar', async (req, res, next) => {
  if (req.usuario.rol !== 'USUARIO') return res.status(403).json({ error: 'Solo la sucursal de origen puede despachar.' });
  const body = req.body;
  if (!idValido(req.params.id) || !body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).length !== 1 || !Object.hasOwn(body, 'personalLogisticaId')) {
    return res.status(400).json({ error: 'Seleccione únicamente Personal de Logística.' });
  }
  let cliente;
  try {
    cliente = await pool.connect();
    await cliente.query('BEGIN');
    await despacharTransferencia(cliente, req.params.id, req.usuario.id, body.personalLogisticaId);
    await cliente.query('COMMIT');
    res.json({ mensaje: 'Transferencia despachada. El equipo está En traslado.' });
  } catch (error) {
    if (cliente) await cliente.query('ROLLBACK');
    if (error.status) return res.status(error.status).json({ error: error.message });
    next(error);
  } finally { cliente?.release(); }
});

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
    if (Object.hasOwn(req.body || {}, 'tokenId')) {
      if (req.get('X-Firma-Movil') !== '1') throw Object.assign(new Error('Solicitud no autorizada.'), { status: 403 });
      await confirmarMovil(cliente, req.usuario.id, req.sessionID, req.params.id, req.body, req.ip);
    } else {
      // Mantener operativo el circuito previo mientras 020 espera su aplicación.
      // Con 020 instalada, cerrar autorizaciones antes de bloquear traslado/equipo.
      const instalada = (await cliente.query("SELECT to_regclass('public.firma_registro_tokens') AS tabla")).rows[0]?.tabla;
      if (instalada) {
        await bloquearTitular(cliente, req.usuario.id);
        await revocarOperacion(cliente, req.usuario.id, req.params.id);
      }
      await recibirEnSucursal(cliente, req.params.id, req.usuario.id, req.body, req.ip);
    }
    await cliente.query('COMMIT');
    res.json({ mensaje: 'Recepción confirmada. El equipo quedó en uso en su dependencia.' });
  } catch (error) {
    if (cliente) await cliente.query('ROLLBACK');
    if (error.status) return res.status(error.status).json({ error: error.message });
    next(error);
  } finally { cliente?.release(); }
});

router.use((error, req, res, next) => {
  console.error('Error en traslados de respaldo:', error.code || 'ERROR_INTERNO');
  res.status(500).json({ error: 'No fue posible completar la operación de traslado' });
});
export default router;
