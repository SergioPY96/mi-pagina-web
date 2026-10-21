// Servicios y transacciones reales con SQL simulado. Nunca conecta a PostgreSQL.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { cargarUsuarioVigente } from '../src/middleware/usuario-sucursal.middleware.js';
import { serialize, deserialize } from 'node:v8';
import { PNG } from 'pngjs';
import express from 'express';
import session from 'express-session';
import * as movil from '../src/services/firma-movil.service.js';
import { limitar, pcRouter, movilRouter, logisticaPCRouter } from '../src/routes/firma-movil.routes.js';
import { firmasDelDespacho } from '../src/services/firmas.service.js';
import { recibirDevolucion } from '../src/services/devoluciones-respaldo.service.js';
import router from '../src/routes/traslados-respaldo.routes.js';
import pool from '../src/config/database.js';
import { prepararSql, validarSqlNoDestructivo } from './lib/migraciones.js';

process.env.NODE_ENV = 'test';
process.env.FIRMA_MOVIL_BASE_URL = 'http://firma.test:3000';
const copiar = v => deserialize(serialize(v));
const filas = rows => ({ rows: copiar(rows), rowCount: rows.length });
function imagen(vacia = false) {
  const p = new PNG({ width: 800, height: 300 }); p.data.fill(255);
  if (!vacia) for (let x = 30; x < 300; x++) for (let y = 70; y < 75; y++) {
    const i = (y * 800 + x) * 4; p.data[i] = p.data[i + 1] = p.data[i + 2] = 0;
  }
  return 'data:image/png;base64,' + PNG.sync.write(p).toString('base64');
}
let db, fallo, cola = Promise.resolve();
function reset() {
  fallo = null;
  db = { usuarios: [{ id: 7, rol: 'USUARIO', estado: 'ACTIVO', dependencia_id: 18, nombre_completo: 'Receptor histórico', cedula: '777', firma_actual_id: null }],
    dependencias: [{ id: 18, tipo: 'Sucursal', nombre: 'Sucursal 18', activa: true }],
    traslados: [{ id: 1, equipo_id: 2, tipo: 'Envío', estado: 'En traslado', dependencia_destino_id: 18, dependencia_origen_id: 1,
      fecha_salida: new Date(), origen_nombre_historico: 'Soporte IT', destino_nombre_historico: 'Sucursal 18', ticket_id: 3 }],
    equipos: [{ id: 2, estado: 'En traslado', dependencia_actual_id: 1, ubicacion_actual: 'Soporte IT', codigo_bien_uso: '2013.258', tipo_equipo: 'Impresora', marca: 'Epson', modelo: 'Prueba' }],
    personas: [{ id: 5, nombre: 'Diego Prueba', activo: true, firma_actual_id: null }, { id: 6, nombre: 'Otra persona', activo: true, firma_actual_id: null }],
    tokens: [], firmas: [], recepciones: [], constancias: [], movimientos: [], eventos: [] };
}
function cliente() {
  let anterior, liberar;
  return { release() {}, async query(sql, p = []) {
    const q = sql.replace(/\s+/g, ' ').trim();
    if (q === 'BEGIN') { const previa = cola; cola = new Promise(r => { liberar = r; }); await previa; anterior = copiar(db); return filas([]); }
    if (q === 'ROLLBACK') { db = anterior; liberar(); return filas([]); }
    if (q === 'COMMIT') { liberar(); return filas([]); }
    if (fallo && q.includes(fallo)) throw new Error('Fallo simulado');
    if (q.startsWith('SELECT to_regclass')) return filas([{ tabla: 'firma_registro_tokens' }]);
    if (q.startsWith('SELECT * FROM public.usuarios')) return filas(db.usuarios.filter(u => String(u.id) === String(p[0])));
    if (q.startsWith('SELECT id, firma_actual_id, estado')) return filas(db.usuarios.filter(u => String(u.id) === String(p[0])));
    if (q.startsWith('SELECT * FROM public.personal_logistica') || q.startsWith('SELECT id, firma_actual_id, activo')) return filas(db.personas.filter(u => String(u.id) === String(p[0])));
    if (q.startsWith('SELECT * FROM public.dependencias') || q.startsWith('SELECT * FROM dependencias')) return filas(db.dependencias.filter(d => String(d.id) === String(p[0])));
    if (q.startsWith('SELECT id FROM dependencias')) return filas([{ id: 1 }]);
    if (q.startsWith('SELECT * FROM equipo_respaldo_traslados')) return filas(db.traslados.filter(t => String(t.id) === String(p[0]) && (p.length === 1 || String(t.dependencia_destino_id) === String(p[1]))));
    if (q.startsWith('SELECT * FROM equipos_respaldo')) return filas(db.equipos.filter(e => String(e.id) === String(p[0])));
    if (q.startsWith('SELECT usuario_id, proposito FROM public.firma_registro_tokens')) return filas(db.tokens.filter(t => t.token_hash === p[0]).map(t => ({ usuario_id: t.usuario_id, proposito: t.proposito })));
    if (q.startsWith('SELECT * FROM public.firma_registro_tokens')) {
      if (!q.includes('WHERE token_hash')) assert.match(q, /FOR UPDATE/);
      return filas(db.tokens.filter(t => q.includes('WHERE token_hash') ? t.token_hash === p[0] :
        String(t.id) === String(p[0]) && t.usuario_id === p[1] && t.sesion_hash === p[2] && t.proposito === p[3]));
    }
    if (q.startsWith('INSERT INTO public.firma_registro_tokens')) {
      const t = { id: db.tokens.length + 1, token_hash: p[0], sesion_hash: p[1], usuario_id: p[2], traslado_id: p[3], proposito: p[4],
        estado: 'PENDIENTE', fecha_expiracion: new Date(Date.now() + 600000) };
      if (q.includes('personal_logistica_id')) Object.assign(t, { traslado_id: null, proposito: p[3], personal_logistica_id: p[4] });
      assert(!db.tokens.some(a => a.proposito === t.proposito && ['PENDIENTE','FIRMA_RECIBIDA'].includes(a.estado) &&
        (t.proposito === movil.PROPOSITO_LOGISTICA ? String(a.personal_logistica_id) === String(t.personal_logistica_id) : a.usuario_id === t.usuario_id && a.traslado_id === t.traslado_id)));
      db.tokens.push(t); return filas([{ id: t.id, fecha_expiracion: t.fecha_expiracion }]);
    }
    if (q.startsWith('UPDATE public.firma_registro_tokens')) {
      if (q.includes("estado = 'REVOCADO'")) {
        db.tokens.filter(t => ['PENDIENTE','FIRMA_RECIBIDA'].includes(t.estado) && (q.includes('WHERE id =') ? t.id === p[0] :
          q.includes('WHERE personal_logistica_id') ? String(t.personal_logistica_id) === String(p[0]) && t.proposito === p[1] :
          p.length === 2 ? t.usuario_id === p[0] && t.proposito === p[1] : t.usuario_id === p[0] && String(t.traslado_id) === String(p[1]) && t.proposito === p[2]))
          .forEach(t => Object.assign(t, { estado: 'REVOCADO', firma_temporal: null }));
      } else {
        const t = db.tokens.find(t => t.id === p[0]);
        if (q.includes("estado = 'FIRMA_RECIBIDA'")) Object.assign(t, { estado: 'FIRMA_RECIBIDA', firma_temporal: p[1], tipo_mime: 'image/png', tamano_bytes: p[2], ancho: p[3], alto: p[4], hash_sha256: p[5] });
        else Object.assign(t, { estado: 'CONSUMIDO', firma_temporal: null });
      }
      return filas([]);
    }
    if (q.startsWith('INSERT INTO public.firmas')) {
      const f = { id: db.firmas.length + 1, contenido: p[0], tipo_mime: 'image/png', tamano_bytes: p[1], ancho: p[2], alto: p[3], hash_sha256: p[4],
        titular_usuario_id: p[5], titular_tipo: 'USUARIO', titular_personal_logistica_id: null, clase: 'FIRMA_REGISTRADA' };
      if (q.includes("'PERSONAL_LOGISTICA'")) Object.assign(f, { titular_usuario_id: null, titular_tipo: 'PERSONAL_LOGISTICA', titular_personal_logistica_id: p[6] });
      db.firmas.push(f); return filas([f]);
    }
    if (q.startsWith('SELECT * FROM public.firmas')) return filas(db.firmas.filter(f => f.id === p[0]));
    if (q.startsWith('UPDATE public.usuarios SET firma_actual_id')) { db.usuarios.find(u => u.id === p[0]).firma_actual_id = p[1]; return filas([]); }
    if (q.startsWith('UPDATE public.personal_logistica SET firma_actual_id')) { db.personas.find(u => u.id === p[0]).firma_actual_id = p[1]; return filas([]); }
    if (q.startsWith('INSERT INTO public.equipo_respaldo_recepciones')) {
      assert(!db.recepciones.some(r => r.traslado_id === p[0]));
      if (q.includes("'FIRMA_MANUAL'")) db.recepciones.push({ traslado_id: p[0], firma_id: null, metodo: 'FIRMA_MANUAL' });
      else db.recepciones.push({ traslado_id: p[0], firma_id: p[1], recibido_por_id: p[2], recibido_por_nombre_historico: p[3], fecha_recepcion: new Date(), metodo: 'FIRMA_REGISTRADA' });
      return filas([]);
    }
    if (q.startsWith('UPDATE equipo_respaldo_traslados')) { Object.assign(db.traslados.find(t => t.id === p[0]), { estado: 'Recibido', recibido_por_id: p[1], fecha_recepcion: new Date() }); return filas([]); }
    if (q.startsWith('UPDATE equipos_respaldo SET estado = $2')) { Object.assign(db.equipos.find(e => e.id === p[0]), { estado: p[1], dependencia_actual_id: p[3] }); return filas([]); }
    if (q.startsWith('UPDATE equipos_respaldo')) { Object.assign(db.equipos.find(e => e.id === p[0]), { estado: 'En uso', dependencia_actual_id: p[1] }); return filas([]); }
    if (q.startsWith('INSERT INTO equipo_respaldo_movimientos')) { db.movimientos.push(p); return filas([]); }
    if (q.startsWith('INSERT INTO ticket_historial')) { db.eventos.push(p); return filas([]); }
    if (q.startsWith('SELECT numero_ticket FROM tickets')) return filas([{ numero_ticket: 'T-1' }]);
    if (q.startsWith('SELECT * FROM public.equipo_respaldo_constancias')) return filas(db.constancias.filter(c => c.traslado_id === p[0]));
    if (q.startsWith('SELECT * FROM public.equipo_respaldo_recepciones')) return filas(db.recepciones.filter(r => r.traslado_id === p[0]));
    if (q.startsWith('INSERT INTO public.equipo_respaldo_constancias')) {
      const c = { id: db.constancias.length + 1, traslado_id: p[0], version: p[1], etapa: p[2], datos_historicos: JSON.parse(p[4]), firma_receptor_id: p[7] };
      db.constancias.push(c); return filas([c]);
    }
    throw new Error('Consulta sin simular: ' + q);
  } };
}
pool.connect = async () => cliente();
async function tx(fn) { const c = cliente(); await c.query('BEGIN'); try { const r = await fn(c); await c.query('COMMIT'); return r; } catch (e) { await c.query('ROLLBACK'); throw e; } }
const generar = () => tx(c => movil.generarToken(c, 7, 'sesion-original', 1));
const secreto = t => new URL(t.url).hash.slice(1);
const enviar = (t, img = imagen()) => tx(c => movil.enviarMovil(c, secreto(t), { firmaNueva: img }));
const handler = router.stack.find(l => l.route?.path === '/:id/recepcionar').route.stack[0].handle;
async function confirmar(t, body = { autorizarFirma: true, tokenId: t.id }, sesion = 'sesion-original', id = 1) {
  const res = { codigo: 200, status(s) { this.codigo = s; return this; }, json(d) { this.body = d; } };
  await handler({ params: { id }, usuario: { id: 7, rol: 'USUARIO' }, body, sessionID: sesion, get: () => '1' }, res, e => { throw e; }); return res;
}
reset();
let t = await generar();
assert.equal(new URL(t.url).search, ''); assert.equal(secreto(t).length, 43);
assert.equal(db.tokens[0].token_hash, movil.digest(secreto(t))); assert(!JSON.stringify(t).includes(db.tokens[0].token_hash));
assert(t.qr.startsWith('data:image/png;base64,'));
assert.deepEqual(await tx(c => movil.consultarMovil(c, secreto(t))), { estado: 'PENDIENTE', codigoBienUso: '2013.258', equipo: 'Impresora Epson Prueba', destino: 'Sucursal 18' });
assert.equal(db.tokens[0].estado, 'PENDIENTE');
await assert.rejects(enviar(t, imagen(true)), /Realice su firma/);
await enviar(t); assert.equal(db.tokens[0].estado, 'FIRMA_RECIBIDA');
await assert.rejects(enviar(t), /ya fue enviada/);
assert.equal(db.firmas.length, 0); assert.equal(db.recepciones.length, 0); assert.equal(db.usuarios[0].firma_actual_id, null);
assert.equal((await tx(c => movil.estadoToken(c, 7, 'sesion-original', t.id))).estado, 'FIRMA_RECIBIDA');
assert(Buffer.isBuffer((await tx(c => movil.estadoToken(c, 7, 'sesion-original', t.id, true))).imagen));
await assert.rejects(tx(c => movil.estadoToken(c, 7, 'otra-sesion', t.id, true)), /sin permiso/);
assert.equal((await confirmar(t, undefined, 'otra-sesion')).codigo, 404);
assert.equal((await confirmar(t, undefined, 'sesion-original', 99)).codigo, 403);
// Fallos tardíos también revierten firma vigente, evidencia, equipo y token.
for (const punto of ['INSERT INTO ticket_historial', 'INSERT INTO public.equipo_respaldo_constancias', "estado = 'CONSUMIDO'"]) {
  fallo = punto; const antes = copiar(db); await assert.rejects(confirmar(t), /Fallo simulado/); assert.deepEqual(db, antes); fallo = null;
}
const dos = await Promise.all([confirmar(t), confirmar(t)]);
assert.deepEqual(dos.map(r => r.codigo), [200, 409]);
assert.equal(db.firmas.length, 1); assert.equal(db.usuarios[0].firma_actual_id, db.firmas[0].id);
assert.equal(db.recepciones[0].firma_id, db.firmas[0].id); assert.equal(db.constancias[0].firma_receptor_id, db.firmas[0].id);
assert.equal(db.traslados[0].estado, 'Recibido'); assert.equal(db.equipos[0].estado, 'En uso');
assert.equal(db.movimientos.length, 1); assert.equal(db.eventos.length, 1);
assert.equal(db.tokens[0].estado, 'CONSUMIDO'); assert.equal(db.tokens[0].firma_temporal, null);
await assert.rejects(enviar(t), /utilizado/);
// Nueva recepción, nueva versión: conserva firma histórica y reutiliza la anterior si se elige PC.
db.traslados[0].estado = 'En traslado'; db.equipos[0].estado = 'En traslado'; db.equipos[0].dependencia_actual_id = 1;
db.traslados[0].id = 2; db.traslados.push({ ...db.traslados[0], id: 1 });
const anterior = copiar(db.firmas[0]);
// Mantener la recepción histórica con el traslado 2 para simular otra operación.
db.recepciones[0].traslado_id = 2; db.constancias[0].traslado_id = 2;
t = await generar(); await enviar(t); assert.equal((await confirmar(t)).codigo, 200);
assert.equal(db.firmas.length, 2); assert.deepEqual(db.firmas[0], anterior); assert.equal(db.usuarios[0].firma_actual_id, 2);
reset(); t = await generar(); await enviar(t);
const segundo = await generar(); assert.equal(db.tokens[0].estado, 'REVOCADO'); assert.equal(db.tokens[0].firma_temporal, null);
await assert.rejects(enviar(t), /revocado/);
await tx(c => movil.revocarToken(c, 7, 'sesion-original', segundo.id)); assert.equal(db.recepciones.length, 0);
t = await generar(); db.tokens.at(-1).fecha_expiracion = new Date(Date.now() - 1);
await assert.rejects(enviar(t), /venció/); assert.equal((await confirmar(t)).codigo, 410);
reset(); t = await generar();
assert.equal((await confirmar(t, { metodoRecepcion: 'FIRMA_MANUAL', confirmarFirmaManual: true })).codigo, 200);
assert.equal(db.tokens[0].estado, 'REVOCADO'); assert.equal(db.recepciones[0].metodo, 'FIRMA_MANUAL');
reset(); t = await generar();
assert.equal((await confirmar(t, { autorizarFirma: true, firmaNueva: imagen() })).codigo, 200);
assert.equal(db.tokens[0].estado, 'REVOCADO'); assert.equal(db.recepciones[0].firma_id, 1);
reset(); db.usuarios[0].dependencia_id = 99; await assert.rejects(generar(), /sucursal activa/);
reset(); db.traslados[0].dependencia_destino_id = 99; await assert.rejects(generar(), /sin permiso/);
for (const base of ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://[::1]:3000', 'https://firma.test/otra', 'https://u:p@firma.test']) {
  process.env.FIRMA_MOVIL_BASE_URL = base; assert.throws(movil.baseMovil);
}
process.env.FIRMA_MOVIL_BASE_URL = 'http://firma.test'; process.env.NODE_ENV = 'production'; assert.throws(movil.baseMovil);
let llamados = 0, codigo; const limite = limitar(2);
const res = { set() { return this; }, status(c) { codigo = c; return this; }, json() {} };
for (let i = 0; i < 3; i++) limite({ ip: '203.0.113.10' }, res, () => llamados++);
assert.equal(llamados, 2); assert.equal(codigo, 429);
const migracion = await fs.readFile(new URL('../migrations/020_tokens_firma_movil.sql', import.meta.url), 'utf8');
validarSqlNoDestructivo('020_tokens_firma_movil.sql', prepararSql(migracion));
assert.match(migracion, /ON DELETE RESTRICT/); assert.match(migracion, /CREATE UNIQUE INDEX/);

// A–T ampliación administrativa: mismo servicio móvil, sin recepción.
reset(); process.env.NODE_ENV = 'test'; process.env.FIRMA_MOVIL_BASE_URL = 'http://firma.test:3000';
const agregarSoporte = () => db.usuarios.push(
  { id: 8, rol: 'ADMINISTRADOR', estado: 'ACTIVO', nombre_completo: 'Sergio Prueba', firma_actual_id: null },
  { id: 9, rol: 'ADMINISTRADOR', estado: 'ACTIVO', nombre_completo: 'Admin Prueba', firma_actual_id: null });
agregarSoporte();
const propio = { proposito: movil.PROPOSITO_USUARIO };
const logistica = { proposito: movil.PROPOSITO_LOGISTICA, personalLogisticaId: 5 };
const generarAdmin = (alcance, actor = 8, sesion = 'soporte-original') => tx(c => movil.generarRegistro(c, actor, sesion, alcance));
const confirmarAdmin = (t, alcance, actor = 8, sesion = 'soporte-original') => tx(c => movil.confirmarRegistro(c, actor, sesion, t.id, { confirmarRegistro: true }, alcance));
const operativos = () => copiar({ equipos: db.equipos, traslados: db.traslados, recepciones: db.recepciones, movimientos: db.movimientos, eventos: db.eventos, constancias: db.constancias });
let sinCambios = operativos();
t = await generarAdmin(propio);
assert.equal(db.tokens.at(-1).traslado_id, null);
assert.deepEqual(await tx(c => movil.consultarMovil(c, secreto(t))), { estado: 'PENDIENTE', proposito: movil.PROPOSITO_USUARIO, titular: 'Sergio Prueba' });
await enviar(t); assert.equal(db.firmas.length, 0); assert.equal(db.usuarios[1].firma_actual_id, null);
await assert.rejects(confirmarAdmin(t, propio, 8, 'otra-sesion'), /sin permiso/);
await confirmarAdmin(t, propio); assert.equal(db.firmas[0].titular_tipo, 'USUARIO'); assert.equal(db.firmas[0].titular_usuario_id, 8);
assert.equal(db.usuarios[1].firma_actual_id, db.firmas[0].id);
const primeraPropia = copiar(db.firmas[0]);
t = await generarAdmin(logistica); assert.equal(db.tokens.at(-1).personal_logistica_id, 5);
assert.deepEqual(await tx(c => movil.consultarMovil(c, secreto(t))), { estado: 'PENDIENTE', proposito: movil.PROPOSITO_LOGISTICA, titular: 'Diego Prueba' });
await assert.rejects(tx(c => movil.enviarMovil(c, secreto(t), { firmaNueva: imagen(), personalLogisticaId: 6 })), /únicamente/);
await enviar(t); assert.equal(db.personas[0].firma_actual_id, null);
await assert.rejects(confirmarAdmin(t, { ...logistica, personalLogisticaId: 6 }), /sin permiso/);
await assert.rejects(confirmarAdmin(t, propio), /sin permiso/);
fallo = "estado = 'CONSUMIDO'"; const antesFallo = copiar(db); await assert.rejects(confirmarAdmin(t, logistica), /Fallo simulado/); assert.deepEqual(db, antesFallo); fallo = null;
await confirmarAdmin(t, logistica);
assert.equal(db.firmas[1].titular_tipo, 'PERSONAL_LOGISTICA'); assert.equal(db.firmas[1].titular_personal_logistica_id, 5); assert.equal(db.firmas[1].titular_usuario_id, null);
assert.equal(db.personas[0].firma_actual_id, db.firmas[1].id);
assert.deepEqual(operativos(), sinCambios);
const anteriores = await tx(c => firmasDelDespacho(c, 8, 5));
db.traslados[0].firma_remitente_id = anteriores.remitenteId; db.traslados[0].firma_logistica_id = anteriores.logisticaId;
db.constancias.push({ id: 100, firma_remitente_id: anteriores.remitenteId, firma_logistica_id: anteriores.logisticaId });
sinCambios = operativos(); const primeraLogistica = copiar(db.firmas[1]);
for (const alcance of [propio, logistica]) { t = await generarAdmin(alcance); await enviar(t); await confirmarAdmin(t, alcance); }
assert.deepEqual(db.firmas[0], primeraPropia); assert.deepEqual(db.firmas[1], primeraLogistica); assert.deepEqual(operativos(), sinCambios);
const futuras = await tx(c => firmasDelDespacho(c, 8, 5));
assert.notEqual(futuras.remitenteId, anteriores.remitenteId); assert.notEqual(futuras.logisticaId, anteriores.logisticaId);
t = await generarAdmin(logistica); await enviar(t);
const reemplazo = await generarAdmin(logistica, 9, 'admin-original');
assert.equal(db.tokens.find(a => a.id === t.id).estado, 'REVOCADO');
await tx(c => movil.revocarToken(c, 8, 'soporte-original', t.id, logistica));
assert.equal(db.tokens.find(a => a.id === reemplazo.id).estado, 'PENDIENTE'); // cerrar ventana vieja no cancela QR nuevo.
await assert.rejects(confirmarAdmin(reemplazo, logistica), /sin permiso/);
await enviar(reemplazo); await confirmarAdmin(reemplazo, logistica, 9, 'admin-original');
await assert.rejects(confirmarAdmin(reemplazo, logistica, 9, 'admin-original'), /utilizado/);
t = await generarAdmin(propio); await tx(c => movil.revocarToken(c, 8, 'soporte-original', t.id, propio)); await assert.rejects(enviar(t), /revocado/);
t = await generarAdmin(propio); db.tokens.at(-1).fecha_expiracion = new Date(Date.now() - 1); await assert.rejects(enviar(t), /venció/);
await assert.rejects(generarAdmin(logistica, 7), /permiso/); await assert.rejects(generarAdmin(propio, 7), /permiso/);
const sql021 = await fs.readFile(new URL('../migrations/021_ampliar_propositos_firma_movil.sql', import.meta.url), 'utf8');
validarSqlNoDestructivo('021_ampliar_propositos_firma_movil.sql', prepararSql(sql021));
assert.match(sql021, /traslado_id DROP NOT NULL/); assert.match(sql021, /personal_logistica_id BIGINT NULL REFERENCES public.personal_logistica\(id\) ON DELETE RESTRICT/);
assert.match(sql021, /firma_registro_tokens_titular_check/);
for (const r of [pcRouter, logisticaPCRouter, movilRouter]) assert(!r.stack.some(l => l.route?.methods?.delete));
console.log('Ampliación A–T (servicios simulados): firmas propias/Logística, titular fijo, versionado, despachos futuros, históricos intactos, revocación entre administradores, sesión original y recepción previa OK.');

// HTTP real con sesiones independientes en memoria y la misma persistencia simulada.
reset(); process.env.NODE_ENV = 'test'; process.env.FIRMA_MOVIL_BASE_URL = 'http://firma.test:3000';
agregarSoporte();
pool.query = async (sql, p) => {
  assert.match(sql, /SELECT u.id/);
  return filas(db.usuarios.filter(u => String(u.id) === String(p[0])).map(u => ({ ...u,
    tipo: 'Sucursal', activa: true, nombre: 'Sucursal 18', codigo: '18' })));
};
const app = express(); app.use(express.json({ limit: '360kb' }));
app.use(session({ secret: 'solo-prueba-sintetica-local', resave: false, saveUninitialized: false }));
app.post('/login-prueba', (req, res) => { req.session.usuario = { id: req.body.id || 7 }; res.json({ ok: true }); });
// Usar la barrera real de server.js: probar el router aislado omitía esta regresión.
const servidorFuente = await fs.readFile(new URL('../src/server.js', import.meta.url), 'utf8');
const barreraApi = servidorFuente.split(/\r?\n/).find(linea => linea.startsWith("app.use('/api',"));
assert(barreraApi, 'No se encontró la barrera global de autenticación.');
runInNewContext(barreraApi, { app, cargarUsuarioVigente });
app.get('/api/tickets', (req, res) => res.json({ ok: true }));
app.use('/api/firmas/mi-firma/token-movil', pcRouter);
app.use('/api/personal-logistica/:id/firma/token-movil', logisticaPCRouter);
app.use('/api/firma-movil', movilRouter);
app.use('/api/traslados-respaldo', router);
const servidor = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
try {
  const base = 'http://127.0.0.1:' + servidor.address().port;
  const pc = '/api/firmas/mi-firma/token-movil';
  const llamar = (ruta, cookie, body, extra = {}) => fetch(base + ruta, { method: body ? 'POST' : 'GET',
    headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...extra },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  for (const ruta of ['/api/tickets', '/api/usuarios', '/api/firmas/mi-firma', '/api/firma-movil-ajena']) {
    const protegida = await llamar(ruta);
    assert.equal(protegida.status, 401, ruta + ' requiere sesión');
    assert.match((await protegida.json()).error, /Debe iniciar sesi/);
  }
  for (const ruta of ['/api/firma-movil', '/api/firma-movil/']) {
    const sinToken = await llamar(ruta);
    assert.equal(sinToken.status, 404, ruta + ' exige token, no cookie');
    assert.equal((await sinToken.json()).error, 'Código no válido.');
  }
  assert.equal((await llamar(pc + '/1/estado')).status, 401);
  const cookie = (await llamar('/login-prueba', null, {})).headers.get('set-cookie').split(';')[0];
  const otra = (await llamar('/login-prueba', null, {})).headers.get('set-cookie').split(';')[0];
  assert.equal((await llamar(pc, cookie, { trasladoId: 1 })).status, 403);
  const header = { 'X-Firma-Movil': '1' };
  assert.equal((await llamar(pc, cookie, { trasladoId: 1, usuarioId: 99 }, header)).status, 400);
  let r = await llamar(pc, cookie, { trasladoId: 1 }, header); assert.equal(r.status, 200); t = await r.json();
  const auth = { Authorization: 'Bearer ' + secreto(t) };
  assert.equal((await llamar('/api/firma-movil', null, null, auth)).status, 200);
  assert.equal((await llamar('/api/firma-movil/', null, null, auth)).status, 200);
  assert.equal((await llamar('/api/firma-movil/firma', null, { firmaNueva: imagen(), usuarioId: 99 }, auth)).status, 400);
  assert.equal((await llamar('/api/firma-movil/firma', null, { firmaNueva: imagen() }, auth)).status, 200);
  assert.equal(db.recepciones.length, 0);
  assert.equal((await llamar('/api/firma-movil/firma', null, { firmaNueva: imagen() }, auth)).status, 409);
  assert.equal((await llamar(pc + '/' + t.id + '/imagen', otra)).status, 404);
  r = await llamar(pc + '/' + t.id + '/imagen', cookie); assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'private, no-store'); assert.match(r.headers.get('content-type'), /image\/png/);
  {
    const bytes = Buffer.from(await r.arrayBuffer());
    assert.equal(movil.digest(bytes), db.tokens[0].hash_sha256);
  }
  const b = { autorizarFirma: true, tokenId: t.id };
  assert.equal((await llamar('/api/traslados-respaldo/1/recepcionar', otra, b, header)).status, 404);
  assert.equal((await llamar('/api/traslados-respaldo/1/recepcionar', cookie, b)).status, 403);
  assert.equal((await llamar('/api/traslados-respaldo/1/recepcionar', cookie, b, header)).status, 200);
  assert.equal(db.tokens[0].estado, 'CONSUMIDO');
  const cookieSoporte = (await llamar('/login-prueba', null, { id: 8 })).headers.get('set-cookie').split(';')[0];
  const cookieAdmin = (await llamar('/login-prueba', null, { id: 9 })).headers.get('set-cookie').split(';')[0];
  const lp = '/api/personal-logistica/5/firma/token-movil';
  assert.equal((await llamar(lp, cookie, {}, header)).status, 403);
  assert.equal((await llamar(pc, cookie, { proposito: movil.PROPOSITO_USUARIO }, header)).status, 403);
  for (const [ruta, cuerpo] of [[pc, { proposito: movil.PROPOSITO_USUARIO }], [lp, {}]]) {
    r = await llamar(ruta, cookieSoporte, cuerpo, header); assert.equal(r.status, 200); t = await r.json();
    const auth = { Authorization: 'Bearer ' + secreto(t) };
    assert.equal((await llamar('/api/firma-movil/firma', null, { firmaNueva: imagen() }, auth)).status, 200);
    assert.equal((await llamar(ruta + '/' + t.id + '/imagen', cookieAdmin)).status, 404);
    assert.equal((await llamar(ruta + '/' + t.id + '/confirmar', cookieAdmin, { confirmarRegistro: true }, header)).status, 404);
    r = await llamar(ruta + '/' + t.id + '/confirmar', cookieSoporte, { confirmarRegistro: true }, header); assert.equal(r.status, 200);
  }
  assert.equal(db.recepciones.length, 1); assert.equal(db.movimientos.length, 1); assert.equal(db.constancias.length, 1);
} finally { await new Promise(resolve => servidor.close(resolve)); }
console.log('A–I, K, L–W, Y–Z: servicios/ruta reales con persistencia simulada OK. Incluye rollback tardío, doble confirmación serializada, sesión ajena, expiración y revocación.');
console.log('HTTP/sesiones: anónimo 401, header CSRF obligatorio, campos inyectados 400, preview original privada, otra sesión 404 y confirmación autenticada OK.');
console.log('J/K y X: completar con script UI y regresión de firmas. No se ejecutó SQL real ni migraciones.');

// H: actualización QR de Soporte seguida de recepción real de devolución.
reset(); agregarSoporte();
Object.assign(db.traslados[0], { tipo: 'Devolución', dependencia_origen_id: 18, dependencia_destino_id: 1 });
db.equipos[0].dependencia_actual_id = 18;
t = await generarAdmin(propio); await enviar(t); await confirmarAdmin(t, propio);
const firmaAnteriorSoporte = db.usuarios.find(u => u.id === 8).firma_actual_id;
t = await generarAdmin(propio); await enviar(t); await confirmarAdmin(t, propio);
const firmaNuevaSoporte = db.usuarios.find(u => u.id === 8).firma_actual_id;
assert.notEqual(firmaAnteriorSoporte, firmaNuevaSoporte);
await tx(c => recibirDevolucion(c, 1, 'Disponible', 'Bueno', null, { id: 8 }, '127.0.0.1', { autorizarFirma: true }));
assert.equal(db.recepciones[0].firma_id, firmaNuevaSoporte);
assert.equal(db.constancias[0].firma_receptor_id, firmaNuevaSoporte);
assert.equal(db.equipos[0].estado, 'Disponible');
console.log('H: actualizar firma propia por QR y recepcionar devolución congela la nueva versión OK.');
