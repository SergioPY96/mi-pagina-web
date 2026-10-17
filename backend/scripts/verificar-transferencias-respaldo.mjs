import { PNG } from 'pngjs';
// Pruebas sin conexión a PostgreSQL: servicios/rutas reales con persistencia simulada.
// Ejecutar: node scripts/verificar-transferencias-respaldo.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { solicitarTransferencia, decidirTransferencia, despacharTransferencia } from '../src/services/transferencias-respaldo.service.js';
import { iniciarDevolucion } from '../src/services/devoluciones-respaldo.service.js';
import pool from '../src/config/database.js';
import router from '../src/routes/traslados-respaldo.routes.js';
import { prepararSql, validarSqlNoDestructivo } from './lib/migraciones.js';

const firmaPng = new PNG({ width: 100, height: 50 });
firmaPng.data.fill(255);
for (let i = 0; i < 60; i++) firmaPng.data.fill(0, (120 + i) * 4, (120 + i) * 4 + 3);
const firmaNueva = 'data:image/png;base64,' + PNG.sync.write(firmaPng).toString('base64');
const origen = { id: 18, dependenciaId: 18, rol: 'USUARIO', nombreCompleto: 'Origen', cedula: '18' };
const destino = { ...origen, id: 29, dependenciaId: 29, nombreCompleto: 'Destino' };
const soporte = { ...origen, id: 1, rol: 'ADMINISTRADOR', nombreCompleto: 'Soporte' };
const datos = { equipoId: 3, dependenciaDestinoId: 29, motivo: 'Necesidad operativa', observacion: null };
let equipo, traslados, movimientos, consultas, locks, firmas, recepciones, constancias;
function reset() {
  equipo = { id: 3, estado: 'En uso', dependencia_actual_id: 18, ubicacion_actual: 'Sucursal 18' };
  firmas = []; recepciones = []; constancias = [];
  traslados = []; movimientos = []; consultas = []; locks = new Map();
}
const dependencias = [18,29,30].map(id => ({ id, tipo: 'Sucursal', nombre: `Sucursal ${id}`, activa: true }));
dependencias.push({ id: 1, tipo: 'Oficina Central', nombre: 'Soporte', activa: true });
const filas = rows => ({ rows: structuredClone(rows), rowCount: rows.length });
function clienteNuevo() {
  const liberar = [];
  const retenidos = new Set();
  return {
    release() { liberar.splice(0).forEach(fn => fn()); },
    async query(sql, p = []) {
      const q = sql.replace(/\s+/g, ' ').trim(); consultas.push(q);
      if (q.startsWith('SELECT * FROM public.usuarios')) return filas([{id:Number(p[0]),rol:'USUARIO',estado:'ACTIVO',debe_cambiar_password:false,dependencia_id:Number(p[0]),nombre_completo:'Receptor',cedula:String(p[0]),firma_actual_id:null}]);
      if (q.startsWith('SELECT * FROM public.dependencias')) return filas(dependencias.filter(d => d.id === Number(p[0])));
      if (q.startsWith('INSERT INTO public.firmas')) {
        const f={id:firmas.length+1,contenido:p[0],tipo_mime:'image/png',tamano_bytes:p[1],ancho:p[2],alto:p[3],hash_sha256:p[4],titular_tipo:'USUARIO',titular_usuario_id:p[5],clase:'FIRMA_REGISTRADA'};
        firmas.push(f);return filas([{id:f.id}]);
      }
      if (q.startsWith('SELECT * FROM public.firmas')) return {rows:firmas.filter(f=>f.id===p[0])};
      if (q.startsWith('INSERT INTO public.equipo_respaldo_recepciones')) {
        recepciones.push({traslado_id:p[0],firma_id:p[1],recibido_por_id:p[2],recibido_por_nombre_historico:p[3],metodo:'FIRMA_REGISTRADA'});return filas([]);
      }
      if (q.startsWith('SELECT * FROM public.equipo_respaldo_recepciones')) return filas(recepciones.filter(r=>r.traslado_id===p[0]));
      if (q.startsWith('SELECT * FROM public.equipo_respaldo_constancias')) return filas(constancias.filter(d=>d.traslado_id===p[0]));
      if (q.startsWith('INSERT INTO public.equipo_respaldo_constancias')) {
        assert.equal(p[7],recepciones.find(r=>r.traslado_id===p[0]).firma_id);
        assert(!constancias.some(d=>d.traslado_id===p[0]&&d.etapa===p[2]));
        const d={id:constancias.length+1,traslado_id:p[0],etapa:p[2],firma_receptor_id:p[7]};constancias.push(d);return filas([d]);
      }
      if (q.startsWith('UPDATE public.usuarios SET firma_actual_id') || q.startsWith('INSERT INTO public.equipo_respaldo_recepciones')) return filas([]);
      if (q.includes('FROM usuarios u JOIN dependencias')) return filas([{...origen,estado:'ACTIVO',tipo:'Sucursal',activa:true}]);
      if (q.startsWith('SELECT id, firma_actual_id, estado')) return filas([{id:p[0],estado:'ACTIVO',rol:'USUARIO',debe_cambiar_password:false,firma_actual_id:null}]);
      if (q.startsWith('SELECT id, firma_actual_id, activo')) return filas([{id:p[0],activo:true,firma_actual_id:null}]);
      if (q.includes('FROM public.personal_logistica')) return filas([{id:1,nombre:'Prueba Logística'}]);
      if (q === 'BEGIN') return filas([]);
      if (q.startsWith('SELECT to_regclass')) return filas([{ tabla: null }]);
      if (['COMMIT','ROLLBACK'].includes(q)) { this.release(); return filas([]); }
      if (q.includes('FOR UPDATE')) {
        const llave = (q.includes('FROM equipos_respaldo') ? 'equipo' : 'traslado') + p[0];
        if (!retenidos.has(llave)) {
          const previa = locks.get(llave) || Promise.resolve();
          let soltar; const actual = new Promise(resolve => { soltar = resolve; });
          locks.set(llave, actual); await previa; liberar.push(soltar); retenidos.add(llave);
        }
      }
      if (q.startsWith('SELECT * FROM equipos_respaldo')) return filas(Number(p[0]) === equipo.id ? [equipo] : []);
      if (q.startsWith('SELECT * FROM dependencias')) return filas(dependencias.filter(d => Number(p[0]) === d.id));
      if (q.startsWith('SELECT id FROM equipo_respaldo_traslados')) {
        assert.match(q, /Pendiente de aprobación/);
        return filas(traslados.filter(t => t.equipo_id === Number(p[0]) && ['En traslado','Pendiente de aprobación','Aprobado'].includes(t.estado) && (!q.includes('id <>') || t.id !== Number(p[1]))));
      }
      if (q.startsWith('INSERT INTO equipo_respaldo_traslados')) {
        assert.match(q, /NULL,NULL\) RETURNING/);
        const t = { id: traslados.length + 1, equipo_id: p[0], tipo: 'Transferencia', estado: 'Pendiente de aprobación',
          dependencia_origen_id: p[1], origen_nombre_historico: p[2], dependencia_destino_id: p[3], destino_nombre_historico: p[4],
          motivo: p[5], observacion: p[6], solicitado_por_id: p[7], solicitado_por_nombre_historico: p[8], ticket_id: null, fecha_salida: null };
        traslados.push(t); return filas([t]);
      }
      if (q.startsWith('INSERT INTO equipo_respaldo_movimientos')) { movimientos.push({ sql:q, p }); return filas([]); }
      if (q.startsWith('SELECT * FROM equipo_respaldo_traslados')) {
        return filas(traslados.filter(t => t.id === Number(p[0]) && (!q.includes('dependencia_destino_id = $2') || t.dependencia_destino_id === Number(p[1]))));
      }
      if (q.startsWith('UPDATE equipo_respaldo_traslados')) {
        const t = traslados.find(t => t.id === Number(p[0]));
        if (q.includes("estado = 'Aprobado'")) Object.assign(t,{estado:'Aprobado',aprobado_por_id:p[1],aprobado_por_nombre_historico:p[2],fecha_aprobacion:'2026-10-03'});
        else if (q.includes("estado = 'En traslado'")) Object.assign(t, { estado: 'En traslado', despachado_por_id:p[1], despachado_por_nombre_historico:p[2], personal_logistica_id:p[3],personal_logistica_nombre_historico:p[4],fecha_salida:'2026-10-03' });
        else if (q.includes("estado = 'Rechazado'")) Object.assign(t, { estado:'Rechazado', rechazado_por_id:p[1], motivo_rechazo:p[3] });
        else if (q.includes("estado = 'Recibido'")) Object.assign(t, { estado:'Recibido', recibido_por_id:p[1] });
        else assert.fail(q);
        return filas([]);
      }
      if (q.startsWith('UPDATE equipos_respaldo')) {
        if (q.includes("estado = 'En traslado'")) equipo.estado = 'En traslado';
        else if (q.includes("estado = 'En uso'")) Object.assign(equipo, { estado:'En uso', dependencia_actual_id:p[1], ubicacion_actual:p[2] });
        else assert.fail(q);
        return filas([]);
      }
      if (q.startsWith('SELECT t.*')) {
        let rows = traslados;
        if (q.includes('WHERE t.id = $1')) {
          rows = rows.filter(t => t.id === Number(p[0]));
          if (p.length > 1) {
            assert.match(q, /t\.dependencia_origen_id = \$2 OR \(t\.dependencia_destino_id = \$2 AND t\.estado IN \('En traslado','Recibido'\)\)/);
            rows = rows.filter(t => t.dependencia_origen_id === Number(p[1]) || (t.dependencia_destino_id === Number(p[1]) && ['En traslado','Recibido'].includes(t.estado)));
          }
        } else {
          assert.match(q, /t\.estado = 'En traslado' AND \(\(t\.tipo IN \('Envío','Transferencia'\)/);
          rows = rows.filter(t => t.dependencia_origen_id === Number(p[0]) || (t.dependencia_destino_id === Number(p[0]) && t.estado === 'En traslado'));
        }
        return filas(rows.map(t => ({ ...t, equipo_estado: equipo.estado })));
      }
      assert.fail('SQL inesperado: ' + q);
    }
  };
}
async function transaccion(fn) {
  const c = clienteNuevo();
  try { return await fn(c); } finally { c.release(); }
}
async function llamar(method, path, usuario, body = {}, id = 1) {
  if (path === '/:id/recepcionar') body = { autorizarFirma: true, firmaNueva, ...body };
  const capa = router.stack.find(l => l.route?.path === path && l.route.methods[method]);
  assert.ok(capa, path);
  const res = { codigo:200, status(n) { this.codigo=n; return this; }, json(d) { this.datos=d; return this; } };
  await capa.route.stack[0].handle({ usuario, body, params:{id:String(id)}, ip:'127.0.0.1' }, res, error => { throw error; });
  return res;
}
pool.connect = async () => clienteNuevo();
pool.query = async (...args) => transaccion(c => c.query(...args));
const conflicto = { status:409 };

reset();
await transaccion(c => solicitarTransferencia(c, datos, origen));
assert.deepEqual(equipo, { id:3, estado:'En uso', dependencia_actual_id:18, ubicacion_actual:'Sucursal 18' });
assert.equal(traslados[0].estado, 'Pendiente de aprobación');
assert.equal((await llamar('get','/mis-movimientos',destino)).datos.movimientos.length, 0);
assert.equal((await llamar('get','/:id',destino)).codigo, 404);
console.log('A: pendiente sin cambio de custodia e invisible al destino OK');
await assert.rejects(transaccion(c => solicitarTransferencia(c, datos, origen)), conflicto);
console.log('B: solicitud duplicada 409 OK');
await assert.rejects(transaccion(c => iniciarDevolucion(c,3,'Devolver',null,origen,'')), conflicto);
console.log('H: devolución bloqueada mientras está pendiente OK');
await assert.rejects(transaccion(c => decidirTransferencia(c,1,false,'',soporte)), {status:400});
await transaccion(c => decidirTransferencia(c,1,false,'El equipo se necesita en origen',soporte));
assert.equal(equipo.estado,'En uso'); assert.equal(equipo.dependencia_actual_id,18);
assert.equal(traslados[0].estado,'Rechazado');
await transaccion(c => solicitarTransferencia(c, datos, origen));
console.log('C: rechazo con motivo y nueva solicitud permitida OK');
await transaccion(c => decidirTransferencia(c,2,true,'',soporte));
assert.equal(equipo.estado,'En uso'); assert.equal(traslados[1].estado,'Aprobado');
await assert.rejects(transaccion(c => iniciarDevolucion(c,3,'Prueba',null,origen,'')),conflicto);
assert.equal((await llamar('post','/:id/recepcionar',destino,{},2)).codigo,409);
await transaccion(c => despacharTransferencia(c,2,origen.id,1));
assert.equal(equipo.estado,'En traslado'); assert.equal(equipo.dependencia_actual_id,18); assert.equal(equipo.ubicacion_actual,'Sucursal 18');
assert.equal((await llamar('get','/mis-movimientos',destino)).datos.movimientos.length,1);
assert.equal((await llamar('get','/mis-movimientos',origen)).datos.transferenciasSalientes.length,2);
console.log('D: aprobación, custodia en origen y En camino en destino OK');
const tercero = {...origen,dependenciaId:30};
assert.equal((await llamar('get','/:id',tercero,{},2)).codigo,404);
assert.equal((await llamar('post','/:id/recepcionar',tercero,{},2)).codigo,404);
assert.equal((await llamar('post','/:id/aprobar-transferencia',origen,{},2)).codigo,403);
assert.equal((await llamar('post','/:id/rechazar-transferencia',origen,{motivoRechazo:'No'},2)).codigo,403);
console.log('F: consulta/recepción ajena y decisiones de USUARIO denegadas OK');
assert.equal((await llamar('post','/:id/recepcionar',destino,{},2)).codigo,200);
assert.equal(equipo.estado,'En uso'); assert.equal(equipo.dependencia_actual_id,29); assert.equal(traslados[1].estado,'Recibido');
assert.equal((await llamar('post','/:id/recepcionar',destino,{},2)).codigo,409);
assert.ok(!consultas.some(q => q.includes('INSERT INTO ticket_historial')));
console.log('E: recepción compartida cambia custodia, repetida 409 y sin eventos de ticket OK');
for (const segundaAprueba of [true,false]) {
  reset(); await transaccion(c => solicitarTransferencia(c, datos, origen));
  const decisiones = await Promise.allSettled([
    transaccion(c => decidirTransferencia(c,1,true,'',soporte,1)),
    transaccion(c => decidirTransferencia(c,1,segundaAprueba,'Rechazo concurrente',{...soporte,id:2},1))
  ]);
  assert.equal(decisiones.filter(r => r.status === 'fulfilled').length,1);
  assert.equal(decisiones.find(r => r.status === 'rejected').reason.status,409);
}
console.log('G: decisiones concurrentes serializadas por FOR UPDATE (simulación) OK');
reset();
for (const dependenciaDestinoId of [18,1,999]) await assert.rejects(transaccion(c => solicitarTransferencia(c,{...datos,dependenciaDestinoId},origen)), conflicto);
await assert.rejects(transaccion(c => solicitarTransferencia(c,datos,tercero)),{status:404});
assert.equal((await llamar('post','/transferencia',origen,{...datos,dependenciaOrigenId:18})).codigo,400);
assert.equal((await llamar('post','/transferencia',origen,{...datos,motivo:' '})).codigo,400);
await transaccion(c => solicitarTransferencia(c,datos,origen));
dependencias[1].activa=false;
await assert.rejects(transaccion(c => decidirTransferencia(c,1,true,'',soporte,1)),conflicto);
dependencias[1].activa=true;
console.log('Seguridad adicional: origen, campos inyectados, motivo y destino vigente OK');
reset();
equipo.estado = 'En traslado';
equipo.dependencia_actual_id = null;
traslados.push({ id:1,equipo_id:3,tipo:'Envío',estado:'En traslado',fecha_salida:'2026-10-03',dependencia_origen_id:null,dependencia_destino_id:29,ticket_id:null });
assert.equal((await llamar('post','/:id/recepcionar',destino)).codigo,200);
assert.equal(equipo.dependencia_actual_id,29);
console.log('Regresión: recepción de Envío con origen histórico sin dependencia OK');

const raiz = new URL('../../', import.meta.url);
for (const [js,html] of [['respaldos_usuario','tickets'],['devoluciones_soporte','registro_backup']]) {
  const fuente = await fs.readFile(new URL(`frontend/js/${js}.js`,raiz),'utf8');
  const pagina = await fs.readFile(new URL(`frontend/${html}.html`,raiz),'utf8');
  const ids = [...pagina.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(ids).size,ids.length,'IDs duplicados');
  for (const m of fuente.matchAll(/\$\('([^']+)'\)/g)) assert.ok(ids.includes(m[1]),`DOM ausente ${m[1]}`);
  const elementos = new Map(ids.map(id => [id,{ hidden:false,style:{},dataset:{},value:'',textContent:'',innerHTML:'',disabled:false,
    handlers:{},classList:{add(){},remove(){}},setAttribute(){},reset(){},addEventListener(event,fn){this.handlers[event]=fn;} }]));
  const documento = {getElementById:id=>elementos.get(id)};
  const contexto = {cargarSelectorLogistica:async()=>{},document:documento,window:{usuarioSucursalHabilitado:true,addEventListener(){},location:{replace(){}}},console,fetch:async()=>{throw new Error('Fetch inesperado');}};
  vm.runInNewContext(fuente,contexto,{filename:js});
  if (js === 'respaldos_usuario') {
    const recibido = { id:3,tipoEquipo:'Notebook',marca:'HP',modelo:'15',codigoBienUso:'2022.003',estado:'En uso',ubicacionActual:'Sucursal 18',
      dependenciaActualId:18,accionesPermitidas:['devolver','solicitar-transferencia'] };
    contexto.fetch = async url => ({ok:true,status:200,json:async()=> url.endsWith('/mis-movimientos') ? {movimientos:[],devoluciones:[],transferenciasSalientes:[]} : url.endsWith('/3') ? {equipo:recibido} : {equipos:[recibido]}});
    await elementos.get('actualizarRespaldos').handlers.click();
    assert.match(elementos.get('listaRespaldosUsuario').innerHTML,/No hay equipos en camino/);
    assert.match(elementos.get('listaAsignadosUsuario').innerHTML,/2022.003/);
    assert.equal(elementos.get('seccionSalientesUsuario').hidden,true);
    elementos.get('listaAsignadosUsuario').handlers.click({target:{closest:()=>({dataset:{equipoAsignado:'3'}})}});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(elementos.get('iniciarTransferenciaUsuario').hidden,false);
    recibido.solicitudTransferenciaPendiente={id:1,destinoNombre:'Sucursal 29',motivo:'Necesidad',estado:'Pendiente de aprobación'};
    recibido.accionesPermitidas=[];
    elementos.get('listaAsignadosUsuario').handlers.click({target:{closest:()=>({dataset:{equipoAsignado:'3'}})}});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(elementos.get('iniciarTransferenciaUsuario').hidden,true);
    assert.equal(elementos.get('iniciarDevolucionUsuario').hidden,true);
    assert.match(elementos.get('contenidoEquipoAsignado').innerHTML,/Sucursal 29/);
  } else {
    contexto.buscarEquipoPorId = () => ({solicitudTransferenciaPendiente:{id:1}});
    contexto.escaparHTML = valor => String(valor ?? '');
    const t = {trasladoId:1,tipo:'Transferencia',estado:'Pendiente de aprobación',equipo:{tipoEquipo:'Notebook',marca:'HP',modelo:'15',codigoBienUso:'2022.003',estado:'En uso'},
      origen:{nombre:'Sucursal 18'},destino:{id:29,nombre:'Sucursal 29'},accionesPermitidas:['aprobar','rechazar'],motivo:'Necesidad'};
    let decision = null;
    contexto.solicitarApi = async (url,opciones) => { if (!opciones) return {traslado:t}; decision={url,opciones}; return {mensaje:'Solicitud resuelta'}; };
    contexto.cargarInventarioBackup = async () => {};
    await contexto.window.abrirTrasladoInventario(3);
    assert.equal(elementos.get('revisionTransferenciaSoporte').hidden,false);
    assert.equal(elementos.get('formRecepcionSoporte').hidden,true);
    assert.equal(elementos.get('mostrarRecepcionSoporte').hidden,true);
    await elementos.get('rechazarTransferenciaSoporte').handlers.click();
    assert.equal(decision,null);
    await elementos.get('aprobarTransferenciaSoporte').handlers.click();
    assert.match(decision.url,/\/1\/aprobar-transferencia$/);
  }
}
console.log('DOM y frontend simulado: carga vertical, detalle, acciones y pendiente OK');
const sql = prepararSql(await fs.readFile(new URL('../migrations/013_transferencias_respaldo.sql',import.meta.url),'utf8'));
validarSqlNoDestructivo('013_transferencias_respaldo.sql',sql);
assert.match(sql,/CREATE UNIQUE INDEX[\s\S]*Pendiente de aprobación/);
console.log('SQL: revisión estática y validador de migraciones OK; no aplicado ni ejecutado contra PostgreSQL');
await pool.end();
