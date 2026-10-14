import { Router } from 'express';
import pool from '../config/database.js';
import { cargarUsuarioVigente, exigirPasswordVigente, exigirUsuarioSucursal } from '../middleware/usuario-sucursal.middleware.js';
import { bloquearTitular, firmaVigente, crearFirma, crearFirmaLogistica, obtenerFirmaTitular } from '../services/firmas.service.js';

const router = Router();
router.use(cargarUsuarioVigente, exigirPasswordVigente, (req, res, next) => {
  if (['SOPORTE_IT','ADMINISTRADOR'].includes(req.usuario.rol)) return next();
  return exigirUsuarioSucursal(req, res, next);
});
function privado(req, res, next) {
  res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin' });
  next();
}
router.use(privado);

function operacion(accion) {
  return async (req, res) => {
    let cliente;
    try {
      cliente = await pool.connect();
      await cliente.query('BEGIN');
      const usuario = await bloquearTitular(cliente, req.usuario.id, true);
      const resultado = await accion(cliente, usuario, req);
      await cliente.query('COMMIT');
      if (resultado.imagen) {
        res.set({ 'Content-Type': 'image/png', 'Content-Disposition': 'inline; filename="mi-firma.png"',
          'Content-Security-Policy': "default-src 'none'; sandbox" });
        return res.send(resultado.imagen);
      }
      res.status(req.method === 'POST' ? 201 : 200).json(resultado);
    } catch (error) {
      if (cliente) await cliente.query('ROLLBACK');
      // No registrar parámetros ni imágenes en logs/errores.
      res.status(error.status || 500).json({ error: error.status ? error.message : 'No fue posible gestionar su firma.' });
    } finally { cliente?.release(); }
  };
}
router.get('/mi-firma', operacion(async (cliente, usuario) => {
  const firma = await firmaVigente(cliente, usuario);
  return { ...(firma ? { tieneFirma: true, firmaId: firma.id, fechaRegistro: firma.fecha_registro } : { tieneFirma: false }),
    permiteFirmaMovil: ['SOPORTE_IT','ADMINISTRADOR'].includes(usuario.rol) };
}));
router.get('/mi-firma/imagen', operacion(async (cliente, usuario) => {
  const firma = await firmaVigente(cliente, usuario);
  if (!firma) throw Object.assign(new Error('No tiene firma registrada.'), { status: 404 });
  return { imagen: firma.contenido };
}));
router.post('/mi-firma', operacion(async (cliente, usuario, req) => {
  const body = req.body;
  if (!body || body.confirmarRegistro !== true || !Object.hasOwn(body, 'firmaNueva') ||
      Object.keys(body).some(k => !['confirmarRegistro', 'firmaNueva'].includes(k))) {
    throw Object.assign(new Error('Confirme el registro de su nueva firma.'), { status: 400 });
  }
  const firma = await crearFirma(cliente, usuario, body.firmaNueva);
  return { tieneFirma: true, firmaId: firma.id, fechaRegistro: firma.fecha_registro };
}));
export default router;

export const firmasLogisticaRouter = Router({ mergeParams: true });
firmasLogisticaRouter.use(cargarUsuarioVigente, exigirPasswordVigente, (req, res, next) => {
  if (!['SOPORTE_IT','ADMINISTRADOR'].includes(req.usuario.rol)) return res.status(403).json({ error: 'Acceso exclusivo de Soporte.' });
  if (!/^[1-9]\d*$/.test(req.params.id) || BigInt(req.params.id) > 9223372036854775807n) return res.status(400).json({ error: 'ID inválido.' });
  next();
}, privado);
async function personaActual(cliente, id) {
  const p = (await cliente.query('SELECT * FROM public.personal_logistica WHERE id = $1 FOR UPDATE', [id])).rows[0];
  if (!p) throw Object.assign(new Error('Persona no encontrada.'), { status: 404 });
  return p;
}
function soloSoporte(actor) {
  if (!['SOPORTE_IT','ADMINISTRADOR'].includes(actor.rol)) throw Object.assign(new Error('Acceso exclusivo de Soporte.'), { status: 403 });
}
firmasLogisticaRouter.get('/', operacion(async (c, actor, req) => {
  soloSoporte(actor);
  const p = await personaActual(c, req.params.id);
  const f = p.firma_actual_id ? await obtenerFirmaTitular(c, p.firma_actual_id, 'PERSONAL_LOGISTICA', p.id) : null;
  return { ...(f ? { tieneFirma: true, firmaId: f.id, fechaRegistro: f.fecha_registro } : { tieneFirma: false }), permiteFirmaMovil: true };
}));
firmasLogisticaRouter.get('/imagen', operacion(async (c, actor, req) => {
  soloSoporte(actor);
  const p = await personaActual(c, req.params.id);
  if (!p.firma_actual_id) throw Object.assign(new Error('Sin firma registrada.'), { status: 404 });
  return { imagen: (await obtenerFirmaTitular(c, p.firma_actual_id, 'PERSONAL_LOGISTICA', p.id)).contenido };
}));
firmasLogisticaRouter.post('/', operacion(async (c, actor, req) => {
  soloSoporte(actor);
  const p = await personaActual(c, req.params.id), b = req.body;
  if (!b || b.confirmarRegistro !== true || !Object.hasOwn(b, 'firmaNueva') || Object.keys(b).some(k => !['confirmarRegistro','firmaNueva'].includes(k))) {
    throw Object.assign(new Error('Confirme el registro de firma.'), { status: 400 });
  }
  const f = await crearFirmaLogistica(c, p, actor, b.firmaNueva);
  return { tieneFirma: true, firmaId: f.id, fechaRegistro: f.fecha_registro };
}));
