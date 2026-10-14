(() => {
  // No persistir el secreto en storage ni enviarlo en rutas/querystrings.
  const token = location.hash.slice(1);
  history.replaceState(null, '', location.pathname);
  // Algunos lectores QR reutilizan la pestaña: cargar el nuevo token en memoria.
  window.addEventListener('hashchange', () => { if (/^#[A-Za-z0-9_-]{43}$/.test(location.hash)) location.reload(); });
  const $ = id => document.getElementById(id);
  const canvas = $('firma'), ctx = canvas.getContext('2d');
  let puntero = null, trazos = false, enviando = false, habilitado = false;
  let proposito = 'REGISTRO_FIRMA_RECEPCION';
  function limpiar() {
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    trazos = false; puntero = null;
  }
  const punto = e => {
    const r = canvas.getBoundingClientRect();
    return [(e.clientX - r.left) * canvas.width / r.width, (e.clientY - r.top) * canvas.height / r.height];
  };
  canvas.addEventListener('pointerdown', e => {
    if (!habilitado || enviando || puntero !== null || e.button !== 0) return;
    e.preventDefault(); puntero = e.pointerId; canvas.setPointerCapture(puntero);
    ctx.beginPath(); ctx.moveTo(...punto(e));
  });
  canvas.addEventListener('pointermove', e => {
    if (enviando || puntero !== e.pointerId) return;
    e.preventDefault(); ctx.lineTo(...punto(e)); ctx.stroke(); trazos = true;
  });
  for (const nombre of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(nombre, e => {
    if (puntero === e.pointerId) puntero = null;
  });
  async function api(ruta = '', body) {
    const r = await fetch('/api/firma-movil' + ruta, { method: body ? 'POST' : 'GET', credentials: 'omit', cache: 'no-store',
      referrerPolicy: 'no-referrer', headers: { Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}) });
    const d = await r.json();
    if (!r.ok) { const error = new Error(d.error || 'No fue posible enviar la firma.'); error.status = r.status; throw error; }
    return d;
  }
  function exito() {
    habilitado = false; $('captura').hidden = true; limpiar();
    $('estado').textContent = 'Firma enviada correctamente. ' + (proposito === 'REGISTRO_FIRMA_LOGISTICA' ?
      'Vuelva con el personal de Soporte para finalizar el registro.' : proposito === 'REGISTRO_FIRMA_USUARIO' ?
      'Vuelva al equipo donde inició el registro para finalizar.' : 'Vuelva al equipo donde inició la recepción para finalizar.');
  }
  $('limpiar').addEventListener('click', () => { if (!enviando) { limpiar(); $('error').textContent = ''; } });
  $('enviar').addEventListener('click', async () => {
    if (!habilitado || enviando) return;
    $('error').textContent = '';
    if (!trazos) { $('error').textContent = 'Realice su firma antes de continuar.'; return; }
    enviando = true; $('enviar').disabled = true; $('limpiar').disabled = true;
    try { await api('/firma', { firmaNueva: canvas.toDataURL('image/png') }); exito(); }
    catch (e) {
      $('error').textContent = e.message;
      if ([404, 409, 410].includes(e.status)) { habilitado = false; $('captura').hidden = true; }
    } finally { enviando = false; $('enviar').disabled = false; $('limpiar').disabled = false; }
  });
  limpiar();
  (async () => {
    try {
      if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new Error('Código no válido. Escanee un nuevo código desde la PC.');
      const d = await api();
      proposito = d.proposito || 'REGISTRO_FIRMA_RECEPCION';
      if (d.estado === 'FIRMA_RECIBIDA') { exito(); return; }
      const recepcion = proposito === 'REGISTRO_FIRMA_RECEPCION';
      $('datosTraslado').hidden = !recepcion; $('datosTitular').hidden = recepcion;
      if (recepcion) { $('equipo').textContent = d.codigoBienUso + ' · ' + d.equipo; $('destino').textContent = d.destino; }
      else $('titular').textContent = d.titular;
      $('estado').textContent = ''; $('captura').hidden = false; habilitado = true;
    } catch (e) { $('estado').textContent = ''; $('error').textContent = e.message; }
  })();
})();
