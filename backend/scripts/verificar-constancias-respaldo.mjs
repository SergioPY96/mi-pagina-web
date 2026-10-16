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
import { iniciarTraslado } from '../src/services/traslados-respaldo.service.js';
import { emitirConstancia, obtenerConstancia, imagenConstancia } from '../src/services/constancias-respaldo.service.js';
import { firmasDelDespacho } from '../src/services/firmas.service.js';
import { firmasLogisticaRouter } from '../src/routes/firmas.routes.js';
import constanciasRouter from '../src/routes/constancias-respaldo.routes.js';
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
    dependencia_id: 18, nombre_completo: 'Richard Histórico', cedula: '777', firma_actual_id: null },
  {id:8,rol:'ADMINISTRADOR',estado:'ACTIVO',debe_cambiar_password:false,nombre_completo:'Sergio Test',firma_actual_id:null}],
  logistica:[{id:1,nombre:'Diego Test',activo:true,firma_actual_id:null}], constancias:[],
  dependencias: [{ id: 18, nombre: 'Sucursal 18', tipo: 'Sucursal', activa: true },
    { id: 1, nombre: 'Soporte IT', tipo: 'Oficina Central', activa: true }], firmas: [], recepciones: [], movimientos: [], eventos: [],
  traslados: [{ id: 1, equipo_id: 2, tipo, estado: 'En traslado', dependencia_origen_id: 1, dependencia_destino_id: 18, ticket_id: ticket, motivo: 'Prueba' }],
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
    if (q.startsWith('SELECT id, firma_actual_id, estado')) return filas(db.usuarios.filter(u=>u.id===Number(p[0])));
    if (q.startsWith('SELECT id, firma_actual_id, activo')) return filas(db.logistica.filter(u=>u.id===Number(p[0])));
    if (q.startsWith('SELECT * FROM public.personal_logistica') || q.startsWith('SELECT id, nombre FROM public.personal_logistica')) return filas(db.logistica.filter(u=>u.id===Number(p[0])));
    if (q.startsWith('UPDATE public.personal_logistica')) {db.logistica.find(u=>u.id===Number(p[0])).firma_actual_id=p[1];return filas([]);}
    if (q.startsWith('SELECT * FROM public.equipo_respaldo_constancias')) return filas(db.constancias.filter(x=>x.traslado_id===Number(p[0]) && (p.length===1||x.id===Number(p[1]))));
    if (q.startsWith('INSERT INTO public.equipo_respaldo_constancias')) {
      const x={id:db.constancias.length+1,traslado_id:p[0],version:p[1],etapa:p[2],version_plantilla:p[3],datos_historicos:JSON.parse(p[4]),firma_remitente_id:p[5],firma_logistica_id:p[6],firma_receptor_id:p[7],emitido_por_id:p[8],emitido_por_nombre_historico:p[9]};db.constancias.push(x);return filas([x]);
    }
    if (q.startsWith('SELECT id FROM equipo_respaldo_traslados')) return filas(db.traslados.filter(t=>t.equipo_id===p[0]&&['En traslado','Aprobado'].includes(t.estado)));
    if (q.startsWith('INSERT INTO equipo_respaldo_traslados')) {
      const t={id:db.traslados.length+1,equipo_id:p[0],tipo:'Envío',estado:'En traslado',dependencia_origen_id:p[1],origen_nombre_historico:p[2],dependencia_destino_id:p[3],destino_nombre_historico:p[4],ticket_id:p[5],motivo:p[6],observacion:p[7],despachado_por_id:p[8],despachado_por_nombre_historico:p[9],personal_logistica_id:p[10],personal_logistica_nombre_historico:p[11],firma_remitente_id:p[12],firma_logistica_id:p[13],fecha_salida:'2026-10-12T12:00:00Z'};
      db.traslados.push(t);return filas([t]);
    }
    if (q.startsWith('SELECT numero_ticket FROM tickets')) return filas([]);
    if (q.startsWith('SELECT id FROM dependencias')) return filas([{ id: 1 }]);
    if (q.startsWith('SELECT * FROM public.usuarios')) { assert.match(q, /FOR UPDATE/); return filas(db.usuarios.filter(u => u.id === Number(p[0]))); }
    if (q.startsWith('SELECT * FROM public.dependencias') || q.startsWith('SELECT * FROM dependencias')) return filas(db.dependencias.filter(d => d.id === Number(p[0])));
    if (q.startsWith('SELECT * FROM public.firmas')) { assert.match(q, /FOR SHARE/); return filas(db.firmas.filter(f => f.id === Number(p[0]))); }
    if (q.startsWith('INSERT INTO public.firmas')) {
      const f = { id: db.firmas.length + 1, contenido: p[0], tipo_mime: 'image/png', tamano_bytes: p[1], ancho: p[2], alto: p[3], hash_sha256: p[4],
        titular_usuario_id: p[5], titular_tipo: 'USUARIO', titular_personal_logistica_id: null, clase: 'FIRMA_REGISTRADA', fecha_registro: new Date() };
      if(q.includes("'PERSONAL_LOGISTICA'")){f.titular_tipo='PERSONAL_LOGISTICA';f.titular_personal_logistica_id=p[6];f.titular_usuario_id=null;}
      db.firmas.push(f); return filas([f]);
    }
    if (q.startsWith('UPDATE public.usuarios SET firma_actual_id')) { db.usuarios.find(u => u.id === p[0]).firma_actual_id = p[1]; return filas([]); }
    if (q.startsWith('SELECT * FROM equipo_respaldo_traslados')) {
      return filas(db.traslados.filter(t => t.id === Number(p[0]) && (p.length === 1 || t.dependencia_destino_id === Number(p[1]))));
    }
    if (q.startsWith('SELECT * FROM equipos_respaldo')) return filas(db.equipos.filter(e => e.id === Number(p[0])));
    if (q.startsWith('INSERT INTO public.equipo_respaldo_recepciones')) {
      if (db.recepciones.some(r => r.traslado_id === p[0])) throw Object.assign(new Error('Duplicada'), { code: '23505' });

      db.recepciones.push(q.includes("'FIRMA_MANUAL'") ? {traslado_id:p[0],firma_id:null,recibido_por_id:p[1],recibido_por_nombre_historico:p[2],metodo:'FIRMA_MANUAL',fecha_recepcion:'2026-10-12T14:00:00Z'} : { traslado_id: p[0], firma_id: p[1], recibido_por_id: p[2], recibido_por_nombre_historico: p[3], dependencia_id: p[4], dependencia_nombre_historico: p[5], firma_autorizada_por_id: p[2],metodo:'FIRMA_REGISTRADA',fecha_recepcion:'2026-10-12T14:00:00Z' }); return filas([]);
    }
    if (q.startsWith('UPDATE equipo_respaldo_traslados')) { Object.assign(db.traslados.find(t => t.id === Number(p[0])), { estado: 'Recibido', recibido_por_id: p[1], recibido_por_nombre_historico: p[2], fecha_recepcion: '2026-10-12T14:00:00Z' }); return filas([]); }
    if (q.startsWith('SELECT * FROM public.equipo_respaldo_recepciones')) return filas(db.recepciones.filter(r=>r.traslado_id===Number(p[0])));
    if (q.startsWith('UPDATE equipos_respaldo') && q.includes("estado = 'En traslado'")) {db.equipos.find(e=>e.id===p[0]).estado='En traslado';return filas([]);}
    if (q.startsWith('UPDATE equipos_respaldo SET estado = $2')) {
      Object.assign(db.equipos.find(e => e.id === p[0]), { estado: p[1], estado_fisico: p[2], dependencia_actual_id: p[3], ubicacion_actual: p[4] }); return filas([]);
    }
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

const soporte={id:8,rol:'ADMINISTRADOR',nombreCompleto:'Sergio Test'};
const sucursal={id:7,rol:'USUARIO',nombreCompleto:'Richard Histórico',dependenciaId:18,tipoDependencia:'Sucursal',dependenciaActiva:true};
reset();
let respuesta=await api(firmasRouter,'post','/mi-firma',{confirmarRegistro:true,firmaNueva:png},soporte);assert.equal(respuesta.codigo,201);
respuesta=await api(firmasLogisticaRouter,'post','/',{confirmarRegistro:true,firmaNueva:png},soporte);assert.equal(respuesta.codigo,201);
assert.equal(db.usuarios[1].firma_actual_id,1);assert.equal(db.logistica[0].firma_actual_id,2);
console.log('A–C: Soporte registra PNG propio y de Logística, con titularidad y versión OK');
db.traslados=[];db.equipos[0].estado='Disponible';
await tx(c=>iniciarTraslado(c,db.equipos[0],18,null,'Equipo de prueba',null,soporte,1));
assert.equal(db.traslados[0].firma_remitente_id,1);assert.equal(db.traslados[0].firma_logistica_id,2);
console.log('D–E: envío real congela firmas de remitente y Logística OK');
const previo=copia(db);let salida=await tx(c=>emitirConstancia(c,1,'SALIDA',sucursal));
assert.equal(salida.firma_receptor_id,null);assert.equal(salida.datos_historicos.recibido_por_nombre,'');
assert.deepEqual(db.traslados,previo.traslados);assert.deepEqual(db.equipos,previo.equipos);assert.deepEqual(db.movimientos,previo.movimientos);assert.equal(db.recepciones.length,0);
console.log('F/H: SALIDA deja Recibo vacío; emitir no recepciona ni altera historial OK');
await recepcionar({metodoRecepcion:'FIRMA_MANUAL',confirmarFirmaManual:true});
assert.equal(db.recepciones[0].firma_id,null);assert.equal(db.recepciones[0].metodo,'FIRMA_MANUAL');assert.equal(db.equipos[0].estado,'En uso');
let recibo=await tx(c=>emitirConstancia(c,1,'RECEPCION',sucursal));assert.equal(recibo.firma_receptor_id,null);assert.equal(recibo.datos_historicos.metodo_recepcion,'FIRMA_MANUAL');
console.log('I: recepción manual transaccional y constancia sin imagen ficticia OK');
await api(firmasRouter,'post','/mi-firma',{confirmarRegistro:true,firmaNueva:png},soporte);
await api(firmasLogisticaRouter,'post','/',{confirmarRegistro:true,firmaNueva:png},soporte);
db.equipos[0].marca='Marca cambiada';db.logistica[0].nombre='Nombre cambiado';
assert.deepEqual(await tx(c=>emitirConstancia(c,1,'SALIDA',soporte)),salida);
assert.equal((await obtenerConstancia(cliente(),1,salida.id,soporte)).firma_remitente_id,1);
assert.equal((await obtenerConstancia(cliente(),1,salida.id,soporte)).firma_logistica_id,2);
assert(Buffer.isBuffer(await imagenConstancia(cliente(),1,salida.id,'logistica',sucursal)));
console.log('K–L: reimpresión usa snapshot y firmas anteriores tras actualizar titulares/equipo OK');
assert.equal(salida.datos_historicos.numero_ticket_visible,'');assert.equal(salida.datos_historicos.observacion,'');assert.equal(salida.datos_historicos.autorizado_por_nombre,'');
console.log('M–N: ticket/observación ausentes quedan vacíos OK');
// Otra recepción digital: conservar firmas de salida y agregar la exacta del receptor.
const id=otroTraslado();db.traslados[id-1].tipo='Transferencia';db.traslados[id-1].ticket_id=null;db.traslados[id-1].aprobado_por_nombre_historico='Aprobador Histórico';
let s2=await tx(c=>emitirConstancia(c,id,'SALIDA',sucursal));assert.equal(s2.datos_historicos.autorizado_por_nombre,'Aprobador Histórico');
await recepcionar({autorizarFirma:true,firmaNueva:png},id);
const d2=await tx(c=>emitirConstancia(c,id,'RECEPCION',sucursal));assert.equal(d2.firma_receptor_id,db.recepciones[1].firma_id);assert.equal(d2.firma_remitente_id,s2.firma_remitente_id);assert.equal(d2.firma_logistica_id,s2.firma_logistica_id);assert.equal(d2.datos_historicos.recibido_por_nombre,'Richard Histórico');
console.log('J/O: digital incorpora 3 firmas; transferencia usa aprobador real OK');
const historico=otroTraslado();Object.assign(db.traslados[historico-1],{tipo:'Devolución',estado:'Recibido',firma_remitente_id:null,firma_logistica_id:null,despachado_por_id:null,personal_logistica_id:null});
const h=await tx(c=>emitirConstancia(c,historico,'RECEPCION',soporte));assert.equal(h.firma_remitente_id,null);assert.equal(h.firma_logistica_id,null);assert.equal(h.firma_receptor_id,null);assert.equal(h.datos_historicos.autorizado_por_nombre,'');
console.log('P–Q: devolución sin aprobación e histórico sin firmas no inventan datos OK');
const ajeno={...sucursal,dependenciaId:99};
await assert.rejects(obtenerConstancia(cliente(),1,salida.id,ajeno),{status:404});await assert.rejects(imagenConstancia(cliente(),1,salida.id,'remitente',ajeno),{status:404});
assert.equal((await api(firmasLogisticaRouter,'post','/',{confirmarRegistro:true,firmaNueva:png},sucursal)).codigo,403);
for(const r of [firmasRouter,firmasLogisticaRouter,constanciasRouter])assert(!r.stack.some(l=>l.route?.methods.delete));
assert(!firmasRouter.stack.some(l=>l.route?.path==='/:id'));
console.log('R–T: ajenos y usuario de sucursal administrando firma logística rechazados; sin API genérica ni DELETE OK');
const sql=await fs.readFile(new URL('../migrations/019_constancias_firmas_traslado.sql',import.meta.url),'utf8');validarSqlNoDestructivo('019_constancias_firmas_traslado.sql',prepararSql(sql));assert.match(sql,/constancias_inmutables/);assert.match(sql,/firma_id IS NULL/);assert(!/ON DELETE CASCADE/.test(sql));
// No aceptar IDs ni autorizar manual sin la confirmación explícita.
await assert.rejects(recepcionar({metodoRecepcion:'FIRMA_MANUAL'}),{status:400});await assert.rejects(recepcionar({metodoRecepcion:'FIRMA_MANUAL',confirmarFirmaManual:true,firmaId:1}),{status:400});
const ultima=otroTraslado();fallo='INSERT INTO equipo_respaldo_movimientos';const antesFallo=copia(db);await assert.rejects(recepcionar({metodoRecepcion:'FIRMA_MANUAL',confirmarFirmaManual:true},ultima),/Fallo simulado/);assert.deepEqual(db,antesFallo);
console.log('Rollback manual, autorización explícita y migración 019 revisados. G se valida en verificar-remision-ui.mjs. Sin PostgreSQL.');
fallo = null;
const emisiones = await Promise.all([tx(c=>emitirConstancia(c,ultima,'SALIDA',soporte)),tx(c=>emitirConstancia(c,ultima,'SALIDA',soporte))]);
assert.equal(emisiones[0].id,emisiones[1].id);
assert.equal(db.constancias.filter(c=>c.traslado_id===ultima && c.etapa==='SALIDA').length,1);
console.log('Emisión concurrente idempotente: una sola versión de SALIDA OK.');

// Devoluciones: ruta y servicios reales, persistencia simulada y PNG validados.
async function prepararDevolucion(conFirma = true) {
  reset('Devolución', 4);
  Object.assign(db.traslados[0], { dependencia_origen_id: 18, dependencia_destino_id: 1,
    origen_nombre_historico: 'Sucursal 18', destino_nombre_historico: 'Oficina Central - Soporte IT',
    fecha_salida: '2026-10-12T12:00:00Z', despachado_por_id: 7, despachado_por_nombre_historico: 'Richard Histórico',
    personal_logistica_id: 1, personal_logistica_nombre_historico: 'Diego Test' });
  Object.assign(db.equipos[0], { dependencia_actual_id: 18, ubicacion_actual: 'Sucursal 18' });
  await api(firmasRouter, 'post', '/mi-firma', { confirmarRegistro: true, firmaNueva: png }, sucursal);
  await api(firmasLogisticaRouter, 'post', '/', { confirmarRegistro: true, firmaNueva: png }, soporte);
  db.traslados[0].firma_remitente_id = db.usuarios[0].firma_actual_id;
  db.traslados[0].firma_logistica_id = db.logistica[0].firma_actual_id;
  if (conFirma) await api(firmasRouter, 'post', '/mi-firma', { confirmarRegistro: true, firmaNueva: png }, soporte);
  return tx(c => emitirConstancia(c, 1, 'SALIDA', soporte));
}
const bodySoporte = { estadoFinal: 'Disponible', estadoFisico: 'Bueno', observacion: '', autorizarFirma: true };
const recibirSoporte = (body = bodySoporte) => api(trasladoRouter, 'post', '/:id/recepcionar-soporte', body, soporte);
for (const estadoFinal of ['Disponible', 'En reparación']) {
  const original = await prepararDevolucion();
  const firmaId = db.usuarios[1].firma_actual_id;
  assert.equal((await recibirSoporte({ ...bodySoporte, estadoFinal, observacion: 'Revisión técnica' })).codigo, 200);
  const evidencia = db.recepciones[0];
  assert.equal(evidencia.firma_id, firmaId); assert.equal(evidencia.recibido_por_id, 8);
  assert.equal(evidencia.firma_autorizada_por_id, 8); assert.equal(evidencia.dependencia_id, 1);
  assert.equal(evidencia.dependencia_nombre_historico, 'Oficina Central - Soporte IT');
  assert.equal(evidencia.metodo, 'FIRMA_REGISTRADA');
  assert.equal(db.equipos[0].estado, estadoFinal); assert.equal(db.equipos[0].dependencia_actual_id, 1);
  assert.equal(db.traslados[0].recibido_por_nombre_historico, 'Sergio Test');
  assert.equal(db.movimientos.length, 1); assert.equal(db.eventos.length, 1);
  const recepcion = db.constancias.find(c => c.etapa === 'RECEPCION');
  assert.equal(recepcion.firma_receptor_id, firmaId);
  assert.equal(recepcion.firma_remitente_id, original.firma_remitente_id);
  assert.equal(recepcion.firma_logistica_id, original.firma_logistica_id);
  assert.equal(recepcion.datos_historicos.recibido_por_nombre, 'Sergio Test');
  await api(firmasRouter, 'post', '/mi-firma', { confirmarRegistro: true, firmaNueva: png }, soporte);
  assert.notEqual(db.usuarios[1].firma_actual_id, firmaId);
  assert.deepEqual(await tx(c => emitirConstancia(c, 1, 'RECEPCION', soporte)), recepcion);
  assert.deepEqual(await imagenConstancia(cliente(), 1, recepcion.id, 'receptor', soporte), db.firmas.find(f => f.id === firmaId).contenido);
  assert.deepEqual(await tx(c => emitirConstancia(c, 1, 'SALIDA', soporte)), original);
  assert.equal(original.firma_receptor_id, null);
  assert.equal((await recibirSoporte()).codigo, 409);
}
console.log('Soporte A–D/K: evidencia, tres firmas, reimpresión congelada, SALIDA intacta y ambos estados OK.');
await prepararDevolucion();
const sinCambios = copia(db);
for (const extra of [{ firmaId: 1 }, { firmaNueva: png }, { metodoRecepcion: 'FIRMA_MANUAL' }, { autorizarFirma: false }]) {
  assert.equal((await recibirSoporte({ ...bodySoporte, ...extra })).codigo, 400);
  assert.deepEqual(db, sinCambios);
}
db.usuarios[1].firma_actual_id = db.usuarios[0].firma_actual_id;
assert.equal((await recibirSoporte()).codigo, 409); assert.equal(db.recepciones.length, 0);
await prepararDevolucion(false);
const sinFirma = copia(db);
assert.equal((await recibirSoporte()).codigo, 400); assert.deepEqual(db, sinFirma);
// Después de registrar/actualizar, la siguiente recepción toma el puntero nuevo.
await api(firmasRouter, 'post', '/mi-firma', { confirmarRegistro: true, firmaNueva: png }, soporte);
const nuevaVersion = db.usuarios[1].firma_actual_id;
assert.equal((await recibirSoporte()).codigo, 200); assert.equal(db.recepciones[0].firma_id, nuevaVersion);
console.log('Soporte F/G: inyección y titular ajeno rechazados; sin firma no hay cambios; registro permite continuar OK.');
for (const cambio of [{ estado: 'INACTIVO' }, { rol: 'USUARIO' }, { debe_cambiar_password: true }]) {
  await prepararDevolucion(); Object.assign(db.usuarios[1], cambio);
  assert.equal((await recibirSoporte()).codigo, 403); assert.equal(db.recepciones.length, 0);
}
for (const punto of ['INSERT INTO public.equipo_respaldo_recepciones', 'UPDATE equipo_respaldo_traslados',
  'UPDATE equipos_respaldo', 'INSERT INTO equipo_respaldo_movimientos', 'INSERT INTO ticket_historial',
  'INSERT INTO public.equipo_respaldo_constancias']) {
  await prepararDevolucion(); const antes = copia(db); fallo = punto;
  await assert.rejects(recibirSoporte(), /Fallo simulado/); assert.deepEqual(db, antes);
}
fallo = null;
console.log('Soporte: usuario vigente y rollback completo en evidencia, estados, movimiento, ticket y constancia OK.');
