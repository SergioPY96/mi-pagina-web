const API_EQUIPOS = "/api/equipos-respaldo";

let equiposApi = [];
let movimientosHistorialActual = [];
let equipoHistorialActualId = null;
let operacionEnCurso = false;

function escaparHTML(valor) {
  return String(valor ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function normalizarTexto(valor) {
  return String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function formatearFecha(valor) {
  if (!valor) return "-";

  const fecha = new Date(valor);

  if (Number.isNaN(fecha.getTime())) {
    return String(valor);
  }

  return fecha.toLocaleString("es-PY");
}

async function solicitarApi(url, opciones = {}) {
  const respuesta = await fetch(url, {
    credentials: "same-origin",
    headers: {
      Accept: "application/json",
      ...(opciones.body
        ? { "Content-Type": "application/json" }
        : {}),
      ...(opciones.headers || {})
    },
    ...opciones
  });

  const datos = await respuesta
    .json()
    .catch(() => ({}));

  if (respuesta.status === 401) {
    window.location.replace("login_admin.html");

    throw new Error(
      "La sesión administrativa ha finalizado."
    );
  }

  if (!respuesta.ok) {
    throw new Error(
      datos.error ||
      "La operación no pudo completarse."
    );
  }

  return datos;
}

async function cerrarSesionAdmin() {
  try {
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        Accept: "application/json"
      }
    });
  } catch (error) {
    console.error(
      "No fue posible cerrar la sesión:",
      error
    );
  } finally {
    [
      "soporteActivo",
      "soporteNombreActivo",
      "soporteTipoActivo",
      "soporteIdActivo",
      "soporteRolActivo"
    ].forEach(clave => localStorage.removeItem(clave));

    window.location.replace("login_admin.html");
  }
}

let dependenciasBackup = [];
async function cargarDependenciasBackup() {
  const datos = await solicitarApi('/api/dependencias');
  dependenciasBackup = datos.dependencias.filter(d => d.tipo === 'Sucursal' && d.activa === true);
  controlarDestinoBackup();
}
function opcionesDependenciaBackup(tipo) {
  return '<option value="">Seleccionar destino</option>' + dependenciasBackup.filter(d => d.tipo === tipo)
    .map(d => '<option value="' + Number(d.id) + '">' + escaparHTML(d.nombre) + '</option>').join('');
}
function generarOpcionesSucursales() { return opcionesDependenciaBackup('Sucursal'); }

function controlarDestinoBackup() {
  const tipoDestino =
    document.getElementById(
      "tipoDependenciaDestino"
    )?.value || "";

  const etiqueta =
    document.getElementById(
      "labelDestinoBackup"
    );

  const destino =
    document.getElementById(
      "dependenciaDestino"
    );

  if (!etiqueta || !destino) return;

  if (tipoDestino === "Sucursal") {
    etiqueta.textContent =
      "Sucursal destino *";

    destino.innerHTML =
      generarOpcionesSucursales();

    return;
  }

  etiqueta.textContent = "Destino *";

  destino.innerHTML = `
    <option value="">
      Seleccione primero el tipo de destino
    </option>
  `;
}

function limpiarFormularioEquipo() {
  document.getElementById(
    "codigoBienUso"
  ).value = "";

  document.getElementById(
    "tipoEquipo"
  ).value = "";

  document.getElementById(
    "marcaEquipo"
  ).value = "";

  document.getElementById(
    "modeloEquipo"
  ).value = "";

  document.getElementById(
    "numeroSerie"
  ).value = "";

  document.getElementById(
    "estadoFisico"
  ).value = "";

  document.getElementById(
    "observacionRegistro"
  ).value = "";
}

async function registrarEquipoBackup() {
  if (operacionEnCurso) return;

  const codigoBienUso =
    document.getElementById(
      "codigoBienUso"
    ).value.trim();

  const tipoEquipo =
    document.getElementById(
      "tipoEquipo"
    ).value;

  const marcaEquipo =
    document.getElementById(
      "marcaEquipo"
    ).value.trim();

  const modeloEquipo =
    document.getElementById(
      "modeloEquipo"
    ).value.trim();

  const numeroSerie =
    document.getElementById(
      "numeroSerie"
    ).value.trim();

  const estadoFisico =
    document.getElementById(
      "estadoFisico"
    ).value;

  const observacionRegistro =
    document.getElementById(
      "observacionRegistro"
    ).value.trim();

  if (
    !codigoBienUso ||
    !tipoEquipo ||
    !marcaEquipo ||
    !modeloEquipo ||
    !estadoFisico
  ) {
    alert(
      "Completa los campos obligatorios: código de bien de uso, tipo, marca, modelo y estado físico."
    );

    return;
  }

  try {
    operacionEnCurso = true;

    const datos = await solicitarApi(
      API_EQUIPOS,
      {
        method: "POST",
        body: JSON.stringify({
          codigoBienUso,
          tipoEquipo,
          marcaEquipo,
          modeloEquipo,
          numeroSerie,
          estadoFisico,
          observacionRegistro
        })
      }
    );

    limpiarFormularioEquipo();

    await cargarInventarioBackup(true);

    alert(
      datos.mensaje ||
      "Equipo registrado correctamente."
    );
  } catch (error) {
    console.error(
      "Error al registrar equipo:",
      error
    );

    alert(error.message);
  } finally {
    operacionEnCurso = false;
  }
}

function badgeEstadoBackup(estado) {
  if (["En traslado", "En uso"].includes(estado)) return `<span class="badge-backup">${escaparHTML(estado)}</span>`;
  if (estado === "Disponible") {
    return `
      <span class="badge-backup badge-devuelto">
        Disponible
      </span>
    `;
  }

  if (estado === "Enviado") {
    return `
      <span class="badge-backup badge-en-uso">
        Enviado
      </span>
    `;
  }

  if (estado === "En reparación") {
    return `
      <span class="badge-backup badge-retirado">
        En reparación
      </span>
    `;
  }

  if (estado === "Baja") {
    return `
      <span class="badge-backup badge-baja">
        Baja
      </span>
    `;
  }

  return `
    <span class="badge-backup">
      ${escaparHTML(estado || "-")}
    </span>
  `;
}

function actualizarResumenBackup(equipos) {
  const resumen =
    document.getElementById(
      "resumenBackup"
    );

  if (!resumen) return;

  const disponibles = equipos.filter(
    equipo => equipo.estado === "Disponible"
  ).length;

  const enviados = equipos.filter(
    equipo => equipo.estado === "Enviado"
  ).length;

  const reparacion = equipos.filter(
    equipo =>
      equipo.estado === "En reparación"
  ).length;

  const bajas = equipos.filter(
    equipo => equipo.estado === "Baja"
  ).length;

  resumen.innerHTML = `
    <div class="resumen-item-backup"><span>En traslado</span><strong>${equipos.filter(e => e.estado === "En traslado").length}</strong></div>
    <div class="resumen-item-backup"><span>En uso</span><strong>${equipos.filter(e => e.estado === "En uso").length}</strong></div>
    <div class="resumen-item-backup">
      <span>Disponibles</span>
      <strong>${disponibles}</strong>
    </div>

    <div class="resumen-item-backup">
      <span>Enviados</span>
      <strong>${enviados}</strong>
    </div>

    <div class="resumen-item-backup">
      <span>En reparación</span>
      <strong>${reparacion}</strong>
    </div>

    <div class="resumen-item-backup">
      <span>Baja</span>
      <strong>${bajas}</strong>
    </div>
  `;
}

function buscarEquipoPorId(id) {
  return equiposApi.find(
    equipo =>
      Number(equipo.id) === Number(id)
  );
}

function renderizarInventarioBackup() {
  const cuerpoTabla =
    document.querySelector(
      "#tablaBackup tbody"
    );

  if (!cuerpoTabla) return;

  const busqueda = normalizarTexto(
    document.getElementById(
      "busquedaBackup"
    )?.value || ""
  );

  const estadoFiltro =
    document.getElementById(
      "filtroEstadoBackup"
    )?.value || "";

  const tipoFiltro =
    document.getElementById(
      "filtroTipoBackup"
    )?.value || "";

  actualizarResumenBackup(equiposApi);

  let equipos = [...equiposApi];

  if (estadoFiltro) {
    equipos = equipos.filter(
      equipo =>
        equipo.estado === estadoFiltro
    );
  }

  if (tipoFiltro) {
    equipos = equipos.filter(
      equipo =>
        equipo.tipoEquipo === tipoFiltro
    );
  }

  if (busqueda) {
    equipos = equipos.filter(equipo => {
      const texto = normalizarTexto(`
        ${equipo.id || ""}
        ${equipo.codigoBienUso || ""}
        ${equipo.tipoEquipo || ""}
        ${equipo.marcaEquipo || ""}
        ${equipo.modeloEquipo || ""}
        ${equipo.numeroSerie || ""}
        ${equipo.ubicacionActual || ""}
        ${equipo.estado || ""}
      `);

      return texto.includes(busqueda);
    });
  }

  cuerpoTabla.innerHTML = "";

  if (equipos.length === 0) {
    cuerpoTabla.innerHTML = `
      <tr>
        <td
          colspan="5"
          class="sin-registros">
          No hay equipos de respaldo registrados.
        </td>
      </tr>
    `;

    return;
  }

  equipos.forEach(equipo => {
    const fila = cuerpoTabla.insertRow();

    fila.insertCell(0).innerHTML = `
      <div class="equipo-resumen-tabla">
        <strong>
          ${escaparHTML(
            equipo.codigoBienUso || "-"
          )}
        </strong>
        <span>
          ${escaparHTML(
            equipo.tipoEquipo || "Equipo"
          )}
          ·
          ${escaparHTML(
            `${equipo.marcaEquipo || ""} ${equipo.modeloEquipo || ""}`.trim() ||
            "Sin marca o modelo"
          )}
        </span>
        <small>
          ID #${escaparHTML(equipo.id || "-")}
          ${
            equipo.numeroSerie
              ? ` · Serie ${escaparHTML(equipo.numeroSerie)}`
              : ""
          }
        </small>
      </div>
    `;

    fila.insertCell(1).textContent =
      equipo.ubicacionActual || "-";

    fila.insertCell(2).innerHTML =
      badgeEstadoBackup(equipo.estado) + (equipo.solicitudTransferenciaPendiente ? '<small class="solicitud-traslado-pendiente">' + escaparHTML(equipo.solicitudTransferenciaPendiente.estado) + '</small>' : '');

    fila.insertCell(3).textContent =
      formatearFecha(
        equipo.ultimoMovimiento
      );

    const acciones = fila.insertCell(4);

    let botonEnvio = "";

    if (
      equipo.estado === "Disponible"
    ) {
      botonEnvio = `
        <button
          type="button"
          class="btn-estado-backup"
          onclick="abrirModalEnvioBackup(${Number(equipo.id)})">
          ${
            equipo.estado === "Enviado"
              ? "Transferir"
              : "Enviar equipo"
          }
        </button>
      `;
    }

    let botonEstado = "";

    if (!["Baja", "En traslado", "En uso"].includes(equipo.estado)) {
      botonEstado = `
        <button
          type="button"
          class="btn-estado-backup"
          onclick="abrirModalCambioEstado(${Number(equipo.id)})">
          Cambiar estado
        </button>
      `;
    }

    acciones.innerHTML = `
      <details class="acciones-menu-backup">
        <summary>Acciones</summary>

        <div class="acciones-menu-lista">
          <button
            type="button"
            class="btn-detalle-backup"
            onclick="abrirModalDetalleBackup(${Number(equipo.id)})">
            Ver detalle
          </button>

          <button
            type="button"
            class="btn-detalle-backup"
            onclick="abrirModalHistorialBackup(${Number(equipo.id)})">
            Historial
          </button>

          ${accionesTrasladoInventario(equipo)}
          ${botonEnvio}
          ${botonEstado}
        </div>
      </details>
    `;
  });
}

function accionesTrasladoInventario(equipo) {
  if (equipo.solicitudTransferenciaPendiente) return `<button type="button" class="btn-detalle-backup" onclick="abrirTrasladoInventario(${Number(equipo.id)})">${equipo.solicitudTransferenciaPendiente.estado === 'Aprobado' ? 'Ver transferencia aprobada' : 'Revisar solicitud de traslado'}</button>`;
  const traslado = equipo.trasladoActivo;
  if (equipo.estado !== 'En traslado' || !traslado || traslado.estado !== 'En traslado') return '';
  const recibir = traslado.tipo === 'Devolución' && traslado.destinoEsSoporte === true;
  return `
    <button type="button" class="btn-detalle-backup" onclick="abrirTrasladoInventario(${Number(equipo.id)}, false)">Ver traslado</button>
    ${recibir ? `<button type="button" class="btn-estado-backup" onclick="abrirTrasladoInventario(${Number(equipo.id)}, true)">Recepcionar devolución</button>` : ''}
  `;
}

async function cargarInventarioBackup(
  recargarApi = false
) {
  const cuerpoTabla =
    document.querySelector(
      "#tablaBackup tbody"
    );

  if (
    !recargarApi &&
    equiposApi.length > 0
  ) {
    renderizarInventarioBackup();
    return;
  }

  if (recargarApi && cuerpoTabla) {
    cuerpoTabla.innerHTML = `
      <tr>
        <td
          colspan="5"
          class="sin-registros">
          Cargando inventario...
        </td>
      </tr>
    `;
  }

  try {
    const datos = await solicitarApi(
      API_EQUIPOS
    );

    equiposApi = Array.isArray(
      datos.equipos
    )
      ? datos.equipos
      : [];

    renderizarInventarioBackup();
    await window.actualizarPendientesRespaldo?.();
    return true;
  } catch (error) {
    console.error(
      "Error al cargar inventario:",
      error
    );

    if (cuerpoTabla) {
      cuerpoTabla.innerHTML = `
        <tr>
          <td
            colspan="5"
            class="sin-registros">
            ${escaparHTML(error.message)}
          </td>
        </tr>
      `;
    }
    return false;
  }
}

function limpiarFormularioEnvio() {
  document.getElementById(
    "equipoEnvioId"
  ).value = "";

  document.getElementById(
    "equipoEnvioResumen"
  ).textContent = "-";

  document.getElementById(
    "tipoDependenciaDestino"
  ).value = "";

  document.getElementById(
    "dependenciaDestino"
  ).innerHTML = `
    <option value="">
      Seleccione primero el tipo de destino
    </option>
  `;

  document.getElementById(
    "labelDestinoBackup"
  ).textContent = "Destino *";

  document.getElementById(
    "ticketRelacionado"
  ).value = "";


  document.getElementById(
    "motivoEnvio"
  ).value = "";

  document.getElementById(
    "observacionEnvio"
  ).value = "";
}

function abrirModalEnvioBackup(id) {
  cargarSelectorLogistica("logisticaEnvio");
  const equipo = buscarEquipoPorId(id);

  if (!equipo) return;

  if (
    equipo.estado !== "Disponible"
  ) {
    alert(
      "El equipo no está disponible para envío en su estado actual."
    );

    return;
  }

  cerrarModalDetalleBackup();
  limpiarFormularioEnvio();

  document.getElementById(
    "equipoEnvioId"
  ).value = equipo.id;

  document.getElementById(
    "equipoEnvioResumen"
  ).textContent =
    `${equipo.codigoBienUso} - ` +
    `${equipo.tipoEquipo} - ` +
    `${equipo.marcaEquipo} ` +
    `${equipo.modeloEquipo}`;

  document.getElementById(
    "tituloModalEnvio"
  ).textContent =
    equipo.estado === "Enviado"
      ? "Transferir equipo"
      : "Enviar equipo";

  document.getElementById(
    "descripcionModalEnvio"
  ).textContent =
    equipo.estado === "Enviado"
      ? `Ubicación actual: ${equipo.ubicacionActual}`
      : "Seleccione el destino. El usuario confirmará la recepción.";

  document.getElementById(
    "modalEnvioBackup"
  ).classList.add("activo");
}

function cerrarModalEnvioBackup() {
  document.getElementById(
    "modalEnvioBackup"
  )?.classList.remove("activo");

  limpiarFormularioEnvio();
}

function normalizarTicketRelacionado(valor) {
  return String(valor || "")
    .trim()
    .replace(/^#/, "")
    .trim();
}

async function guardarEnvioEquipo() {
  const personalLogisticaId = document.getElementById("logisticaEnvio").value;
  if (!personalLogisticaId) { alert("Seleccione Personal de Logística."); return; }
  if (operacionEnCurso) return;

  const id =
    document.getElementById(
      "equipoEnvioId"
    ).value;

  const tipoDependenciaDestino =
    document.getElementById(
      "tipoDependenciaDestino"
    ).value;

  const dependenciaDestino =
    document.getElementById(
      "dependenciaDestino"
    ).value;

  const ticketRelacionado =
    normalizarTicketRelacionado(
      document.getElementById(
        "ticketRelacionado"
      ).value
    );


  const motivoEnvio =
    document.getElementById(
      "motivoEnvio"
    ).value.trim();

  const observacionEnvio =
    document.getElementById(
      "observacionEnvio"
    ).value.trim();

  if (
    !id ||
    !tipoDependenciaDestino ||
    !dependenciaDestino ||
    !motivoEnvio
  ) {
    alert(
      "Completa el destino y motivo del envío."
    );

    return;
  }

  try {
    operacionEnCurso = true;

    const datos = await solicitarApi(
      `${API_EQUIPOS}/${id}/enviar`,
      {
        method: "POST",
        body: JSON.stringify({
          tipoDependenciaDestino,
          dependenciaDestinoId: dependenciaDestino,
          ticketRelacionado,
          motivoEnvio,
          personalLogisticaId,
          observacionEnvio
        })
      }
    );

    cerrarModalEnvioBackup();

    await cargarInventarioBackup(true);

    alert(
      datos.mensaje ||
      "Movimiento registrado correctamente."
    );
  } catch (error) {
    console.error(
      "Error al enviar equipo:",
      error
    );

    alert(error.message);
  } finally {
    operacionEnCurso = false;
  }
}

function resumenEquipoHistorial(equipo) {
  return [[equipo.tipoEquipo, equipo.marcaEquipo, equipo.modeloEquipo].filter(Boolean).join(' '),
    equipo.estado, equipo.ubicacionActual].filter(Boolean).join(' · ');
}

async function abrirModalHistorialBackup(id) {
  const equipo = buscarEquipoPorId(id);

  if (!equipo) return;

  equipoHistorialActualId =
    Number(equipo.id);

  movimientosHistorialActual = [];

  const buscador =
    document.getElementById(
      "busquedaHistorialBackup"
    );

  if (buscador) {
    buscador.value = "";
  }

  cerrarModalDetalleBackup();

  document.getElementById(
    "tituloModalHistorialBackup"
  ).textContent =
    `Historial · ${equipo.codigoBienUso || "Equipo"}`;

  document.getElementById(
    "equipoHistorialResumen"
  ).textContent =
    resumenEquipoHistorial(equipo);

  const contenedor =
    document.getElementById(
      "detalleHistorialEstados"
    );

  contenedor.innerHTML = `
    <div class="historial-sin-resultados">
      Cargando historial...
    </div>
  `;

  document.getElementById(
    "modalHistorialBackup"
  ).classList.add("activo");

  try {
    const datos = await solicitarApi(
      `${API_EQUIPOS}/${equipo.id}/movimientos`
    );

    if (equipoHistorialActualId !== Number(equipo.id)) return;
    if (datos.equipo) document.getElementById('equipoHistorialResumen').textContent = resumenEquipoHistorial(datos.equipo);

    movimientosHistorialActual =
      Array.isArray(datos.movimientos)
        ? datos.movimientos
        : [];

    mostrarHistorialMovimientos(
      movimientosHistorialActual
    );
  } catch (error) {
    console.error(
      "Error al cargar historial:",
      error
    );

    contenedor.innerHTML = `
      <div class="historial-sin-resultados">
        ${escaparHTML(error.message)}
      </div>
    `;
  }
}

function cerrarModalHistorialBackup() {
  document.getElementById(
    "modalHistorialBackup"
  )?.classList.remove("activo");

  equipoHistorialActualId = null;
  movimientosHistorialActual = [];

  const buscador =
    document.getElementById(
      "busquedaHistorialBackup"
    );

  if (buscador) {
    buscador.value = "";
  }
}

function filtrarHistorialBackup() {
  const filtro =
    document.getElementById(
      "busquedaHistorialBackup"
    )?.value || "";

  mostrarHistorialMovimientos(
    movimientosHistorialActual,
    filtro
  );
}

function tituloMovimientoBackup(m) {
  if (m.tipo === 'Cambio de estado' && m.estadoNuevo === 'En reparación') return 'Equipo enviado a reparación';
  if (m.tipo === 'Cambio de estado' && m.estadoNuevo === 'Baja') return 'Equipo dado de baja';
  if (m.tipo === 'Devolución' && m.estadoNuevo === 'Disponible') return 'Equipo disponible nuevamente';
  if (m.tipo === 'Recepción' && m.traslado?.tipo === 'Devolución') return 'Recepción en Soporte';
  return ({ Registro: 'Registro del equipo', 'Envío': 'Despacho a sucursal',
    'Recepción': 'Recepción del equipo', 'Devolución iniciada': 'Devolución iniciada hacia Soporte',
    'Transferencia solicitada': 'Solicitud de transferencia' })[m.tipo] || m.tipo || 'Movimiento';
}

function tarjetaMovimientoBackup(m) {
  const t = m.traslado;
  const recepcion = ['Recepción', 'Transferencia recibida'].includes(m.tipo);
  const despacho = ['Envío', 'Devolución iniciada', 'Transferencia despachada'].includes(m.tipo);
  const etiquetas = { Registro: 'Registrado por', 'Transferencia solicitada': 'Solicitado por',
    'Transferencia aprobada': 'Aprobado por', 'Transferencia rechazada': 'Rechazado por' };
  const actorTraslado = ({ 'Transferencia solicitada': t?.solicitadoPor,
    'Transferencia aprobada': t?.aprobadoPor, 'Transferencia rechazada': t?.rechazadoPor })[m.tipo];
  const actor = m.actor?.nombre || m.usuarioNombre || actorTraslado?.nombre ||
    (recepcion ? m.recepcion?.recibidoPor?.nombre || t?.recibidoPor?.nombre || m.recibidoPor :
      despacho ? t?.despachadoPor?.nombre : null);
  const campo = (nombre, valor) => valor == null || valor === '' ? '' :
    `<div class="historial-dato"><dt>${nombre}</dt><dd>${escaparHTML(String(valor))}</dd></div>`;
  const fecha = valor => valor && Number.isFinite(new Date(valor).getTime()) ? formatearFecha(valor) : '';
  const origen = t?.origen?.nombre || m.ubicacionAnterior;
  const destino = t?.destino?.nombre || m.ubicacionNueva;
  const logistica = despacho || (recepcion && m.trasladoId)
    ? t?.logistica?.nombre || m.personalLogisticaNombreHistorico : null;
  const ticket = m.ticketRelacionado || t?.ticket?.numero;
  const metodo = m.recepcion?.metodo;
  let documentos = '';
  if (despacho || recepcion) {
    documentos = ['salida', ...(recepcion ? ['recepcion'] : [])].map(etapa => {
      const id = m.constancias?.[etapa]?.id;
      const nombre = etapa === 'salida' ? 'salida' : 'recepción';
      return id && m.trasladoId
        ? `<a target="_blank" rel="noopener" href="constancia_traslado.html?traslado=${encodeURIComponent(m.trasladoId)}&constancia=${encodeURIComponent(id)}">Ver ${nombre}</a>`
        : `<span>Constancia no emitida (${nombre})</span>`;
    }).join('');
  }
  const estado = [m.estadoAnterior, m.estadoNuevo].filter(Boolean).join(' → ');
  return `<article class="historial-evento-backup">
    <div class="historial-fecha">${escaparHTML(fecha(m.fecha))}</div>
    <h5>${escaparHTML(tituloMovimientoBackup(m))}</h5>
    ${estado ? `<p class="historial-estados">${escaparHTML(estado)}</p>` : ''}
    <dl class="historial-datos">
      ${campo(etiquetas[m.tipo] || (recepcion ? 'Recibido por' : despacho ? 'Despachado por' : 'Responsable'), actor)}
      ${campo('Origen', origen)}${campo(m.tipo === 'Registro' ? 'Ubicación inicial' : 'Destino', destino)}
      ${campo('Logística', logistica)}
      ${campo('Fecha de salida', despacho ? fecha(t?.fechaDespacho) : null)}
      ${campo('Fecha de recepción', recepcion ? fecha(m.recepcion?.fecha || t?.fechaRecepcion) : null)}
      ${campo('Método', recepcion ? ({ FIRMA_REGISTRADA: 'Firma registrada', FIRMA_MANUAL: 'Firma manual' }[metodo] || metodo) : null)}
      ${campo('Ticket', ticket)}
      ${campo('Motivo', m.motivo)}
      ${campo('Motivo de rechazo', m.tipo === 'Transferencia rechazada' ? t?.motivoRechazo : null)}
      ${campo('Observación', m.observacion)}
      ${campo('Diagnóstico', m.baja?.diagnostico)}
      ${campo('Autorizado por', m.baja?.autorizadoPor)}
      ${campo('Destino final', m.baja?.destinoFinal)}
      ${campo('Documento', m.baja?.documento)}
      ${campo('Borrado seguro', m.baja?.borradoSeguro)}
      ${campo('Reemplazo', m.baja?.equipoReemplazoId ? 'Equipo #' + m.baja.equipoReemplazoId : null)}
      ${campo('Gestionado por', !recepcion && !despacho && m.tipo !== 'Registro' ? m.recibidoPor : null)}
    </dl>
    ${documentos ? `<div class="historial-documentos">${documentos}</div>` : ''}
  </article>`;
}

function mostrarHistorialMovimientos(
  movimientos,
  filtro = ""
) {
  const bloque =
    document.getElementById(
      "bloqueHistorialEstados"
    );

  const contenedor =
    document.getElementById(
      "detalleHistorialEstados"
    );

  const historial =
    Array.isArray(movimientos)
      ? movimientos
      : [];

  bloque.style.display = "block";

  if (historial.length === 0) {
    contenedor.innerHTML = `
      <div class="historial-sin-resultados">
        Este equipo todavía no tiene movimientos registrados.
      </div>
    `;

    return;
  }

  const filtroNormalizado =
    normalizarTexto(filtro);

  const historialFiltrado =
    filtroNormalizado
      ? historial.filter(movimiento => {
          const texto = normalizarTexto(`
            ${movimiento.personalLogisticaNombreHistorico || ""}
            ${movimiento.tipo || ""}
            ${tituloMovimientoBackup(movimiento)}
            ${JSON.stringify(movimiento.actor || {})}
            ${JSON.stringify(movimiento.traslado || {})}
            ${movimiento.estadoAnterior || ""}
            ${movimiento.estadoNuevo || ""}
            ${movimiento.ubicacionAnterior || ""}
            ${movimiento.ubicacionNueva || ""}
            ${movimiento.ticketRelacionado || ""}
            ${movimiento.recibidoPor || ""}
            ${movimiento.usuarioNombre || ""}
            ${movimiento.usuarioCedula || ""}
            ${movimiento.fecha || ""}
            ${movimiento.motivo || ""}
            ${movimiento.observacion || ""}
          `);

          return texto.includes(
            filtroNormalizado
          );
        })
      : historial;

  if (historialFiltrado.length === 0) {
    contenedor.innerHTML = `
      <div class="historial-sin-resultados">
        No se encontraron movimientos que coincidan con la búsqueda.
      </div>
    `;

    return;
  }

  contenedor.innerHTML = historialFiltrado.map(tarjetaMovimientoBackup).join("");
}

function abrirModalDetalleBackup(id) {
  const equipo = buscarEquipoPorId(id);

  if (!equipo) return;

  document.getElementById(
    "detalleId"
  ).textContent =
    `#${equipo.id || "-"}`;

  document.getElementById(
    "detalleEstado"
  ).innerHTML =
    badgeEstadoBackup(equipo.estado);

  document.getElementById(
    "detalleCodigoBienUso"
  ).textContent =
    equipo.codigoBienUso || "-";

  document.getElementById(
    "detalleTipoEquipo"
  ).textContent =
    equipo.tipoEquipo || "-";

  document.getElementById(
    "detalleMarcaModelo"
  ).textContent =
    `${equipo.marcaEquipo || ""} ${equipo.modeloEquipo || ""}`.trim() ||
    "-";

  document.getElementById(
    "detalleNumeroSerie"
  ).textContent =
    equipo.numeroSerie || "-";

  document.getElementById(
    "detalleEstadoFisico"
  ).textContent =
    equipo.estadoFisico || "-";

  document.getElementById(
    "detalleUbicacionActual"
  ).textContent =
    equipo.ubicacionActual || "-";

  document.getElementById(
    "detalleFechaRegistro"
  ).textContent =
    formatearFecha(
      equipo.fechaRegistro
    );

  document.getElementById(
    "detalleRegistradoPor"
  ).textContent =
    equipo.registradoPorNombre
      ? `${equipo.registradoPorNombre}${
          equipo.registradoPorCedula
            ? ` (${equipo.registradoPorCedula})`
            : ""
        }`
      : "-";

  document.getElementById(
    "detalleObservacion"
  ).textContent =
    equipo.observacionRegistro ||
    "Sin observación.";

  const seccionEquiposReemplazados =
    document.getElementById(
      "detalleEquiposReemplazadosBackup"
    );

  const detalleEquiposReemplazados =
    document.getElementById(
      "detalleEquiposReemplazados"
    );

  const equiposReemplazados =
    Array.isArray(equipo.equiposReemplazados)
      ? equipo.equiposReemplazados
      : [];

  if (seccionEquiposReemplazados) {
    seccionEquiposReemplazados.style.display =
      equiposReemplazados.length > 0
        ? "block"
        : "none";
  }

  if (
    detalleEquiposReemplazados &&
    equiposReemplazados.length > 0
  ) {
    detalleEquiposReemplazados.innerHTML =
      equiposReemplazados
        .map(equipoAnterior => `
          <div class="historial-item-backup">
            <strong>
              ${escaparHTML(
                equipoAnterior.codigoBienUso || "-"
              )}
            </strong>

            <span>
              ${escaparHTML(
                equipoAnterior.tipoEquipo || "Equipo"
              )}
              ·
              ${escaparHTML(
                equipoAnterior.marcaEquipo || ""
              )}
              ${escaparHTML(
                equipoAnterior.modeloEquipo || ""
              )}
            </span>

            <small>
              Estado histórico: Baja
            </small>
          </div>
        `)
        .join("");
  }

  const seccionBaja =
    document.getElementById(
      "detalleBajaBackup"
    );

  const esEquipoDeBaja =
    equipo.estado === "Baja";

  if (seccionBaja) {
    seccionBaja.style.display =
      esEquipoDeBaja
        ? "block"
        : "none";
  }

  if (esEquipoDeBaja) {
    const equipoReemplazo =
      equipo.equipoReemplazoId
        ? buscarEquipoPorId(
            equipo.equipoReemplazoId
          )
        : null;

    document.getElementById(
      "detalleMotivoBaja"
    ).textContent =
      equipo.motivoBaja || "-";

    document.getElementById(
      "detalleFechaBaja"
    ).textContent =
      formatearFecha(equipo.fechaBaja);

    document.getElementById(
      "detalleAutorizadoBaja"
    ).textContent =
      equipo.autorizadoPorBaja || "-";

    document.getElementById(
      "detalleDestinoFinalBaja"
    ).textContent =
      equipo.destinoFinalBaja || "-";

    document.getElementById(
      "detalleDocumentoBaja"
    ).textContent =
      equipo.documentoBaja ||
      "Sin documento registrado";

    document.getElementById(
      "detalleBorradoSeguroBaja"
    ).textContent =
      equipo.borradoSeguroBaja || "-";

    document.getElementById(
      "detalleDiagnosticoBaja"
    ).textContent =
      equipo.diagnosticoBaja || "-";

    document.getElementById(
      "detalleEquipoReemplazo"
    ).textContent =
      equipoReemplazo
        ? `${equipoReemplazo.codigoBienUso} - ${equipoReemplazo.tipoEquipo} - ${equipoReemplazo.marcaEquipo} ${equipoReemplazo.modeloEquipo}`
        : equipo.equipoReemplazoId
          ? `Equipo #${equipo.equipoReemplazoId}`
          : "Sin equipo de reemplazo";
  }

  const acciones =
    document.getElementById(
      "accionesDetalleBackup"
    );

  let botones = "";

  if (
    equipo.estado === "Disponible"
  ) {
    botones += `
      <button
        type="button"
        class="btn-guardar-backup"
        onclick="abrirModalEnvioBackup(${Number(equipo.id)})">
        ${
          equipo.estado === "Enviado"
            ? "Transferir equipo"
            : "Enviar equipo"
        }
      </button>
    `;
  }

  if (!["Baja", "En traslado", "En uso"].includes(equipo.estado)) {
    botones += `
      <button
        type="button"
        class="btn-guardar-backup"
        onclick="abrirModalCambioEstado(${Number(equipo.id)})">
        Cambiar estado
      </button>
    `;
  }

  acciones.innerHTML = `
    ${botones}

    <button
      type="button"
      class="btn-guardar-backup"
      onclick="abrirModalHistorialBackup(${Number(equipo.id)})">
      Historial
    </button>

    <button
      type="button"
      class="btn-limpiar-backup"
      onclick="cerrarModalDetalleBackup()">
      Cerrar
    </button>
  `;

  document.getElementById(
    "modalDetalleBackup"
  ).classList.add("activo");
}

function cerrarModalDetalleBackup() {
  document.getElementById(
    "modalDetalleBackup"
  )?.classList.remove("activo");
}

function cargarOpcionesEquipoReemplazo(
  equipoActualId
) {
  const selector =
    document.getElementById(
      "equipoReemplazoId"
    );

  if (!selector) return;

  const disponibles = equiposApi.filter(
    equipo =>
      Number(equipo.id) !==
        Number(equipoActualId) &&
      equipo.estado !== "Baja"
  );

  selector.innerHTML = `
    <option value="">
      Sin equipo de reemplazo
    </option>
  `;

  disponibles.forEach(equipo => {
    const opcion =
      document.createElement("option");

    opcion.value = equipo.id;

    opcion.textContent =
      `${equipo.codigoBienUso} - ` +
      `${equipo.tipoEquipo} - ` +
      `${equipo.marcaEquipo} ` +
      `${equipo.modeloEquipo}`;

    selector.appendChild(opcion);
  });
}

function controlarCamposBaja() {
  const nuevoEstado =
    document.getElementById(
      "nuevoEstadoBackup"
    )?.value || "";

  const campos =
    document.getElementById(
      "camposBajaBackup"
    );

  if (!campos) return;

  campos.style.display =
    nuevoEstado === "Baja"
      ? "block"
      : "none";
}

function limpiarCamposBaja() {
  [
    "motivoBaja",
    "diagnosticoBaja",
    "autorizadoPorBaja",
    "destinoFinalBaja",
    "documentoBaja",
    "borradoSeguroBaja",
    "equipoReemplazoId"
  ].forEach(id => {
    const elemento =
      document.getElementById(id);

    if (elemento) {
      elemento.value = "";
    }
  });

  controlarCamposBaja();
}

function abrirModalCambioEstado(id) {
  const equipo = buscarEquipoPorId(id);

  if (
    !equipo ||
    ["Baja", "En traslado", "En uso"].includes(equipo.estado)
  ) {
    return;
  }

  cerrarModalDetalleBackup();

  document.getElementById(
    "equipoCambioId"
  ).value = equipo.id;

  document.getElementById(
    "nuevoEstadoBackup"
  ).value = "";

  document.getElementById(
    "gestionadoPor"
  ).value = "";

  document.getElementById(
    "observacionCambioEstado"
  ).value = "";

  limpiarCamposBaja();

  cargarOpcionesEquipoReemplazo(
    equipo.id
  );

  document.getElementById(
    "modalCambioEstadoBackup"
  ).classList.add("activo");
}

function cerrarModalCambioEstado() {
  document.getElementById(
    "modalCambioEstadoBackup"
  )?.classList.remove("activo");

  document.getElementById(
    "equipoCambioId"
  ).value = "";

  document.getElementById(
    "nuevoEstadoBackup"
  ).value = "";

  document.getElementById(
    "gestionadoPor"
  ).value = "";

  document.getElementById(
    "observacionCambioEstado"
  ).value = "";

  limpiarCamposBaja();
}

async function guardarCambioEstadoBackup() {
  if (operacionEnCurso) return;

  const id =
    document.getElementById(
      "equipoCambioId"
    ).value;

  const nuevoEstado =
    document.getElementById(
      "nuevoEstadoBackup"
    ).value;

  const gestionadoPor =
    document.getElementById(
      "gestionadoPor"
    ).value.trim();

  const observacion =
    document.getElementById(
      "observacionCambioEstado"
    ).value.trim();

  const motivoBaja =
    document.getElementById(
      "motivoBaja"
    )?.value || "";

  const diagnosticoBaja =
    document.getElementById(
      "diagnosticoBaja"
    )?.value.trim() || "";

  const autorizadoPorBaja =
    document.getElementById(
      "autorizadoPorBaja"
    )?.value.trim() || "";

  const destinoFinalBaja =
    document.getElementById(
      "destinoFinalBaja"
    )?.value || "";

  const documentoBaja =
    document.getElementById(
      "documentoBaja"
    )?.value.trim() || "";

  const borradoSeguroBaja =
    document.getElementById(
      "borradoSeguroBaja"
    )?.value || "";

  const equipoReemplazoId =
    document.getElementById(
      "equipoReemplazoId"
    )?.value || "";

  if (
    !id ||
    !nuevoEstado ||
    !gestionadoPor ||
    !observacion
  ) {
    alert(
      "Completa el nuevo estado, gestionado por y la observación."
    );

    return;
  }

  if (
    nuevoEstado === "Baja" &&
    (
      !motivoBaja ||
      !diagnosticoBaja ||
      !autorizadoPorBaja ||
      !destinoFinalBaja ||
      !borradoSeguroBaja
    )
  ) {
    alert(
      "Para dar de baja el equipo completa el motivo, diagnóstico, autorización, destino final y borrado seguro."
    );

    return;
  }

  const mensajeConfirmacion =
    nuevoEstado === "Baja"
      ? "La baja será definitiva y el equipo ya no podrá enviarse ni modificarse. ¿Desea continuar?"
      : "¿Desea guardar el cambio de estado?";

  if (!window.confirm(mensajeConfirmacion)) {
    return;
  }

  try {
    operacionEnCurso = true;

    const datos = await solicitarApi(
      `${API_EQUIPOS}/${id}/estado`,
      {
        method: "PATCH",
        body: JSON.stringify({
          nuevoEstado,
          gestionadoPor,
          observacion,

          motivoBaja:
            nuevoEstado === "Baja"
              ? motivoBaja
              : null,

          diagnosticoBaja:
            nuevoEstado === "Baja"
              ? diagnosticoBaja
              : null,

          autorizadoPorBaja:
            nuevoEstado === "Baja"
              ? autorizadoPorBaja
              : null,

          destinoFinalBaja:
            nuevoEstado === "Baja"
              ? destinoFinalBaja
              : null,

          documentoBaja:
            nuevoEstado === "Baja"
              ? documentoBaja
              : null,

          borradoSeguroBaja:
            nuevoEstado === "Baja"
              ? borradoSeguroBaja
              : null,

          equipoReemplazoId:
            nuevoEstado === "Baja" &&
            equipoReemplazoId
              ? Number(equipoReemplazoId)
              : null
        })
      }
    );

    cerrarModalCambioEstado();

    await cargarInventarioBackup(true);

    alert(
      datos.mensaje ||
      "Estado actualizado correctamente."
    );
  } catch (error) {
    console.error(
      "Error al cambiar estado:",
      error
    );

    alert(error.message);
  } finally {
    operacionEnCurso = false;
  }
}

const sidebar =
  document.getElementById("sidebar");

const openBtn =
  document.getElementById("openBtn");

const closeBtn =
  document.getElementById("closeBtn");

const overlay =
  document.getElementById("overlay");

if (openBtn && sidebar && overlay) {
  openBtn.onclick = () => {
    sidebar.classList.add("active");
    overlay.classList.add("active");
  };
}

if (closeBtn && sidebar && overlay) {
  closeBtn.onclick = () => {
    sidebar.classList.remove("active");
    overlay.classList.remove("active");
  };
}

if (overlay && sidebar) {
  overlay.onclick = () => {
    sidebar.classList.remove("active");
    overlay.classList.remove("active");
  };
}

window.addEventListener(
  "DOMContentLoaded",
  () => {
    cargarDependenciasBackup().catch(error => alert(error.message));
    cargarInventarioBackup(true);
  }
);
