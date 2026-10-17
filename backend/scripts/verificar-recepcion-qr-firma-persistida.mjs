// Ejecutar desde backend: node scripts/verificar-recepcion-qr-firma-persistida.mjs --postgres-local
// Servicios reales y PostgreSQL local. Todas las escrituras terminan en ROLLBACK.
// Las secuencias pueden avanzar; no se restablecen ni se eliminan históricos.
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PNG } from 'pngjs';
import pool from '../src/config/database.js';
import { iniciarTraslado } from '../src/services/traslados-respaldo.service.js';
import { generarToken, enviarMovil, confirmarMovil } from '../src/services/firma-movil.service.js';
import { recibirEnSucursal } from '../src/services/recepciones-respaldo.service.js';
import { imagenConstancia } from '../src/services/constancias-respaldo.service.js';
import router from '../src/routes/constancias-respaldo.routes.js';

assert(process.argv.includes('--postgres-local'), 'Requiere --postgres-local explícito.');
assert(['localhost', '127.0.0.1', '::1'].includes(process.env.DB_HOST), 'Solo BD local.');
assert(['development', 'test'].includes(process.env.NODE_ENV), 'Solo development/test.');
const c = await pool.connect();
const originalConnect = pool.connect;
const one = async (sql, params = []) => (await c.query(sql, params)).rows[0];
const iguales = (a, b) => assert.equal(String(a), String(b));
const dto = u => ({ id: u.id, rol: u.rol, nombreCompleto: u.nombre_completo,
  cedula: u.cedula, dependenciaId: u.dependencia_id,
  tipoDependencia: 'Sucursal', dependenciaActiva: true });
function captura(offset) {
  const png = new PNG({ width: 400, height: 160 });
  png.data.fill(255);
  for (let x = 30; x < 350; x++) {
    const y = 70 + offset + Math.round(20 * Math.sin(x / 17));
    for (let dy = 0; dy < 3; dy++) png.data.fill(0, ((y + dy) * 400 + x) * 4, ((y + dy) * 400 + x) * 4 + 3);
  }
  return 'data:image/png;base64,' + PNG.sync.write(png).toString('base64');
}
// Invoca el handler privado real con usuario ya autenticado, sin abrir servidor.
// La autorización del servicio se mantiene; el login HTTP lo cubren las regresiones.
async function imagenPrivada(trasladoId, constanciaId, usuario) {
  const handler = router.stack.find(s => s.route?.path === '/:constanciaId/firmas/:puesto').route.stack[0].handle;
  let imagen;
  const res = { type(tipo) { assert.equal(tipo, 'png'); return this; },
    send(valor) { imagen = valor; return this; },
    status(codigo) { throw new Error('Endpoint privado: ' + codigo); } };
  await handler({ params: { id: trasladoId, constanciaId, puesto: 'receptor' }, usuario }, res);
  assert(Buffer.isBuffer(imagen));
  return imagen;
}
let receptor, firmaAnterior, marcador;
try {
  await c.query('BEGIN');
  await c.query("SET LOCAL lock_timeout = '3s'");
  await c.query("SET LOCAL statement_timeout = '15s'");
  pool.connect = async () => ({ query: c.query.bind(c), release() {} });

  // Inspección de datos ya confirmados: no confundir rollback con prueba de COMMIT.
  const real = await one(`SELECT t.id traslado_id, r.id recepcion_id, r.firma_id,
    r.recibido_por_id, f.titular_usuario_id, k.id token_id, k.estado,
    k.firma_temporal IS NULL temporal_limpia, d.id constancia_id, d.firma_receptor_id,
    u.firma_actual_id
    FROM firma_registro_tokens k
    JOIN equipo_respaldo_traslados t ON t.id=k.traslado_id
    LEFT JOIN equipo_respaldo_recepciones r ON r.traslado_id=t.id
    LEFT JOIN firmas f ON f.id=r.firma_id
    LEFT JOIN usuarios u ON u.id=r.recibido_por_id
    LEFT JOIN equipo_respaldo_constancias d ON d.traslado_id=t.id AND d.etapa='RECEPCION'
    WHERE k.proposito='REGISTRO_FIRMA_RECEPCION' AND k.estado='CONSUMIDO'
    ORDER BY k.fecha_consumo DESC LIMIT 1`);
  if (real) {
    assert(real.recepcion_id && real.firma_id && real.constancia_id);
    iguales(real.recibido_por_id, real.titular_usuario_id);
    iguales(real.firma_id, real.firma_receptor_id);
    assert(real.temporal_limpia);
    const u = dto(await one('SELECT * FROM usuarios WHERE id=$1', [real.recibido_por_id]));
    const bytes = await imagenPrivada(real.traslado_id, real.constancia_id, u);
    assert(bytes.equals((await one('SELECT contenido FROM firmas WHERE id=$1', [real.firma_id])).contenido));
    console.log('Recepción QR confirmada previamente; imagen privada íntegra:', JSON.stringify(real));
  } else console.log('Sin QR confirmado previo: se ejecutará únicamente escenario con rollback.');

  receptor = await one(`SELECT u.* FROM usuarios u JOIN dependencias d ON d.id=u.dependencia_id
    WHERE u.rol='USUARIO' AND u.estado='ACTIVO' AND NOT u.debe_cambiar_password
    AND d.tipo='Sucursal' AND d.activa AND u.firma_actual_id IS NOT NULL ORDER BY u.id LIMIT 1`);
  const soporte = await one(`SELECT * FROM usuarios WHERE rol IN ('ADMINISTRADOR','ADMINISTRADOR')
    AND estado='ACTIVO' AND NOT debe_cambiar_password ORDER BY id LIMIT 1`);
  const origen = await one("SELECT * FROM dependencias WHERE tipo='Oficina Central' AND nombre='Soporte' AND activa LIMIT 1");
  const logistica = await one('SELECT id FROM personal_logistica WHERE activo ORDER BY id LIMIT 1');
  assert(receptor && soporte && origen && logistica, 'Faltan actores locales activos para la prueba.');
  firmaAnterior = receptor.firma_actual_id;
  const usuario = dto(receptor);
  const historicos = (await c.query('SELECT id,firma_receptor_id FROM equipo_respaldo_constancias ORDER BY id')).rows;
  marcador = 'QR-VERIFY-' + randomUUID();
  let contador = 0;
  async function traslado() {
    const equipo = await one(`INSERT INTO equipos_respaldo
      (codigo_bien_uso,tipo_equipo,marca,modelo,estado_fisico,ubicacion_actual,dependencia_actual_id)
      VALUES ($1,'Notebook','PRUEBA','ROLLBACK','Bueno',$2,$3) RETURNING *`,
    [marcador + '-' + (++contador), origen.nombre, origen.id]);
    return iniciarTraslado(c, equipo, receptor.dependencia_id, null, 'Verificación QR', null, dto(soporte), logistica.id);
  }
  async function qr(offset) {
    const t = await traslado();
    const sesion = randomUUID();
    const token = await generarToken(c, receptor.id, sesion, t.id);
    await enviarMovil(c, new URL(token.url).hash.slice(1), { firmaNueva: captura(offset) });
    const temporal = await one('SELECT * FROM firma_registro_tokens WHERE id=$1', [token.id]);
    assert.equal(temporal.estado, 'FIRMA_RECIBIDA');
    assert(Buffer.isBuffer(temporal.firma_temporal));
    await confirmarMovil(c, receptor.id, sesion, t.id, { autorizarFirma: true, tokenId: token.id }, '127.0.0.1');
    const r = await one('SELECT * FROM equipo_respaldo_recepciones WHERE traslado_id=$1', [t.id]);
    assert(r.firma_id && r.firma_autorizada_en && r.fecha_recepcion && r.recibido_por_nombre_historico && r.dependencia_nombre_historico);
    iguales(r.recibido_por_id, receptor.id);
    iguales(r.firma_autorizada_por_id, receptor.id);
    iguales(r.dependencia_id, receptor.dependencia_id);
    assert.equal(r.metodo, 'FIRMA_REGISTRADA');
    const f = await one('SELECT * FROM firmas WHERE id=$1', [r.firma_id]);
    iguales(f.titular_usuario_id, receptor.id);
    assert.equal(f.titular_tipo, 'USUARIO');
    assert.equal(f.tipo_mime, 'image/png');
    assert(f.contenido.equals(temporal.firma_temporal));
    iguales((await one('SELECT firma_actual_id FROM usuarios WHERE id=$1', [receptor.id])).firma_actual_id, f.id);
    assert.equal((await one('SELECT estado FROM equipo_respaldo_traslados WHERE id=$1', [t.id])).estado, 'Recibido');
    assert.equal((await one('SELECT estado FROM equipos_respaldo WHERE id=$1', [t.equipo_id])).estado, 'En uso');
    const d = await one("SELECT * FROM equipo_respaldo_constancias WHERE traslado_id=$1 AND etapa='RECEPCION'", [t.id]);
    iguales(d.firma_receptor_id, f.id);
    const final = await one('SELECT * FROM firma_registro_tokens WHERE id=$1', [token.id]);
    assert.equal(final.estado, 'CONSUMIDO');
    assert(final.fecha_consumo);
    for (const campo of ['firma_temporal','tipo_mime','tamano_bytes','ancho','alto','hash_sha256']) assert.equal(final[campo], null);
    assert((await imagenPrivada(t.id, d.id, usuario)).equals(f.contenido));
    return { t, d, f };
  }
  const primero = await qr(0);
  assert.notEqual(String(primero.f.id), String(firmaAnterior));
  const registrado = await traslado();
  await recibirEnSucursal(c, registrado.id, receptor.id, { autorizarFirma: true }, '127.0.0.1');
  const evidencia = await one('SELECT firma_id FROM equipo_respaldo_recepciones WHERE traslado_id=$1', [registrado.id]);
  iguales(evidencia.firma_id, primero.f.id);
  // La recepción sin QR también debe haber emitido el documento por sí misma.
  const documento = await one("SELECT * FROM equipo_respaldo_constancias WHERE traslado_id=$1 AND etapa='RECEPCION'", [registrado.id]);
  assert(documento, 'La recepción sin QR debe emitir automáticamente.');
  iguales(documento.firma_receptor_id, primero.f.id);
  assert((await imagenPrivada(registrado.id, documento.id, usuario)).equals(primero.f.contenido));
  const segundo = await qr(12);
  assert.notEqual(String(segundo.f.id), String(primero.f.id));
  assert((await imagenConstancia(c, primero.t.id, primero.d.id, 'receptor', usuario)).equals(primero.f.contenido));
  assert((await imagenPrivada(registrado.id, documento.id, usuario)).equals(primero.f.contenido));
  if (historicos.length) assert.deepEqual((await c.query('SELECT id,firma_receptor_id FROM equipo_respaldo_constancias WHERE id=ANY($1::bigint[]) ORDER BY id', [historicos.map(h => h.id)])).rows, historicos);
  console.log('A–G OK: temporal, definitiva, evidencia, consumo, constancia, imagen privada y versiones históricas. Firma registrada reutilizada; QR posterior crea nueva versión.');
} finally {
  pool.connect = originalConnect;
  try {
    await c.query('ROLLBACK');
    if (receptor) iguales((await one('SELECT firma_actual_id FROM usuarios WHERE id=$1', [receptor.id])).firma_actual_id, firmaAnterior);
    if (marcador) assert.equal((await c.query('SELECT id FROM equipos_respaldo WHERE codigo_bien_uso LIKE $1', [marcador + '%'])).rowCount, 0);
    console.log('ROLLBACK verificado: sin equipos de prueba persistidos y firma actual original restaurada.');
  } finally { c.release(); await pool.end(); }
}
