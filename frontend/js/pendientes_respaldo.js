(() => {
  const $ = id => document.getElementById(id);
  const categorias = { POR_APROBAR: ['Por aprobar','porAprobar'], POR_RECIBIR: ['Por recibir','porRecibir'],
    EN_TRANSITO: ['En tránsito','enTransito'], EN_REPARACION: ['En reparación','enReparacion'] };
  const etiquetas = { VER_DETALLE:'Ver detalle',APROBAR:'Aprobar',RECHAZAR:'Rechazar',
    VER_TRASLADO:'Ver traslado',RECEPCIONAR:'Recepcionar devolución',CAMBIAR_ESTADO:'Cambiar estado' };
  let datos = null, categoria = 'POR_APROBAR', secuencia = 0, ocupado = false;
  const clave = item => item.trasladoId ? 't:' + item.trasladoId : 'e:' + item.equipoId;
  const fecha = valor => valor && Number.isFinite(new Date(valor).getTime()) ? new Date(valor).toLocaleString('es-PY') : '';
  const campo = (nombre, valor) => valor == null || valor === '' ? '' :
    `<p><strong>${nombre}:</strong> ${escaparHTML(String(valor))}</p>`;
  function render() {
    $('contadoresPendientes').hidden = !datos?.resumen.totalAtencion;
    $('contadoresPendientes').innerHTML = datos ? Object.entries(categorias).map(([id,[nombre,k]]) =>
      `<span>${nombre} <strong>${datos.resumen[k]}</strong></span>`).join('') : '';
    if (datos) {
      const total = datos.resumen.totalAtencion;
      $('estadoPendientes').textContent = total ? `${total} pendiente${total === 1 ? ' requiere' : 's requieren'} atención` : 'No hay pendientes actualmente.';
      $('fechaPendientes').textContent = 'Actualizado: ' + fecha(datos.generadoEn);
    }
    $('categoriasPendientes').innerHTML = Object.entries(categorias).map(([id,[nombre]]) =>
      `<button type="button" role="tab" id="pendiente-${id}" aria-controls="listaPendientes" aria-selected="${id === categoria}" tabindex="${id === categoria ? 0 : -1}" data-categoria="${id}">${nombre}</button>`).join('');
    $('listaPendientes').setAttribute('aria-labelledby','pendiente-' + categoria);
    const items = datos?.items.filter(i => i.categoria === categoria) || [];
    $('listaPendientes').innerHTML = !datos ? '<p>No fue posible cargar los pendientes. Pulse Actualizar para reintentar.</p>'
      : !items.length ? `<p>${datos.resumen.totalAtencion ? 'No hay pendientes en esta categoría.' : 'No hay pendientes actualmente.'}</p>`
      : items.map(item => {
        const reparar = item.categoria === 'EN_REPARACION', aprobar = item.categoria === 'POR_APROBAR';
        return `<article class="pendiente-item">
          <h4>${escaparHTML([item.tipoEquipo,item.marca,item.modelo].filter(Boolean).join(' ') || 'Equipo')}</h4>
          ${campo('Bien de uso',item.codigoBienUso)}
          ${reparar ? campo('Ubicación',item.ubicacion) : campo('Origen',item.origen) + campo('Destino',item.destino)}
          ${item.categoria === 'EN_TRANSITO' ? campo('Operación',item.tipoOperacion) : ''}
          ${campo(reparar ? 'Entrada a reparación' : aprobar ? 'Solicitud' : 'Salida',fecha(item.fechaBase))}
          <p class="pendiente-antiguedad">${escaparHTML(item.antiguedad?.texto || 'Fecha no registrada')}</p>
          ${campo(reparar ? 'Responsable' : aprobar ? 'Solicitado por' : 'Remitido por',item.responsable)}
          ${!aprobar && !reparar ? campo('Logística',item.logistica) : ''}
          ${campo('Motivo',item.motivo)}${campo('Observación',item.observacion)}${campo('Ticket',item.ticket)}
          <div class="pendiente-acciones">${item.acciones.filter(a => etiquetas[a]).map(a =>
            `<button type="button" data-item="${escaparHTML(clave(item))}" data-accion="${a}">${etiquetas[a]}</button>`).join('')}</div>
        </article>`;
      }).join('');
  }
  window.actualizarPendientesRespaldo = async () => {
    const solicitud = ++secuencia;
    $('actualizarPendientes').disabled = true;
    try {
      const resultado = await solicitarApi('/api/equipos-respaldo/pendientes', { cache:'no-store' });
      if (solicitud !== secuencia) return;
      datos = resultado;
      $('errorPendientes').textContent = '';
      render();
    } catch(error) {
      if (solicitud !== secuencia) return;
      datos = null;
      $('estadoPendientes').textContent = 'No fue posible cargar los pendientes.';
      $('fechaPendientes').textContent = '';
      $('errorPendientes').textContent = error.message;
      render();
    } finally { if(solicitud === secuencia) $('actualizarPendientes').disabled = false; }
  };
  $('verPendientes').addEventListener('click', () => {
    categoria = datos?.items[0]?.categoria || 'POR_APROBAR';
    render(); $('modalPendientes').showModal();
  });
  $('cerrarPendientes').addEventListener('click', () => $('modalPendientes').close());
  $('categoriasPendientes').addEventListener('click', event => {
    const id = event.target.closest('[data-categoria]')?.dataset.categoria;
    if (!categorias[id]) return;
    categoria = id; render(); $('pendiente-' + id).focus();
  });
  $('categoriasPendientes').addEventListener('keydown', event => {
    if (!['ArrowRight','ArrowLeft','Home','End'].includes(event.key)) return;
    event.preventDefault();
    const ids = Object.keys(categorias), i = ids.indexOf(categoria);
    categoria = ids[event.key === 'Home' ? 0 : event.key === 'End' ? 3 : (i + (event.key === 'ArrowRight' ? 1 : 3)) % 4];
    render(); $('pendiente-' + categoria).focus();
  });
  async function refrescar() {
    if (!await cargarInventarioBackup(true)) {
      datos = null; render();
      $('estadoPendientes').textContent = 'No fue posible actualizar el inventario.';
      throw new Error('No fue posible actualizar el inventario. Reintente antes de operar.');
    }
  }
  $('actualizarPendientes').addEventListener('click', async () => {
    if (ocupado) return;
    ocupado = true; $('actualizarPendientes').disabled = true;
    try { await refrescar(); } catch(e) { $('errorPendientes').textContent = e.message; }
    finally { ocupado = false; $('actualizarPendientes').disabled = false; }
  });
  $('listaPendientes').addEventListener('click', async event => {
    const boton = event.target.closest('[data-accion]');
    if (!boton || ocupado) return;
    const {item:id,accion} = boton.dataset;
    ocupado = true; boton.disabled = true;
    try {
      await refrescar();
      const item = datos?.items.find(i => clave(i) === id);
      if (!item || !item.acciones.includes(accion)) throw new Error('El pendiente cambió. Revise el listado actualizado.');
      const equipo = buscarEquipoPorId(item.equipoId);
      if (!equipo) throw new Error('El equipo ya no está disponible en el inventario.');
      if(item.trasladoId && String((equipo.solicitudTransferenciaPendiente || equipo.trasladoActivo)?.id) !== String(item.trasladoId)) {
        throw new Error('El traslado cambió. Actualice antes de continuar.');
      }
      $('modalPendientes').close();
      if(item.categoria === 'EN_REPARACION') {
        if(accion === 'CAMBIAR_ESTADO') abrirModalCambioEstado(Number(item.equipoId));
        else abrirModalDetalleBackup(Number(item.equipoId));
      } else {
        await window.abrirTrasladoInventario(Number(item.equipoId),accion === 'RECEPCIONAR');
        // La confirmación y validación quedan en el modal existente, nunca en este panel.
        if(accion === 'APROBAR') $('aprobarTransferenciaSoporte').focus();
        if(accion === 'RECHAZAR') $('motivoRechazoTransferencia').focus();
      }
    } catch(e) { $('errorPendientes').textContent = e.message; }
    finally { ocupado = false; boton.disabled = false; }
  });
})();
