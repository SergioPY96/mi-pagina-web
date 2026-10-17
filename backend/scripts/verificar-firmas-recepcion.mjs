// Sin PostgreSQL: PNG reales y servicios/rutas reales sobre una persistencia simulada.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { serialize, deserialize } from 'node:v8';
import { createHash } from 'node:crypto';
import { PNG } from 'pngjs';
import { normalizarFirma, crearFirma, firmaVigente, bloquearTitular } from '../src/services/firmas.service.js';
import { recibirEnSucursal } from '../src/services/recepciones-respaldo.service.js';
import { recibirDevolucion } from '../src/services/devoluciones-respaldo.service.js';
import firmasRouter from '../src/routes/firmas.routes.js';
import trasladoRouter from '../src/routes/traslados-respaldo.routes.js';
import pool from '../src/config/database.js';
import { prepararSql, validarSqlNoDestructivo } from './lib/migraciones.js';

function imagen(vacia = false) {
  const png = new PNG({ width: 800, height: 300 }); png.data.fill(255);
  if (!vacia) for (let x = 30; x < 250; x++) for (let y = 70; y < 75; y++) {
    const i = (y * 800 + x) * 4; png.data[i] = png.data[i + 1] = png.data[i + 2] = 20;
  }
  return 'data:image/png;base64,' + PNG.sync.write(png).toString('base64');
}
const png = imagen();
const copia = x => deserialize(serialize(x));
let db, fallo, cola = Promise.resolve();
const filas = rows => ({ rows: copia(rows), rowCount: rows.length });
function reset(tipo = 'Envío', ticket = 4) {
  fallo = null;
  db = { usuarios: [{ id: 7, rol: 'USUARIO', estado: 'ACTIVO', debe_cambiar_password: false,
    dependencia_id: 18, nombre_completo: 'Richard Histórico', cedula: '777', firma_actual_id: null }],
  constancias: [], dependencias: [{ id: 18, nombre: 'Sucursal 18', tipo: 'Sucursal', activa: true },
    { id: 1, nombre: 'Soporte IT', tipo: 'Oficina Central', activa: true }], firmas: [], recepciones: [], movimientos: [], eventos: [],
  traslados: [{ id: 1, equipo_id: 2, tipo, estado: 'En traslado', fecha_salida: new Date(), dependencia_origen_id: 1, dependencia_destino_id: 18, ticket_id: ticket, motivo: 'Prueba' }],
  equipos: [{ id: 2, estado: 'En traslado', dependencia_actual_id: 1, ubicacion_actual: 'Soporte IT', codigo_bien_uso: '2020.123', tipo_equipo: 'Notebook', marca: 'HP', modelo: 'Stream' }] };
}
function cliente() {
  let anterior, liberar;
  return { release() {}, async query(sql, p = []) {
    const q = sql.replace(/\s+/g, ' ').trim();
    if (q === 'BEGIN') {
      const previa = cola; cola = new Promise(r => { liberar = r; }); await previa; anterior = copia(db); return filas([]);
    }
    if (q === 'ROLLBACK') { db = anterior; liberar(); return filas([]); }
    if (q === 'COMMIT') { liberar(); return filas([]); }
    if (fallo && q.includes(fallo)) throw new Error('Fallo simulado');
    if (q.startsWith('SELECT to_regclass')) return filas([{ tabla: null }]);
    if (q.startsWith('SELECT * FROM public.equipo_respaldo_constancias')) return filas(db.constancias.filter(d=>d.traslado_id===p[0]));
    if (q.startsWith('SELECT * FROM public.equipo_respaldo_recepciones')) return filas(db.recepciones.filter(r=>r.traslado_id===p[0]));
    if (q.startsWith('SELECT numero_ticket FROM tickets')) return filas([{numero_ticket:'TEST-4'}]);
    if (q.startsWith('INSERT INTO public.equipo_respaldo_constancias')) {
      const d={id:db.constancias.length+1,traslado_id:p[0],version:p[1],etapa:p[2],datos_historicos:JSON.parse(p[4]),firma_receptor_id:p[7]};
      db.constancias.push(d);return filas([d]);
    }
    if (q.startsWith('SELECT * FROM public.usuarios')) { assert.match(q, /FOR UPDATE/); return filas(db.usuarios.filter(u => u.id === Number(p[0]))); }
    if (q.startsWith('SELECT * FROM public.dependencias') || q.startsWith('SELECT * FROM dependencias')) return filas(db.dependencias.filter(d => d.id === Number(p[0])));
    if (q.startsWith('SELECT * FROM public.firmas')) { assert.match(q, /FOR SHARE/); return filas(db.firmas.filter(f => f.id === Number(p[0]))); }
    if (q.startsWith('INSERT INTO public.firmas')) {
      const f = { id: db.firmas.length + 1, contenido: p[0], tipo_mime: 'image/png', tamano_bytes: p[1], ancho: p[2], alto: p[3], hash_sha256: p[4],
        titular_usuario_id: p[5], titular_tipo: 'USUARIO', titular_personal_logistica_id: null, clase: 'FIRMA_REGISTRADA', fecha_registro: new Date() };
      db.firmas.push(f); return filas([f]);
    }
    if (q.startsWith('UPDATE public.usuarios SET firma_actual_id')) { db.usuarios.find(u => u.id === p[0]).firma_actual_id = p[1]; return filas([]); }
    if (q.startsWith('SELECT * FROM equipo_respaldo_traslados')) {
      assert.match(q, /FOR UPDATE/);
      return filas(db.traslados.filter(t => t.id === Number(p[0]) && (p.length === 1 || t.dependencia_destino_id === Number(p[1]))));
    }
    if (q.startsWith('SELECT * FROM equipos_respaldo')) return filas(db.equipos.filter(e => e.id === Number(p[0])));
    if (q.startsWith('INSERT INTO public.equipo_respaldo_recepciones')) {
      if (db.recepciones.some(r => r.traslado_id === p[0])) throw Object.assign(new Error('Duplicada'), { code: '23505' });
      assert.match(q, /NOW\(\),'FIRMA_REGISTRADA',NOW\(\),\$3/);
      db.recepciones.push({ traslado_id: p[0], firma_id: p[1], recibido_por_id: p[2], nombre: p[3], dependencia: p[4], recibido_por_nombre_historico:p[3],metodo:'FIRMA_REGISTRADA',fecha_recepcion:new Date() }); return filas([]);
    }
    if (q.startsWith('UPDATE equipo_respaldo_traslados')) { Object.assign(db.traslados.find(t => t.id === p[0]), { estado: 'Recibido', recibido_por_id: p[1] }); return filas([]); }
    if (q.startsWith('UPDATE equipos_respaldo')) { Object.assign(db.equipos.find(e => e.id === p[0]), { estado: 'En uso', dependencia_actual_id: p[1], ubicacion_actual: p[2] }); return filas([]); }
    if (q.startsWith('INSERT INTO equipo_respaldo_movimientos')) { db.movimientos.push(p); return filas([]); }
    if (q.startsWith('INSERT INTO ticket_historial')) { db.eventos.push(p); return filas([]); }
    throw new Error('Consulta sin simular: ' + q);
  } };
}
async function tx(fn) {
  const c = cliente(); await c.query('BEGIN');
  try { const r = await fn(c); await c.query('COMMIT'); return r; }
  catch (e) { await c.query('ROLLBACK'); throw e; }
}
pool.connect = async () => cliente();
pool.query = async () => { throw new Error('Acceso a BD no permitido en esta prueba'); };
async function api(router, metodo, ruta, body, usuario = { id: 7, rol: 'USUARIO' }) {
  const capa = router.stack.find(l => l.route?.path === ruta && l.route.methods[metodo]);
  assert(capa, ruta);
  const res = { codigo: 200, headers: {}, status(c) { this.codigo = c; return this; }, set(h) { Object.assign(this.headers, h); return this; }, json(d) { this.datos = d; }, send(d) { this.datos = d; } };
  await capa.route.stack[0].handle({ usuario, body, method: metodo.toUpperCase(), params: { id: '1' }, ip: '127.0.0.1' }, res, e => { throw e; });
  return res;
}
const recepcionar = (body = { autorizarFirma: true }, id = 1) => tx(c => recibirEnSucursal(c, id, 7, body, '127.0.0.1'));
function otroTraslado() {
  const id = db.traslados.length + 1;
  db.traslados.push({ ...db.traslados[0], id, equipo_id: id + 1, estado: 'En traslado' });
  db.equipos.push({ ...db.equipos[0], id: id + 1, estado: 'En traslado', dependencia_actual_id: 1 }); return id;
}

reset(); assert.deepEqual((await api(firmasRouter, 'get', '/mi-firma')).datos, { tieneFirma: false, permiteFirmaMovil: false });
console.log('A: consulta sin firma OK');
let r = await api(trasladoRouter, 'post', '/:id/recepcionar', { autorizarFirma: true, firmaNueva: png });
assert.equal(r.codigo, 200); assert.equal(db.firmas.length, 1); assert.equal(db.usuarios[0].firma_actual_id, 1);
assert.equal(db.recepciones[0].firma_id, 1); assert.equal(db.equipos[0].estado, 'En uso'); assert.equal(db.eventos.length, 1);
console.log('B: primera recepción atómica con firma OK');
assert.throws(() => normalizarFirma(imagen(true)), /Realice su firma/);
assert.throws(() => normalizarFirma('data:image/png;base64,' + 'A'.repeat(360000)), /256 KiB/);
assert.throws(() => normalizarFirma('data:image/svg+xml;base64,AAAA'), /PNG/);
assert.throws(() => normalizarFirma('data:image/png;base64,AAAA'), /inválida/);
console.log('C–E: vacía, tamaño, MIME y PNG corrupto rechazados OK');
await recepcionar(undefined, otroTraslado()); assert.equal(db.firmas.length, 1); assert.equal(db.recepciones[1].firma_id, 1);
console.log('F: reutilización sin fila adicional OK');
r = await api(firmasRouter, 'post', '/mi-firma', { confirmarRegistro: true, firmaNueva: png });
assert.equal(r.codigo, 201); assert.equal(db.usuarios[0].firma_actual_id, 2); assert.equal(db.recepciones[0].firma_id, 1);
await recepcionar(undefined, otroTraslado()); assert.equal(db.recepciones[2].firma_id, 2);
console.log('G–H: actualización crea versión y conserva recepción antigua; confirmación usa última versión OK');
const id = otroTraslado();
await assert.rejects(recepcionar({ autorizarFirma: true, firmaId: 2 }, id), { status: 400 });
db.firmas[1].titular_usuario_id = 99;
await assert.rejects(recepcionar(undefined, id), /no pertenece/); db.firmas[1].titular_usuario_id = 7;
db.usuarios[0].firma_actual_id = 999; await assert.rejects(recepcionar(undefined, id), /no pertenece/); db.usuarios[0].firma_actual_id = 2;
await assert.rejects(recepcionar({}, id), { status: 400 });
console.log('I: firma ajena, ID inválido, ID inyectado y autorización ausente rechazados OK');
const concurrencia = await Promise.allSettled([recepcionar(undefined, id), recepcionar(undefined, id)]);
assert.equal(concurrencia.filter(r => r.status === 'fulfilled').length, 1); assert.equal(db.recepciones.filter(r => r.traslado_id === id).length, 1);
console.log('J: doble recepción serializada (simulación) OK');
for (const tipo of ['Transferencia', 'Envío']) {
  reset(tipo, tipo === 'Envío' ? 4 : null); await recepcionar({ autorizarFirma: true, firmaNueva: png }); assert.equal(db.recepciones.length, 1);
  assert.equal(db.eventos.length, tipo === 'Envío' ? 1 : 0);
}
console.log('K–L: transferencia y envío usan firma OK');
// Soporte requiere autorización explícita; sus escenarios firmados se prueban en constancias.
await assert.rejects(recibirDevolucion({ query() { assert.fail('No debe consultar sin autorización'); } },
  1, 'Disponible', 'Bueno', null, { id: 1 }, '127.0.0.1'), { status: 400 });
console.log('M: Soporte no recibe sin autorización de firma OK');
const fuenteRuta = await fs.readFile(new URL('../src/routes/traslados-respaldo.routes.js', import.meta.url), 'utf8');
assert.match(fuenteRuta, /EXISTS \(SELECT 1 FROM public.equipo_respaldo_recepciones/);
assert.match(fuenteRuta, /firmaRegistrada: t.firma_registrada === true/);
pool.query = async () => filas([{ ...db.traslados[0], estado: 'Recibido', firma_registrada: false,
  recibido_por_nombre_historico: 'Receptor anterior' }]);
r = await api(trasladoRouter, 'get', '/:id');
assert.equal(r.datos.traslado.firmaRegistrada, false);
assert.equal(r.datos.traslado.recibidoPor, 'Receptor anterior');
assert(!firmasRouter.stack.some(l => l.route?.methods.delete));
r = await api(firmasRouter, 'get', '/mi-firma/imagen'); assert.equal(r.codigo, 200); assert(Buffer.isBuffer(r.datos)); assert.equal(r.headers['Content-Type'], 'image/png');
const fuenteFirma = await fs.readFile(new URL('../src/routes/firmas.routes.js', import.meta.url), 'utf8');
assert.match(fuenteFirma, /private, no-store/); assert.match(fuenteFirma, /exigirUsuarioSucursal/);
assert.equal(db.firmas[0].hash_sha256, createHash('sha256').update(db.firmas[0].contenido).digest('hex'));
console.log('N–Q: históricos sin firma, sin DELETE, imagen privada y hash calculado OK');
for (const falloEn of ['INSERT INTO equipo_respaldo_movimientos', 'INSERT INTO ticket_historial', 'INSERT INTO public.equipo_respaldo_constancias']) {
  reset(); const antes = copia(db); fallo = falloEn;
  await assert.rejects(recepcionar({ autorizarFirma: true, firmaNueva: png }), /Fallo simulado/); assert.deepEqual(db, antes);
}
console.log('R: rollback de firma, puntero, evidencia, traslado, equipo y movimiento ante fallos OK');
reset(); db.usuarios[0].dependencia_id = 1; await assert.rejects(recepcionar({ autorizarFirma: true, firmaNueva: png }), { status: 403 });
reset(); db.traslados[0].dependencia_destino_id = 999; await assert.rejects(recepcionar({ autorizarFirma: true, firmaNueva: png }), { status: 404 });
for (const campo of ['estado', 'rol', 'debe_cambiar_password']) {
  reset(); db.usuarios[0][campo] = campo === 'debe_cambiar_password' ? true : 'INVALIDO';
  await assert.rejects(tx(c => bloquearTitular(c, 7)), { status: 403 });
}
reset(); await tx(async c => crearFirma(c, await bloquearTitular(c, 7), png));
db.firmas[0].contenido[0] = 0; await assert.rejects(tx(async c => firmaVigente(c, await bloquearTitular(c, 7))), /no es válida/);
console.log('Seguridad adicional: usuario vigente, sucursal, destino y corrupción OK. No se conectó a PostgreSQL.');
const migracion = await fs.readFile(new URL('../migrations/018_firmas_recepcion_respaldo.sql', import.meta.url), 'utf8');
validarSqlNoDestructivo('018_firmas_recepcion_respaldo.sql', prepararSql(migracion));
assert.match(migracion, /traslado_id BIGINT NOT NULL UNIQUE/);
assert.match(migracion, /firmas_inmutables BEFORE UPDATE OR DELETE/);
assert(!/ON DELETE CASCADE/i.test(migracion));
console.log('Migración 018: validación estática correcta, no ejecutada.');
