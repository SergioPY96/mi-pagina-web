(() => {
  let seleccionado = null;
  let procesando = false;
  let apertura = 0;
  let aperturaEquipo = 0;
  let cargaBandejas = null;
  let trasladosEntrantes = [];
  let equiposAsignados = [];
  let devoluciones = [];
  let transferenciasSalientes = [];
  let solicitandoTransferencia = false;
  let equipoDevolucion = null;
  let devolviendo = false;
  const $ = id => document.getElementById(id);
  const texto = valor => String(valor ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fecha = valor => valor ? new Date(valor).toLocaleString('es-PY') : '-';
  const equipoNombre = t => `${t.equipo.tipoEquipo} ${t.equipo.marca} ${t.equipo.modelo}`;

  async function api(ruta, opciones = {}, base = '/api/traslados-respaldo') {
    if (window.usuarioSucursalHabilitado !== true) throw new Error('Acceso disponible únicamente para usuarios de sucursales activas.');
    const respuesta = await fetch(base + ruta, { credentials: 'same-origin', cache: 'no-store', ...opciones });
    const datos = await respuesta.json().catch(() => ({}));
    if (respuesta.status === 401) window.location.replace('login.html');
    if (!respuesta.ok) throw new Error(datos.error || 'No fue posible completar la operación');
    return datos;
  }

  async function cargarBandeja() {
    try {
      const datos = await api('/mis-movimientos');
      trasladosEntrantes = datos.movimientos;
      devoluciones = datos.devoluciones || [];
      transferenciasSalientes = datos.transferenciasSalientes || [];
      const tarjetasSalientes = lista => lista.map(t => `<article class="ticket-card">
        <div class="ticket-card-main"><h4>${texto(equipoNombre(t))}</h4><div class="ticket-meta-grid">
          <p><span>Bien de uso</span>${texto(t.equipo.codigoBienUso)}</p>
          <p><span>Destino</span>${texto(t.destino.nombre)}</p>
          <p><span>Solicitud</span>${texto(fecha(t.fechaSolicitud))}</p>
          <p><span>Motivo</span>${texto(t.motivo)}</p></div></div>
        <div class="ticket-card-accion"><span class="badge badge-proceso">${texto(t.estado)}</span>
          <button type="button" class="btn-ver-detalle" data-traslado="${texto(t.trasladoId)}">${t.accionesPermitidas?.includes('despachar') ? 'Despachar transferencia' : 'Ver traslado'}</button></div></article>`).join('');
      const salientesActivos = transferenciasSalientes.filter(t => ['Aprobado','En traslado'].includes(t.estado));
      const anteriores = transferenciasSalientes.filter(t => ['Rechazado','Recibido'].includes(t.estado));
      // Las pendientes ya se ven dentro de Equipos recepcionados; no duplicar tarjetas.
      $('seccionSalientesUsuario').hidden = !salientesActivos.length && !anteriores.length;
      $('listaSalientesUsuario').innerHTML = tarjetasSalientes(salientesActivos);
      $('historialTransferenciasUsuario').hidden = !anteriores.length;
      $('listaHistorialTransferenciasUsuario').innerHTML = tarjetasSalientes(anteriores);
      $('listaDevolucionesUsuario').innerHTML = devoluciones.length ? devoluciones.map(t => `
        <article class="ticket-card">
          <div class="ticket-card-main"><h4>${texto(equipoNombre(t))}</h4>
            <div class="ticket-meta-grid">
              <p><span>Bien de uso</span>${texto(t.equipo.codigoBienUso)}</p>
              <p><span>Destino</span>${texto(t.destino.nombre)}</p>
              <p><span>Motivo</span>${texto(t.motivo)}</p>
            </div>
          </div>
          <div class="ticket-card-accion"><span class="badge badge-proceso">${texto(t.estado)}</span>
            <button type="button" class="btn-ver-detalle" data-traslado="${texto(t.trasladoId)}">Ver traslado</button></div>
        </article>`).join('') : '<div class="sin-tickets-card">No hay equipos en devolución.</div>';
      $('listaRespaldosUsuario').innerHTML = trasladosEntrantes.length ? trasladosEntrantes.map(t => `
        <article class="ticket-card">
          <div class="ticket-card-main">
            <span class="ticket-id">EQUIPO DE RESPALDO EN CAMINO</span>
            <h4>${texto(equipoNombre(t))}</h4>
            <div class="ticket-meta-grid">
              <p><span>Bien de uso</span>${texto(t.equipo.codigoBienUso)}</p>
              <p><span>Origen</span>${texto(t.origen.nombre)}</p>
              <p><span>Motivo</span>${texto(t.motivo)}</p>
              ${t.fechaSalida ? `<p><span>Despachado por</span>${texto(t.despachadoPor || '-')}</p><p><span>Fecha de salida</span>${texto(fecha(t.fechaSalida))}</p>` : ''}
              <p><span>Ticket</span>${texto(t.ticket?.numeroTicket || 'Sin ticket')}</p>
            </div>
          </div>
          <div class="ticket-card-accion"><span class="badge badge-proceso">${texto(t.estado)}</span>
            <button type="button" class="btn-ver-detalle" data-traslado="${texto(t.trasladoId)}">Ver traslado</button>
          </div>
        </article>`).join('') : '<div class="sin-tickets-card">No hay equipos en camino.</div>';
    } catch (error) {
      trasladosEntrantes = [];
      devoluciones = [];
      transferenciasSalientes = [];
      $('seccionSalientesUsuario').hidden = true;
      $('listaDevolucionesUsuario').innerHTML = `<div class="sin-tickets-card">${texto(error.message)}</div>`;
      $('listaRespaldosUsuario').innerHTML = `<div class="sin-tickets-card">${texto(error.message)}</div>`;
    }
  }

  async function cargarAsignados() {
    try {
      const datos = await api('', {}, '/api/equipos-respaldo/mis-equipos');
      equiposAsignados = datos.equipos;
      $('listaAsignadosUsuario').innerHTML = equiposAsignados.length ? equiposAsignados.map(e => `
        <article class="ticket-card">
          <div class="ticket-card-main">
            <span class="ticket-id">EQUIPO RECEPCIONADO</span>
            <h4>${texto(equipoNombre({ equipo: e }))}</h4>
            <div class="ticket-meta-grid">
              <p><span>Bien de uso</span>${texto(e.codigoBienUso)}</p>
              <p><span>Ubicación</span>${texto(e.ubicacionActual)}</p>
            </div>
            ${e.trasladoActivo ? '<p>Este equipo tiene un traslado activo asociado.</p>' : ''}
            ${e.solicitudTransferenciaPendiente ? '<p class="solicitud-traslado-pendiente">' + texto(e.solicitudTransferenciaPendiente.estado) + '</p>' : ''}
          </div>
          <div class="ticket-card-accion"><span class="badge badge-proceso">${texto(e.estado)}</span>
            <button type="button" class="btn-ver-detalle" data-equipo-asignado="${texto(e.id)}">Ver detalle</button>
          </div>
        </article>`).join('') : '<div class="sin-tickets-card">No hay equipos recepcionados.</div>';
    } catch (error) {
      equiposAsignados = [];
      $('listaAsignadosUsuario').innerHTML = `<div class="sin-tickets-card">${texto(error.message)}</div>`;
    }
  }

  function actualizarBandejas() {
    if (window.usuarioSucursalHabilitado !== true) return Promise.resolve();
    if (!cargaBandejas) {
      $('actualizarRespaldos').disabled = true;
      cargaBandejas = Promise.all([cargarBandeja(), cargarAsignados()]).finally(() => {
        cargaBandejas = null;
        $('actualizarRespaldos').disabled = false;
      });
    }
    return cargaBandejas;
  }

  function mostrarRecepcionActual(r) {
    if (!r) return '';
    const real = v => v != null && String(v).trim() && !['-', 'null', 'undefined'].includes(String(v).trim());
    const campo = (etiqueta, valor) => real(valor) ? '<p><span>' + etiqueta + '</span>' + texto(valor) + '</p>' : '';
    const metodo = ({ FIRMA_MANUAL: 'Firma manual', FIRMA_REGISTRADA: 'Firma registrada' })[r.metodo];
    const campos = campo('Recepcionado por', r.recibidoPor) + campo('Fecha de recepción', real(r.fechaRecepcion) ? fecha(r.fechaRecepcion) : '') + campo('Método de recepción', metodo);
    const enlace = (id, etiqueta) => '<a class="recepcion-remision" target="_blank" rel="noopener" href="constancia_traslado.html?traslado=' + encodeURIComponent(r.trasladoId) + '&constancia=' + encodeURIComponent(id) + '">' + etiqueta + '</a>';
    const remision = r.trasladoId
      ? r.constanciaId && r.constanciaEtapa === 'RECEPCION'
        ? enlace(r.constanciaId, 'Ver remisión de recepción')
        : '<p>La constancia de recepción todavía no fue emitida.</p>' +
          (r.constanciaId && r.constanciaEtapa === 'SALIDA' ? enlace(r.constanciaId, 'Ver constancia de salida') : '')
      : '';
    return campos || remision ? '<section class="recepcion-equipo"><h4>Recepción</h4><div class="ticket-meta-grid">' + campos + '</div>' + remision + '</section>' : '';
  }

  async function abrirEquipoAsignado(id) {
    const solicitud = ++aperturaEquipo;
    equipoDevolucion = null;
    $('iniciarDevolucionUsuario').hidden = true;
    $('iniciarTransferenciaUsuario').hidden = true;
    $('formTransferenciaUsuario').hidden = true;
    $('formDevolucionUsuario').hidden = true;
    $('errorDevolucionUsuario').textContent = '';
    $('contenidoEquipoAsignado').textContent = 'Cargando equipo...';
    $('modalEquipoAsignado').style.display = 'flex';
    try {
      const datos = await api('/' + encodeURIComponent(id), {}, '/api/equipos-respaldo/mis-equipos');
      if (solicitud !== aperturaEquipo) return;
      const e = datos.equipo;
      equipoDevolucion = e;
      $('iniciarDevolucionUsuario').hidden = !e.accionesPermitidas?.includes('devolver');
      $('iniciarTransferenciaUsuario').hidden = !e.accionesPermitidas?.includes('solicitar-transferencia');
      $('contenidoEquipoAsignado').innerHTML = `
        <h4>${texto(equipoNombre({ equipo: e }))}</h4>
        <div class="ticket-meta-grid">
          <p><span>Bien de uso</span>${texto(e.codigoBienUso)}</p>
          <p><span>Número de serie</span>${texto(e.numeroSerie || '-')}</p>
          <p><span>Estado</span>${texto(e.estado)}</p>
          <p><span>Estado físico</span>${texto(e.estadoFisico)}</p>
          <p><span>Ubicación</span>${texto(e.ubicacionActual)}</p>
          <p><span>Último movimiento</span>${texto(fecha(e.fechaUltimoMovimiento))}</p>
        </div>
        ${mostrarRecepcionActual(e.recepcionActual)}
        ${e.trasladoActivo ? '<p>Traslado activo #' + texto(e.trasladoActivo.id) + '</p>' : ''}
        ${e.solicitudTransferenciaPendiente ? `<div class="solicitud-traslado-pendiente"><h4>${texto(e.solicitudTransferenciaPendiente.estado)}</h4>
          <p>Destino solicitado: ${texto(e.solicitudTransferenciaPendiente.destinoNombre)}</p>
          <p>Motivo: ${texto(e.solicitudTransferenciaPendiente.motivo)}</p>
          <p>Fecha: ${texto(fecha(e.solicitudTransferenciaPendiente.fechaSolicitud))}</p>
          <p>Estado: ${texto(e.solicitudTransferenciaPendiente.estado)}</p></div>` : ''}`;
    } catch (error) {
      if (solicitud === aperturaEquipo) $('contenidoEquipoAsignado').textContent = error.message;
    }
  }

  function prepararAccionesTraslado() {
    $('formDespachoTransferencia').hidden = !seleccionado?.accionesPermitidas.includes('despachar');
    $('recepcionarRespaldo').hidden = !seleccionado?.accionesPermitidas.includes('recepcionar');
    $('confirmacionRecepcionRespaldo').hidden = true;
    $('remisionUsuario').hidden = !seleccionado?.fechaSalida || !['En traslado','Recibido'].includes(seleccionado?.estado);
    if (seleccionado) $('remisionUsuario').href = 'constancia_traslado.html?traslado=' + encodeURIComponent(seleccionado.trasladoId) + '&etapa=' + (seleccionado.estado === 'Recibido' ? 'RECEPCION' : 'SALIDA');
    $('errorDetalleRespaldo').textContent = '';
  }

  async function abrirDetalleTraslado(id) {
    const solicitud = ++apertura;
    seleccionado = null;
    prepararAccionesTraslado();
    $('contenidoDetalleRespaldo').textContent = 'Cargando traslado...';
    $('modalDetalleRespaldo').style.display = 'flex';
    try {
      const datos = await api('/' + encodeURIComponent(id));
      if (solicitud !== apertura) return;
      seleccionado = datos.traslado;
      const t = seleccionado;
      if (t.accionesPermitidas.includes("despachar")) cargarSelectorLogistica("logisticaDespacho", true);
      $('contenidoDetalleRespaldo').innerHTML = `
        <h4>${texto(equipoNombre(t))}</h4>
        <div class="ticket-meta-grid">
          <p><span>Bien de uso</span>${texto(t.equipo.codigoBienUso)}</p>
          <p><span>Estado</span>${texto(t.estado)}</p>
          <p><span>Origen</span>${texto(t.origen.nombre)}</p>
          <p><span>Destino</span>${texto(t.destino.nombre)}</p>
          <p><span>Fecha de salida</span>${texto(fecha(t.fechaSalida))}</p>
          <p><span>Ticket</span>${texto(t.ticket?.numeroTicket || 'Sin ticket')}</p>
          <p><span>Motivo</span>${texto(t.motivo)}</p>
          <p><span>Observación</span>${texto(t.observacion || '-')}</p>
          ${t.personalLogisticaNombreHistorico ? `<p><span>Transporta</span>${texto(t.personalLogisticaNombreHistorico)}</p>` : ''}
          ${t.firmaRegistrada ? '<p><span>Firma de recepción</span>Registrada</p>' : ''}
          ${t.fechaRecepcion ? `<p><span>Recibido por</span>${texto(t.recibidoPor)} · ${texto(fecha(t.fechaRecepcion))}</p>` : ''}
          <p><span>Solicitado por</span>${texto(t.iniciadoPor || '-')}</p>
          <p><span>Fecha de solicitud</span>${texto(fecha(t.fechaSolicitud))}</p>
          ${t.fechaAprobacion ? `<p><span>Aprobado por</span>${texto(t.aprobadoPor)} · ${texto(fecha(t.fechaAprobacion))}</p>` : ''}
          ${t.fechaRechazo ? `<p><span>Rechazado por</span>${texto(t.rechazadoPor)} · ${texto(fecha(t.fechaRechazo))}</p><p><span>Motivo de rechazo</span>${texto(t.motivoRechazo)}</p>` : ''}
        </div>`;
      prepararAccionesTraslado();
    } catch (error) {
      if (solicitud === apertura) $('errorDetalleRespaldo').textContent = error.message;
    }
  }

  function cerrarDetalle() {
    if (procesando) return;
    apertura++;
    seleccionado = null;
    $('modalDetalleRespaldo').style.display = 'none';
  }

  $('formDespachoTransferencia').addEventListener('submit', async event => {
    event.preventDefault();
    if (procesando || !seleccionado?.accionesPermitidas.includes('despachar')) return;
    const personalLogisticaId = $('logisticaDespacho').value;
    if (!personalLogisticaId) { $('errorDetalleRespaldo').textContent = 'Seleccione Personal de Logística.'; return; }
    procesando = true;
    $('confirmarDespachoTransferencia').disabled = true;
    $('confirmarDespachoTransferencia').textContent = 'Despachando...';
    $('cerrarDetalleRespaldo').disabled = true;
    $('errorDetalleRespaldo').textContent = '';
    try {
      const datos = await api('/' + encodeURIComponent(seleccionado.trasladoId) + '/despachar', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ personalLogisticaId })
      });
      apertura++;
      seleccionado = null;
      $('modalDetalleRespaldo').style.display = 'none';
      $('mensajeRespaldosUsuario').textContent = datos.mensaje;
      if (cargaBandejas) await cargaBandejas;
      await actualizarBandejas();
    } catch (error) { $('errorDetalleRespaldo').textContent = error.message; }
    finally {
      procesando = false;
      $('confirmarDespachoTransferencia').disabled = false;
      $('confirmarDespachoTransferencia').textContent = 'Confirmar despacho';
      $('cerrarDetalleRespaldo').disabled = false;
    }
  });

  async function confirmarRecepcion(firma) {
    if (procesando || !seleccionado) return;
    procesando = true;
    $('confirmarRecepcionRespaldo').disabled = true;
    $('cancelarRecepcionRespaldo').disabled = true;
    $('cerrarDetalleRespaldo').disabled = true;
    $('confirmarRecepcionRespaldo').textContent = 'Procesando...';
    try {
      const datos = await api('/' + encodeURIComponent(seleccionado.trasladoId) + '/recepcionar', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(firma.tokenId ? { 'X-Firma-Movil': '1' } : {}) }, body: JSON.stringify(firma) });
      $('modalDetalleRespaldo').style.display = 'none';
      seleccionado = null;
      $('mensajeRespaldosUsuario').textContent = datos.mensaje;
      // Esperar cualquier lectura anterior y consultar de nuevo después de recibir.
      if (cargaBandejas) await cargaBandejas;
      await actualizarBandejas();
    } catch (error) {
      $('errorDetalleRespaldo').textContent = error.message;
      throw error;
    } finally {
      procesando = false;
      $('confirmarRecepcionRespaldo').disabled = false;
      $('cancelarRecepcionRespaldo').disabled = false;
      $('cerrarDetalleRespaldo').disabled = false;
      $('confirmarRecepcionRespaldo').textContent = 'Confirmar recepción';
    }
  }

  $('tabMisTickets').addEventListener('click', () => cambiarPestana(false));
  $('tabRespaldos').addEventListener('click', () => cambiarPestana(true));
  function cambiarPestana(respaldos) {
    respaldos = respaldos && window.usuarioSucursalHabilitado === true;
    document.querySelector('.bienvenida-texto h2').textContent = respaldos ? 'Gestión de equipos temporales' : 'Gestión de solicitudes';
    document.querySelector('.bienvenida-texto p').textContent = respaldos
      ? 'Consulte los equipos en camino y gestione los recepcionados en su sucursal.'
      : 'Registre nuevas solicitudes y realice el seguimiento de sus casos';
    $('seccionMisTickets').hidden = respaldos;
    $('seccionRespaldosUsuario').hidden = !respaldos;
    $('tabMisTickets').setAttribute('aria-selected', String(!respaldos));
    $('tabRespaldos').setAttribute('aria-selected', String(respaldos));
    if (respaldos) actualizarBandejas();
  }
  window.addEventListener('acceso-sucursal-actualizado', event => {
    if(event.detail===true && location.hash==='#equipos-respaldo')cambiarPestana(true);
    if (event.detail !== true) {
      cambiarPestana(false);
      apertura++;
      aperturaEquipo++;
      seleccionado = null;
      equipoDevolucion = null;
      $('modalEquipoAsignado').style.display = 'none';
      $('modalDetalleRespaldo').style.display = 'none';
    }
  });
  $('actualizarRespaldos').addEventListener('click', actualizarBandejas);
  $('listaAsignadosUsuario').addEventListener('click', event => {
    const boton = event.target.closest('[data-equipo-asignado]');
    if (boton) abrirEquipoAsignado(boton.dataset.equipoAsignado);
  });
  $('cerrarEquipoAsignado').addEventListener('click', () => {
    if (devolviendo || solicitandoTransferencia) return;
    aperturaEquipo++;
    equipoDevolucion = null;
    $('modalEquipoAsignado').style.display = 'none';
  });
  $('iniciarDevolucionUsuario').addEventListener('click', () => {
    if (solicitandoTransferencia) return;
    $('iniciarTransferenciaUsuario').hidden = true;
    $('formDevolucionUsuario').reset();
    cargarSelectorLogistica('logisticaDevolucion', true);
    $('formDevolucionUsuario').hidden = false;
    $('iniciarDevolucionUsuario').hidden = true;
  });
  $('cancelarDevolucionUsuario').addEventListener('click', () => {
    if (devolviendo) return;
    $('formDevolucionUsuario').hidden = true;
    $('iniciarDevolucionUsuario').hidden = false;
    $('iniciarTransferenciaUsuario').hidden = !equipoDevolucion?.accionesPermitidas?.includes('solicitar-transferencia');
  });
  $('formDevolucionUsuario').addEventListener('submit', async event => {
    event.preventDefault();
    if (devolviendo || !equipoDevolucion) return;
    const personalLogisticaId = $('logisticaDevolucion').value;
    if (!personalLogisticaId) { $('errorDevolucionUsuario').textContent = 'Seleccione Personal de Logística.'; return; }
    const motivo = $('motivoDevolucionUsuario').value.trim();
    if (!motivo) { $('errorDevolucionUsuario').textContent = 'Indique el motivo de devolución.'; return; }
    devolviendo = true;
    $('errorDevolucionUsuario').textContent = '';
    $('confirmarDevolucionUsuario').disabled = true;
    $('cancelarDevolucionUsuario').disabled = true;
    $('cerrarEquipoAsignado').disabled = true;
    $('confirmarDevolucionUsuario').textContent = 'Procesando...';
    try {
      const datos = await api('/devolucion', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ equipoId: equipoDevolucion.id, personalLogisticaId, motivo, observacion: $('observacionDevolucionUsuario').value.trim() }) });
      aperturaEquipo++;
      equipoDevolucion = null;
      $('modalEquipoAsignado').style.display = 'none';
      $('mensajeRespaldosUsuario').textContent = datos.mensaje;
      if (cargaBandejas) await cargaBandejas;
      await actualizarBandejas();
    } catch (error) { $('errorDevolucionUsuario').textContent = error.message; }
    finally {
      devolviendo = false;
      $('confirmarDevolucionUsuario').disabled = false;
      $('cancelarDevolucionUsuario').disabled = false;
      $('cerrarEquipoAsignado').disabled = false;
      $('confirmarDevolucionUsuario').textContent = 'Confirmar devolución';
    }
  });
  $('iniciarTransferenciaUsuario').addEventListener('click', async () => {
    if (devolviendo || solicitandoTransferencia || !equipoDevolucion) return;
    const aperturaActual = aperturaEquipo;
    const equipo = equipoDevolucion;
    $('formTransferenciaUsuario').reset();
    $('formTransferenciaUsuario').hidden = false;
    $('iniciarTransferenciaUsuario').hidden = true;
    $('iniciarDevolucionUsuario').hidden = true;
    $('confirmarTransferenciaUsuario').disabled = true;
    $('destinoTransferenciaUsuario').innerHTML = '<option value="">Cargando sucursales...</option>';
    $('errorDevolucionUsuario').textContent = '';
    try {
      const datos = await api('', {}, '/api/dependencias');
      if (aperturaActual !== aperturaEquipo || $('formTransferenciaUsuario').hidden) return;
      const destinos = datos.dependencias.filter(d => d.activa === true && d.tipo === 'Sucursal' && String(d.id) !== String(equipo.dependenciaActualId));
      $('destinoTransferenciaUsuario').innerHTML = '<option value="">Seleccione una sucursal</option>' +
        destinos.map(d => `<option value="${texto(d.id)}">${texto(d.nombre)}</option>`).join('');
      $('confirmarTransferenciaUsuario').disabled = !destinos.length;
      if (!destinos.length) $('errorDevolucionUsuario').textContent = 'No hay otras sucursales activas disponibles.';
    } catch (error) { if (aperturaActual === aperturaEquipo) $('errorDevolucionUsuario').textContent = error.message; }
  });
  $('cancelarTransferenciaUsuario').addEventListener('click', () => {
    if (solicitandoTransferencia) return;
    $('formTransferenciaUsuario').hidden = true;
    $('iniciarTransferenciaUsuario').hidden = !equipoDevolucion?.accionesPermitidas?.includes('solicitar-transferencia');
    $('iniciarDevolucionUsuario').hidden = !equipoDevolucion?.accionesPermitidas?.includes('devolver');
    $('errorDevolucionUsuario').textContent = '';
  });
  $('formTransferenciaUsuario').addEventListener('submit', async event => {
    event.preventDefault();
    if (solicitandoTransferencia || devolviendo || !equipoDevolucion) return;
    const motivo = $('motivoTransferenciaUsuario').value.trim();
    const dependenciaDestinoId = $('destinoTransferenciaUsuario').value;
    if (!motivo || !dependenciaDestinoId) { $('errorDevolucionUsuario').textContent = 'Seleccione destino e indique el motivo.'; return; }
    solicitandoTransferencia = true;
    const controles = ['confirmarTransferenciaUsuario','cancelarTransferenciaUsuario','cerrarEquipoAsignado'];
    controles.forEach(id => { $(id).disabled = true; });
    $('errorDevolucionUsuario').textContent = '';
    try {
      const datos = await api('/transferencia', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ equipoId: equipoDevolucion.id, dependenciaDestinoId, motivo, observacion: $('observacionTransferenciaUsuario').value.trim() }) });
      aperturaEquipo++;
      equipoDevolucion = null;
      $('modalEquipoAsignado').style.display = 'none';
      $('mensajeRespaldosUsuario').textContent = datos.mensaje;
      if (cargaBandejas) await cargaBandejas;
      await actualizarBandejas();
    } catch (error) { $('errorDevolucionUsuario').textContent = error.message; }
    finally { solicitandoTransferencia = false; controles.forEach(id => { $(id).disabled = false; }); }
  });
  $('seccionSalientesUsuario').addEventListener('click', event => {
    const boton = event.target.closest('[data-traslado]');
    if (boton) abrirDetalleTraslado(boton.dataset.traslado);
  });
  $('listaDevolucionesUsuario').addEventListener('click', event => {
    const boton = event.target.closest('[data-traslado]');
    if (boton) abrirDetalleTraslado(boton.dataset.traslado);
  });
  $('listaRespaldosUsuario').addEventListener('click', event => {
    const boton = event.target.closest('[data-traslado]');
    if (boton) abrirDetalleTraslado(boton.dataset.traslado);
  });
  $('cerrarDetalleRespaldo').addEventListener('click', cerrarDetalle);
  $('recepcionarRespaldo').addEventListener('click', () => {
    if (!seleccionado || procesando) return;
    window.abrirFirmaRecepcion(seleccionado, confirmarRecepcion);
  });
  $('cancelarRecepcionRespaldo').addEventListener('click', prepararAccionesTraslado);
  $('confirmarRecepcionRespaldo').addEventListener('click', () => {
    if (seleccionado && !procesando) window.abrirFirmaRecepcion(seleccionado, confirmarRecepcion);
  });
})();
