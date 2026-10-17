// Desde backend: node scripts/verificar-historial-equipos-respaldo.mjs --postgres-local
// Prueba del modelo de lectura y endpoint real con fixtures SQL; no prueba los comandos de negocio.
// Todo fixture termina en ROLLBACK. Las secuencias pueden avanzar.
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import express from 'express';
import pool from '../src/config/database.js';
import router from '../src/routes/equipos-respaldo.routes.js';
import { emitirConstancia } from '../src/services/constancias-respaldo.service.js';
assert(process.argv.includes('--postgres-local'));
assert(['localhost','127.0.0.1','::1'].includes(process.env.DB_HOST));
assert(['development','test'].includes(process.env.NODE_ENV));
const c = await pool.connect(), originalQuery = pool.query;
const one = async (sql, args = []) => (await c.query(sql, args)).rows[0];
let server, equipoId;
try {
  await c.query('BEGIN');
  await c.query("SET LOCAL lock_timeout='3s'");
  await c.query("SET LOCAL statement_timeout='15s'");
  const usuario = await one("SELECT * FROM usuarios WHERE rol IN ('ADMINISTRADOR','ADMINISTRADOR') AND estado='ACTIVO' LIMIT 1");
  const deps = (await c.query('SELECT id FROM dependencias ORDER BY id LIMIT 2')).rows;
  assert(usuario && deps.length === 2, 'Faltan datos locales base.');
  const equipo = await one(`INSERT INTO equipos_respaldo(codigo_bien_uso,tipo_equipo,marca,modelo,estado_fisico,
    registrado_por_id,registrado_por_nombre_historico) VALUES($1,'Notebook','Prueba','Rollback','Bueno',$2,'Registrador histórico') RETURNING *`,
  ['HIST-' + randomUUID(), usuario.id]);
  equipoId = equipo.id;
  async function traslado(tipo) {
    return one(`INSERT INTO equipo_respaldo_traslados(equipo_id,tipo,estado,dependencia_origen_id,origen_nombre_historico,
      dependencia_destino_id,destino_nombre_historico,motivo,solicitado_por_id,solicitado_por_nombre_historico,
      despachado_por_id,despachado_por_nombre_historico,recibido_por_id,recibido_por_nombre_historico,fecha_recepcion,
      aprobado_por_id,aprobado_por_nombre_historico,fecha_aprobacion)
      VALUES($1,$2,'Recibido',$3,'Origen histórico',$4,'Destino histórico','Motivo del traslado',$5,'Solicitante histórico',
      $5,'Despachante histórico',$5,'Receptor histórico',NOW(),$5,'Aprobador histórico',NOW()) RETURNING *`,
    [equipo.id,tipo,deps[0].id,deps[1].id,usuario.id]);
  }
  const t = await traslado('Transferencia'), sinDocumento = await traslado('Envío');
  await c.query(`INSERT INTO equipo_respaldo_recepciones(traslado_id,firma_id,recibido_por_id,recibido_por_nombre_historico,
    dependencia_id,dependencia_nombre_historico,metodo,firma_autorizada_por_id)
    VALUES($1,NULL,$2,'Receptor histórico',$3,'Destino histórico','FIRMA_MANUAL',$2)`,[t.id,usuario.id,deps[1].id]);
  const actor = { id: usuario.id, rol: 'ADMINISTRADOR', nombreCompleto: 'Emisor de prueba' };
  const salida = await emitirConstancia(c,t.id,'SALIDA',actor);
  const recepcion = await emitirConstancia(c,t.id,'RECEPCION',actor);
  const casos = [
    ['Registro',null,'Disponible',null],['Envío','Disponible','En traslado',sinDocumento.id],
    ['Recepción','En traslado','En uso',t.id],['Devolución iniciada','En uso','En traslado',t.id],
    ['Transferencia solicitada','En uso','En uso',t.id],['Transferencia aprobada','En uso','En uso',t.id],
    ['Transferencia rechazada','En uso','En uso',t.id],['Transferencia despachada','En uso','En traslado',t.id],
    ['Transferencia recibida','En traslado','En uso',t.id],['Cambio de estado','Disponible','En reparación',null],
    ['Devolución','En reparación','Disponible',null],['Cambio de estado','Disponible','Baja',null]
  ];
  const ids = [];
  for (const [tipo,antes,despues,tid] of casos) {
    ids.push((await one(`INSERT INTO equipo_respaldo_movimientos(equipo_id,tipo_movimiento,estado_anterior,estado_nuevo,
      traslado_id,usuario_id,usuario_nombre_historico,motivo,observacion,ticket_relacionado)
      VALUES($1,$2,$3,$4,$5,$6,'Actor histórico','Motivo independiente','Observación independiente','TICKET-HIST') RETURNING id`,
    [equipo.id,tipo,antes,despues,tid,usuario.id])).id);
  }
  const antes = await one('SELECT count(*) n FROM equipo_respaldo_constancias');
  await c.query('UPDATE equipo_respaldo_movimientos SET usuario_nombre_historico=NULL WHERE id=$1',[ids[0]]);
  await c.query("UPDATE equipos_respaldo SET diagnostico_baja='Diagnóstico conservado', autorizado_por_baja='Autorización histórica' WHERE id=$1",[equipo.id]);
  let consultas = 0;
  pool.query = async (sql,args) => {
    assert(/^\s*SELECT\b/i.test(sql), 'Consultar historial no puede escribir.');
    consultas++;
    return c.query(sql,args);
  };
  const app = express();
  app.use((req,res,next) => {
    const rol = req.headers['x-test-rol'];
    if (rol) req.session = { usuario: { id: usuario.id, rol, estado: 'ACTIVO', debeCambiarPassword: false } };
    next();
  });
  app.use('/api/equipos-respaldo',router);
  server = app.listen(0,'127.0.0.1');
  await new Promise(resolve => server.once('listening',resolve));
  const url = `http://127.0.0.1:${server.address().port}/api/equipos-respaldo/${equipo.id}/movimientos`;
  for (const [rol,codigo] of [[null,401],['USUARIO',403],['ADMINISTRADOR',200],['ADMINISTRADOR',200]]) {
    consultas = 0;
    const response = await fetch(url,{headers: rol ? {'x-test-rol':rol} : {}});
    assert.equal(response.status,codigo);
    if (codigo !== 200) { assert.equal(consultas,0); continue; }
    const body = await response.json();
    assert.equal(consultas,2,'Dos SELECT, sin N+1');
    assert.equal(body.equipo.registradoPorNombre,'Registrador histórico');
    assert.deepEqual(body.movimientos.map(m=>m.id),[...ids].reverse());
    assert.equal(body.movimientos.length,casos.length);
    for (const m of body.movimientos) {
      const nombre = m.tipo === 'Registro' ? 'Registrador histórico' : 'Actor histórico';
      assert.equal(m.actor.nombre,nombre);
      assert.equal(m.usuarioNombre,nombre);
      if(m.estadoNuevo === 'Baja') assert.equal(m.baja.diagnostico,'Diagnóstico conservado');
      assert.equal(m.motivo,'Motivo independiente');
      assert.equal(m.observacion,'Observación independiente');
      if (m.trasladoId === t.id) {
        assert.equal(m.traslado.origen.nombre,'Origen histórico');
        assert.equal(m.traslado.solicitadoPor.nombre,'Solicitante histórico');
        assert.equal(m.traslado.aprobadoPor.nombre,'Aprobador histórico');
        assert.equal(m.traslado.despachadoPor.nombre,'Despachante histórico');
        assert.equal(m.traslado.recibidoPor.nombre,'Receptor histórico');
        assert.equal(m.traslado.ticket.numero,'TICKET-HIST');
        assert.equal(m.recepcion.metodo,'FIRMA_MANUAL');
        assert.deepEqual(m.constancias,{salida:{id:Number(salida.id)},recepcion:{id:Number(recepcion.id)}});
      } else {
        assert.deepEqual(m.constancias,{salida:null,recepcion:null});
        assert.equal(m.recepcion,null);
        if (!m.trasladoId) assert.equal(m.traslado,null);
      }
    }
    assert(!JSON.stringify(body).includes('contenido'));
  }
  assert.deepEqual(await one('SELECT count(*) n FROM equipo_respaldo_constancias'),antes);
  console.log('A–N OK: tipos, históricos incompletos, orden, una fila/evento, actores congelados, documentos por ID, motivo + observación, sin escrituras y dos SELECT. HTTP 401/403/200 OK.');
} finally {
  pool.query = originalQuery;
  if(server) await new Promise(resolve=>server.close(resolve));
  try {
    await c.query('ROLLBACK');
    if(equipoId) assert.equal((await c.query('SELECT id FROM equipos_respaldo WHERE id=$1',[equipoId])).rowCount,0);
  } finally { c.release(); await pool.end(); }
  console.log('ROLLBACK: fixtures no persistidos.');
}
