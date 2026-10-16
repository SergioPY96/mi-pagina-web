// Servicios y rutas reales, persistencia simulada. No conecta a PostgreSQL.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import pool from '../src/config/database.js';
import router from '../src/routes/traslados-respaldo.routes.js';
import { iniciarTraslado } from '../src/services/traslados-respaldo.service.js';
import { iniciarDevolucion } from '../src/services/devoluciones-respaldo.service.js';
import { solicitarTransferencia, decidirTransferencia, despacharTransferencia } from '../src/services/transferencias-respaldo.service.js';

const usuario = { id: 7, rol: 'USUARIO', dependenciaId: 18, nombreCompleto: 'Sucursal' };
const soporte = { ...usuario, rol: 'ADMINISTRADOR' };
let persona = { id: 1, nombre: 'Diego Sanchez', activo: true };
let traslado;
let equipo;
let escrituras;
function reset() {
  persona = { id: 1, nombre: 'Diego Sanchez', activo: true };
  equipo = { id: 3, estado: 'En uso', dependencia_actual_id: 18, ubicacion_actual: 'Sucursal 18' };
  traslado = null; escrituras = 0;
}
const filas = rows => ({ rows: structuredClone(rows), rowCount: rows.length });
const cliente = { async query(sql, p = []) {
  const q = sql.replace(/\s+/g,' ').trim();
  if (q.includes('FROM usuarios u JOIN dependencias')) return filas([{...usuario,estado:'ACTIVO',tipo:'Sucursal',activa:true}]);
  if (q.startsWith('SELECT id, firma_actual_id, estado')) return filas([{id:p[0],estado:'ACTIVO',rol:'USUARIO',debe_cambiar_password:false,firma_actual_id:null}]);
      if (q.startsWith('SELECT id, firma_actual_id, activo')) return filas([{id:p[0],activo:true,firma_actual_id:null}]);
      if (q.includes('FROM public.personal_logistica')) {
    assert.match(q,/activo = TRUE FOR SHARE/);
    return filas(persona.activo && String(p[0]) === String(persona.id) ? [persona] : []);
  }
  if (q.startsWith('SELECT * FROM dependencias')) return filas([{id:p[0],tipo:'Sucursal',nombre:'Sucursal '+p[0],activa:true}]);
  if (q.startsWith('SELECT id FROM dependencias')) return filas([{id:2}]);
  if (q.startsWith('SELECT * FROM equipos_respaldo')) return filas([equipo]);
  if (q.startsWith('SELECT * FROM equipo_respaldo_traslados')) return filas(traslado ? [traslado] : []);
  if (q.startsWith('SELECT id FROM equipo_respaldo_traslados') || q.startsWith('SELECT t.ticket_id')) return filas([]);
  if (q.startsWith('INSERT INTO equipo_respaldo_traslados')) {
    escrituras++;
    const pendiente=q.includes("'Transferencia'");
    traslado={id:100,equipo_id:3,tipo:pendiente?'Transferencia':'Envío',estado:pendiente?'Pendiente de aprobación':'En traslado',dependencia_origen_id:18,dependencia_destino_id:29,
      personal_logistica_id:pendiente?null:p[10],personal_logistica_nombre_historico:pendiente?null:p[11]};
    if (!pendiente) assert.match(q,/personal_logistica_id, personal_logistica_nombre_historico/);
    return filas([traslado]);
  }
  if (q.startsWith('UPDATE equipo_respaldo_traslados')) {
    escrituras++; if (q.includes("estado = 'Aprobado'")) { traslado.estado='Aprobado'; return filas([]); } traslado.estado='En traslado'; traslado.personal_logistica_id=p[3]; traslado.personal_logistica_nombre_historico=p[4]; return filas([]);
  }
  if (q.startsWith('UPDATE equipos_respaldo') || q.startsWith('INSERT INTO equipo_respaldo_movimientos') || q.startsWith('INSERT INTO ticket_historial')) { escrituras++; return filas([]); }
  assert.fail(q);
} };
const enviar = id => iniciarTraslado(cliente,{...equipo,estado:'Disponible',dependencia_actual_id:2},18,null,'Prueba',null,{...soporte,personalLogisticaNombre:'Falso'},id);
reset(); await enviar(1); assert.equal(traslado.personal_logistica_nombre_historico,'Diego Sanchez'); console.log('A/E: envío permitido; nombre obtenido del catálogo, no del navegador');
for (const [caso,id,inactivo,status] of [['B',1,true,409],['C',99,false,409],['D',undefined,false,400]]) {
  reset(); persona.activo=!inactivo; await assert.rejects(enviar(id),{status}); assert.equal(escrituras,0); console.log(caso+': rechazado sin escrituras');
}
reset(); await iniciarDevolucion(cliente,3,'Prueba',null,usuario,'',1); assert.equal(traslado.personal_logistica_id,1); console.log('F: devolución guarda Logística');
reset(); await solicitarTransferencia(cliente,{equipoId:3,dependenciaDestinoId:29,motivo:'Prueba'},usuario);
assert.equal(traslado.personal_logistica_id,null); console.log('G: solicitud sin Logística');
await decidirTransferencia(cliente,100,true,'',soporte);
const antes=escrituras;
await assert.rejects(despacharTransferencia(cliente,100,usuario.id),{status:400}); assert.equal(escrituras,antes); console.log('H: despacho sin Logística rechazado');
await despacharTransferencia(cliente,100,usuario.id,1); assert.equal(traslado.personal_logistica_nombre_historico,'Diego Sanchez'); console.log('I: despacho guarda nombre histórico');
persona.activo=false; assert.equal(traslado.personal_logistica_nombre_historico,'Diego Sanchez'); console.log('J: inactivación conserva histórico');
persona.nombre='Diego A. Sanchez'; assert.equal(traslado.personal_logistica_nombre_historico,'Diego Sanchez');
persona.activo=true; await enviar(1); assert.equal(traslado.personal_logistica_nombre_historico,'Diego A. Sanchez'); console.log('K: renombrado solo afecta nuevos despachos');
// Simular que el catálogo cambia después de cargar un selector.
persona.activo=false; await assert.rejects(enviar(1),{status:409});

let perfil={id:7,rol:'USUARIO',estado:'ACTIVO',dependencia_id:18,tipo:'Sucursal',activa:true};
pool.connect=async()=>{throw Error('No se permite conexión real');};
pool.query=async(sql,p)=>{
  if(sql.includes('FROM usuarios u'))return filas([perfil]);
  if(sql.includes('FROM public.personal_logistica')) { assert.match(sql,/SELECT id, nombre .*activo = TRUE/);return filas([{id:1,nombre:'Activo'}]); }
  if(sql.startsWith('SELECT t.*'))return filas([{id:100,tipo:'Envío',estado:'Recibido',personal_logistica_id:null,personal_logistica_nombre_historico:null}]);
  assert.fail(sql);
};
async function llamar(path){
  const ruta=router.stack.find(l=>l.route?.path===path);
  const res={codigo:200,status(n){this.codigo=n;return this;},json(d){this.datos=d;return this;}};
  const req={session:{usuario:{id:7}},params:{id:'100'},query:{estado:'inactivos'}};
  for(const h of [...router.stack.filter(l=>!l.route&&l.handle.length<4).map(l=>l.handle),...ruta.route.stack.map(l=>l.handle)]){let next=false;await h(req,res,e=>{if(e)throw e;next=true;});if(!next)break;}
  return res;
}
assert.equal((await llamar('/:id')).datos.traslado.personalLogisticaNombreHistorico,null);console.log('L: detalle histórico NULL válido');
const catalogo=await llamar('/personal-logistica-activo');assert.deepEqual(Object.keys(catalogo.datos[0]),['id','nombre']);
perfil.tipo='Oficina Central';assert.equal((await llamar('/personal-logistica-activo')).codigo,403);console.log('M: catálogo mínimo exclusivo de sucursal vigente; no acepta filtro de inactivos');
const raiz=new URL('../../',import.meta.url);
for(const file of ['frontend/registro_backup.html','frontend/panel_soporte.html','frontend/tickets.html']){
  const html=await fs.readFile(new URL(file,raiz),'utf8');
  for(const [,inline] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g))if(inline.trim())new vm.Script(inline);
  assert.ok(html.includes('js/logistica_selector.js'));
}
await pool.end();
console.log('Sintaxis inline y carga del selector compartido OK. Caso N se valida en verificar-personal-logistica.mjs (POST/PATCH denegados a USUARIO).');
