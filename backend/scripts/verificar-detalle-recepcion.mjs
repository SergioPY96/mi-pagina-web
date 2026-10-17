// Rutas y render reales con datos simulados; no conecta a PostgreSQL.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import pool from '../src/config/database.js';
import router from '../src/routes/equipos-respaldo-usuario.routes.js';

const evidencia = { trasladoId: 51, recibidoPor: 'Receptor histórico', fechaRecepcion: '2026-10-12T18:28:00Z',
  metodo: 'FIRMA_MANUAL', constanciaId: 70, constanciaEtapa: 'RECEPCION' };
let query;
pool.query = async (sql, params) => {
  query = sql;
  const rows = params[0] === 18 && params[1] === 3 ? [{ id: 3, codigo_bien_uso: '2013.258',
    estado: 'En uso', puede_transferir: true, recepcion_actual: evidencia }] : [];
  return { rows, rowCount: rows.length };
};
const handler = router.stack.find(l => l.route?.path === '/:id').route.stack[0].handle;
async function detalle(dependenciaId) {
  const res = { codigo: 200, status(c) { this.codigo = c; return this; }, json(d) { this.datos = d; } };
  await handler({ usuario: { dependenciaId }, params: { id: '3' } }, res, e => { throw e; }); return res;
}
const respuesta = await detalle(18);
assert.deepEqual(respuesta.datos.equipo.recepcionActual, evidencia);
assert.deepEqual(respuesta.datos.equipo.accionesPermitidas, ['devolver','solicitar-transferencia']);
assert.equal((await detalle(99)).codigo, 404);
// Revisar que la selección SQL no se reduzca al último traslado/constancia del equipo.
assert.match(query, /ORDER BY m.created_at DESC, m.id DESC LIMIT 1\) actual/);
assert.match(query, /t.id = actual.traslado_id AND t.equipo_id = e.id/);
assert.match(query, /actual.estado_nuevo = 'En uso'/);
assert.match(query, /actual.dependencia_destino_id = e.dependencia_actual_id/);
assert.match(query, /t.dependencia_destino_id = e.dependencia_actual_id/);
assert.match(query, /r.traslado_id = t.id/);
assert.match(query, /WHERE traslado_id = t.id AND etapa IN/);
assert.match(query, /CASE WHEN etapa = 'RECEPCION' THEN 0 ELSE 1 END/);
assert.match(query, /COALESCE\(r.fecha_recepcion, t.fecha_recepcion\)/);
assert.match(query, /e.dependencia_actual_id = \$1 AND e.estado = 'En uso'/);
assert(!query.includes('firma_actual_id'));

const pagina = await fs.readFile(new URL('../../frontend/tickets.html', import.meta.url), 'utf8');
const ids = [...pagina.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
const elementos = new Map(ids.map(id => [id, { addEventListener() {}, style: {}, setAttribute() {} }]));
let fuente = await fs.readFile(new URL('../../frontend/js/respaldos_usuario.js', import.meta.url), 'utf8');
fuente = fuente.replace('  async function abrirEquipoAsignado', '  window.renderRecepcion = mostrarRecepcionActual; window.abrirEquipo = abrirEquipoAsignado;\n  async function abrirEquipoAsignado');
const contexto = { document: { getElementById: id => elementos.get(id) },
  window: { addEventListener() {}, usuarioSucursalHabilitado: true },
  fetch: async () => ({ ok: true, status: 200, json: async () => respuesta.datos }) };
vm.runInNewContext(fuente, contexto);
await contexto.window.abrirEquipo(3);
assert.match(elementos.get('contenidoEquipoAsignado').innerHTML, /recepcion-equipo/);
assert.match(elementos.get('contenidoEquipoAsignado').innerHTML, /traslado=51&constancia=70/);
assert.equal(elementos.get('iniciarDevolucionUsuario').hidden, false);
assert.equal(elementos.get('iniciarTransferenciaUsuario').hidden, false);
const render = contexto.window.renderRecepcion;
let html = render(evidencia);
assert.match(html, /Firma manual/); assert(!html.includes('Firma registrada'));
assert.match(render({ ...evidencia, metodo: 'FIRMA_REGISTRADA' }), /Firma registrada/);
assert.match(html, /Receptor histórico/);
assert(html.includes(new Date(evidencia.fechaRecepcion).toLocaleString('es-PY')));
assert.match(html, /traslado=51&constancia=70/); assert(!html.includes('etapa='));
assert.match(render({ ...evidencia, constanciaId: 69, constanciaEtapa: 'SALIDA' }), /traslado=51&constancia=69/);
const soloSalida = render({ ...evidencia, constanciaId: 69, constanciaEtapa: 'SALIDA' });
assert.match(soloSalida, /La constancia de recepción todavía no fue emitida/);
assert.match(soloSalida, /Ver constancia de salida/);
assert(!soloSalida.includes('Ver remisión'));
const sinDocumento = render({ ...evidencia, constanciaId: null, constanciaEtapa: null });
assert.match(sinDocumento, /La constancia de recepción todavía no fue emitida/);
assert(!sinDocumento.includes('<a '));
assert.match(render(evidencia), /Ver remisión de recepción/);
assert.equal(render(null), ''); assert.equal(render({}), '');
html = render({ recibidoPor: 'Histórico sin evidencia', fechaRecepcion: evidencia.fechaRecepcion });
assert(!html.includes('Ver remisión')); assert(!html.includes('Método de recepción'));
assert(!html.includes('undefined')); assert(!html.includes('null'));
assert.match(render({ recibidoPor: '<script>nombre</script>' }), /&lt;script&gt;/);
console.log('A–H: métodos, nombre histórico, fecha explícita, URL de emisión exacta y datos opcionales OK (render simulado).');
console.log('I–J: detalle ajeno 404 y acciones originales conservadas. Selección relacional y prioridad RECEPCION/SALIDA revisadas estáticamente. Sin PostgreSQL.');
