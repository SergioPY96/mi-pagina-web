(() => {
  const $ = id => document.getElementById(id);
  let trasladoActual = null;
  let procesando = false;
  let apertura = 0;
  const fecha = valor => valor ? new Date(valor).toLocaleString('es-PY') : '-';

  window.abrirTrasladoInventario = async (equipoId, recibir = false) => {
    if (procesando) return;
    const equipo = buscarEquipoPorId(equipoId);
    const activo = equipo?.solicitudTransferenciaPendiente || equipo?.trasladoActivo;
    if (!activo) return;
    const id = activo.id;
    const destinoSoporte = activo.destinoEsSoporte === true;

    const solicitud = ++apertura;
    trasladoActual = null;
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
      $('detalleDevolucionSoporte').innerHTML = `
        <h4>${escaparHTML(t.equipo.tipoEquipo + ' ' + t.equipo.marca + ' ' + t.equipo.modelo)}</h4>
        <p>Bien de uso: ${escaparHTML(t.equipo.codigoBienUso)}</p>
        <p>Origen: ${escaparHTML(t.origen.nombre)}</p><p>Destino: ${escaparHTML(t.destino.nombre)}</p>
        <p>Estado de solicitud/traslado: ${escaparHTML(t.estado)}</p><p>Estado actual del equipo: ${escaparHTML(t.equipo.estado)}</p>
        <p>Solicitud: ${escaparHTML(fecha(t.fechaSolicitud))}</p><p>Salida: ${escaparHTML(fecha(t.fechaSalida))}</p>
        <p>Motivo: ${escaparHTML(t.motivo)}</p><p>Observación: ${escaparHTML(t.observacion || '-')}</p>
        <p>Iniciado por: ${escaparHTML(t.iniciadoPor || '-')}</p>`;
      const puede = destinoSoporte && String(t.destino.id) === String(activo.destinoId) && t.tipo === 'Devolución' && t.estado === 'En traslado';
      $('formRecepcionSoporte').hidden = !(puede && recibir);
      $('mostrarRecepcionSoporte').hidden = !puede || recibir;
      const revisar = t.accionesPermitidas?.includes('aprobar');
      $('revisionTransferenciaSoporte').hidden = !revisar;
      if (revisar) $('tituloDevolucionSoporte').textContent = 'Revisar solicitud de traslado';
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
  });
  $('formRecepcionSoporte').addEventListener('submit', async event => {
    event.preventDefault();
    if (procesando || !trasladoActual) return;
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
    $('confirmarRecepcionSoporte').textContent = 'Procesando...';
    $('errorRecepcionSoporte').textContent = '';
    try {
      const datos = await solicitarApi(`/api/traslados-respaldo/${trasladoActual.trasladoId}/recepcionar-soporte`, {
        method: 'POST', body: JSON.stringify({ estadoFinal, estadoFisico, observacion })
      });
      $('modalDevolucionSoporte').classList.remove('activo');
      trasladoActual = null;
      $('mensajeInventarioBackup').textContent = datos.mensaje;
      await cargarInventarioBackup(true);
    } catch (error) { $('errorRecepcionSoporte').textContent = error.message; }
    finally {
      procesando = false;
      $('confirmarRecepcionSoporte').disabled = false;
      $('cerrarDevolucionSoporte').disabled = false;
      $('confirmarRecepcionSoporte').textContent = 'Confirmar recepción física';
    }
  });
})();
