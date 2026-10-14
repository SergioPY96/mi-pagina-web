(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const seccion = $('personalLogistica');
  const modal = $('modalPersonalLogistica');
  const lista = $('listaPersonalLogistica');
  let personas = [];
  let editando = null;
  let ocupado = false;
  const escapar = valor => String(valor).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function bloquear(valor) {
    ocupado = valor;
    seccion.setAttribute('aria-busy', String(valor));
    for (const control of [...seccion.querySelectorAll('button, select'), ...modal.querySelectorAll('button, input')]) control.disabled = valor;
  }
  async function api(url = '', opciones = {}) {
    const res = await fetch('/api/personal-logistica' + url, { credentials: 'same-origin', ...opciones });
    let datos;
    try { datos = await res.json(); } catch { throw new Error('Respuesta no válida del servidor.'); }
    if (!res.ok) throw new Error(datos.error || 'No fue posible completar la operación.');
    return datos;
  }
  function renderizar() {
    lista.innerHTML = personas.length ? `<table><thead><tr><th>Nombre</th><th>Estado</th><th>Firma</th><th>Acciones</th></tr></thead><tbody>${personas.map(p => `<tr><td>${escapar(p.nombre)}</td><td>${p.activo ? 'Activo' : 'Inactivo'}</td><td>${p.tieneFirma ? 'Registrada' : 'Sin registrar'}</td><td><div class="logistica-controles"><button type="button" data-editar="${escapar(p.id)}" aria-label="Editar a ${escapar(p.nombre)}">Editar</button><button type="button" data-estado="${escapar(p.id)}" aria-label="${p.activo ? 'Inactivar' : 'Activar'} a ${escapar(p.nombre)}">${p.activo ? 'Inactivar' : 'Activar'}</button>${p.tieneFirma ? `<button type="button" data-firma="${escapar(p.id)}">Ver firma</button><button type="button" data-firma="${escapar(p.id)}">Actualizar firma</button>` : `<button type="button" data-firma="${escapar(p.id)}">Registrar firma</button>`}</div></td></tr>`).join('')}</tbody></table>` : '<p>No hay personas para este filtro.</p>';
  }
  async function cargar() {
    personas = await api('?estado=' + encodeURIComponent($('filtroPersonalLogistica').value));
    renderizar();
  }
  async function actualizar() {
    if (ocupado) return;
    bloquear(true);
    $('mensajePersonalLogistica').textContent = 'Cargando...';
    try { await cargar(); $('mensajePersonalLogistica').textContent = ''; }
    catch (error) { personas = []; lista.innerHTML = ''; $('mensajePersonalLogistica').textContent = error.message; }
    finally { bloquear(false); }
  }
  function abrir(persona = null) {
    if (ocupado) return;
    editando = persona;
    $('tituloModalPersonalLogistica').textContent = persona ? 'Editar persona' : 'Agregar persona';
    $('nombrePersonalLogistica').value = persona?.nombre || '';
    $('errorPersonalLogistica').textContent = '';
    modal.showModal();
    $('nombrePersonalLogistica').focus();
  }
  $('agregarPersonalLogistica').addEventListener('click', () => abrir());
  $('cancelarPersonalLogistica').addEventListener('click', () => { if (!ocupado) modal.close(); });
  modal.addEventListener('cancel', event => { if (ocupado) event.preventDefault(); });
  $('filtroPersonalLogistica').addEventListener('change', actualizar);
  $('actualizarPersonalLogistica').addEventListener('click', actualizar);
  $('formPersonalLogistica').addEventListener('submit', async event => {
    event.preventDefault();
    if (ocupado) return;
    const nombre = $('nombrePersonalLogistica').value.trim();
    if (!nombre || [...nombre].length > 150) { $('errorPersonalLogistica').textContent = 'Ingrese un nombre de 1 a 150 caracteres.'; return; }
    bloquear(true);
    $('guardarPersonalLogistica').textContent = 'Guardando...';
    $('errorPersonalLogistica').textContent = '';
    try {
      await api(editando ? '/' + encodeURIComponent(editando.id) : '', { method: editando ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nombre }) });
      modal.close();
      $('mensajePersonalLogistica').textContent = 'Persona guardada.';
      try { await cargar(); } catch (error) { lista.innerHTML = ''; $('mensajePersonalLogistica').textContent = 'Persona guardada. No se pudo actualizar el listado: ' + error.message; }
    } catch (error) { $('errorPersonalLogistica').textContent = error.message; }
    finally { bloquear(false); $('guardarPersonalLogistica').textContent = 'Guardar'; }
  });
  lista.addEventListener('click', async event => {
    if (ocupado) return;
    const boton = event.target.closest('button[data-editar], button[data-estado], button[data-firma]');
    if (!boton) return;
    const persona = personas.find(p => String(p.id) === (boton.dataset.editar || boton.dataset.estado || boton.dataset.firma));
    if (!persona) return;
    if (boton.dataset.firma) {
      window.abrirRegistroFirma({ endpoint: '/api/personal-logistica/' + encodeURIComponent(persona.id) + '/firma', nombre: persona.nombre, editar: boton.textContent === 'Actualizar firma', onSaved: actualizar }); return;
    }
    if (boton.dataset.editar) { abrir(persona); return; }
    if (persona.activo && !window.confirm(`¿Desea inactivar a ${persona.nombre}?\nYa no podrá ser seleccionado para nuevos traslados.`)) return;
    bloquear(true);
    boton.textContent = 'Guardando...';
    try {
      await api('/' + encodeURIComponent(persona.id), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ activo: !persona.activo }) });
      $('mensajePersonalLogistica').textContent = persona.activo ? 'Persona inactivada.' : 'Persona activada.';
      try { await cargar(); } catch (error) { lista.innerHTML = ''; $('mensajePersonalLogistica').textContent += ' No se pudo actualizar el listado: ' + error.message; }
    } catch (error) { $('mensajePersonalLogistica').textContent = error.message; boton.textContent = persona.activo ? 'Inactivar' : 'Activar'; }
    finally { bloquear(false); }
  });
  actualizar();
})();
