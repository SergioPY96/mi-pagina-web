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
      if (q.includes('FROM usuarios u JOIN dependencias')) return filas([{...origen,id:p[0],dependenciaId:Number(p[0])===18?18:30,nombreCompleto:nombreOrigen,estado:'ACTIVO',tipo:'Sucursal',activa:true}]);
      if (q.startsWith('SELECT id, firma_actual_id, estado')) return filas([{id:p[0],estado:'ACTIVO',rol:'USUARIO',debe_cambiar_password:false,firma_actual_id:null}]);
      if (q.startsWith('SELECT id, firma_actual_id, activo')) return filas([{id:p[0],activo:true,firma_actual_id:null}]);
      if (q.includes('FROM public.personal_logistica')) return filas(logisticaActiva && Number(p[0])===1 ? [{id:1,nombre:nombreLogistica}] : []);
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
          motivo: p[5], observacion: p[6], solicitado_por_id: p[7], solicitado_por_nombre_historico: p[8], ticket_id: null, fecha_salida: null,personal_logistica_id:null,personal_logistica_nombre_historico:null,despachado_por_id:null,despachado_por_nombre_historico:null };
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
        else if (q.includes("estado = 'Recibido'")) Object.assign(t, { estado:'Recibido', recibido_por_id:p[1],recibido_por_nombre_historico:p[2],fecha_recepcion:'2026-10-09' });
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
let logisticaActiva=true;
let nombreLogistica='Diego Sanchez';
let nombreOrigen='Richard Hernan';

reset();
await transaccion(c=>solicitarTransferencia(c,datos,origen));
assert.equal(traslados[0].estado,'Pendiente de aprobación'); assert.equal(equipo.estado,'En uso');
console.log('A: solicitud pendiente y equipo En uso');
await transaccion(c=>decidirTransferencia(c,1,true,'',soporte));
const t=traslados[0];
assert.equal(t.estado,'Aprobado'); assert.equal(equipo.estado,'En uso');
for(const campo of ['fecha_salida','personal_logistica_id','personal_logistica_nombre_historico','despachado_por_id','despachado_por_nombre_historico'])assert.equal(t[campo],null,campo);
console.log('B: aprobación sin despacho, fecha ni Logística');
const recepcionAntes=await llamar('post','/:id/recepcionar',destino);
assert.equal(recepcionAntes.codigo,409);assert.match(recepcionAntes.datos.error,/todavía no fue despachado/);
console.log('C: destino no puede recibir Aprobado');
assert.deepEqual((await llamar('get','/:id',origen)).datos.traslado.accionesPermitidas,['despachar']);
console.log('D: origen recibe acción despachar');
assert.equal((await llamar('post','/:id/despachar',{...origen,id:30,dependenciaId:30},{personalLogisticaId:1})).codigo,403);
assert.equal((await llamar('post','/:id/despachar',soporte,{personalLogisticaId:1})).codigo,403);
console.log('E: otra sucursal y Soporte no despachan');
assert.equal((await llamar('post','/:id/despachar',origen,{})).codigo,400);
assert.equal((await llamar('post','/:id/despachar',origen,{personalLogisticaId:1,estado:'En traslado'})).codigo,400);
console.log('G: falta de Logística y campos inyectados rechazados');
logisticaActiva=false;
assert.equal((await llamar('post','/:id/despachar',origen,{personalLogisticaId:1})).codigo,409);
assert.equal(t.estado,'Aprobado');assert.equal(equipo.estado,'En uso');
console.log('H: inactivación antes de confirmar rechazada');
logisticaActiva=true;
assert.equal((await llamar('post','/:id/rechazar-transferencia',soporte,{motivoRechazo:'No'})).codigo,409);
console.log('O: rechazo después de aprobación bloqueado');
assert.equal((await llamar('post','/:id/despachar',origen,{personalLogisticaId:1})).codigo,200);
assert.equal(t.estado,'En traslado');assert.equal(equipo.estado,'En traslado');assert.equal(equipo.dependencia_actual_id,18);assert.ok(t.fecha_salida);
assert.equal(t.despachado_por_nombre_historico,'Richard Hernan');assert.equal(t.personal_logistica_nombre_historico,'Diego Sanchez');
console.log('F: despacho físico separado con actores históricos');
const antes=structuredClone(t);const cantidad=movimientos.length;
assert.equal((await llamar('post','/:id/despachar',origen,{personalLogisticaId:1})).codigo,409);
assert.deepEqual(t,antes);assert.equal(movimientos.length,cantidad);
console.log('I: doble despacho no altera datos ni duplica movimiento');
nombreOrigen='Nombre actualizado';nombreLogistica='Diego A. Sanchez';logisticaActiva=false;
assert.equal(t.despachado_por_nombre_historico,'Richard Hernan');assert.equal(t.personal_logistica_nombre_historico,'Diego Sanchez');
console.log('L/M: cambios de nombre e inactivación conservan historia');
assert.equal((await llamar('post','/:id/recepcionar',destino)).codigo,200);
assert.equal(t.estado,'Recibido');assert.equal(equipo.estado,'En uso');assert.equal(equipo.dependencia_actual_id,29);
console.log('J: recepción final por destino');
assert.deepEqual(movimientos.slice(0,3).map(m=>m.p[2]),['Transferencia solicitada','Transferencia aprobada','Transferencia despachada']);
assert.match(movimientos[3].sql,/Transferencia recibida/);
assert.ok(consultas.includes('BEGIN')&&consultas.includes('COMMIT')&&consultas.includes('ROLLBACK'));
console.log('K: cuatro eventos distintos, transacciones y rollback recorridos');
reset();await transaccion(c=>solicitarTransferencia(c,datos,origen));await transaccion(c=>decidirTransferencia(c,1,false,'No autorizado',soporte));
assert.equal(traslados[0].estado,'Rechazado');assert.equal(equipo.estado,'En uso');console.log('N: rechazo pendiente conserva custodia');
reset();equipo.estado='En traslado';traslados.push({id:1,equipo_id:3,tipo:'Transferencia',estado:'En traslado',fecha_salida:'2026-10-03',dependencia_origen_id:18,dependencia_destino_id:29,personal_logistica_id:null,personal_logistica_nombre_historico:null});
assert.equal((await llamar('get','/:id',destino)).datos.traslado.personalLogisticaNombreHistorico,null);
assert.equal((await llamar('post','/:id/recepcionar',destino)).codigo,200);console.log('P: transferencia histórica sin Logística recepcionable');
const html=await fs.readFile(new URL('../../frontend/tickets.html',import.meta.url),'utf8');
assert.match(html,/id="formDespachoTransferencia"/);assert.match(html,/Confirmar despacho/);
const js=await fs.readFile(new URL('../../frontend/js/respaldos_usuario.js',import.meta.url),'utf8');
assert.match(js,/Despachar transferencia/);
assert.ok(js.includes("accionesPermitidas.includes('despachar')"));
const sql=await fs.readFile(new URL('../migrations/017_separar_aprobacion_despacho_transferencia.sql',import.meta.url),'utf8');
validarSqlNoDestructivo('017_separar_aprobacion_despacho_transferencia.sql',prepararSql(sql));
assert.match(sql,/Pendiente de aprobación','Aprobado','En traslado/);
assert.doesNotMatch(sql,/UPDATE |DELETE FROM|DROP TABLE|DROP COLUMN/);
console.log('UI y migración 017 revisadas estáticamente; no aplicada');
const nodos = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(m => [m[1], {
  hidden: false, style: {}, value: '', innerHTML: '', textContent: '', handlers: {},
  setAttribute() {}, reset() {}, addEventListener(event, fn) { this.handlers[event] = fn; }
}]));
const aprobado = { trasladoId: 9, tipo: 'Transferencia', estado: 'Aprobado',
  equipo: {tipoEquipo:'Notebook',marca:'HP',modelo:'15',codigoBienUso:'123'},
  origen:{nombre:'Sucursal 18'},destino:{nombre:'Sucursal 29'},motivo:'Prueba',accionesPermitidas:['despachar'] };
let despachoUI = null;
const contextoUI = { document:{getElementById:id=>nodos.get(id)},
  window:{usuarioSucursalHabilitado:true,addEventListener(){},location:{replace(){}}},
  cargarSelectorLogistica(id, sucursal) { assert.equal(id,'logisticaDespacho'); assert.equal(sucursal,true); },
  fetch: async (url,opciones={}) => ({ok:true,status:200,json:async()=>{
    if (url.endsWith('/despachar')) { despachoUI=JSON.parse(opciones.body); return {mensaje:'Despachado'}; }
    if (url.endsWith('/mis-movimientos')) return {movimientos:[],transferenciasSalientes:[aprobado]};
    if (url.endsWith('/mis-equipos')) return {equipos:[]};
    return {traslado:aprobado};
  }})
};
vm.runInNewContext(js,contextoUI);
await nodos.get('actualizarRespaldos').handlers.click();
assert.match(nodos.get('listaSalientesUsuario').innerHTML,/Despachar transferencia/);
nodos.get('seccionSalientesUsuario').handlers.click({target:{closest:()=>({dataset:{traslado:'9'}})}});
await new Promise(resolve=>setImmediate(resolve));
assert.equal(nodos.get('formDespachoTransferencia').hidden,false);
assert.equal(nodos.get('recepcionarRespaldo').hidden,true);
nodos.get('logisticaDespacho').value='1';
await nodos.get('formDespachoTransferencia').handlers.submit({preventDefault(){}});
assert.deepEqual(despachoUI,{personalLogisticaId:'1'});
assert.equal(nodos.get('modalDetalleRespaldo').style.display,'none');
console.log('D/F UI simulada: tarjeta, modal, selector y confirmación de despacho OK');
await pool.end();
