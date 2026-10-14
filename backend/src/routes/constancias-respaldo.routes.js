import { Router } from 'express';
import pool from '../config/database.js';
import { cargarUsuarioVigente, exigirPasswordVigente, exigirUsuarioSucursal } from '../middleware/usuario-sucursal.middleware.js';
import { emitirConstancia, obtenerConstancia, listarConstancias, imagenConstancia } from '../services/constancias-respaldo.service.js';

const router = Router({ mergeParams: true });
router.use(cargarUsuarioVigente, exigirPasswordVigente, (req, res, next) => {
  if (['SOPORTE_IT','ADMINISTRADOR'].includes(req.usuario.rol)) return next();
  return exigirUsuarioSucursal(req, res, next);
});
router.use((req, res, next) => {
  if (!/^[1-9]\d*$/.test(req.params.id) || BigInt(req.params.id) > 9223372036854775807n) return res.status(400).json({ error: 'ID inválido.' });
  res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' });
  next();
});
const dto = c => ({ id: c.id, version: c.version, etapa: c.etapa, versionPlantilla: c.version_plantilla,
  fechaEmision: c.fecha_emision, datos: c.datos_historicos,
  firmas: { remitente: !!c.firma_remitente_id, logistica: !!c.firma_logistica_id, receptor: !!c.firma_receptor_id } });
function manejar(fn, transaccion = false) {
  return async (req, res) => {
    let c;
    try {
      if (req.params.constanciaId && (!/^[1-9]\d*$/.test(req.params.constanciaId) || BigInt(req.params.constanciaId) > 9223372036854775807n)) return res.status(400).json({ error: 'Constancia inválida.' });
      c = await pool.connect();
      if (transaccion) await c.query('BEGIN');
      const resultado = await fn(c, req);
      if (transaccion) await c.query('COMMIT');
      if (Buffer.isBuffer(resultado)) return res.type('png').send(resultado);
      res.json(resultado);
    } catch (e) {
      if (c && transaccion) await c.query('ROLLBACK');
      res.status(e.status || 500).json({ error: e.status ? e.message : 'No fue posible obtener la remisión.' });
    } finally { c?.release(); }
  };
}
router.post('/', manejar(async (c, req) => {
  if (!req.body || Object.keys(req.body).length !== 1 || !Object.hasOwn(req.body, 'etapa')) throw Object.assign(new Error('Indique únicamente la etapa.'), { status: 400 });
  return dto(await emitirConstancia(c, req.params.id, req.body.etapa, req.usuario));
}, true));
router.get('/', manejar((c, req) => listarConstancias(c, req.params.id, req.usuario)));
router.get('/:constanciaId', manejar(async (c, req) => dto(await obtenerConstancia(c, req.params.id, req.params.constanciaId, req.usuario))));
router.get('/:constanciaId/firmas/:puesto', manejar((c, req) => imagenConstancia(c, req.params.id, req.params.constanciaId, req.params.puesto, req.usuario)));
export default router;
