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
  window.location.href = "login.html";
}

function mostrarUsuario() {
  const usuario = localStorage.getItem("usuarioActivo");
  document.getElementById("usuarioLogueado").textContent = usuario || "Usuario";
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
  const sucursal = document.getElementById("sucursal").value.trim();
  const equipo = document.getElementById("equipo").value;
  const bienUsoInput = document.getElementById("bienUso");
  const bienUso = bienUsoInput.value.trim();
  const descripcion = document.getElementById("descripcion").value.trim();
  const usuario = localStorage.getItem("usuarioActivo");

  const codigoEsObligatorio = requiereCodigoBienUso(equipo);

  if (!sucursal || !equipo || !descripcion) {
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

  document.getElementById("sucursal").value = "";
  document.getElementById("equipo").value = "";
  document.getElementById("bienUso").value = "";
  document.getElementById("bienUso").disabled = false;
  document.getElementById("bienUso").placeholder = "Ej. 2019.143";
  document.getElementById("descripcion").value = "";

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

function generarAccion(ticket) {
  if (ticket.estado === "Pendiente de conformidad") {
    return `
      <div class="acciones-usuario">
        <button class="btn-conforme" onclick="marcarConforme(${Number(ticket.id)})">Conforme</button>
        <button class="btn-no-conforme" onclick="abrirModal(${Number(ticket.id)})">No conforme</button>
      </div>
    `;
  }

  return `<span class="accion-vacia">-</span>`;
}

function cargarTickets() {
  const tabla = document.getElementById("tablaTickets");
  const tickets = obtenerTicketsUsuario();

  if (tickets.length === 0) {
    tabla.innerHTML = `
      <tr>
        <td colspan="9" class="sin-tickets">Sin tickets activos.</td>
      </tr>
    `;
    return;
  }

  tabla.innerHTML = "";

  tickets.forEach(t => {
    tabla.innerHTML += `
      <tr>
        <td>#${escaparHTML(t.id)}</td>
        <td>${escaparHTML(t.sucursal)}</td>
        <td>${escaparHTML(t.equipo)}</td>
        <td>${escaparHTML(t.bienUso)}</td>
        <td class="descripcion-celda">${escaparHTML(t.descripcion)}</td>
        <td>${badgeEstado(t.estado)}</td>
        <td>${escaparHTML(t.fecha)}</td>
        <td class="respuesta-celda">
          ${
            t.respuesta
              ? escaparHTML(t.respuesta)
              : `<span class="respuesta-vacia">Sin respuesta</span>`
          }
        </td>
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
  controlarBienUso();
  cargarTickets();
};