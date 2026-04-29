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

function cerrarSesion() {
  localStorage.removeItem("usuarioActivo");
  window.location.href = "login.html";
}

function mostrarUsuario() {
  const usuario = localStorage.getItem("usuarioActivo");
  document.getElementById("usuarioLogueado").textContent = usuario;
}

function crearTicket() {
  const sucursal = document.getElementById("sucursal").value.trim();
  const equipo = document.getElementById("equipo").value;
  const bienUso = document.getElementById("bienUso").value.trim();
  const descripcion = document.getElementById("descripcion").value.trim();
  const usuario = localStorage.getItem("usuarioActivo");

  if (!sucursal || !equipo || !bienUso || !descripcion) {
    alert("Completa todos los campos");
    return;
  }

  const fechaActual = new Date();
  const tickets = obtenerTickets();

  tickets.push({
    id: obtenerSiguienteId(),
    usuario,
    sucursal,
    equipo,
    bienUso,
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

  document.getElementById("sucursal").value = "";
  document.getElementById("equipo").value = "";
  document.getElementById("bienUso").value = "";
  document.getElementById("descripcion").value = "";

  cargarTickets();
}

function obtenerTicketsUsuario() {
  const usuario = localStorage.getItem("usuarioActivo");

  return obtenerTickets().filter(t =>
    t.usuario === usuario &&
    t.estado !== "Finalizado"
  );
}

function badgeEstado(estado) {
  if (estado === "Pendiente") {
    return `<span class="badge badge-pendiente">Pendiente</span>`;
  }

  if (estado === "En proceso") {
    return `<span class="badge badge-proceso">En proceso</span>`;
  }

  if (estado === "Pendiente de conformidad") {
    return `<span class="badge badge-resuelto">Resolver</span>`;
  }

  if (estado === "Reabierto") {
    return `<span class="badge badge-reabierto">Reabierto</span>`;
  }

  if (estado === "Finalizado") {
    return `<span class="badge badge-finalizado">Finalizado</span>`;
  }

  return estado;
}

function generarAccion(ticket) {
  if (ticket.estado === "Pendiente de conformidad") {
    return `
      <button class="btn-conforme" onclick="marcarConforme(${ticket.id})">Conforme</button>
      <button class="btn-no-conforme" onclick="abrirModal(${ticket.id})">No conforme</button>
    `;
  }

  return "-";
}

function cargarTickets() {
  const tabla = document.getElementById("tablaTickets");
  const tickets = obtenerTicketsUsuario();

  if (tickets.length === 0) {
    tabla.innerHTML = `<tr><td colspan="9">Sin tickets</td></tr>`;
    return;
  }

  tabla.innerHTML = "";

  tickets.forEach(t => {
    tabla.innerHTML += `
      <tr>
        <td>#${t.id}</td>
        <td>${t.sucursal}</td>
        <td>${t.equipo}</td>
        <td>${t.bienUso}</td>
        <td>${t.descripcion}</td>
        <td>${badgeEstado(t.estado)}</td>
        <td>${t.fecha}</td>
        <td>${t.respuesta || "Sin respuesta"}</td>
        <td>${generarAccion(t)}</td>
      </tr>
    `;
  });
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
    if (t.id === ticketConformeSeleccionadoId) {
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
    if (t.id === ticketSeleccionadoId) {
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
  cargarTickets();
};