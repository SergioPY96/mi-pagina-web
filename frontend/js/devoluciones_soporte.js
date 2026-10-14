(() => {
  const $ = id => document.getElementById(id);
  let trasladoActual = null;
  let procesando = false;
  let apertura = 0;
  let firmaDisponible = false;
  let consultaFirma = 0;
  const fecha = valor => valor ? new Date(valor).toLocaleString('es-PY') : '-';


  // Solo presentación: omitir valores opcionales sin contenido real.
  const contenido = valor => {
    const texto = String(valor ?? '').trim();
    return /^(?:-|null|undefined|no aplica)$/i.test(texto) ? '' : texto;
  };
  const campo = (etiqueta, valor, clase = '') => contenido(valor)
    ? `<div class="traslado-campo ${clase}"><dt>${escaparHTML(etiqueta)}</dt><dd>${escaparHTML(contenido(valor))}</dd></div>` : '';
  const etapa = (etiqueta, persona, momento) => {
    if (!contenido(persona) && !contenido(momento)) return '';
    return `<div class="traslado-campo"><dt>${etiqueta}</dt><dd>${escaparHTML(contenido(persona))}${contenido(momento) ? '<span class="traslado-fecha">' + escaparHTML(fecha(momento)) + '</span>' : ''}</dd></div>`;
  };
  function presentarTraslado(t) {
    const nombre = [t.equipo.tipoEquipo, t.equipo.marca, t.equipo.modelo].map(contenido).filter(Boolean).join(' ');
    const estadoClase = ({ 'En traslado': 'badge-en-uso', 'Recibido': 'badge-devuelto', 'Rechazado': 'badge-baja' })[t.estado] || '';
    return `<section class="traslado-equipo-destacado" aria-label="Equipo y estado del traslado">
      <div><span class="traslado-etiqueta">Bien de uso · ${escaparHTML(contenido(t.equipo.codigoBienUso))}</span><h4>${escaparHTML(nombre)}</h4></div>
      <span class="badge-backup ${estadoClase}">${escaparHTML(contenido(t.estado))}</span>
    </section>
    <div class="traslado-detalle-grid">
      <section class="traslado-seccion"><h4>Equipo</h4><dl>
        ${campo('Bien de uso', t.equipo.codigoBienUso)}${campo('Equipo', nombre)}
        ${contenido(t.equipo.estado) !== contenido(t.estado) ? campo('Estado del equipo', t.equipo.estado) : ''}
      </dl></section>
      <section class="traslado-seccion"><h4>Traslado</h4><dl>
        ${campo('Origen', t.origen.nombre)}${campo('Destino', t.destino.nombre)}
        ${contenido(t.fechaSolicitud) ? campo('Fecha de solicitud / inicio', fecha(t.fechaSolicitud)) : ''}
        ${contenido(t.fechaSalida) ? campo('Fecha de salida', fecha(t.fechaSalida)) : ''}
        ${campo(t.tipo === 'Devolución' ? 'Motivo de devolución' : 'Motivo del traslado', t.motivo)}
        ${campo('Observación', t.observacion)}
      </dl></section>
      <section class="traslado-seccion traslado-trazabilidad"><h4>Trazabilidad</h4><dl>
        ${etapa('Iniciado por', t.iniciadoPor, t.fechaSolicitud)}
        ${contenido(t.fechaAprobacion) ? etapa('Aprobado por', t.aprobadoPor, t.fechaAprobacion) : ''}
        ${contenido(t.fechaSalida) ? etapa(t.tipo === 'Devolución' ? 'Entregado por' : 'Despachado por', t.despachadoPor, t.fechaSalida) : ''}
        ${campo('Transporta', t.personalLogisticaNombreHistorico, 'traslado-transporta')}
        ${contenido(t.fechaRecepcion) ? etapa('Recibido por', t.recibidoPor, t.fechaRecepcion) : ''}
      </dl></section>
    </div>`;
  }

  async function consultarFirmaRecepcion() {
    const solicitud = apertura;
    const consulta = ++consultaFirma;
    firmaDisponible = false;
    $('confirmarRecepcionSoporte').disabled = true;
    $('registroFirmaRecepcionSoporte').hidden = true;
    $('avisoFirmaRecepcionSoporte').textContent = 'Consultando su firma registrada...';
    try {
      const datos = await solicitarApi('/api/firmas/mi-firma', { cache: 'no-store' });
      if (solicitud !== apertura || consulta !== consultaFirma || !trasladoActual) return;
      firmaDisponible = datos.tieneFirma === true;
      $('avisoFirmaRecepcionSoporte').textContent = firmaDisponible
        ? 'Se utilizará su firma registrada para dejar constancia de esta recepción.'
        : 'No tiene una firma registrada. Registre su firma antes de recepcionar.';
      $('registroFirmaRecepcionSoporte').textContent = firmaDisponible ? 'Actualizar mi firma' : 'Registrar firma';
      $('registroFirmaRecepcionSoporte').hidden = false;
      $('confirmarRecepcionSoporte').disabled = !firmaDisponible;
    } catch (error) {
      if (solicitud === apertura && consulta === consultaFirma) $('avisoFirmaRecepcionSoporte').textContent = error.message;
    }
  }

  window.abrirTrasladoInventario = async (equipoId, recibir = false) => {
    if (procesando) return;
    const equipo = buscarEquipoPorId(equipoId);
    const activo = equipo?.solicitudTransferenciaPendiente || equipo?.trasladoActivo;
    if (!activo) return;
    const id = activo.id;
    const destinoSoporte = activo.destinoEsSoporte === true;

    const solicitud = ++apertura;
    trasladoActual = null;
    $('remisionSoporte').hidden = true;
    $('revisionTransferenciaSoporte').hidden = true;
    $('motivoRechazoTransferencia').value = '';
    $('formRecepcionSoporte').reset();
    $('formRecepcionSoporte').hidden = true;
    $('mostrarRecepcionSoporte').hidden = true;
    $('errorRecepcionSoporte').textContent = '';
    $('detalleDevolucionSoporte').textContent = 'Cargando traslado...';
    $('tituloDevolucionSoporte').textContent = 'Detalle del traslado';
    $('modalDevolucionSoporte').classList.add('activo');
    try {
      const { traslado: t } = await solicitarApi('/api/traslados-respaldo/' + id);
      if (solicitud !== apertura) return;
      trasladoActual = t;
      $('remisionSoporte').hidden = !t.fechaSalida || !['En traslado','Recibido'].includes(t.estado);
      $('remisionSoporte').href = 'constancia_traslado.html?traslado=' + encodeURIComponent(t.trasladoId) + '&etapa=' + (t.estado === 'Recibido' ? 'RECEPCION' : 'SALIDA');
      const devolucion = t.tipo === 'Devolución';
      $('tituloDevolucionSoporte').textContent = devolucion && destinoSoporte ? 'Detalle de la devolución' : 'Detalle del traslado';
      $('mostrarRecepcionSoporte').textContent = devolucion ? 'Recepcionar devolución' : 'Recepcionar';
      $('detalleDevolucionSoporte').innerHTML = presentarTraslado(t);
      const puede = destinoSoporte && String(t.destino.id) === String(activo.destinoId) && t.tipo === 'Devolución' && t.estado === 'En traslado';
      $('formRecepcionSoporte').hidden = !(puede && recibir);
      $('mostrarRecepcionSoporte').hidden = !puede || recibir;
      const revisar = t.accionesPermitidas?.includes('aprobar');
      $('revisionTransferenciaSoporte').hidden = !revisar;
      if (puede && recibir) await consultarFirmaRecepcion();

    } catch (error) { if (solicitud === apertura) $('errorRecepcionSoporte').textContent = error.message; }
  };

  async function resolverTransferencia(aprobar) {
    if (procesando || !trasladoActual) return;
    const motivoRechazo = $('motivoRechazoTransferencia').value.trim();
    if (!aprobar && !motivoRechazo) { $('errorRecepcionSoporte').textContent = 'Indique el motivo del rechazo.'; return; }
    procesando = true;
    const controles = ['aprobarTransferenciaSoporte','rechazarTransferenciaSoporte','cerrarDevolucionSoporte'];
    controles.forEach(id => { $(id).disabled = true; });
    $('errorRecepcionSoporte').textContent = '';
    try {
      const datos = await solicitarApi(`/api/traslados-respaldo/${trasladoActual.trasladoId}/${aprobar ? 'aprobar' : 'rechazar'}-transferencia`, {
        method: 'POST', body: JSON.stringify(aprobar ? {} : { motivoRechazo })
      });
      $('modalDevolucionSoporte').classList.remove('activo');
      trasladoActual = null;
      $('mensajeInventarioBackup').textContent = datos.mensaje;
      await cargarInventarioBackup(true);
    } catch (error) { $('errorRecepcionSoporte').textContent = error.message; }
    finally { procesando = false; controles.forEach(id => { $(id).disabled = false; }); }
  }
  $('aprobarTransferenciaSoporte').addEventListener('click', () => resolverTransferencia(true));
  $('rechazarTransferenciaSoporte').addEventListener('click', () => resolverTransferencia(false));

  $('cerrarDevolucionSoporte').addEventListener('click', () => {
    if (procesando) return;
    apertura++;
    trasladoActual = null;
    $('modalDevolucionSoporte').classList.remove('activo');
  });
  $('mostrarRecepcionSoporte').addEventListener('click', () => {
    $('formRecepcionSoporte').hidden = false;
    $('mostrarRecepcionSoporte').hidden = true;
    consultarFirmaRecepcion();
  });
  $('cancelarRecepcionSoporte').addEventListener('click', () => {
    if (procesando) return;
    consultaFirma++;
    $('formRecepcionSoporte').hidden = true;
    $('mostrarRecepcionSoporte').hidden = false;
  });
  $('registroFirmaRecepcionSoporte').addEventListener('click', () => {
    if (procesando) return;
    window.abrirRegistroFirma({ editar: firmaDisponible, onSaved: consultarFirmaRecepcion });
  });
  $('formRecepcionSoporte').addEventListener('submit', async event => {
    event.preventDefault();
    if (procesando || !trasladoActual || !firmaDisponible) return;
    const estadoFinal = $('estadoFinalSoporte').value;
    const estadoFisico = $('estadoFisicoSoporte').value;
    const observacion = $('observacionRecepcionSoporte').value.trim();
    if (!estadoFinal || !estadoFisico || (estadoFinal === 'En reparación' && !observacion)) {
      $('errorRecepcionSoporte').textContent = 'Seleccione estado final y físico. Para reparación, indique una observación.';
      return;
    }
    procesando = true;
    $('confirmarRecepcionSoporte').disabled = true;
    $('cerrarDevolucionSoporte').disabled = true;
    $('registroFirmaRecepcionSoporte').disabled = true;
    $('cancelarRecepcionSoporte').disabled = true;
    $('confirmarRecepcionSoporte').textContent = 'Procesando...';
    $('errorRecepcionSoporte').textContent = '';
    try {
      const datos = await solicitarApi(`/api/traslados-respaldo/${trasladoActual.trasladoId}/recepcionar-soporte`, {
        method: 'POST', body: JSON.stringify({ estadoFinal, estadoFisico, observacion, autorizarFirma: true })
      });
      $('modalDevolucionSoporte').classList.remove('activo');
      trasladoActual = null;
      $('mensajeInventarioBackup').textContent = datos.mensaje;
      await cargarInventarioBackup(true);
    } catch (error) { $('errorRecepcionSoporte').textContent = error.message; }
    finally {
      procesando = false;
      $('confirmarRecepcionSoporte').disabled = !firmaDisponible;
      $('cerrarDevolucionSoporte').disabled = false;
      $('registroFirmaRecepcionSoporte').disabled = false;
      $('cancelarRecepcionSoporte').disabled = false;
      $('confirmarRecepcionSoporte').textContent = 'Confirmar recepción';
    }
  });
})();
