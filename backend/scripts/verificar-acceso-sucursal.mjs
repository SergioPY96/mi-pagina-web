// Ejecutar con node scripts/verificar-acceso-sucursal.mjs. No conecta ni modifica la BD.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import pool from '../src/config/database.js';
import auth from '../src/routes/auth.routes.js';
import bienes from '../src/routes/bienes-uso.routes.js';
import equipos from '../src/routes/equipos-respaldo-usuario.routes.js';
import traslados from '../src/routes/traslados-respaldo.routes.js';
import { requerirUsuarioSucursal } from '../src/middleware/usuario-sucursal.middleware.js';

const sucursal = {id:7,cedula:'7',nombre_completo:'Prueba',rol:'USUARIO',estado:'ACTIVO',debe_cambiar_password:false,
  dependencia_id:18,tipo:'Sucursal',codigo:'18',nombre:'Sucursal 18',activa:true};
let vigente = {...sucursal};
let consultas = [];
pool.query = async (sql, params) => {
  consultas.push({sql,params});
  if (sql.includes('FROM usuarios u LEFT JOIN dependencias')) return {rows:vigente ? [{...vigente}] : [],rowCount:vigente ? 1 : 0};
  return {rows:[],rowCount:0};
};
function sesion() {
  return {usuario:{id:7,rol:'USUARIO',estado:'ACTIVO',dependenciaId:999,tipoDependencia:'Sucursal',dependenciaActiva:true},
    save(cb){this.guardada=true;cb();},destroy(cb){this.destruida=true;delete this.usuario;cb();}};
}
async function ejecutar(handlers, session=sesion(), body={}) {
  const req={session,body,params:{id:'1'}};
  const res={codigo:200,status(n){this.codigo=n;return this;},set(){return this;},json(datos){this.datos=datos;return this;}};
  for(const handler of handlers){
    let seguir=false;
    await handler(req,res,error=>{if(error)throw error;seguir=true;});
    if(!seguir)break;
  }
  return {req,res};
}
function handlers(router,method,path,soloGuardas=false){
  const globales=router.stack.filter(l=>!l.route && l.handle.length<4).map(l=>l.handle);
  const route=router.stack.find(l=>l.route?.path===path && l.route.methods[method]);
  assert.ok(route,path);
  const acciones=route.route.stack.map(l=>l.handle);
  return [...globales,...(soloGuardas ? acciones.slice(0,-1) : acciones)];
}
const endpoints=[
  [bienes,'post','/'],[equipos,'get','/'],[equipos,'get','/:id'],
  [traslados,'get','/mis-movimientos'],[traslados,'get','/:id'],
  [traslados,'post','/devolucion'],[traslados,'post','/transferencia'],[traslados,'post','/:id/recepcionar']
];
for(const [router,method,path] of endpoints){
  const {res,req}=await ejecutar(handlers(router,method,path,true));
  assert.equal(res.codigo,200);assert.equal(req.usuario.dependenciaId,18);
}
console.log('A: Sucursal activa supera las guardas, con dependencia vigente OK');
vigente={...sucursal,dependencia_id:202,tipo:'Oficina Central',nombre:'Gerencia'};
for(const [router,method,path] of endpoints){
  const {res}=await ejecutar(handlers(router,method,path),sesion(),{rol:'USUARIO',dependenciaId:18,tipoDependencia:'Sucursal',dependenciaActiva:true});
  assert.equal(res.codigo,403,method+' '+path);assert.match(res.datos.error,/sucursales/);
}
console.log('D/E/F/G: oficina rechazada en registro, consultas, devolución, transferencia y recepción, aun con campos falsificados OK');
consultas=[];
const lectura=await ejecutar(handlers(bienes,'get','/'));
assert.equal(lectura.res.codigo,200);
assert.deepEqual(consultas.find(q=>q.sql.includes('FROM bienes_uso')).params,[202]);
console.log('B/K: GET bienes para tickets sigue disponible en oficina y usa dependencia vigente OK');
const session=sesion();
for(const cambio of [{...vigente},{...sucursal,dependencia_id:3,nombre:'Sucursal 03'}]){
  vigente=cambio;
  const {res}=await ejecutar(handlers(auth,'get','/me'),session);
  assert.equal(res.codigo,200);assert.equal(res.datos.usuario.dependenciaId,cambio.dependencia_id);
  assert.equal(session.usuario.dependenciaId,cambio.dependencia_id);assert.equal(session.guardada,true);
  assert.equal(res.datos.usuario.dependenciaActiva,true);
  for(const key of ['id','cedula','nombreCompleto','dependenciaId','tipoDependencia','codigoDependencia','dependencia','rol','estado','debeCambiarPassword']) assert.ok(key in res.datos.usuario,key);
  const protegido=await ejecutar(requerirUsuarioSucursal,session);
  assert.equal(protegido.res.codigo,cambio.tipo==='Sucursal'?200:403);
}
console.log('H/I: /me refleja y guarda Oficina → Sucursal 03; guardas independientes de sesión antigua OK');
for(const rol of ['ADMINISTRADOR','ADMINISTRADOR']){
  vigente={...sucursal,rol,tipo:'Oficina Central',dependencia_id:1,activa:false};
  for(const path of ['/devoluciones-soporte','/:id','/:id/recepcionar-soporte','/:id/aprobar-transferencia','/:id/rechazar-transferencia']){
    const method=path.includes('recepcionar-')||path.includes('transferencia')?'post':'get';
    const {res,req}=await ejecutar(handlers(traslados,method,path,true));
    assert.equal(res.codigo,200);assert.equal(req.usuario.rol,rol);
  }
}
console.log('J: rutas mixtas admiten Soporte/Admin sin exigir Sucursal OK');
for(const cambio of [{...sucursal,activa:false},{...sucursal,dependencia_id:null,tipo:null,activa:null},{...sucursal,debe_cambiar_password:true}]){
  vigente=cambio;assert.equal((await ejecutar(requerirUsuarioSucursal)).res.codigo,403);
}
for(const cambio of [null,{...sucursal,estado:'INACTIVO'}]){
  vigente=cambio;
  for(const lista of [requerirUsuarioSucursal,handlers(auth,'get','/me')]){
    const session=sesion();const {res}=await ejecutar(lista,session);
    assert.equal(res.codigo,cambio?403:401);assert.equal(session.destruida,true);
  }
}
assert.equal((await ejecutar(requerirUsuarioSucursal,{})).res.codigo,401);
console.log('Usuario inexistente/inactivo, dependencia inactiva/ausente, contraseña temporal y sin sesión OK');

const raiz=new URL('../../',import.meta.url);
const html=await fs.readFile(new URL('frontend/tickets.html',raiz),'utf8');
for(const id of ['btnRegistroBienUso','tabRespaldos'])assert.match(html,new RegExp('<button[^>]*id="'+id+'"[^>]*hidden[^>]*>'));
const registroHtml=await fs.readFile(new URL('frontend/registro_bien_uso.html',raiz),'utf8');
assert.match(registroHtml,/<body style="display:none">/);
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
const elementos=new Map(ids.map(id=>[id,{hidden:true,style:{},setAttribute(){},addEventListener(event,fn){this[event]=fn;}}]));
const fuente=await fs.readFile(new URL('frontend/js/tickets.js',raiz),'utf8');
const inicio=fuente.indexOf('window.usuarioSucursalHabilitado = false;');
const fin=fuente.indexOf('async function validarSesionUsuarioBackend()',inicio);
const eventos={};
const contexto={document:{getElementById:id=>elementos.get(id)},window:{addEventListener:(n,f)=>{eventos[n]=f;},dispatchEvent:e=>eventos[e.type]?.(e)},CustomEvent:class{constructor(type,op){this.type=type;this.detail=op.detail;}},fetch:async()=>{throw new Error('No debe consultar APIs');}};
vm.createContext(contexto);vm.runInContext(fuente.slice(inicio,fin),contexto);
const respaldos=await fs.readFile(new URL('frontend/js/respaldos_usuario.js',raiz),'utf8');
for(const m of respaldos.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(m[1]),m[1]);
vm.runInContext(respaldos,contexto);
for(const tipoDependencia of ['Sucursal','Oficina Central']){
  contexto.actualizarAccesosSucursal({rol:'USUARIO',tipoDependencia,dependenciaActiva:true});
  for(const id of ['btnRegistroBienUso','tabRespaldos'])assert.equal(elementos.get(id).hidden,tipoDependencia!=='Sucursal');
}
elementos.get('tabRespaldos').click();
await elementos.get('actualizarRespaldos').click();
assert.equal(elementos.get('seccionRespaldosUsuario').hidden,true);
assert.equal(elementos.get('seccionMisTickets').hidden,false);
const registro=await fs.readFile(new URL('frontend/js/registro_bien_uso.js',raiz),'utf8');
const nodosRegistro=new Map([...registroHtml.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],{addEventListener(){}}]));
let redireccion='';
const contextoRegistro={document:{getElementById:id=>nodosRegistro.get(id),body:{style:{display:'none'}}},window:{addEventListener(){},location:{replace:r=>{redireccion=r;}}},console,
  fetch:async()=>({ok:true,json:async()=>({autenticado:true,usuario:{rol:'USUARIO',tipoDependencia:'Oficina Central',dependenciaActiva:true}})})};
vm.createContext(contextoRegistro);vm.runInContext(registro,contextoRegistro);
assert.equal(await contextoRegistro.validarSesionUsuario(),false);
assert.equal(redireccion,'tickets.html');assert.equal(contextoRegistro.document.body.style.display,'none');
console.log('Frontend A/B/C: ocultos desde HTML, visibilidad por perfil, oficina sin consultas y acceso directo redirigido OK');
await pool.end();
