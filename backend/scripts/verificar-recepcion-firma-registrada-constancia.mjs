// Desde backend, --postgres-local. Ruta real; transacciones de la ruta aisladas en SAVEPOINT.
// El BEGIN exterior siempre termina en ROLLBACK. No regulariza históricos.
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pool from '../src/config/database.js';
import router from '../src/routes/traslados-respaldo.routes.js';
import { iniciarTraslado } from '../src/services/traslados-respaldo.service.js';
import { emitirConstancia } from '../src/services/constancias-respaldo.service.js';
assert(process.argv.includes('--postgres-local'));
assert(['localhost','127.0.0.1','::1'].includes(process.env.DB_HOST));
assert(['development','test'].includes(process.env.NODE_ENV));
const c=await pool.connect(), conectar=pool.connect;
const one=async(sql,p=[]) => (await c.query(sql,p)).rows[0];
const equipoIds=[];
let fallar=false;
try {
  await c.query('BEGIN'); await c.query("SET LOCAL lock_timeout='3s'");
  await c.query("SET LOCAL statement_timeout='15s'");
  const caso29=async()=> (await c.query(`SELECT t.estado,r.id recepcion,r.firma_id,c.id constancia,c.etapa
    FROM equipo_respaldo_traslados t LEFT JOIN equipo_respaldo_recepciones r ON r.traslado_id=t.id
    LEFT JOIN equipo_respaldo_constancias c ON c.traslado_id=t.id WHERE t.id=29 ORDER BY c.id`)).rows;
  const historico=await caso29();
  const u=await one(`SELECT u.* FROM usuarios u JOIN dependencias d ON d.id=u.dependencia_id
    WHERE u.rol='USUARIO' AND u.estado='ACTIVO' AND NOT u.debe_cambiar_password AND d.activa AND d.tipo='Sucursal'
    AND u.firma_actual_id IS NOT NULL ORDER BY u.id LIMIT 1`);
  const s=await one("SELECT * FROM usuarios WHERE rol IN ('ADMINISTRADOR','ADMINISTRADOR') AND estado='ACTIVO' AND NOT debe_cambiar_password ORDER BY id LIMIT 1");
  const d=await one("SELECT id FROM dependencias WHERE tipo='Oficina Central' AND nombre='Soporte' AND activa");
  const l=await one('SELECT id FROM personal_logistica WHERE activo ORDER BY id LIMIT 1');
  assert(u&&s&&d&&l,'Faltan actores locales activos');
  const actor={id:s.id,rol:s.rol,nombreCompleto:s.nombre_completo,cedula:s.cedula};
  async function preparar() {
    const e=await one(`INSERT INTO equipos_respaldo(codigo_bien_uso,tipo_equipo,marca,modelo,estado_fisico,dependencia_actual_id)
      VALUES($1,'Notebook','TEST','ROLLBACK','Bueno',$2) RETURNING *`,['RECEP-'+randomUUID(),d.id]);
    equipoIds.push(e.id);
    const t=await iniciarTraslado(c,e,u.dependencia_id,null,'Prueba documental',null,actor,l.id);
    const salida=await emitirConstancia(c,t.id,'SALIDA',actor);
    return {t,salida};
  }
  pool.connect=async()=>({release(){},query:async(sql,p)=>{
    if(sql==='BEGIN') return c.query('SAVEPOINT operacion');
    if(sql==='COMMIT') return c.query('RELEASE SAVEPOINT operacion');
    if(sql==='ROLLBACK') {await c.query('ROLLBACK TO SAVEPOINT operacion');return c.query('RELEASE SAVEPOINT operacion');}
    if(fallar&&sql.includes('INSERT INTO public.equipo_respaldo_constancias')) throw new Error('Fallo documental controlado');
    return c.query(sql,p);
  }});
  const handler=router.stack.find(x=>x.route?.path==='/:id/recepcionar').route.stack[0].handle;
  async function recibir(id,body) {
    const res={codigo:200,status(n){this.codigo=n;return this;},json(v){this.datos=v;}};
    await handler({params:{id},usuario:{id:u.id,rol:'USUARIO'},body,ip:'127.0.0.1'},res,e=>{throw e;});
    return res;
  }
  for(const manual of [false,true]) {
    const {t,salida}=await preparar();
    const body=manual?{metodoRecepcion:'FIRMA_MANUAL',confirmarFirmaManual:true}:{autorizarFirma:true};
    assert.equal((await recibir(t.id,body)).codigo,200);
    const r=await one('SELECT * FROM equipo_respaldo_recepciones WHERE traslado_id=$1',[t.id]);
    const doc=await one("SELECT * FROM equipo_respaldo_constancias WHERE traslado_id=$1 AND etapa='RECEPCION'",[t.id]);
    assert(r&&doc);
    assert.equal(r.firma_id,manual?null:u.firma_actual_id);
    assert.equal(doc.firma_receptor_id,r.firma_id);
    assert.equal(doc.datos_historicos.metodo_recepcion,manual?'FIRMA_MANUAL':'FIRMA_REGISTRADA');
    assert.equal((await one('SELECT estado FROM equipo_respaldo_traslados WHERE id=$1',[t.id])).estado,'Recibido');
    assert.equal((await one('SELECT estado FROM equipos_respaldo WHERE id=$1',[t.equipo_id])).estado,'En uso');
    assert.equal((await c.query("SELECT id FROM equipo_respaldo_movimientos WHERE traslado_id=$1 AND tipo_movimiento='Recepción'",[t.id])).rowCount,1);
    assert.deepEqual(await one('SELECT * FROM equipo_respaldo_constancias WHERE id=$1',[salida.id]),salida);
    assert.equal((await recibir(t.id,body)).codigo,409);
    assert.equal((await c.query("SELECT id FROM equipo_respaldo_constancias WHERE traslado_id=$1 AND etapa='RECEPCION'",[t.id])).rowCount,1);
    console.log((manual?'Manual sin imagen':'Firma registrada exacta')+': recepción automática, estados, movimiento, SALIDA intacta y reintento 409 OK.');
  }
  const {t}=await preparar();
  const estadoAntes=await one('SELECT * FROM equipo_respaldo_traslados WHERE id=$1',[t.id]);
  const equipoAntes=await one('SELECT * FROM equipos_respaldo WHERE id=$1',[t.equipo_id]);
  const movAntes=(await c.query('SELECT * FROM equipo_respaldo_movimientos WHERE traslado_id=$1',[t.id])).rows;
  fallar=true;
  await assert.rejects(recibir(t.id,{autorizarFirma:true}),/Fallo documental controlado/);
  fallar=false;
  assert.deepEqual(await one('SELECT * FROM equipo_respaldo_traslados WHERE id=$1',[t.id]),estadoAntes);
  assert.deepEqual(await one('SELECT * FROM equipos_respaldo WHERE id=$1',[t.equipo_id]),equipoAntes);
  assert.deepEqual((await c.query('SELECT * FROM equipo_respaldo_movimientos WHERE traslado_id=$1',[t.id])).rows,movAntes);
  assert.equal((await c.query('SELECT id FROM equipo_respaldo_recepciones WHERE traslado_id=$1',[t.id])).rowCount,0);
  assert.equal((await c.query("SELECT id FROM equipo_respaldo_constancias WHERE traslado_id=$1 AND etapa='RECEPCION'",[t.id])).rowCount,0);
  assert.deepEqual(await caso29(),historico);
  console.log('Fallo de emisión: rollback de recepción, traslado, equipo y movimiento OK. Caso 29 intacto:',JSON.stringify(historico));
} finally {
  pool.connect=conectar;
  try {await c.query('ROLLBACK');assert.equal((await c.query('SELECT id FROM equipos_respaldo WHERE id=ANY($1::bigint[])',[equipoIds])).rowCount,0);}
  finally {c.release();await pool.end();}
  console.log('Rollback exterior verificado: sin fixtures persistidos (las secuencias pueden avanzar).');
}
