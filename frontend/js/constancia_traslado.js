(() => {
  const parametros = new URLSearchParams(location.search), traslado = parametros.get('traslado');
  // Se fija al entrar: agregar constancia al URL tras emitir no cambia el modo operativo.
  const soloLectura = parametros.has('constancia');
  let recepcionExistente = null;
  const $ = id => document.getElementById(id);
  const escapar = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fecha = v => v ? new Date(v).toLocaleDateString('es-PY', { timeZone: 'America/Asuncion' }) : '';
  let urls = [], cargando = false;
  const base = '/api/traslados-respaldo/' + encodeURIComponent(traslado) + '/constancias';
  async function api(ruta, opciones = {}) {
    if (soloLectura && opciones.method && opciones.method !== 'GET') throw new Error('La consulta histórica es de solo lectura.');
    const r = await fetch(base + ruta, { credentials: 'same-origin', cache: 'no-store', ...opciones });
    if (!r.ok) { const e = await r.json(); throw new Error(e.error || 'No se pudo cargar la remisión.'); }
    return r;
  }
  function copia(c, archiva, imagenes) {
    const d = c.datos;
    const fila = (nombre, valor) => `<tr><th>${nombre}</th><td>${escapar(valor)}</td></tr>`;
    const firma = (puesto, titulo, nombre) => `<section class="firma"><h3>${titulo}</h3><div class="firma-imagen">${imagenes[puesto] ? `<img src="${imagenes[puesto]}" alt="Firma de ${escapar(nombre)}">` : ''}</div><div class="firma-nombre">${escapar(nombre)}</div><small>Firma y sello</small>${puesto === 'receptor' && d.metodo_recepcion === 'FIRMA_MANUAL' ? '<small>Método: Firma manual</small>' : ''}</section>`;
    return `<article class="copia"><header class="cabecera"><img src="assets/logo-soporte-it.png" alt="La Plata · Soporte IT"><h2>TRASLADO BIENES DE USO</h2><div class="control"><div>Código: FL-ADM-07</div><div>Revisión N°: 00</div><div>Fecha de Vigencia: 18/05/2022</div><div>Página: 1 de 1</div></div></header>
      <p class="archivo">Archiva: ${archiva}</p><table class="datos"><tbody>
      ${fila('Fecha', fecha(d.fecha_salida))}${fila('Código de Bien de uso', d.codigo_bien_uso)}${fila('Local Origen', d.origen_nombre_historico)}${fila('Destino', d.destino_nombre_historico)}${fila('Descripción', d.descripcion_visible)}${fila('Motivo de traslado', d.motivo)}${fila('N° de caso de ticket', d.numero_ticket_visible)}${fila('Autorizado por', d.autorizado_por_nombre)}${fila('Observación', d.observacion)}
      </tbody></table><div class="firmas">${firma('remitente','Remitido por',d.remitido_por_nombre)}${firma('logistica','Traslado por',d.personal_logistica_nombre)}${firma('receptor','Recibo por',c.etapa === 'SALIDA' ? '' : d.recibido_por_nombre)}</div>
      <p class="pie">Traslado ${escapar(traslado)} · Emisión ${escapar(c.id)} · Versión ${escapar(c.version)} · ${escapar(c.etapa)}${d.fecha_recepcion ? ' · Recepción: ' + escapar(fecha(d.fecha_recepcion)) : ''}</p></article>`;
  }
  async function mostrar(id) {
    if (cargando) return;
    cargando = true; $('imprimir').disabled = true; $('emisiones').disabled = true;
    document.body.classList.add('documento-invalido'); $('mensaje').textContent = 'Cargando remisión...';
    try {
      const c = await (await api('/' + encodeURIComponent(id))).json();
      if (c.versionPlantilla !== 'FL-ADM-07-R00-20220518') throw new Error('Versión de plantilla no compatible.');
      urls.forEach(URL.revokeObjectURL); urls = [];
      const imagenes = {};
      for (const puesto of ['remitente','logistica','receptor']) if (c.firmas[puesto]) {
        const r = await api('/' + encodeURIComponent(c.id) + '/firmas/' + puesto);
        imagenes[puesto] = URL.createObjectURL(await r.blob()); urls.push(imagenes[puesto]);
      }
      $('hoja').innerHTML = copia(c, 'Remitente', imagenes) + copia(c, 'Destinatario', imagenes);
      await Promise.all([...$('hoja').querySelectorAll('img')].map(i => i.decode()));
      // Ajuste limitado para textos largos; nunca recortar datos ni imprimir páginas incompletas.
      for (const n of $('hoja').querySelectorAll('.copia')) {
        for (let size = 9; size >= 7.5; size -= .25) {
          n.style.fontSize = size + 'pt';
          if (n.scrollHeight <= n.clientHeight + 1) break;
        }
        if (n.scrollHeight > n.clientHeight + 1) throw new Error('El contenido excede una hoja A4. No se imprimirá una remisión recortada.');
      }
      $('mensaje').textContent = ''; document.body.classList.remove('documento-invalido');
      $('imprimir').disabled = false; $('emisiones').value = String(c.id);
      const url = new URL(location.href); url.searchParams.set('constancia', c.id); history.replaceState(null, '', url);
    } catch (e) { $('mensaje').textContent = e.message; }
    finally { cargando = false; $('emisiones').disabled = false; }
  }
  $('imprimir').addEventListener('click', () => { if (!$('imprimir').disabled) window.print(); });
  $('verRecepcion').addEventListener('click', async () => {
    if (cargando) return;
    $('verRecepcion').disabled = true;
    try {
      if (soloLectura) {
        if (recepcionExistente) await mostrar(recepcionExistente);
        return;
      }
      const c = await (await api('', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ etapa: 'RECEPCION' }) })).json();
      if (![...$('emisiones').options].some(o => o.value === String(c.id))) {
        const opcion = document.createElement('option'); opcion.value = c.id; opcion.textContent = `RECEPCION · Versión ${c.version}`; $('emisiones').append(opcion);
      }
      await mostrar(c.id);
    } catch (e) { $('mensaje').textContent = e.message; }
    finally { $('verRecepcion').disabled = false; }
  });
  $('emisiones').addEventListener('change', () => mostrar($('emisiones').value));
  window.addEventListener('pagehide', () => urls.forEach(URL.revokeObjectURL));
  (async () => {
    document.body.classList.add('documento-invalido');
    try {
      if (!/^[1-9]\d*$/.test(traslado || '')) throw new Error('Traslado inválido.');
      let id = parametros.get('constancia');
      if (soloLectura && !/^[1-9]\d*$/.test(id || '')) throw new Error('Constancia inválida.');
      if (!id) {
        const etapa = parametros.get('etapa') || 'SALIDA';
        const c = await (await api('', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ etapa }) })).json(); id = c.id;
      }
      const lista = await (await api('')).json();
      recepcionExistente = lista.find(c => c.etapa === 'RECEPCION')?.id ?? null;
      $('emisiones').innerHTML = lista.map(c => `<option value="${escapar(c.id)}">${escapar(c.etapa)} · Versión ${escapar(c.version)}</option>`).join('');
      await mostrar(id);
      if (soloLectura) {
        $('verRecepcion').hidden = !recepcionExistente;
        return;
      }
      // Solo determina disponibilidad de la acción; el documento visible sigue siendo el snapshot.
      const estado = await fetch('/api/traslados-respaldo/' + encodeURIComponent(traslado), { credentials: 'same-origin', cache: 'no-store' });
      if (estado.ok) $('verRecepcion').hidden = (await estado.json()).traslado?.estado !== 'Recibido';
    } catch (e) { $('mensaje').textContent = e.message; }
  })();
})();
