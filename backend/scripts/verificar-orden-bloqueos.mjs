// Sin argumentos: validación estructural. --postgres-local: solo SELECT/locks y ROLLBACK.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import pool from '../src/config/database.js';
import { bloquearUsuarioDespacho, bloquearTitular } from '../src/services/firmas.service.js';
import { iniciarTraslado, obtenerPersonalLogisticaActivo } from '../src/services/traslados-respaldo.service.js';
import { iniciarDevolucion } from '../src/services/devoluciones-respaldo.service.js';
import { despacharTransferencia } from '../src/services/transferencias-respaldo.service.js';

const detenido = new Error('Fin de inspección');
for (const ejecutar of [
  c => iniciarTraslado(c, {}, 1, null, '', null, { id: 1 }, 1),
  c => iniciarDevolucion(c, 1, '', null, { id: 1 }, '', 1),
  c => despacharTransferencia(c, 1, 1, 1)
]) {
  let primera;
  await assert.rejects(ejecutar({ query(sql) { primera = sql; throw detenido; } }), e => e === detenido);
  assert.match(primera, /FROM public.usuarios WHERE id = \$1 FOR SHARE/);
}
const leer = p => fs.readFile(new URL('../src/' + p, import.meta.url), 'utf8');
const rutas = await leer('routes/equipos-respaldo.routes.js');
for (const ruta of ['/:id/enviar', '/:id/enviar-ticket']) {
  const inicio = rutas.indexOf('router.post("' + ruta + '"');
  const fin = rutas.indexOf('router.post(', inicio + 1);
  const cuerpo = rutas.slice(inicio, fin < 0 ? undefined : fin);
  const lock = cuerpo.indexOf('await bloquearUsuarioDespacho(');
  assert(lock >= 0 && lock < cuerpo.indexOf('await consultarEquipo('));
  assert(lock < cuerpo.indexOf('FOR UPDATE')); // también antes del ticket.
}
const firmas = await leer('routes/firmas.routes.js');
assert(firmas.indexOf('await bloquearTitular(') < firmas.indexOf('await accion('));
assert.match(firmas, /FROM public.personal_logistica WHERE id = \$1 FOR UPDATE/);
const movil = await leer('services/firma-movil.service.js');
for (const nombre of ['generarRegistro', 'tokenPropio']) {
  const inicio = movil.indexOf('function ' + nombre + '(');
  const fin = movil.indexOf('\n}', inicio);
  const cuerpo = movil.slice(inicio, fin);
  assert(cuerpo.indexOf('await bloquearTitular(') < cuerpo.indexOf('await bloquearPersona('));
}
console.log('Estructura: 3 servicios y 2 rutas bloquean usuario primero; firmas/QR conservan usuario antes de Logística.');

if (process.argv.includes('--postgres-local')) {
  assert(['localhost', '127.0.0.1', '::1'].includes(process.env.DB_HOST), 'Solo se admite PostgreSQL local explícito.');
  const pausa = ms => new Promise(r => setTimeout(r, ms));
  const a = await pool.connect(), b = await pool.connect(), inspector = await pool.connect();
  try {
    const u = (await inspector.query("SELECT id FROM public.usuarios WHERE rol IN ('ADMINISTRADOR','ADMINISTRADOR') AND estado = 'ACTIVO' AND debe_cambiar_password = FALSE ORDER BY id LIMIT 1")).rows[0];
    const p = (await inspector.query('SELECT id FROM public.personal_logistica WHERE activo = TRUE ORDER BY id LIMIT 1')).rows[0];
    assert(u && p, 'Se requiere un usuario administrativo habilitado y una persona activa; no se crearán datos.');
    const pidA = (await a.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
    const pidB = (await b.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
    async function esperarBloqueo(pid, bloqueador) {
      for (let i = 0; i < 60; i++) {
        const r = await inspector.query('SELECT pg_blocking_pids($1) AS bloqueadores', [pid]);
        if (r.rows[0].bloqueadores.includes(bloqueador)) return;
        await pausa(25);
      }
      assert.fail('No se observó la contención esperada.');
    }
    for (const primeroDespacho of [true, false]) {
      for (const c of [a, b]) {
        await c.query('BEGIN');
        await c.query("SET LOCAL lock_timeout = '5s'");
        await c.query("SET LOCAL statement_timeout = '8s'");
      }
      let pendiente;
      if (primeroDespacho) {
        await bloquearUsuarioDespacho(a, u.id);
        pendiente = bloquearTitular(b, u.id, true); pendiente.catch(() => {});
        await esperarBloqueo(pidB, pidA);
        await obtenerPersonalLogisticaActivo(a, p.id);
        await a.query('ROLLBACK');
        await pendiente;
        await b.query('SELECT id FROM public.personal_logistica WHERE id = $1 FOR UPDATE', [p.id]);
        await b.query('ROLLBACK');
      } else {
        await bloquearTitular(b, u.id, true);
        pendiente = bloquearUsuarioDespacho(a, u.id); pendiente.catch(() => {});
        await esperarBloqueo(pidA, pidB);
        await b.query('SELECT id FROM public.personal_logistica WHERE id = $1 FOR UPDATE', [p.id]);
        await b.query('ROLLBACK');
        await pendiente;
        await obtenerPersonalLogisticaActivo(a, p.id);
        await a.query('ROLLBACK');
      }
      console.log('PostgreSQL local: ' + (primeroDespacho ? 'despacho primero' : 'firma primero') + ', espera observada, ambas transacciones terminan sin deadlock. ROLLBACK.');
    }
  } finally {
    await Promise.allSettled([a.query('ROLLBACK'), b.query('ROLLBACK')]);
    a.release(); b.release(); inspector.release(); await pool.end();
  }
} else {
  await pool.end();
  console.log('Sin conexión a PostgreSQL. Use --postgres-local desde backend para probar contención real sin escrituras.');
}
