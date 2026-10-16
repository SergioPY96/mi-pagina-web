// Ejecución aislada: todas las consultas son simuladas, sin conexión a PostgreSQL.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import pool from '../src/config/database.js';
import router from '../src/routes/personal-logistica.routes.js';

let rol = 'ADMINISTRADOR';
let estadoUsuario = 'ACTIVO';
let temporal = false;
const personas = [];
pool.connect = async () => { throw new Error('No se permite conexión real'); };
pool.query = async (sql, p = []) => {
  if (sql.includes('FROM usuarios u')) return { rows: [{ id: 1, rol, estado: estadoUsuario, debe_cambiar_password: temporal }] };
  const resultado = rows => ({ rows: structuredClone(rows), rowCount: rows.length });
  if (sql.startsWith('SELECT')) {
    assert.match(sql, /ORDER BY activo DESC, nombre ASC, id ASC/);
    return resultado(personas.filter(x => !p.length || x.activo === p[0]).sort((a,b) => Number(b.activo)-Number(a.activo) || a.nombre.localeCompare(b.nombre) || a.id-b.id));
  }
  if (sql.startsWith('INSERT')) {
    assert.match(sql, /\(nombre\) VALUES \(\$1\)/);
    const persona = { id: personas.length + 1, nombre: p[0], activo: true, fechaRegistro: 'inicial', fechaActualizacion: 'inicial' };
    personas.push(persona); return resultado([persona]);
  }
  if (sql.startsWith('UPDATE')) {
    assert.match(sql, /fecha_actualizacion = NOW\(\)/);
    const persona = personas.find(x => String(x.id) === p[0]);
    if (!persona) return resultado([]);
    if (p[1] !== null) persona.nombre = p[1];
    if (p[2] !== null) persona.activo = p[2];
    persona.fechaActualizacion = 'actualizada'; return resultado([persona]);
  }
  assert.fail('Consulta inesperada');
};
async function llamar(method, body, id = '1', query = {}, json = true) {
  const route = router.stack.find(l => l.route?.methods[method]);
  const handlers = [...router.stack.filter(l => !l.route && l.handle.length < 4).map(l => l.handle), ...route.route.stack.map(l => l.handle)];
  const req = { body, params: { id }, query, is: () => json, session: { usuario: { id: 1, rol: 'ADMINISTRADOR' }, destroy(cb) { cb(); } } };
  const res = { codigo: 200, status(n) { this.codigo = n; return this; }, json(datos) { this.datos = datos; return this; } };
  for (const handler of handlers) {
    let sigue = false;
    await handler(req, res, error => { if (error) throw error; sigue = true; });
    if (!sigue) break;
  }
  return res;
}
for (const [caso, valor] of [['A','ADMINISTRADOR'],['B','ADMINISTRADOR'],['C','USUARIO']]) {
  rol = valor;
  assert.equal((await llamar('get')).codigo, valor === 'USUARIO' ? 403 : 200);
  if (valor === 'USUARIO') for (const method of ['post','patch']) assert.equal((await llamar(method,{nombre:'Prueba'})).codigo,403);
  console.log(caso + ': permisos vigentes OK');
}
rol = 'ADMINISTRADOR';
assert.equal((await llamar('post', { nombre: '  Diego Sanchez  ' })).codigo, 201);
assert.equal(personas[0].nombre, 'Diego Sanchez'); console.log('D: alta y trim OK');
for (const nombre of ['', '  ', '\t\n']) assert.equal((await llamar('post',{nombre})).codigo,400);
console.log('E: vacío/espacios OK');
assert.equal((await llamar('post',{nombre:'a'.repeat(151)})).codigo,400); console.log('F: longitud OK');
assert.equal((await llamar('patch',{nombre:'Diego Actualizado'})).codigo,200);
assert.equal(personas[0].nombre,'Diego Actualizado'); assert.equal(personas[0].fechaActualizacion,'actualizada'); console.log('G: edición OK');
assert.equal((await llamar('patch',{activo:false},'999')).codigo,404); console.log('H: inexistente OK');
assert.equal((await llamar('patch',{activo:false})).codigo,200); assert.equal(personas[0].activo,false); console.log('I: inactivar OK');
for (const [caso, estado, cantidad] of [['M','todos',1],['N','inactivos',1],['O','activos',0]]) {
  assert.equal((await llamar('get',undefined,'1',{estado})).datos.length,cantidad); console.log(caso+': filtro OK');
}
assert.equal((await llamar('patch',{activo:true})).codigo,200); console.log('J: activar OK');
assert.equal((await llamar('get')).datos.length,1); console.log('P: reactivado en Activos OK');
assert.equal((await llamar('patch',{activo:'false'})).codigo,400); console.log('K: boolean estricto OK');
for (const campo of ['id','activo','fechaRegistro','fechaActualizacion','firma','usuario','rol','dependencia']) {
  assert.equal((await llamar('post',{nombre:'Otro',[campo]:'protegido'})).codigo,400);
  if (campo !== 'activo') assert.equal((await llamar('patch',{[campo]:'protegido'})).codigo,400);
}
console.log('L: campos protegidos OK');
assert.ok(!router.stack.some(l => l.route?.methods.delete)); console.log('Q: sin endpoint DELETE OK');
const raiz = new URL('../../',import.meta.url);
const js = await fs.readFile(new URL('frontend/js/personal_logistica.js',raiz),'utf8');
const html = await fs.readFile(new URL('frontend/registro_backup.html',raiz),'utf8');
assert.doesNotMatch(js,/\bDELETE\b|eliminar/i);
assert.doesNotMatch(html.slice(html.indexOf('<section id="personalLogistica"'),html.indexOf('</main>')),/eliminar/i);
for (const [,id] of js.matchAll(/\$\('([^']+)'\)/g)) assert.ok(html.includes(`id="${id}"`),id);
for (const [,contenido] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)) if (contenido.trim()) new vm.Script(contenido);
console.log('R: sin eliminación frontend; IDs y sintaxis inline OK');
for (const body of [null,[],{}, {nombre:123}]) assert.equal((await llamar('post',body)).codigo,400);
assert.equal((await llamar('post',{nombre:'Prueba'},'1',{},false)).codigo,400);
assert.equal((await llamar('patch',{})).codigo,400);
for (const id of ['0','-1','1.5','1e2','9223372036854775808']) assert.equal((await llamar('patch',{activo:false},id)).codigo,400);
assert.equal((await llamar('get',undefined,'1',{estado:'otro'})).codigo,400);
estadoUsuario = 'INACTIVO'; assert.equal((await llamar('get')).codigo,403);
estadoUsuario = 'ACTIVO'; temporal = true; assert.equal((await llamar('get')).codigo,403); temporal = false;
assert.equal((await llamar('post',{nombre:'Diego Actualizado'})).codigo,201);
assert.equal((await llamar('patch',{nombre:'  Nombre  ',activo:false},'2')).codigo,200);
assert.equal(personas[1].nombre,'Nombre'); assert.equal(personas[1].activo,false);
const sql = await fs.readFile(new URL('../migrations/015_personal_logistica.sql',import.meta.url),'utf8');
assert.match(sql,/^BEGIN;/); assert.match(sql,/COMMIT;\s*$/);
assert.doesNotMatch(sql,/\bDELETE\b|\bCASCADE\b|\bINSERT\b|\bUNIQUE\b|\bALTER\b/i);
console.log('Extras: JSON, IDs, usuario inactivo, contraseña temporal, homónimos, PATCH combinado y revisión estática SQL OK');
await pool.end();
