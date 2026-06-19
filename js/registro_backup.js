function obtenerMovimientosBackup() {
  return JSON.parse(localStorage.getItem("movimientosEquiposBackup")) || [];
}

function guardarMovimientosBackup(movimientos) {
  localStorage.setItem("movimientosEquiposBackup", JSON.stringify(movimientos));
}

function obtenerSiguienteIdBackup() {
  let ultimoId = parseInt(localStorage.getItem("ultimoMovimientoBackupId")) || 0;
  ultimoId++;

  localStorage.setItem("ultimoMovimientoBackupId", ultimoId);

  return ultimoId;
}

function escaparHTML(valor) {
  if (valor === null || valor === undefined) return "";

  return String(valor)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function normalizarTexto(valor) {
  return String(valor || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function cerrarSesionAdmin() {
  localStorage.removeItem("soporteActivo");
  localStorage.removeItem("soporteNombreActivo");
  localStorage.removeItem("soporteTipoActivo");

  window.location.href = "login_admin.html";
}

function generarOpcionesSucursales() {
  let opciones = `<option value="">Seleccionar sucursal</option>`;

  for (let i = 1; i <= 100; i++) {
    const numero = String(i).padStart(2, "0");
    opciones += `<option value="Sucursal ${numero}">Sucursal ${numero}</option>`;
  }

  return opciones;
}

function generarOpcionesOficina() {
  return `
    <option value="">Seleccionar oficina / área</option>
    <option value="Administración">Administración</option>
    <option value="Contabilidad">Contabilidad</option>
    <option value="Tesorería">Tesorería</option>
    <option value="Recursos Humanos">Recursos Humanos</option>
    <option value="Compras">Compras</option>
    <option value="Facturación">Facturación</option>
    <option value="Gerencia">Gerencia</option>
    <option value="Depósito Central">Depósito Central</option>
    <option value="Sistemas">Sistemas</option>
    <option value="Auditoría">Auditoría</option>
    <option value="Marketing">Marketing</option>
    <option value="Oficina Central">Oficina Central</option>
  `;
}

function controlarDestinoBackup() {
  const tipoDestino = document.getElementById("tipoDependenciaDestino").value;
  const labelDestino = document.getElementById("labelDestinoBackup");
  const selectDestino = document.getElementById("dependenciaDestino");

  if (tipoDestino === "Sucursal") {
    labelDestino.textContent = "Sucursal destino";
    selectDestino.innerHTML = generarOpcionesSucursales();
    return;
  }

  if (tipoDestino === "Oficina Central") {
    labelDestino.textContent = "Oficina / Área destino";
    selectDestino.innerHTML = generarOpcionesOficina();
    return;
  }

  labelDestino.textContent = "Destino";
  selectDestino.innerHTML = `<option value="">Seleccione primero el tipo de destino</option>`;
}

function obtenerDestinoVisible(tipoDependencia, dependencia) {
  if (tipoDependencia === "Oficina Central") {
    return `Oficina Central - ${dependencia}`;
  }

  return dependencia;
}

function limpiarFormularioBackup() {
  document.getElementById("tipoEquipo").value = "";
  document.getElementById("codigoEquipo").value = "";
  document.getElementById("marcaModelo").value = "";
  document.getElementById("numeroSerie").value = "";
  document.getElementById("tipoDependenciaDestino").value = "";
  document.getElementById("dependenciaDestino").innerHTML = `<option value="">Seleccione primero el tipo de destino</option>`;
  document.getElementById("labelDestinoBackup").textContent = "Destino";
  document.getElementById("ticketRelacionado").value = "";
  document.getElementById("recibidoPor").value = "";
  document.getElementById("motivoEnvio").value = "";
  document.getElementById("observacion").value = "";
}

function normalizarTicketRelacionado(valor) {
  const texto = String(valor || "").trim();

  if (!texto) return "";

  return texto.replace("#", "").trim();
}

function obtenerUltimoMovimientoPorCodigo(codigoEquipo) {
  const codigoNormalizado = normalizarTexto(codigoEquipo);

  const movimientos = obtenerMovimientosBackup()
    .filter(movimiento =>
      normalizarTexto(movimiento.codigoEquipo) === codigoNormalizado
    )
    .sort((a, b) => {
      const fechaA = new Date(a.fechaISO || 0);
      const fechaB = new Date(b.fechaISO || 0);

      return fechaB - fechaA;
    });

  return movimientos[0] || null;
}

function equipoBackupDisponible(codigoEquipo) {
  const ultimoMovimiento = obtenerUltimoMovimientoPorCodigo(codigoEquipo);

  if (!ultimoMovimiento) {
    return true;
  }

  return (
    ultimoMovimiento.estado === "Devuelto" ||
    ultimoMovimiento.estado === "Baja"
  );
}

function guardarMovimientoBackup() {
  const tipoEquipo = document.getElementById("tipoEquipo").value;
  const codigoEquipo = document.getElementById("codigoEquipo").value.trim();
  const marcaModelo = document.getElementById("marcaModelo").value.trim();
  const numeroSerie = document.getElementById("numeroSerie").value.trim();
  const tipoDependenciaDestino = document.getElementById("tipoDependenciaDestino").value;
  const dependenciaDestino = document.getElementById("dependenciaDestino").value;
  const ticketRelacionado = normalizarTicketRelacionado(document.getElementById("ticketRelacionado").value);
  const recibidoPor = document.getElementById("recibidoPor").value.trim();
  const motivoEnvio = document.getElementById("motivoEnvio").value.trim();
  const observacion = document.getElementById("observacion").value.trim();

  if (
    !tipoEquipo ||
    !codigoEquipo ||
    !marcaModelo ||
    !tipoDependenciaDestino ||
    !dependenciaDestino ||
    !recibidoPor ||
    !motivoEnvio
  ) {
    alert("Completa todos los campos obligatorios: tipo, código, marca/modelo, destino, recibido por y motivo.");
    return;
  }

  if (!equipoBackupDisponible(codigoEquipo)) {
    const ultimo = obtenerUltimoMovimientoPorCodigo(codigoEquipo);
    alert(
      "Este equipo backup ya figura como enviado o no disponible.\n\n" +
      "Destino actual: " + (ultimo.destinoVisible || "-") + "\n" +
      "Estado actual: " + (ultimo.estado || "-")
    );
    return;
  }

  const soporteUsuario = localStorage.getItem("soporteActivo") || "Soporte IT";
  const soporteNombre = localStorage.getItem("soporteNombreActivo") || soporteUsuario;

  const destinoVisible = obtenerDestinoVisible(tipoDependenciaDestino, dependenciaDestino);
  const fechaActual = new Date();

  const movimiento = {
    id: obtenerSiguienteIdBackup(),

    tipoEquipo,
    codigoEquipo,
    marcaModelo,
    numeroSerie,

    tipoDependenciaDestino,
    dependenciaDestino,
    destinoVisible,

    ticketRelacionado,

    recibidoPor,
    motivoEnvio,
    observacion,

    estado: "En uso",

    enviadoPor: soporteUsuario,
    enviadoPorNombre: soporteNombre,

    recibidoDevolucionPor: "",
    fechaEnvio: fechaActual.toLocaleString("es-PY"),
    fechaISO: fechaActual.toISOString(),
    fechaDevolucion: "",

    historialEstados: [
      {
        estadoAnterior: "",
        estadoNuevo: "En uso",
        fecha: fechaActual.toLocaleString("es-PY"),
        usuario: soporteUsuario,
        nombre: soporteNombre,
        observacion: "Movimiento creado. Equipo enviado a " + destinoVisible + "."
      }
    ]
  };

  const movimientos = obtenerMovimientosBackup();
  movimientos.push(movimiento);

  guardarMovimientosBackup(movimientos);
  limpiarFormularioBackup();
  cargarMovimientosBackup();

  alert("Movimiento de equipo backup registrado correctamente.");
}

function badgeEstadoBackup(estado) {
  if (estado === "En uso") {
    return `<span class="badge-backup badge-en-uso">En uso</span>`;
  }

  if (estado === "Devuelto") {
    return `<span class="badge-backup badge-devuelto">Devuelto</span>`;
  }

  if (estado === "Retirado") {
    return `<span class="badge-backup badge-retirado">Retirado</span>`;
  }

  if (estado === "Baja") {
    return `<span class="badge-backup badge-baja">Baja</span>`;
  }

  return `<span class="badge-backup">${escaparHTML(estado || "-")}</span>`;
}

function actualizarResumenBackup(movimientos) {
  const resumen = document.getElementById("resumenBackup");

  if (!resumen) return;

  const enUso = movimientos.filter(m => m.estado === "En uso").length;
  const devueltos = movimientos.filter(m => m.estado === "Devuelto").length;
  const retirados = movimientos.filter(m => m.estado === "Retirado").length;
  const bajas = movimientos.filter(m => m.estado === "Baja").length;

  resumen.innerHTML = `
    <div class="resumen-item-backup">
      <span>En uso</span>
      <strong>${enUso}</strong>
    </div>

    <div class="resumen-item-backup">
      <span>Devueltos</span>
      <strong>${devueltos}</strong>
    </div>

    <div class="resumen-item-backup">
      <span>Retirados</span>
      <strong>${retirados}</strong>
    </div>

    <div class="resumen-item-backup">
      <span>Baja</span>
      <strong>${bajas}</strong>
    </div>
  `;
}

function cargarMovimientosBackup() {
  const tabla = document.querySelector("#tablaBackup tbody");
  const busqueda = normalizarTexto(document.getElementById("busquedaBackup")?.value || "");
  const estadoFiltro = document.getElementById("filtroEstadoBackup")?.value || "";
  const tipoFiltro = document.getElementById("filtroTipoBackup")?.value || "";

  if (!tabla) return;

  let movimientos = obtenerMovimientosBackup()
    .sort((a, b) => Number(b.id || 0) - Number(a.id || 0));

  actualizarResumenBackup(movimientos);

  if (estadoFiltro) {
    movimientos = movimientos.filter(movimiento => movimiento.estado === estadoFiltro);
  }

  if (tipoFiltro) {
    movimientos = movimientos.filter(movimiento => movimiento.tipoEquipo === tipoFiltro);
  }

  if (busqueda) {
    movimientos = movimientos.filter(movimiento => {
      const texto = normalizarTexto(`
        ${movimiento.id || ""}
        ${movimiento.tipoEquipo || ""}
        ${movimiento.codigoEquipo || ""}
        ${movimiento.marcaModelo || ""}
        ${movimiento.numeroSerie || ""}
        ${movimiento.destinoVisible || ""}
        ${movimiento.ticketRelacionado || ""}
        ${movimiento.recibidoPor || ""}
        ${movimiento.estado || ""}
      `);

      return texto.includes(busqueda);
    });
  }

  tabla.innerHTML = "";

  if (movimientos.length === 0) {
    tabla.innerHTML = `
      <tr>
        <td colspan="8" class="sin-registros">
          No hay movimientos de equipos backup para mostrar.
        </td>
      </tr>
    `;
    return;
  }

  movimientos.forEach(movimiento => {
    const fila = tabla.insertRow();

    fila.insertCell(0).innerText = "#" + (movimiento.id || "-");
    fila.insertCell(1).innerText = movimiento.tipoEquipo || "-";
    fila.insertCell(2).innerText = movimiento.codigoEquipo || "-";
    fila.insertCell(3).innerText = movimiento.destinoVisible || "-";
    fila.insertCell(4).innerText = movimiento.ticketRelacionado ? "#" + movimiento.ticketRelacionado : "-";
    fila.insertCell(5).innerText = movimiento.fechaEnvio || "-";
    fila.insertCell(6).innerHTML = badgeEstadoBackup(movimiento.estado);

    const celdaAccion = fila.insertCell(7);

    let botonEstado = "";

    if (movimiento.estado === "En uso" || movimiento.estado === "Retirado") {
      botonEstado = `
        <button class="btn-estado-backup" onclick="abrirModalCambioEstado(${Number(movimiento.id)})">
          Cambiar estado
        </button>
      `;
    }

    celdaAccion.innerHTML = `
      <button class="btn-detalle-backup" onclick="abrirModalDetalleBackup(${Number(movimiento.id)})">
        Ver detalle
      </button>
      ${botonEstado}
    `;
  });
}

function abrirModalDetalleBackup(id) {
  const movimientos = obtenerMovimientosBackup();
  const movimiento = movimientos.find(item => Number(item.id) === Number(id));

  if (!movimiento) return;

  document.getElementById("detalleId").textContent = "#" + (movimiento.id || "-");
  document.getElementById("detalleEstado").innerHTML = badgeEstadoBackup(movimiento.estado);
  document.getElementById("detalleTipoEquipo").textContent = movimiento.tipoEquipo || "-";
  document.getElementById("detalleCodigoEquipo").textContent = movimiento.codigoEquipo || "-";
  document.getElementById("detalleMarcaModelo").textContent = movimiento.marcaModelo || "-";
  document.getElementById("detalleNumeroSerie").textContent = movimiento.numeroSerie || "-";
  document.getElementById("detalleDestino").textContent = movimiento.destinoVisible || "-";
  document.getElementById("detalleTicketRelacionado").textContent = movimiento.ticketRelacionado ? "#" + movimiento.ticketRelacionado : "-";
  document.getElementById("detalleEnviadoPor").textContent = movimiento.enviadoPorNombre || movimiento.enviadoPor || "-";
  document.getElementById("detalleRecibidoPor").textContent = movimiento.recibidoPor || "-";
  document.getElementById("detalleFechaEnvio").textContent = movimiento.fechaEnvio || "-";
  document.getElementById("detalleFechaDevolucion").textContent = movimiento.fechaDevolucion || "-";
  document.getElementById("detalleMotivoEnvio").textContent = movimiento.motivoEnvio || "-";
  document.getElementById("detalleObservacion").textContent = movimiento.observacion || "Sin observación.";

  mostrarHistorialEstados(movimiento);

  const acciones = document.getElementById("accionesDetalleBackup");

  let botonEstado = "";

  if (movimiento.estado === "En uso" || movimiento.estado === "Retirado") {
    botonEstado = `
      <button type="button" class="btn-guardar-backup" onclick="abrirModalCambioEstado(${Number(movimiento.id)})">
        Cambiar estado
      </button>
    `;
  }

  acciones.innerHTML = `
    ${botonEstado}
    <button type="button" class="btn-limpiar-backup" onclick="cerrarModalDetalleBackup()">
      Cerrar
    </button>
  `;

  document.getElementById("modalDetalleBackup").classList.add("activo");
}

function cerrarModalDetalleBackup() {
  document.getElementById("modalDetalleBackup").classList.remove("activo");
}

function mostrarHistorialEstados(movimiento) {
  const bloque = document.getElementById("bloqueHistorialEstados");
  const contenedor = document.getElementById("detalleHistorialEstados");

  if (
    !Array.isArray(movimiento.historialEstados) ||
    movimiento.historialEstados.length === 0
  ) {
    bloque.style.display = "none";
    contenedor.innerHTML = "";
    return;
  }

  bloque.style.display = "block";

  contenedor.innerHTML = movimiento.historialEstados
    .map(item => {
      const usuario = item.nombre || item.usuario || "-";

      return `
        <div class="historial-item-backup">
          <strong>${escaparHTML(item.estadoAnterior || "Inicio")} → ${escaparHTML(item.estadoNuevo || "-")}</strong>
          <span>${escaparHTML(item.observacion || "-")}</span>
          <small>${escaparHTML(item.fecha || "")}</small>
          <small>Usuario: ${escaparHTML(usuario)}</small>
        </div>
      `;
    })
    .join("");
}

function abrirModalCambioEstado(id) {
  document.getElementById("movimientoCambioId").value = id;
  document.getElementById("nuevoEstadoBackup").value = "";
  document.getElementById("recibidoDevolucionPor").value = "";
  document.getElementById("observacionCambioEstado").value = "";

  document.getElementById("modalCambioEstadoBackup").classList.add("activo");
}

function cerrarModalCambioEstado() {
  document.getElementById("modalCambioEstadoBackup").classList.remove("activo");

  document.getElementById("movimientoCambioId").value = "";
  document.getElementById("nuevoEstadoBackup").value = "";
  document.getElementById("recibidoDevolucionPor").value = "";
  document.getElementById("observacionCambioEstado").value = "";
}

function guardarCambioEstadoBackup() {
  const id = document.getElementById("movimientoCambioId").value;
  const nuevoEstado = document.getElementById("nuevoEstadoBackup").value;
  const recibidoDevolucionPor = document.getElementById("recibidoDevolucionPor").value.trim();
  const observacionCambio = document.getElementById("observacionCambioEstado").value.trim();

  if (!id || !nuevoEstado || !recibidoDevolucionPor || !observacionCambio) {
    alert("Completa el nuevo estado, recibido/gestionado por y la observación.");
    return;
  }

  const soporteUsuario = localStorage.getItem("soporteActivo") || "Soporte IT";
  const soporteNombre = localStorage.getItem("soporteNombreActivo") || soporteUsuario;
  const fechaActual = new Date();

  let movimientos = obtenerMovimientosBackup();

  movimientos = movimientos.map(movimiento => {
    if (Number(movimiento.id) === Number(id)) {
      const estadoAnterior = movimiento.estado || "";

      movimiento.estado = nuevoEstado;
      movimiento.recibidoDevolucionPor = recibidoDevolucionPor;

      if (
        nuevoEstado === "Devuelto" ||
        nuevoEstado === "Retirado" ||
        nuevoEstado === "Baja"
      ) {
        movimiento.fechaDevolucion = fechaActual.toLocaleString("es-PY");
      }

      if (!Array.isArray(movimiento.historialEstados)) {
        movimiento.historialEstados = [];
      }

      movimiento.historialEstados.push({
        estadoAnterior,
        estadoNuevo: nuevoEstado,
        fecha: fechaActual.toLocaleString("es-PY"),
        usuario: soporteUsuario,
        nombre: soporteNombre,
        observacion: observacionCambio,
        recibidoDevolucionPor
      });
    }

    return movimiento;
  });

  guardarMovimientosBackup(movimientos);
  cerrarModalCambioEstado();
  cerrarModalDetalleBackup();
  cargarMovimientosBackup();

  alert("Estado del equipo backup actualizado correctamente.");
}

const sidebar = document.getElementById("sidebar");
const openBtn = document.getElementById("openBtn");
const closeBtn = document.getElementById("closeBtn");
const overlay = document.getElementById("overlay");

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

window.addEventListener("load", () => {
  controlarDestinoBackup();
  cargarMovimientosBackup();
});