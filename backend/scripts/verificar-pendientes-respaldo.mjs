// Desde backend: node scripts/verificar-pendientes-respaldo.mjs --postgres-local
// Fixtures de lectura en PostgreSQL local; siempre ROLLBACK, las secuencias pueden avanzar.
import 'dotenv/config';
import assert from 'node:assert/strict';
import express from 'express';
import { randomUUID } from 'node:crypto';
import pool from '../src/config/database.js';
import router from '../src/routes/equipos-respaldo.routes.js';
import { calcularAntiguedad, consultarPendientes } from '../src/services/pendientes-respaldo.service.js';
assert(process.argv.includes('--postgres-local'));
assert(['localhost','127.0.0.1','::1'].includes(process.env.DB_HOST));
assert(['development','test'].includes(process.env.NODE_ENV));
assert.deepEqual(calcularAntiguedad('2026-10-15T12:00:00Z','2026-10-17T12:00:00Z'),{valor:2,unidad:'dias',texto:'Hace 2 días'});
assert.equal(calcularAntiguedad('2026-10-15T12:00:00Z','2026-10-15T14:00:00Z').texto,'Hace 2 horas');
assert.equal(calcularAntiguedad('2026-10-15T12:00:00Z','2026-10-15T12:01:00Z').texto,'Hace 1 minuto');
assert.equal(calcularAntiguedad(null,new Date()),null);
assert.equal(calcularAntiguedad('invalida',new Date()),null);
assert.equal(calcularAntiguedad('2099-01-01','2026-01-01'),null);
const c=await pool.connect(), original=pool.query;
const one=async(sql,p=[]) => (await c.query(sql,p)).rows[0];
let server;const equipos=[];
try {
  await c.query('BEGIN');await c.query("SET LOCAL lock_timeout='3s'");await c.query("SET LOCAL statement_timeout='15s'");
  const soporte=await one("SELECT id FROM dependencias WHERE tipo='Oficina Central' AND nombre='Soporte' AND activa");
  const sucursal=await one("SELECT id FROM dependencias WHERE tipo='Sucursal' AND activa ORDER BY id LIMIT 1");
  assert(soporte&&sucursal);
  const anterior=await consultarPendientes(c);
  const documentos=await one('SELECT count(*) cantidad FROM equipo_respaldo_constancias');
  async function equipo(estado) {
    const e=await one(`INSERT INTO equipos_respaldo(codigo_bien_uso,tipo_equipo,marca,modelo,estado_fisico,estado)
      VALUES($1,'Notebook','Prueba','Pendientes','Bueno',$2) RETURNING id`,['PEND-'+randomUUID(),estado]);
    equipos.push(e.id);return e.id;
  }
  async function traslado(tipo,estado) {
    const eid=await equipo(estado==='En traslado'?'En traslado':'En uso');
    const pendiente=['Pendiente de aprobación','Aprobado','Rechazado'].includes(estado);
    const aprobado=tipo==='Transferencia'&&['Aprobado','En traslado','Recibido','Cancelado'].includes(estado);
    const t=await one(`INSERT INTO equipo_respaldo_traslados(equipo_id,tipo,estado,dependencia_origen_id,dependencia_destino_id,
      origen_nombre_historico,destino_nombre_historico,motivo,solicitado_por_nombre_historico,fecha_solicitud,
      fecha_salida,despachado_por_nombre_historico,fecha_aprobacion,aprobado_por_nombre_historico,
      fecha_rechazo,rechazado_por_nombre_historico,motivo_rechazo,fecha_recepcion,recibido_por_nombre_historico)
      VALUES($1,$2,$3::varchar,$4,$5,'Origen histórico','Destino histórico','Prueba','Solicitante histórico',NOW()-INTERVAL '2 days',
      CASE WHEN $6 THEN NULL ELSE NOW()-INTERVAL '6 hours' END,CASE WHEN $6 THEN NULL ELSE 'Despachante histórico' END,
      CASE WHEN $7 THEN NOW() END,CASE WHEN $7 THEN 'Aprobador histórico' END,
      CASE WHEN $3::varchar='Rechazado' THEN NOW() END,CASE WHEN $3::varchar='Rechazado' THEN 'Rechazador histórico' END,
      CASE WHEN $3::varchar='Rechazado' THEN 'Motivo rechazo' END,
      CASE WHEN $3::varchar='Recibido' THEN NOW() END,CASE WHEN $3::varchar='Recibido' THEN 'Receptor histórico' END) RETURNING id`,
    [eid,tipo,estado,tipo==='Devolución'?sucursal.id:soporte.id,tipo==='Devolución'?soporte.id:sucursal.id,pendiente,aprobado]);
    return {equipoId:eid,trasladoId:t.id};
  }
  const aprobar=await traslado('Transferencia','Pendiente de aprobación');
  const aprobada=await traslado('Transferencia','Aprobado');
  const devolver=await traslado('Devolución','En traslado');
  const envio=await traslado('Envío','En traslado');
  const transferir=await traslado('Transferencia','En traslado');
  const recibida=await traslado('Envío','Recibido');
  const rechazada=await traslado('Transferencia','Rechazado');
  const cancelada=await traslado('Envío','Cancelado');
  const reparacion=await equipo('En reparación'), sinFecha=await equipo('En reparación');
  await c.query(`INSERT INTO equipo_respaldo_movimientos(equipo_id,tipo_movimiento,estado_anterior,estado_nuevo,created_at,usuario_nombre_historico,observacion)
    VALUES($1,'Cambio de estado','Disponible','En reparación',NOW()-INTERVAL '3 days','Técnico histórico','Observación'),
    ($1,'Cambio de estado','En reparación','En reparación',NOW(),'Otro actor','No es entrada')`,[reparacion]);
  const actual=await consultarPendientes(c);
  const propios=actual.items.filter(i=>equipos.includes(i.equipoId));
  assert.equal(propios.length,6);assert.equal(new Set(propios.map(i=>i.equipoId)).size,6);
  for(const [obj,categoria]of [[aprobar,'POR_APROBAR'],[devolver,'POR_RECIBIR'],[envio,'EN_TRANSITO'],[transferir,'EN_TRANSITO']]) {
    const item=propios.find(i=>i.trasladoId===obj.trasladoId);assert.equal(item.categoria,categoria);
    assert.equal(item.antiguedad.texto,categoria==='POR_APROBAR'?'Hace 2 días':'Hace 6 horas');
    assert.equal(item.origen,'Origen histórico');
  }
  for(const t of [aprobada,recibida,rechazada,cancelada])assert(!propios.some(i=>i.trasladoId===t.trasladoId));
  const rep=propios.find(i=>i.equipoId===reparacion);
  assert.equal(rep.categoria,'EN_REPARACION');assert.equal(rep.responsable,'Técnico histórico');assert.equal(rep.antiguedad.texto,'Hace 3 días');
  assert.equal(propios.find(i=>i.equipoId===sinFecha).antiguedad,null);
  assert.equal(actual.resumen.totalAtencion,anterior.resumen.totalAtencion+6);
  for(const [k,n]of Object.entries({porAprobar:1,porRecibir:1,enTransito:2,enReparacion:2}))assert.equal(actual.resumen[k],anterior.resumen[k]+n);
  let consultas=0;
  pool.query=async(sql,p)=>{assert(/^\s*WITH\b/.test(sql),'El endpoint solo lee');consultas++;return c.query(sql,p);};
  const app=express();app.use((req,res,next)=>{const rol=req.headers['x-rol-prueba'];if(rol)req.session={usuario:{rol,estado:'ACTIVO',debeCambiarPassword:false}};next();});
  app.use('/api/equipos-respaldo',router);server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  for(const [rol,codigo]of [[null,401],['USUARIO',403],['ADMINISTRADOR',200],['ADMINISTRADOR',200]]){
    consultas=0;const r=await fetch(`http://127.0.0.1:${server.address().port}/api/equipos-respaldo/pendientes`,{headers:rol?{'x-rol-prueba':rol}:{}});
    assert.equal(r.status,codigo);assert.equal(consultas,codigo===200?1:0);
    if(codigo===200){assert.match(r.headers.get('cache-control'),/no-store/);assert.deepEqual((await r.json()).resumen,actual.resumen);}
  }
  assert.deepEqual(await one('SELECT count(*) cantidad FROM equipo_respaldo_constancias'),documentos);
  console.log('A–M OK: 4 categorías excluyentes, aprobadas/terminadas excluidas, reparación por transición real, fecha ausente, antigüedad, HTTP 401/403/200, una consulta y ninguna constancia emitida.');
} finally {
  pool.query=original;if(server)await new Promise(r=>server.close(r));
  try{await c.query('ROLLBACK');assert.equal((await c.query('SELECT id FROM equipos_respaldo WHERE id=ANY($1::bigint[])',[equipos])).rowCount,0);}
  finally{c.release();await pool.end();}
  console.log('N: rollback verificado; no quedaron fixtures.');
}
