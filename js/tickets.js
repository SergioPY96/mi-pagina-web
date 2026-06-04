let ticketSeleccionadoId = null;
let ticketConformeSeleccionadoId = null;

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

  window.location.href = "login.html";
}

function mostrarUsuario() {
  const usuario = localStorage.getItem("usuarioActivo");
  document.getElementById("usuarioLogueado").textContent = usuario || "Usuario";
}

/* OBTENER SUCURSAL DEL USUARIO LOGUEADO */
function obtenerSucursalUsuarioActivo() {
  const sucursalGuardada = localStorage.getItem("sucursalActivo");

  if (sucursalGuardada && sucursalGuardada.trim() !== "") {
    return sucursalGuardada;
  }

  const usuarioActivo = localStorage.getItem("usuarioActivo");
  const usuarios = JSON.parse(localStorage.getItem("usuariosSistema")) || [];

  const usuarioEncontrado = usuarios.find(usuario =>
    String(usuario.cedula).toLowerCase() === String(usuarioActivo).toLowerCase()
  );

  if (usuarioEncontrado && usuarioEncontrado.sucursal) {
    localStorage.setItem("sucursalActivo", usuarioEncontrado.sucursal);
    return usuarioEncontrado.sucursal;
  }

  return "";
}

function mostrarSucursalUsuario() {
  const sucursal = obtenerSucursalUsuarioActivo();
  const inputSucursal = document.getElementById("sucursal");

  if (inputSucursal) {
    inputSucursal.value = sucursal || "";
  }
}

/* CONTROLA SI EL CÓDIGO DE BIEN DE USO ES OBLIGATORIO */
function requiereCodigoBienUso(equipo) {
  const equiposConBienUso = [
    "Reparacion de Equipo Informatico",
    "Notebook",
    "Impresora"
  ];

  return equiposConBienUso.includes(equipo);
}

function controlarBienUso() {
  const equipo = document.getElementById("equipo").value;
  const bienUsoInput = document.getElementById("bienUso");

  if (!equipo) {
    bienUsoInput.disabled = false;
    bienUsoInput.value = "";
    bienUsoInput.placeholder = "Ej. 2019.143";
    return;
  }

  if (requiereCodigoBienUso(equipo)) {
    bienUsoInput.disabled = false;
    bienUsoInput.placeholder = "Ej. 2019.143";
  } else {
    bienUsoInput.value = "";
    bienUsoInput.disabled = true;
    bienUsoInput.placeholder = "No aplica para este tipo de asistencia";
  }
}

function crearTicket() {
  const sucursal = obtenerSucursalUsuarioActivo();
  const equipo = document.getElementById("equipo").value;
  const bienUsoInput = document.getElementById("bienUso");
  const bienUso = bienUsoInput.value.trim();
  const descripcion = document.getElementById("descripcion").value.trim();
  const usuario = localStorage.getItem("usuarioActivo");

  const codigoEsObligatorio = requiereCodigoBienUso(equipo);

  if (!sucursal) {
    alert("Tu usuario no tiene una sucursal asignada. Contacta con Soporte IT.");
    return;
  }

  if (!equipo || !descripcion) {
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
    sucursal,
    equipo,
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

  document.getElementById("equipo").value = "";
  document.getElementById("bienUso").value = "";
  document.getElementById("bienUso").disabled = false;
  document.getElementById("bienUso").placeholder = "Ej. 2019.143";
  document.getElementById("descripcion").value = "";

  mostrarSucursalUsuario();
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

/* LISTA COMPACTA */
function cargarTickets() {
  const contenedor = document.getElementById("listaTickets");
  const tickets = obtenerTicketsUsuario();

  if (!contenedor) return;

  if (tickets.length === 0) {
    contenedor.innerHTML = `
      <div class="sin-tickets-card">
        <strong>Sin tickets activos</strong>
        <p>Cuando registres una solicitud, aparecerá en este listado.</p>
      </div>
    `;
    return;
  }

  contenedor.innerHTML = "";

  tickets.forEach(t => {
    contenedor.innerHTML += `
      <div class="ticket-card">
        <div class="ticket-card-info">
          <div class="ticket-card-top">
            <strong>#${escaparHTML(t.id)}</strong>
            ${badgeEstado(t.estado)}
          </div>

          <h4>${escaparHTML(t.equipo)}</h4>

          <p><span>Fecha:</span> ${escaparHTML(t.fecha)}</p>
          <p><span>Sucursal:</span> ${escaparHTML(t.sucursal)}</p>
          <p><span>Bien de uso:</span> ${escaparHTML(t.bienUso || "No aplica")}</p>
        </div>

        <div class="ticket-card-accion">
          <button class="btn-ver-detalle" onclick="abrirDetalleTicket(${Number(t.id)})">
            Ver detalle
          </button>
        </div>
      </div>
    `;
  });
}

/* DETALLE DEL TICKET */
function abrirDetalleTicket(id) {
  const tickets = obtenerTickets();
  const ticket = tickets.find(t => Number(t.id) === Number(id));

  if (!ticket) return;

  document.getElementById("detalleTicketId").textContent = "#" + ticket.id;
  document.getElementById("detalleTicketSucursal").textContent = ticket.sucursal || "-";
  document.getElementById("detalleTicketEquipo").textContent = ticket.equipo || "-";
  document.getElementById("detalleTicketBienUso").textContent = ticket.bienUso || "No aplica";
  document.getElementById("detalleTicketEstado").innerHTML = badgeEstado(ticket.estado);
  document.getElementById("detalleTicketFecha").textContent = ticket.fecha || "-";
  document.getElementById("detalleTicketDescripcion").textContent = ticket.descripcion || "-";
  document.getElementById("detalleTicketRespuesta").textContent = ticket.respuesta || "Sin respuesta de soporte.";

  const acciones = document.getElementById("accionesDetalleTicket");

  if (ticket.estado === "Pendiente de conformidad") {
    acciones.innerHTML = `
      <button class="btn-conforme" onclick="marcarConformeDesdeDetalle(${Number(ticket.id)})">
        Conforme
      </button>

      <button class="btn-no-conforme" onclick="abrirNoConformeDesdeDetalle(${Number(ticket.id)})">
        No conforme
      </button>
    `;
  } else {
    acciones.innerHTML = `
      <button class="btn-cancelar" onclick="cerrarDetalleTicket()">Cerrar</button>
    `;
  }

  document.getElementById("modalDetalleTicket").style.display = "flex";
}

function cerrarDetalleTicket() {
  document.getElementById("modalDetalleTicket").style.display = "none";

  document.getElementById("detalleTicketId").textContent = "";
  document.getElementById("detalleTicketSucursal").textContent = "";
  document.getElementById("detalleTicketEquipo").textContent = "";
  document.getElementById("detalleTicketBienUso").textContent = "";
  document.getElementById("detalleTicketEstado").innerHTML = "";
  document.getElementById("detalleTicketFecha").textContent = "";
  document.getElementById("detalleTicketDescripcion").textContent = "";
  document.getElementById("detalleTicketRespuesta").textContent = "";
  document.getElementById("accionesDetalleTicket").innerHTML = "";
}

function marcarConformeDesdeDetalle(id) {
  cerrarDetalleTicket();
  marcarConforme(id);
}

function abrirNoConformeDesdeDetalle(id) {
  cerrarDetalleTicket();
  abrirModal(id);
}

/* CONFORME */
function marcarConforme(id) {
  ticketConformeSeleccionadoId = id;
  document.getElementById("modalConforme").style.display = "flex";
}

function cerrarModalConforme() {
  document.getElementById("modalConforme").style.display = "none";
  document.getElementById("observacionConforme").value = "";
  ticketConformeSeleccionadoId = null;
}

function guardarConforme() {
  const observacion = document.getElementById("observacionConforme").value.trim();

  if (!observacion) {
    alert("Debes escribir una observación para finalizar el ticket.");
    return;
  }

  let tickets = obtenerTickets();
  const fechaActual = new Date();

  tickets = tickets.map(t => {
    if (Number(t.id) === Number(ticketConformeSeleccionadoId)) {
      t.estado = "Finalizado";
      t.conformidadUsuario = "Conforme";
      t.observacionConforme = observacion;
      t.fechaConforme = fechaActual.toLocaleString("es-PY");
      t.fechaFinalizado = fechaActual.toLocaleString("es-PY");
    }

    return t;
  });

  guardarTickets(tickets);
  cerrarModalConforme();
  cargarTickets();

  alert("Ticket finalizado correctamente. Fue enviado al historial.");
}

/* NO CONFORME */
function abrirModal(id) {
  ticketSeleccionadoId = id;
  document.getElementById("modalNoConforme").style.display = "flex";
}

function cerrarModalNoConforme() {
  document.getElementById("modalNoConforme").style.display = "none";
  document.getElementById("motivoNoConforme").value = "";
  ticketSeleccionadoId = null;
}

function guardarNoConforme() {
  const motivo = document.getElementById("motivoNoConforme").value.trim();

  if (!motivo) {
    alert("Debes escribir el motivo de no conformidad.");
    return;
  }

  let tickets = obtenerTickets();
  const fechaActual = new Date();

  tickets = tickets.map(t => {
    if (Number(t.id) === Number(ticketSeleccionadoId)) {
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
    }

    return t;
  });

  guardarTickets(tickets);
  cerrarModalNoConforme();
  cargarTickets();

  alert("El ticket fue reabierto correctamente.");
}

window.onload = () => {
  mostrarUsuario();
  mostrarSucursalUsuario();
  controlarBienUso();
  cargarTickets();
};