(() => {
  const dialogo = document.createElement('dialog');
  dialogo.className = 'firma-usuario-dialogo';
  dialogo.setAttribute('aria-labelledby', 'tituloFirmaUsuario');
  dialogo.innerHTML = `<h3 id="tituloFirmaUsuario">Confirmar recepción</h3>
    <p class="firma-equipo"></p><p class="firma-mensaje"></p>
    <img class="firma-preview" alt="Firma registrada" hidden>
    <div class="firma-opciones" hidden>
      <button type="button" data-accion="local">Firmar en este equipo</button>
      <button type="button" data-accion="movil">Registrar con celular</button>
      <button type="button" data-accion="png">Cargar PNG</button>
    </div>
    <section class="firma-movil" hidden aria-label="Registrar firma con celular">
      <img class="firma-qr" alt="Código QR temporal para registrar su firma" hidden>
      <ol><li>Abra la cámara de su celular.</li><li>Escanee el código.</li><li>Realice su firma.</li><li>Vuelva a esta pantalla para finalizar.</li></ol>
      <p class="firma-movil-estado" role="status" aria-live="polite"></p>
      <button type="button" data-accion="regenerar">Volver a generar</button>
    </section>
    <div class="firma-captura" hidden>
      <label>O cargar archivo PNG (máximo 256 KiB)<input type="file" accept="image/png" class="firma-archivo"></label>
      <canvas width="800" height="300" aria-label="Dibuje su firma con mouse, lápiz o pantalla táctil"></canvas>
      <button type="button" class="btn-cancelar" data-accion="limpiar">Limpiar</button>
    </div>
    <p class="firma-error" role="alert"></p>
    <div class="firma-acciones"><button type="button" class="btn-cancelar" data-accion="cancelar">Cancelar</button>
      <button type="button" class="btn-cancelar" data-accion="manual">Imprimir remisión / Firma manual</button>
      <button type="button" class="btn-cancelar" data-accion="actualizar">Actualizar mi firma</button>
      <button type="button" class="btn-conforme" data-accion="confirmar">Confirmar recepción</button></div>`;
  document.body.append(dialogo);
  const buscar = selector => dialogo.querySelector(selector);
  const boton = accion => buscar(`[data-accion="${accion}"]`);
  const canvas = buscar('canvas'), ctx = canvas.getContext('2d');
  let ocupada = false, nueva = false, trazos = false, puntero = null, recibir = null, focoAnterior;
  let registro = false, modoManual = false, trasladoActual = null, archivoPNG = null, previewURL = null;
  let tokenMovil = null, firmaMovilRecibida = false, esperaMovil = null, revisionMovil = 0;
  let baseMovil = '/api/firmas/mi-firma/token-movil', permiteMovil = true, tieneFirma = false;
  let registroPropio = true;
  let cierreProcesado = true;
  async function apiMovil(ruta, body) {
    const r = await fetch(baseMovil + ruta, { credentials: 'same-origin', cache: 'no-store',
      ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Firma-Movil': '1' }, body: JSON.stringify(body) } : {}) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || 'No fue posible gestionar el código.');
    return d;
  }
  function detenerEspera() { clearTimeout(esperaMovil); esperaMovil = null; revisionMovil++; }
  async function salirMovil() {
    detenerEspera();
    const anterior = tokenMovil;
    firmaMovilRecibida = false;
    boton('confirmar').hidden = true;
    buscar('.firma-movil').hidden = true; buscar('.firma-qr').removeAttribute('src');
    if (anterior) await apiMovil('/' + encodeURIComponent(anterior.id) + '/revocar', {});
    if (tokenMovil === anterior) tokenMovil = null;
  }
  function elegirMetodo() {
    nueva = false; modoManual = false;
    buscar('.firma-captura').hidden = true; buscar('.firma-preview').hidden = true;
    buscar('.firma-opciones').hidden = false;
    boton('movil').hidden = !permiteMovil;
    boton('movil').textContent = tieneFirma ? 'Actualizar con celular' : 'Registrar con celular';
    boton('local').textContent = tieneFirma ? 'Actualizar en este equipo' : 'Firmar en este equipo';
    boton('png').textContent = tieneFirma ? 'Cargar nueva versión PNG' : 'Cargar PNG';
    boton('confirmar').hidden = true; boton('actualizar').hidden = true;
    buscar('#tituloFirmaUsuario').textContent = 'Registrar firma';
    buscar('.firma-mensaje').textContent = 'Seleccione cómo desea confirmar la recepción. Puede registrar una firma para futuras recepciones o utilizar la remisión impresa con firma manual.';
    if (registro) buscar('.firma-mensaje').textContent = (tieneFirma ? 'Firma registrada. ' : 'Sin firma registrada. ') + 'Seleccione cómo desea registrar una nueva versión. Las anteriores se conservan.';
  }
  async function generarMovil() {
    if (ocupada || !permiteMovil || (!registro && !trasladoActual)) return;
    ocupada = true;
    buscar('.firma-error').textContent = '';
    detenerEspera();
    nueva = false; modoManual = false; firmaMovilRecibida = false;
    buscar('.firma-captura').hidden = true; buscar('.firma-preview').hidden = true;
    buscar('.firma-opciones').hidden = true; buscar('.firma-movil').hidden = false;
    buscar('.firma-qr').hidden = true;
    boton('confirmar').hidden = true; boton('actualizar').hidden = false;
    boton('actualizar').textContent = 'Elegir otro método';
    buscar('#tituloFirmaUsuario').textContent = 'Registrar firma con celular';
    buscar('.firma-mensaje').textContent = registro ? 'El registro se confirma al volver a esta pantalla.' : 'La recepción se confirma al volver a esta pantalla.';
    buscar('.firma-movil-estado').textContent = 'Generando código…';
    try {
      tokenMovil = await apiMovil('', registro ? (registroPropio ? { proposito: 'REGISTRO_FIRMA_USUARIO' } : {}) : { trasladoId: trasladoActual.trasladoId });
      buscar('.firma-qr').src = tokenMovil.qr; buscar('.firma-qr').hidden = false;
      buscar('.firma-movil-estado').textContent = 'Esperando firma… El código vence en 10 minutos.';
      const revision = revisionMovil;
      const comprobar = async () => {
        if (!dialogo.open || revision !== revisionMovil || !tokenMovil) return;
        try {
          const d = await apiMovil('/' + encodeURIComponent(tokenMovil.id) + '/estado');
          if (!dialogo.open || revision !== revisionMovil) return;
          if (d.estado === 'FIRMA_RECIBIDA' && !firmaMovilRecibida) {
            const r = await fetch(baseMovil + '/' + encodeURIComponent(tokenMovil.id) + '/imagen', { credentials: 'same-origin', cache: 'no-store' });
            if (!r.ok) throw new Error('No se pudo consultar la firma temporal. Genere un nuevo código.');
            const imagen = await r.blob();
            if (!dialogo.open || revision !== revisionMovil) return;
            if (previewURL) URL.revokeObjectURL(previewURL);
            previewURL = URL.createObjectURL(imagen);
            buscar('.firma-preview').src = previewURL; buscar('.firma-preview').hidden = false;
            buscar('.firma-qr').hidden = true;
            buscar('.firma-movil-estado').textContent = '✓ Firma recibida desde el celular';
            firmaMovilRecibida = true;
            boton('confirmar').textContent = registro ? 'Confirmar registro' : 'Registrar y recepcionar'; boton('confirmar').hidden = false;
          }
          // Seguir comprobando vigencia mientras se revisa la vista previa.
          esperaMovil = setTimeout(comprobar, 2500);
        } catch (e) {
          if (!dialogo.open || revision !== revisionMovil) return;
          firmaMovilRecibida = false; boton('confirmar').hidden = true;
          buscar('.firma-qr').hidden = true; buscar('.firma-preview').hidden = true;
          buscar('.firma-movil-estado').textContent = e.message;
          boton('regenerar').textContent = 'Generar nuevo código';
        }
      };
      esperaMovil = setTimeout(comprobar, 2500);
    } catch (e) { buscar('.firma-movil-estado').textContent = e.message; }
    finally { ocupada = false; }
  }
  function limpiar() {
    archivoPNG = null;
    buscar('.firma-archivo').value = '';
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    trazos = false; puntero = null;
  }
  function captura() {
    nueva = true; modoManual = false; limpiar();
    buscar('.firma-opciones').hidden = true;
    buscar('.firma-preview').hidden = true;
    boton('confirmar').hidden = false;
    buscar('#tituloFirmaUsuario').textContent = 'Registrar firma';
    buscar('.firma-mensaje').textContent = 'Dibuje o cargue su firma. Quedará registrada para futuras recepciones. También puede elegir firma manual.';
    buscar('.firma-captura').hidden = false;
    boton('actualizar').hidden = false;
    boton('actualizar').textContent = 'Elegir otro método';
    boton('confirmar').textContent = registro ? 'Guardar firma' : 'Registrar y recepcionar';
    if (registro) buscar('.firma-mensaje').textContent = 'Dibuje o cargue una firma PNG. Guardar crea una nueva versión y conserva las anteriores.';
  }
  const punto = e => {
    const r = canvas.getBoundingClientRect();
    return [(e.clientX - r.left) * canvas.width / r.width, (e.clientY - r.top) * canvas.height / r.height];
  };
  canvas.addEventListener('pointerdown', e => {
    if (ocupada || !nueva || puntero !== null || e.button !== 0) return;
    buscar('.firma-error').textContent = '';
    archivoPNG = null;
    e.preventDefault(); puntero = e.pointerId; canvas.setPointerCapture(puntero);
    ctx.beginPath(); ctx.moveTo(...punto(e));
  });
  canvas.addEventListener('pointermove', e => {
    if (ocupada || e.pointerId !== puntero) return;
    e.preventDefault(); ctx.lineTo(...punto(e)); ctx.stroke(); trazos = true;
  });
  for (const evento of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(evento, e => {
    if (puntero === e.pointerId) puntero = null;
  });
  // Las dimensiones internas son constantes: redimensionar la ventana no borra trazos.
  buscar('.firma-archivo').addEventListener('change', async event => {
    const f = event.target.files[0]; if (!f || ocupada) return;
    if (f.type !== 'image/png' || f.size > 256 * 1024) { buscar('.firma-error').textContent = 'Seleccione un PNG de hasta 256 KiB.'; return; }
    ocupada = true;
    try {
      const data = await new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(f); });
      const img = new Image(); img.src = data; await img.decode();
      limpiar(); const escala = Math.min(canvas.width / img.width, canvas.height / img.height);
      ctx.drawImage(img, (canvas.width - img.width * escala) / 2, (canvas.height - img.height * escala) / 2, img.width * escala, img.height * escala);
      archivoPNG = data; trazos = true; buscar('.firma-error').textContent = '';
    } catch { buscar('.firma-error').textContent = 'No se pudo leer el PNG.'; }
    finally { ocupada = false; }
  });
  boton('manual').addEventListener('click', async () => {
    if (ocupada || !trasladoActual || registro) return;
    window.open('constancia_traslado.html?traslado=' + encodeURIComponent(trasladoActual.trasladoId) + '&etapa=SALIDA', '_blank', 'noopener');
    ocupada = true;
    try { await salirMovil(); } catch (e) { buscar('.firma-error').textContent = e.message; return; }
    finally { ocupada = false; }
    modoManual = true; nueva = false;
    buscar('.firma-opciones').hidden = true;
    buscar('.firma-captura').hidden = true; buscar('.firma-preview').hidden = true;
    buscar('#tituloFirmaUsuario').textContent = 'Confirmar recepción manual';
    buscar('.firma-mensaje').textContent = 'Confirme únicamente después de que el encargado haya firmado físicamente la remisión.';
    boton('confirmar').hidden = false; boton('confirmar').disabled = false;
    boton('confirmar').textContent = 'Confirmar recepción con firma manual';
    boton('actualizar').hidden = false; boton('actualizar').textContent = 'Registrar firma en su lugar';
  });
  boton('limpiar').addEventListener('click', limpiar);
  boton('actualizar').addEventListener('click', async () => {
    if (ocupada) return;
    ocupada = true;
    try { await salirMovil(); elegirMetodo(); } catch (e) { buscar('.firma-error').textContent = e.message; }
    finally { ocupada = false; }
  });
  boton('local').addEventListener('click', async () => {
    if (ocupada) return;
    ocupada = true;
    try { await salirMovil(); captura(); } catch (e) { buscar('.firma-error').textContent = e.message; }
    finally { ocupada = false; }
  });
  boton('movil').addEventListener('click', generarMovil);
  boton('png').addEventListener('click', () => {
    if (ocupada || tokenMovil) return;
    captura(); buscar('.firma-archivo').click();
  });
  boton('regenerar').addEventListener('click', generarMovil);
  function limpiarCierre() {
    cierreProcesado = true;
    salirMovil().catch(() => {}); recibir = null; limpiar();
    if (previewURL) URL.revokeObjectURL(previewURL);
    previewURL = null; focoAnterior?.focus();
  }
  function cerrar() { dialogo.close(); limpiarCierre(); }
  boton('cancelar').addEventListener('click', () => { if (!ocupada) cerrar(); });
  dialogo.addEventListener('cancel', e => { e.preventDefault(); if (!ocupada) cerrar(); });
  // Un evento close atrasado nunca debe limpiar una apertura nueva.
  dialogo.addEventListener('close', () => { if (!dialogo.open && !cierreProcesado) limpiarCierre(); });
  window.addEventListener('pagehide', () => {
    detenerEspera();
    if (tokenMovil) fetch(baseMovil + '/' + encodeURIComponent(tokenMovil.id) + '/revocar', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'X-Firma-Movil': '1', 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {});
  });
  boton('confirmar').addEventListener('click', async () => {
    if (ocupada || !recibir || boton('confirmar').hidden) return;
    if (tokenMovil && !firmaMovilRecibida) return;
    buscar('.firma-error').textContent = '';
    if (nueva && !trazos) { buscar('.firma-error').textContent = 'Realice su firma antes de continuar.'; return; }
    ocupada = true;
    dialogo.querySelectorAll('button').forEach(b => { b.disabled = true; });
    try {
      await recibir(tokenMovil ? { autorizarFirma: true, tokenId: tokenMovil.id } : modoManual ? { metodoRecepcion: 'FIRMA_MANUAL', confirmarFirmaManual: true } : { autorizarFirma: true, ...(nueva ? { firmaNueva: archivoPNG || canvas.toDataURL('image/png') } : {}) });
      tokenMovil = null;
      cerrar();
    } catch (error) { buscar('.firma-error').textContent = error.message; }
    finally { ocupada = false; dialogo.querySelectorAll('button').forEach(b => { b.disabled = false; }); }
  });
  async function abrir(traslado, confirmar, opciones = null) {
    if (dialogo.open || ocupada) return;
    cierreProcesado = false;
    registro = !!opciones; modoManual = false; trasladoActual = traslado;
    registroPropio = !opciones || opciones.endpoint === '/api/firmas/mi-firma';
    baseMovil = (opciones?.endpoint || '/api/firmas/mi-firma') + '/token-movil';
    permiteMovil = !registro; tieneFirma = false;
    detenerEspera(); tokenMovil = null; firmaMovilRecibida = false;
    buscar('.firma-opciones').hidden = true; buscar('.firma-movil').hidden = true;
    boton('manual').hidden = registro;
    boton('confirmar').hidden = false;
    boton('actualizar').textContent = 'Actualizar mi firma';
    buscar('.firma-preview').hidden = true;
    focoAnterior = document.activeElement;
    recibir = confirmar; nueva = false;
    buscar('#tituloFirmaUsuario').textContent = 'Confirmar recepción';
    buscar('.firma-equipo').textContent = opciones ? opciones.nombre : `${traslado.equipo.codigoBienUso} · ${[traslado.equipo.tipoEquipo, traslado.equipo.marca, traslado.equipo.modelo].filter(Boolean).join(' ')} · Origen: ${traslado.origen.nombre}`;
    buscar('.firma-mensaje').textContent = 'Consultando su firma registrada...';
    buscar('.firma-error').textContent = '';
    buscar('.firma-captura').hidden = true;
    boton('actualizar').hidden = true;
    boton('confirmar').textContent = 'Confirmar recepción';
    boton('confirmar').disabled = true;
    ocupada = true; dialogo.showModal();
    try {
      const respuesta = await fetch(opciones?.endpoint || '/api/firmas/mi-firma', { credentials: 'same-origin', cache: 'no-store' });
      const datos = await respuesta.json();
      if (!respuesta.ok) throw new Error(datos.error || 'No se pudo consultar su firma.');
      tieneFirma = datos.tieneFirma === true;
      permiteMovil = !registro || datos.permiteFirmaMovil === true;
      if (datos.tieneFirma) {
        buscar('.firma-mensaje').textContent = 'Se utilizará su firma registrada vigente para confirmar esta recepción.';
        boton('actualizar').hidden = false;
        if (registro) {
          buscar('#tituloFirmaUsuario').textContent = opciones.nombre;
          buscar('.firma-mensaje').textContent = 'Firma registrada. Puede consultar esta versión o registrar una nueva.';
          boton('actualizar').textContent = 'Actualizar firma';
          boton('confirmar').hidden = true;
          const imagen = await fetch(opciones.endpoint + '/imagen', { credentials: 'same-origin', cache: 'no-store' });
          if (!imagen.ok) throw new Error('No se pudo cargar la firma.');
          previewURL = URL.createObjectURL(await imagen.blob());
          buscar('.firma-preview').src = previewURL; buscar('.firma-preview').hidden = false;
        }
      } else elegirMetodo();
      if (opciones?.editar && datos.tieneFirma) elegirMetodo();
      boton('confirmar').disabled = false;
    } catch (error) { buscar('.firma-error').textContent = error.message; }
    finally { ocupada = false; }
  }
  window.abrirFirmaRecepcion = (traslado, confirmar) => abrir(traslado, confirmar);
  window.abrirRegistroFirma = (opciones = {}) => {
    const endpoint = opciones.endpoint || '/api/firmas/mi-firma';
    return abrir(null, async b => {
      const r = await fetch(b.tokenId ? endpoint + '/token-movil/' + encodeURIComponent(b.tokenId) + '/confirmar' : endpoint,
        { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', ...(b.tokenId ? { 'X-Firma-Movil': '1' } : {}) },
          body: JSON.stringify(b.tokenId ? { confirmarRegistro: true } : { confirmarRegistro: true, firmaNueva: b.firmaNueva }) });
      const datos = await r.json(); if (!r.ok) throw new Error(datos.error || 'No se pudo guardar la firma.');
      if (opciones.onSaved) await opciones.onSaved();
    }, { endpoint, nombre: opciones.nombre || 'Mi firma registrada', editar: opciones.editar === true });
  };
  document.querySelectorAll('[data-mi-firma]').forEach(b => b.addEventListener('click', () => window.abrirRegistroFirma()));
})();
