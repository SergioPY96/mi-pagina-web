function obtenerTickets() {
  return JSON.parse(localStorage.getItem("tickets")) || [];
}

function guardarTickets(tickets) {
  localStorage.setItem("tickets", JSON.stringify(tickets));
}

function obtenerSiguienteId() {
  let ultimoId = parseInt(localStorage.getItem("ultimoTicketId")) || 0;
  ultimoId++;

  localStorage.setItem("ultimoTicketId", ultimoId);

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

function cerrarSesion() {
  localStorage.removeItem("usuarioActivo");
  localStorage.removeItem("nombreActivo");
  localStorage.removeItem("tipoUsuarioActivo");
  localStorage.removeItem("sucursalActivo");
  localStorage.removeItem("tipoDependenciaActivo");
  localStorage.removeItem("dependenciaActivo");

  window.location.href = "login.html";
}

function mostrarUsuario() {
  const usuario = localStorage.getItem("usuarioActivo");
  document.getElementById("usuarioLogueado").textContent = usuario || "Usuario";
}

function obtenerDependenciaUsuarioActivo() {
  let tipoDependencia = localStorage.getItem("tipoDependenciaActivo");
  let dependencia = localStorage.getItem("dependenciaActivo");

  if (tipoDependencia && dependencia) {
    return {
      tipoDependencia,
      dependencia
    };
  }

  const usuarioActivo = localStorage.getItem("usuarioActivo");
  const usuarios = JSON.parse(localStorage.getItem("usuariosSistema")) || [];

  const usuarioEncontrado = usuarios.find(usuario =>
    String(usuario.cedula).toLowerCase() === String(usuarioActivo).toLowerCase()
  );

  if (!usuarioEncontrado) {
    return {
      tipoDependencia: "",
      dependencia: ""
    };
  }

  tipoDependencia = usuarioEncontrado.tipoDependencia || "Sucursal";
  dependencia = usuarioEncontrado.dependencia || usuarioEncontrado.sucursal || usuarioEncontrado.oficina || "";

  localStorage.setItem("tipoDependenciaActivo", tipoDependencia);
  localStorage.setItem("dependenciaActivo", dependencia);

  if (tipoDependencia === "Oficina Central") {
    localStorage.setItem("sucursalActivo", `Oficina Central - ${dependencia}`);
  } else {
    localStorage.setItem("sucursalActivo", dependencia);
  }

  return {
    tipoDependencia,
    dependencia
  };
}

function obtenerDependenciaVisible(tipoDependencia, dependencia) {
  if (tipoDependencia === "Oficina Central") {
    return `Oficina Central - ${dependencia}`;
  }

  return dependencia;
}

function mostrarDependenciaUsuario() {
  const datos = obtenerDependenciaUsuarioActivo();
  const label = document.getElementById("labelDependenciaTicket");
  const input = document.getElementById("dependenciaTicket");

  if (!label || !input) return;

  if (datos.tipoDependencia === "Oficina Central") {
    label.textContent = "Oficina asignada";
  } else {
    label.textContent = "Sucursal asignada";
  }

  input.value = obtenerDependenciaVisible(datos.tipoDependencia, datos.dependencia);
}

function cargarTiposAsistencia() {
  const asistenciaEn = document.getElementById("asistenciaEn").value;
  const tipoAsistencia = document.getElementById("tipoAsistencia");

  let opciones = "";

  if (!asistenciaEn) {
    tipoAsistencia.innerHTML = `<option value="">Seleccione primero asistencia en</option>`;
    controlarBienUso();
    return;
  }

  opciones = `<option value="">Seleccionar</option>`;

  if (asistenciaEn === "Perfil de usuario") {
    opciones += `
      <option value="Modificación de usuario">Modificación de usuario</option>
      <option value="Bizagi">Bizagi</option>
      <option value="Creación de usuario">Creación de usuario</option>
    `;
  }

  if (asistenciaEn === "Reparación de equipo informático") {
    opciones += `
      <option value="Equipo a la venta">Equipo a la venta</option>
      <option value="Equipo bien de uso">Equipo bien de uso</option>
      <option value="Equipo empeñado o retirado">Equipo empeñado o retirado</option>
    `;
  }

  if (asistenciaEn === "Soporte técnico") {
    opciones += `
      <option value="Instalación de software">Instalación de software</option>
      <option value="Instalación de hardware">Instalación de hardware</option>
      <option value="Problema de conexión">Problema de conexión</option>
      <option value="Compra de hardware">Compra de hardware</option>
    `;
  }

  tipoAsistencia.innerHTML = opciones;
  controlarBienUso();
}

function requiereCodigoBienUso(asistenciaEn, tipoAsistencia) {
  return (
    asistenciaEn === "Reparación de equipo informático" &&
    tipoAsistencia === "Equipo bien de uso"
  );
}

function controlarBienUso() {
  const asistenciaEn = document.getElementById("asistenciaEn").value;
  const tipoAsistencia = document.getElementById("tipoAsistencia").value;
  const bienUsoInput = document.getElementById("bienUso");

  if (requiereCodigoBienUso(asistenciaEn, tipoAsistencia)) {
    bienUsoInput.disabled = false;
    bienUsoInput.placeholder = "Ej. 2019.143";
    return;
  }

  bienUsoInput.value = "";
  bienUsoInput.disabled = true;
  bienUsoInput.placeholder = "No aplica para este tipo de asistencia";
}

function crearTicket() {
  const datosDependencia = obtenerDependenciaUsuarioActivo();

  const tipoDependencia = datosDependencia.tipoDependencia;
  const dependencia = datosDependencia.dependencia;
  const dependenciaVisible = obtenerDependenciaVisible(tipoDependencia, dependencia);

  const asistenciaEn = document.getElementById("asistenciaEn").value;
  const tipoAsistencia = document.getElementById("tipoAsistencia").value;
  const bienUsoInput = document.getElementById("bienUso");
  const bienUso = bienUsoInput.value.trim();
  const descripcion = document.getElementById("descripcion").value.trim();
  const usuario = localStorage.getItem("usuarioActivo");

  const codigoEsObligatorio = requiereCodigoBienUso(asistenciaEn, tipoAsistencia);

  if (!tipoDependencia || !dependencia) {
    alert("Tu usuario no tiene una dependencia asignada. Contacta con Soporte IT.");
    return;
  }

  if (!asistenciaEn || !tipoAsistencia || !descripcion) {
    alert("Completa todos los campos obligatorios.");
    return;
  }

  if (codigoEsObligatorio && !bienUso) {
    alert("Debes ingresar el código de bien de uso para este tipo de asistencia.");
    return;
  }

  const fechaActual = new Date();
  const tickets = obtenerTickets();

  tickets.push({
    id: obtenerSiguienteId(),
    usuario,

    tipoDependencia,
    dependencia,
    dependenciaVisible,

    /*
      Compatibilidad con paneles anteriores que todavía usan sucursal.
    */
    sucursal: dependenciaVisible,

    asistenciaEn,
    tipoAsistencia,

    /*
      Compatibilidad con paneles anteriores.
      equipo seguirá guardando la categoría principal.
    */
    equipo: asistenciaEn,

    bienUso: codigoEsObligatorio ? bienUso : "No aplica",
    descripcion,
    estado: "Pendiente",
    fecha: fechaActual.toLocaleString("es-PY"),
    fechaISO: fechaActual.toISOString(),

    respuesta: "",
    fechaRespuesta: "",

    comentarioUsuario: "",
    fechaNoConforme: "",
    comentariosNoConforme: [],

    conformidadUsuario: "",
    observacionConforme: "",
    fechaConforme: "",
    fechaFinalizado: ""
  });

  guardarTickets(tickets);

  document.getElementById("asistenciaEn").value = "";
  document.getElementById("tipoAsistencia").innerHTML = `<option value="">Seleccione primero asistencia en</option>`;
  document.getElementById("bienUso").value = "";
  document.getElementById("bienUso").disabled = true;
  document.getElementById("bienUso").placeholder = "No aplica para este tipo de asistencia";
  document.getElementById("descripcion").value = "";

  mostrarDependenciaUsuario();
  cargarTickets();

  alert("Ticket creado correctamente.");
}

function obtenerTicketsUsuario() {
  const usuario = localStorage.getItem("usuarioActivo");

  return obtenerTickets()
    .filter(t =>
      t.usuario === usuario &&
      t.estado !== "Finalizado"
    )
    .sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
}

function badgeEstado(estado) {
  if (estado === "Pendiente") {
    return `<span class="badge badge-pendiente">Pendiente</span>`;
  }

  if (estado === "En proceso") {
    return `<span class="badge badge-proceso">En proceso</span>`;
  }

  if (estado === "Pendiente de conformidad") {
    return `<span class="badge badge-resuelto">Por confirmar</span>`;
  }

  if (estado === "Reabierto") {
    return `<span class="badge badge-reabierto">Reabierto</span>`;
  }

  if (estado === "Finalizado") {
    return `<span class="badge badge-finalizado">Finalizado</span>`;
  }

  return `<span class="badge">${escaparHTML(estado || "-")}</span>`;
}

function actualizarResumenTickets(tickets) {
  const resumen = document.getElementById("resumenTickets");

  if (!resumen) return;

  const total = tickets.length;
  const pendientes = tickets.filter(t => t.estado === "Pendiente").length;
  const porConfirmar = tickets.filter(t => t.estado === "Pendiente de conformidad").length;
  const reabiertos = tickets.filter(t => t.estado === "Reabierto").length;

  resumen.innerHTML = `
    <div class="resumen-item">
      <span>Activos</span>
      <strong>${total}</strong>
    </div>

    <div class="resumen-item">
      <span>Pendientes</span>
      <strong>${pendientes}</strong>
    </div>

    <div class="resumen-item">
      <span>Por confirmar</span>
      <strong>${porConfirmar}</strong>
    </div>

    <div class="resumen-item">
      <span>Reabiertos</span>
      <strong>${reabiertos}</strong>
    </div>
  `;
}

function cargarTickets() {
  const contenedor = document.getElementById("listaTickets");
  const tickets = obtenerTicketsUsuario();

  if (!contenedor) return;

  actualizarResumenTickets(tickets);

  if (tickets.length === 0) {
    contenedor.innerHTML = `
      <div class="sin-tickets-card">
        <div class="sin-tickets-icono">✓</div>
        <strong>No tienes solicitudes activas</strong>
        <p>Cuando registres un ticket, aparecerá aquí para su seguimiento.</p>
      </div>
    `;
    return;
  }

  contenedor.innerHTML = "";

  tickets.forEach(t => {
    const dependenciaVisible = t.dependenciaVisible || t.sucursal || t.dependencia || "-";

    contenedor.innerHTML += `
      <div class="ticket-card">
        <div class="ticket-card-main">
          <div class="ticket-card-header">
            <span class="ticket-id">#${escaparHTML(t.id)}</span>
          </div>

          <h4>${escaparHTML(t.asistenciaEn || t.equipo)}</h4>

          <div class="ticket-meta-grid">
            <p><span>Tipo</span>${escaparHTML(t.tipoAsistencia || "-")}</p>
            <p><span>Fecha</span>${escaparHTML(t.fecha)}</p>
            <p><span>Dependencia</span>${escaparHTML(dependenciaVisible)}</p>
          </div>
        </div>

        <div class="ticket-card-accion">
          ${badgeEstado(t.estado)}

          <button class="btn-ver-detalle" onclick="abrirDetalleTicket(${Number(t.id)})">
            Ver detalle
          </button>
        </div>
      </div>
    `;
  });
}

function abrirDetalleTicket(id) {
  const tickets = obtenerTickets();
  const ticket = tickets.find(t => Number(t.id) === Number(id));

  if (!ticket) return;

  const tipoDependencia = ticket.tipoDependencia || "Sucursal";
  const dependenciaVisible = ticket.dependenciaVisible || ticket.sucursal || ticket.dependencia || "-";

  document.getElementById("detalleTicketId").textContent = "#" + ticket.id;
  document.getElementById("detalleTicketTipoDependencia").textContent = tipoDependencia;
  document.getElementById("detalleTicketDependencia").textContent = dependenciaVisible;
  document.getElementById("detalleTicketAsistenciaEn").textContent = ticket.asistenciaEn || ticket.equipo || "-";
  document.getElementById("detalleTicketEquipo").textContent = ticket.tipoAsistencia || "-";
  document.getElementById("detalleTicketBienUso").textContent = ticket.bienUso || "No aplica";
  document.getElementById("detalleTicketEstado").innerHTML = badgeEstado(ticket.estado);
  document.getElementById("detalleTicketFecha").textContent = ticket.fecha || "-";
  document.getElementById("detalleTicketDescripcion").textContent = ticket.descripcion || "-";
  document.getElementById("detalleTicketRespuesta").textContent = ticket.respuesta || "Sin respuesta de soporte.";

  const acciones = document.getElementById("accionesDetalleTicket");
  const bloqueResolucion = document.getElementById("bloqueResolucionUsuario");
  const comentarioResolucion = document.getElementById("comentarioResolucionDetalle");

  comentarioResolucion.value = "";

  if (ticket.estado === "Pendiente de conformidad") {
    bloqueResolucion.style.display = "block";

    acciones.innerHTML = `
      <button class="btn-conforme" onclick="guardarConformeDesdeDetalle(${Number(ticket.id)})">
        Conforme
      </button>

      <button class="btn-no-conforme" onclick="guardarNoConformeDesdeDetalle(${Number(ticket.id)})">
        No conforme
      </button>
    `;
  } else {
    bloqueResolucion.style.display = "none";

    acciones.innerHTML = `
      <button class="btn-cancelar" onclick="cerrarDetalleTicket()">Cerrar</button>
    `;
  }

  document.getElementById("modalDetalleTicket").style.display = "flex";
}

function cerrarDetalleTicket() {
  document.getElementById("modalDetalleTicket").style.display = "none";

  document.getElementById("detalleTicketId").textContent = "";
  document.getElementById("detalleTicketTipoDependencia").textContent = "";
  document.getElementById("detalleTicketDependencia").textContent = "";
  document.getElementById("detalleTicketAsistenciaEn").textContent = "";
  document.getElementById("detalleTicketEquipo").textContent = "";
  document.getElementById("detalleTicketBienUso").textContent = "";
  document.getElementById("detalleTicketEstado").innerHTML = "";
  document.getElementById("detalleTicketFecha").textContent = "";
  document.getElementById("detalleTicketDescripcion").textContent = "";
  document.getElementById("detalleTicketRespuesta").textContent = "";
  document.getElementById("accionesDetalleTicket").innerHTML = "";

  const bloqueResolucion = document.getElementById("bloqueResolucionUsuario");
  const comentarioResolucion = document.getElementById("comentarioResolucionDetalle");

  if (bloqueResolucion) {
    bloqueResolucion.style.display = "none";
  }

  if (comentarioResolucion) {
    comentarioResolucion.value = "";
  }
}

function guardarConformeDesdeDetalle(id) {
  const observacion = document.getElementById("comentarioResolucionDetalle").value.trim();

  if (!observacion) {
    alert("Debes escribir una observación para finalizar el ticket.");
    return;
  }

  let tickets = obtenerTickets();
  const fechaActual = new Date();

  tickets = tickets.map(t => {
    if (Number(t.id) === Number(id)) {
      t.estado = "Finalizado";
      t.conformidadUsuario = "Conforme";
      t.observacionConforme = observacion;
      t.fechaConforme = fechaActual.toLocaleString("es-PY");
      t.fechaFinalizado = fechaActual.toLocaleString("es-PY");
    }

    return t;
  });

  guardarTickets(tickets);
  cerrarDetalleTicket();
  cargarTickets();

  alert("Ticket finalizado correctamente. Fue enviado al historial.");
}

function guardarNoConformeDesdeDetalle(id) {
  const motivo = document.getElementById("comentarioResolucionDetalle").value.trim();

  if (!motivo) {
    alert("Debes escribir el motivo de no conformidad.");
    return;
  }

  let tickets = obtenerTickets();
  const fechaActual = new Date();

  tickets = tickets.map(t => {
    if (Number(t.id) === Number(id)) {
      if (!Array.isArray(t.comentariosNoConforme)) {
        t.comentariosNoConforme = [];
      }

      t.estado = "Reabierto";
      t.comentarioUsuario = motivo;
      t.fechaNoConforme = fechaActual.toLocaleString("es-PY");

      t.comentariosNoConforme.push({
        comentario: motivo,
        fecha: fechaActual.toLocaleString("es-PY")
      });

      t.respuesta = "";
      t.fechaRespuesta = "";
    }

    return t;
  });

  guardarTickets(tickets);
  cerrarDetalleTicket();
  cargarTickets();

  alert("El ticket fue reabierto correctamente.");
}

window.onload = () => {
  mostrarUsuario();
  mostrarDependenciaUsuario();
  cargarTiposAsistencia();
  controlarBienUso();
  cargarTickets();
};