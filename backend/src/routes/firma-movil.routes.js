import { Router } from 'express';
import pool from '../config/database.js';
import { cargarUsuarioVigente, exigirPasswordVigente, exigirUsuarioSucursal } from '../middleware/usuario-sucursal.middleware.js';
import { generarToken, generarRegistro, confirmarRegistro, consultarMovil, enviarMovil, estadoToken, revocarToken,
  PROPOSITO, PROPOSITO_USUARIO, PROPOSITO_LOGISTICA } from '../services/firma-movil.service.js';

export const pcRouter = Router();
export const logisticaPCRouter = Router({ mergeParams: true });
export const movilRouter = Router();
export function privado(req, res, next) {
  res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin' });
  next();
}
// Express resuelve IPv4/IPv6 según TRUST_PROXY_HOPS; no leer X-Forwarded-For aquí.
// Contadores por proceso: una instancia aplica estos límites; varias necesitan
// decidir si requieren un límite global con almacenamiento compartido.
export function limitar(maximo, ventana = 60000, clave = req => String(req.ip || 'sin-ip')) {
  const intentos = new Map();
  return (req, res, next) => {
    const ahora = Date.now(), k = clave(req);
    for (const [id, v] of intentos) if (v.fin <= ahora) intentos.delete(id);
    let v = intentos.get(k);
    if (!v) {
      if (intentos.size >= 10000) return res.status(429).json({ error: 'Intente nuevamente más tarde.' });
      v = { fin: ahora + ventana, cantidad: 0 }; intentos.set(k, v);
    }
    if (++v.cantidad > maximo) return res.set('Retry-After', String(Math.ceil((v.fin - ahora) / 1000))).status(429).json({ error: 'Demasiados intentos. Espere antes de continuar.' });
    next();
  };
}
function operacion(fn) {
  return async (req, res) => {
    let c;
    try {
      c = await pool.connect(); await c.query('BEGIN');
      const resultado = await fn(c, req);
      await c.query('COMMIT');
      if (resultado.imagen) return res.type('png').send(resultado.imagen);
      res.json(resultado);
    } catch (error) {
      if (c) await c.query('ROLLBACK');
      // Nunca registrar request, token, imagen ni parámetros SQL.
      const esquemaPendiente = ['42P01','42703'].includes(error.code) || error.constraint === 'firma_registro_tokens_proposito_check';
      res.status(error.status || (esquemaPendiente ? 503 : 500)).json({ error: error.status ? error.message :
        esquemaPendiente ? 'Firma móvil no disponible: revise las migraciones 020 y 021.' : 'No fue posible gestionar la firma móvil.' });
    } finally { c?.release(); }
  };
}
for (const [router, logistica] of [[pcRouter, false], [logisticaPCRouter, true]]) {
  const alcance = req => logistica ? { proposito: PROPOSITO_LOGISTICA, personalLogisticaId: req.params.id } :
    { proposito: req.usuario.rol === 'USUARIO' ? PROPOSITO : PROPOSITO_USUARIO };
  router.use(privado, cargarUsuarioVigente, exigirPasswordVigente, (req, res, next) => {
    if (['SOPORTE_IT','ADMINISTRADOR'].includes(req.usuario.rol)) return next();
    if (logistica) return res.status(403).json({ error: 'Acceso exclusivo de Soporte.' });
    return exigirUsuarioSucursal(req, res, next);
  });
  router.use((req, res, next) => {
    if (req.method === 'POST' && req.get('X-Firma-Movil') !== '1') return res.status(403).json({ error: 'Solicitud no autorizada.' });
    next();
  });
  router.post('/', limitar(10, 60000, req => String(req.usuario.id)), operacion((c, req) => {
    const b = req.body;
    if (!b || Array.isArray(b)) throw Object.assign(new Error('Solicitud inválida.'), { status: 400 });
    if (!logistica && Object.keys(b).length === 1 && Object.hasOwn(b, 'trasladoId')) return generarToken(c, req.usuario.id, req.sessionID, b.trasladoId);
    if (logistica ? Object.keys(b).length !== 0 : Object.keys(b).length !== 1 || b.proposito !== PROPOSITO_USUARIO) {
      throw Object.assign(new Error('No envíe campos adicionales ni un titular desde el formulario.'), { status: 400 });
    }
    return generarRegistro(c, req.usuario.id, req.sessionID, logistica ? alcance(req) : { proposito: PROPOSITO_USUARIO });
  }));
  router.get('/:tokenId/estado', limitar(90, 60000, req => String(req.usuario.id)), operacion((c, req) => estadoToken(c, req.usuario.id, req.sessionID, req.params.tokenId, false, alcance(req))));
  router.get('/:tokenId/imagen', limitar(30, 60000, req => String(req.usuario.id)), operacion((c, req) => estadoToken(c, req.usuario.id, req.sessionID, req.params.tokenId, true, alcance(req))));
  router.post('/:tokenId/revocar', limitar(30, 60000, req => String(req.usuario.id)), operacion((c, req) => revocarToken(c, req.usuario.id, req.sessionID, req.params.tokenId, alcance(req))));
  router.post('/:tokenId/confirmar', limitar(15, 60000, req => String(req.usuario.id)), operacion((c, req) => confirmarRegistro(c, req.usuario.id, req.sessionID, req.params.tokenId, req.body, alcance(req))));
}

movilRouter.use(privado, limitar(60));
const secreto = req => /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.get('Authorization') || '')?.[1];
movilRouter.get('/', operacion((c, req) => consultarMovil(c, secreto(req))));
movilRouter.post('/firma', limitar(10), operacion((c, req) => enviarMovil(c, secreto(req), req.body)));
