// Pruebas aisladas: servicios reales, consultas simuladas; no conecta a PostgreSQL.
// Ejecutar: node backend/scripts/verificar-destinos-respaldo.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { PNG } from 'pngjs';
import { normalizarFirma } from '../src/services/firmas.service.js';
import { iniciarTraslado } from '../src/services/traslados-respaldo.service.js';
import { solicitarTransferencia, decidirTransferencia } from '../src/services/transferencias-respaldo.service.js';
import { iniciarDevolucion, recibirDevolucion } from '../src/services/devoluciones-respaldo.service.js';

const sucursal = { id: 18, tipo: 'Sucursal', nombre: 'Sucursal 18', activa: true };
const otra = { ...sucursal, id: 2, nombre: 'Sucursal 02' };
const soporte = { id: 1, tipo: 'Oficina Central', nombre: 'Soporte', activa: true };
const oficinas = ['Talento Humano', 'Administración', 'Auditoría', 'Gerencia', 'SAC', 'Supervisores', 'Soporte']
  .map((nombre, i) => ({ id: 100 + i, tipo: 'Oficina Central', nombre, activa: true }));
const usuario = { id: 7, rol: 'USUARIO', dependenciaId: 18, nombreCompleto: 'Prueba', cedula: 'Prueba' };
const equipo = { id: 3, estado: 'En uso', dependencia_actual_id: 18, ubicacion_actual: 'Sucursal 18' };
const imagen = new PNG({ width: 100, height: 50 }); imagen.data.fill(255);
for (let x = 10; x < 70; x++) imagen.data.fill(0, (20 * 100 + x) * 4, (20 * 100 + x) * 4 + 3);
const normalizada = normalizarFirma('data:image/png;base64,' + PNG.sync.write(imagen).toString('base64'));
const firma = { id: 1, titular_tipo: 'USUARIO', titular_usuario_id: 7, titular_personal_logistica_id: null,
  clase: 'FIRMA_REGISTRADA', contenido: normalizada.contenido, tipo_mime: 'image/png',
  tamano_bytes: normalizada.contenido.length, ancho: normalizada.ancho, alto: normalizada.alto, hash_sha256: normalizada.hash };

function cliente({ dependencias = [sucursal, otra, soporte, ...oficinas], actual = equipo, traslado = null } = {}) {
  const escrituras = [];
  return {
    escrituras,
    async query(sql, p = []) {
      const q = sql.replace(/\s+/g, ' ').trim();
      const filas = rows => ({ rows, rowCount: rows.length });
      if (q.startsWith('SELECT * FROM public.usuarios')) return filas([{ id: 7, rol: 'ADMINISTRADOR', estado: 'ACTIVO', nombre_completo: 'Soporte', firma_actual_id: 1 }]);
      if (q.startsWith('SELECT * FROM public.firmas')) return filas([firma]);
      if (q.startsWith('SELECT * FROM public.equipo_respaldo_constancias')) return filas([]);
      if (q.startsWith('SELECT * FROM public.equipo_respaldo_recepciones')) return filas([{ firma_id: 1, recibido_por_id: 7, metodo: 'FIRMA_REGISTRADA' }]);
      if (q.startsWith('SELECT id, firma_actual_id, estado')) return filas([{id:p[0],estado:'ACTIVO',rol:'USUARIO',debe_cambiar_password:false,firma_actual_id:null}]);
      if (q.startsWith('SELECT id, firma_actual_id, activo')) return filas([{id:p[0],activo:true,firma_actual_id:null}]);
      if (q.includes('FROM public.personal_logistica')) return filas([{id:1,nombre:'Prueba Logística'}]);
      if (q.startsWith('SELECT * FROM dependencias')) return filas(dependencias.filter(d => String(d.id) === String(p[0])));
      if (q.startsWith('SELECT id FROM dependencias')) {
        assert.match(q, /tipo = 'Oficina Central' AND nombre = 'Soporte' AND activa = TRUE/);
        return filas(dependencias.filter(d => d.tipo === 'Oficina Central' && d.nombre === 'Soporte' && d.activa === true));
      }
      if (q.startsWith('SELECT * FROM equipos_respaldo')) return filas([actual]);
      if (q.startsWith('SELECT * FROM equipo_respaldo_traslados')) return filas(traslado ? [traslado] : []);
      if (q.startsWith('SELECT id FROM equipo_respaldo_traslados') || q.startsWith('SELECT t.ticket_id')) return filas([]);
      if (/^(INSERT|UPDATE) /.test(q)) {
        escrituras.push({ q, p });
        if (q.startsWith('UPDATE equipo_respaldo_traslados')) traslado.estado = 'Recibido';
        return filas(q.startsWith('INSERT INTO equipo_respaldo_traslados') ? [{ id: 10 }] : []);
      }
      assert.fail('Consulta inesperada: ' + q);
    }
  };
}

for (const ticketId of [null, 42]) {
  const c = cliente();
  await iniciarTraslado(c, { ...equipo, estado: 'Disponible', dependencia_actual_id: 1 }, 18, ticketId, 'Prueba', null, usuario, 1);
  assert.equal(c.escrituras[0].p[3], 18);
  assert.ok(c.escrituras.some(e => e.q.startsWith('INSERT INTO equipo_respaldo_movimientos')));
  for (const destino of [...oficinas, { ...otra, activa: false }, { ...otra, id: 999 }]) {
    const rechazado = destino.activa === false ? cliente({ dependencias: [destino] }) : cliente();
    await assert.rejects(iniciarTraslado(rechazado, { ...equipo, estado: 'Disponible' }, destino.id, ticketId, 'Prueba', null, usuario, 1),
      { status: 400, message: 'El destino del envío debe ser una sucursal activa.' });
    assert.equal(rechazado.escrituras.length, 0);
  }
}
console.log('A/C/D: envío a Sucursal permitido; oficinas, inactiva e inexistente rechazadas, con y sin ticket.');

const datos = { equipoId: 3, dependenciaDestinoId: 2, motivo: 'Prueba', observacion: null };
await solicitarTransferencia(cliente(), datos, usuario);
for (const id of [18, ...oficinas.map(d => d.id)]) {
  const c = cliente();
  await assert.rejects(solicitarTransferencia(c, { ...datos, dependenciaDestinoId: id }, usuario), { status: 409 });
  assert.equal(c.escrituras.length, 0);
}
for (const origen of [{ ...sucursal, tipo: 'Oficina Central' }, { ...sucursal, activa: false }]) {
  const c = cliente({ dependencias: [origen, otra] });
  await assert.rejects(solicitarTransferencia(c, datos, usuario), { status: 403 });
  const aprobacion = cliente({ dependencias: [origen, otra], traslado: {
    id: 10, equipo_id: 3, tipo: 'Transferencia', estado: 'Pendiente de aprobación', dependencia_origen_id: 18, dependencia_destino_id: 2
  } });
  await assert.rejects(decidirTransferencia(aprobacion, 10, true, '', { ...usuario, rol: 'ADMINISTRADOR' }), { status: 409 });
  assert.equal(aprobacion.escrituras.length, 0);
}
console.log('E/F/G: transferencia a otra Sucursal permitida; oficinas, mismo destino y origen inválido rechazados.');

const devolucion = cliente({ dependencias: [sucursal, soporte] });
await iniciarDevolucion(devolucion, 3, 'Prueba', null, usuario, '127.0.0.1', 1);
assert.equal(devolucion.escrituras[0].p[3], soporte.id);
for (const estado of ['Disponible', 'En reparación']) {
  const c = cliente({ dependencias: [sucursal, soporte], actual: { ...equipo, estado: 'En traslado' }, traslado: {
    id: 10, equipo_id: 3, tipo: 'Devolución', estado: 'En traslado', dependencia_origen_id: 18, dependencia_destino_id: 1, ticket_id: null, fecha_salida: '2026-10-12T12:00:00Z'
  } });
  await recibirDevolucion(c, 10, estado, 'Bueno', 'Prueba', usuario, '127.0.0.1', { autorizarFirma: true });
  const cambio = c.escrituras.find(e => e.q.startsWith('UPDATE equipos_respaldo'));
  assert.equal(cambio.p[1], estado);
  assert.equal(cambio.p[3], soporte.id);
}
console.log('H/I: devolución conserva Soporte como destino y recepción Disponible/En reparación.');

const fuente = await fs.readFile(new URL('../../frontend/js/registro_backup_api.js', import.meta.url), 'utf8');
const html = await fs.readFile(new URL('../../frontend/registro_backup.html', import.meta.url), 'utf8');
const selector = html.match(/<select\s+id="tipoDependenciaDestino"[\s\S]*?<\/select>/)[0];
assert.ok(!selector.includes('Oficina Central'));
const elementos = { tipoDependenciaDestino: { value: 'Sucursal' }, labelDestinoBackup: {}, dependenciaDestino: {} };
const contexto = vm.createContext({ document: { getElementById: id => elementos[id] }, escaparHTML: String,
  solicitarApi: async () => ({ dependencias: [sucursal, ...oficinas, { ...otra, activa: false }] }) });
vm.runInContext(fuente.slice(fuente.indexOf('let dependenciasBackup ='), fuente.indexOf('function limpiarFormularioEquipo()')), contexto);
await vm.runInContext('cargarDependenciasBackup()', contexto);
assert.match(elementos.dependenciaDestino.innerHTML, /Sucursal 18/);
for (const d of oficinas) assert.ok(!elementos.dependenciaDestino.innerHTML.includes(d.nombre));
assert.ok(!elementos.dependenciaDestino.innerHTML.includes('Sucursal 02'));
console.log('B: selector administrativo excluye oficinas e inactivas.');

const fuenteUsuario = await fs.readFile(new URL('../../frontend/js/respaldos_usuario.js', import.meta.url), 'utf8');
const htmlUsuario = await fs.readFile(new URL('../../frontend/tickets.html', import.meta.url), 'utf8');
const elementosUsuario = new Map([...htmlUsuario.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => [id, {
  hidden: false, style: {}, value: '', innerHTML: '', textContent: '', handlers: {},
  reset() {}, setAttribute() {}, addEventListener(evento, fn) { this.handlers[evento] = fn; }
}]));
for (const [, id] of fuenteUsuario.matchAll(/\$\('([^']+)'\)/g)) assert.ok(elementosUsuario.has(id), `ID ausente: ${id}`);
const contextoUsuario = vm.createContext({
  document: { getElementById: id => elementosUsuario.get(id) },
  window: { usuarioSucursalHabilitado: true, addEventListener() {}, location: { replace() {} } },
  fetch: async url => ({ ok: true, status: 200, json: async () => url === '/api/dependencias'
    ? { dependencias: [sucursal, otra, ...oficinas, { ...otra, id: 99, nombre: 'Inactiva', activa: false }] }
    : { equipo: { id: 3, dependenciaActualId: 18, tipoEquipo: 'Notebook', accionesPermitidas: ['solicitar-transferencia'] } }
  })
});
vm.runInContext(fuenteUsuario, contextoUsuario);
elementosUsuario.get('listaAsignadosUsuario').handlers.click({ target: { closest: () => ({ dataset: { equipoAsignado: '3' } }) } });
await new Promise(resolve => setImmediate(resolve));
await elementosUsuario.get('iniciarTransferenciaUsuario').handlers.click();
const opciones = elementosUsuario.get('destinoTransferenciaUsuario').innerHTML;
assert.match(opciones, /Sucursal 02/);
assert.ok(!opciones.includes('Sucursal 18'));
assert.ok(!opciones.includes('Inactiva'));
for (const d of oficinas) assert.ok(!opciones.includes(d.nombre));
console.log('F/G y DOM: selector de transferencia muestra solo otras sucursales activas.');
