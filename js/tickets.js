function obtenerTickets() {
  return JSON.parse(localStorage.getItem("tickets")) || [];
}

function guardarTickets(tickets) {
  localStorage.setItem("tickets", JSON.stringify(tickets));
}

function obtenerUsuariosSistema() {
  return JSON.parse(localStorage.getItem("usuariosSistema")) || [];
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

function normalizarTexto(valor) {
  return String(valor || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function extraerNumeroSucursal(valor) {
  const texto = String(valor || "");
  const coincidencias = texto.match(/\d+/g);

  if (!coincidencias || coincidencias.length === 0) {
    return "";
  }

  const ultimoNumero = coincidencias[coincidencias.length - 1];

  return String(parseInt(ultimoNumero, 10));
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

function obtenerNombreUsuarioPorCedula(cedula) {
  const usuarios = obtenerUsuariosSistema();

  const usuario = usuarios.find(item =>
    String(item.cedula).toLowerCase() === String(cedula).toLowerCase()
  );

  return usuario ? usuario.nombre : "";
}

function obtenerUsuarioActivoActual() {
  const usuarioActivo = localStorage.getItem("usuarioActivo");
  const usuarios = obtenerUsuariosSistema();

  const usuarioEncontrado = usuarios.find(usuario =>
    String(usuario.cedula).toLowerCase() === String(usuarioActivo).toLowerCase()
  );

  /*
    Importante:
    Siempre que exista el usuario en usuariosSistema,
    se toma de ahí la dependencia actual.
    Esto evita que un usuario trasladado siga creando tickets con la sucursal anterior.
  */
  if (usuarioEncontrado) {
    const tipoDependencia = usuarioEncontrado.tipoDependencia || "Sucursal";
    const dependencia =
      usuarioEncontrado.dependencia ||
      usuarioEncontrado.sucursal ||
      usuarioEncontrado.oficina ||
      "";

    localStorage.setItem("nombreActivo", usuarioEncontrado.nombre || "");
    localStorage.setItem("tipoDependenciaActivo", tipoDependencia);
    localStorage.setItem("dependenciaActivo", dependencia);

    if (tipoDependencia === "Oficina Central") {
      localStorage.setItem("sucursalActivo", `Oficina Central - ${dependencia}`);
    } else {
      localStorage.setItem("sucursalActivo", dependencia);
    }

    return {
      cedula: usuarioEncontrado.cedula || usuarioActivo,
      nombre: usuarioEncontrado.nombre || "",
      tipoDependencia,
      dependencia
    };
  }

  /*
    Compatibilidad si todavía no existe usuariosSistema o si el usuario fue creado en datos viejos.
  */
  return {
    cedula: usuarioActivo,
    nombre: localStorage.getItem("nombreActivo") || "",
    tipoDependencia: localStorage.getItem("tipoDependenciaActivo") || "Sucursal",
    dependencia:
      localStorage.getItem("dependenciaActivo") ||
      localStorage.getItem("sucursalActivo") ||
      ""
  };
}

function obtenerDependenciaUsuarioActivo() {
  const usuario = obtenerUsuarioActivoActual();

  return {
    tipoDependencia: usuario.tipoDependencia,
    dependencia: usuario.dependencia
  };
}

function obtenerDependenciaVisible(tipoDependencia, dependencia) {
  if (tipoDependencia === "Oficina Central") {
    return `Oficina Central - ${dependencia}`;
  }

  return dependencia;
}

function obtenerClaveDependencia(tipoDependencia, dependencia, dependenciaVisible) {
  const tipo = tipoDependencia || "";
  const dependenciaBase = dependencia || "";
  const visible = dependenciaVisible || dependenciaBase || "";

  const tipoNormalizado = normalizarTexto(tipo);
  const visibleNormalizado = normalizarTexto(visible);

  if (
    tipoNormalizado === "oficina central" ||
    visibleNormalizado.startsWith("oficina central")
  ) {
    let oficina = dependenciaBase;

    if (!oficina && visible) {
      oficina = String(visible)
        .replace(/oficina central/gi, "")
        .replace(/-/g, "")
        .trim();
    }

    return `oficina:${normalizarTexto(oficina || visible)}`;
  }

  const numeroSucursal = extraerNumeroSucursal(visible || dependenciaBase);

  if (numeroSucursal) {
    return `sucursal:${numeroSucursal}`;
  }

  return normalizarTexto(visible || dependenciaBase);
}

function obtenerClaveDependenciaActual() {
  const datos = obtenerDependenciaUsuarioActivo();
  const dependenciaVisible = obtenerDependenciaVisible(datos.tipoDependencia, datos.dependencia);

  return obtenerClaveDependencia(
    datos.tipoDependencia,
    datos.dependencia,
    dependenciaVisible
  );
}

function obtenerClaveDependenciaTicket(ticket) {
  if (ticket.claveDependencia) {
    return ticket.claveDependencia;
  }

  return obtenerClaveDependencia(
    ticket.tipoDependencia,
    ticket.dependencia,
    ticket.dependenciaVisible || ticket.sucursal
  );
}

function obtenerDependenciaVisibleTicket(ticket) {
  if (ticket.dependenciaVisible) {
    return ticket.dependenciaVisible;
  }

  if (ticket.tipoDependencia === "Oficina Central" && ticket.dependencia) {
    return `Oficina Central - ${ticket.dependencia}`;
  }

  return ticket.sucursal || ticket.dependencia || "-";
}

function obtenerTipoDependenciaTicket(ticket) {
  if (ticket.tipoDependencia) {
    return ticket.tipoDependencia;
  }

  const dependenciaVisible = obtenerDependenciaVisibleTicket(ticket);

  if (String(dependenciaVisible).startsWith("Oficina Central")) {
    return "Oficina Central";
  }

  return "Sucursal";
}

function obtenerCreadorTicket(ticket) {
  return ticket.usuarioCreador || ticket.usuario || "-";
}

function obtenerCreadorTicketVisible(ticket) {
  const cedula = obtenerCreadorTicket(ticket);
  const nombre =
    ticket.usuarioCreadorNombre ||
    obtenerNombreUsuarioPorCedula(cedula);

  if (nombre && nombre !== cedula) {
    return `${nombre} (${cedula})`;
  }

  return cedula;
}

function mostrarUsuario() {
  const usuario = obtenerUsuarioActivoActual();
  const usuarioLogueado = document.getElementById("usuarioLogueado");

  if (!usuarioLogueado) return;

  if (usuario.nombre) {
    usuarioLogueado.textContent = `${usuario.nombre} (${usuario.cedula})`;
  } else {
    usuarioLogueado.textContent = usuario.cedula || "Usuario";
  }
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
    (
      tipoAsistencia === "Equipo bien de uso" ||
      tipoAsistencia === "Equipo a la venta" ||
      tipoAsistencia === "Equipo empeñado o retirado"
    )
  );
}

function obtenerTextoCodigoReferencia(tipoAsistencia) {
  if (
    tipoAsistencia === "Equipo a la venta" ||
    tipoAsistencia === "Equipo empeñado o retirado"
  ) {
    return {
      label: "Código del artículo",
      placeholder: "Ej. código del artículo"
    };
  }

  if (tipoAsistencia === "Equipo bien de uso") {
    return {
      label: "Código de bien de uso",
      placeholder: "Ej. 2019.143"
    };
  }

  return {
    label: "Código",
    placeholder: "No aplica para este tipo de asistencia"
  };
}

function controlarBienUso() {
  const asistenciaEn = document.getElementById("asistenciaEn").value;
  const tipoAsistencia = document.getElementById("tipoAsistencia").value;
  const bienUsoInput = document.getElementById("bienUso");
  const labelCodigoReferencia = document.getElementById("labelCodigoReferencia");

  const textos = obtenerTextoCodigoReferencia(tipoAsistencia);

  labelCodigoReferencia.textContent = textos.label;

  if (requiereCodigoBienUso(asistenciaEn, tipoAsistencia)) {
    bienUsoInput.disabled = false;
    bienUsoInput.placeholder = textos.placeholder;
    return;
  }

  bienUsoInput.value = "";
  bienUsoInput.disabled = true;
  bienUsoInput.placeholder = textos.placeholder;
}

function crearTicket() {
  const usuarioActual = obtenerUsuarioActivoActual();

  const tipoDependencia = usuarioActual.tipoDependencia;
  const dependencia = usuarioActual.dependencia;
  const dependenciaVisible = obtenerDependenciaVisible(tipoDependencia, dependencia);
  const claveDependencia = obtenerClaveDependencia(tipoDependencia, dependencia, dependenciaVisible);

  const asistenciaEn = document.getElementById("asistenciaEn").value;
  const tipoAsistencia = document.getElementById("tipoAsistencia").value;
  const bienUsoInput = document.getElementById("bienUso");
  const bienUso = bienUsoInput.value.trim();
  const descripcion = document.getElementById("descripcion").value.trim();

  const codigoEsObligatorio = requiereCodigoBienUso(asistenciaEn, tipoAsistencia);
  const textosCodigo = obtenerTextoCodigoReferencia(tipoAsistencia);

  if (!tipoDependencia || !dependencia) {
    alert("Tu usuario no tiene una dependencia asignada. Contacta con Soporte IT.");
    return;
  }

  if (!asistenciaEn || !tipoAsistencia || !descripcion) {
    alert("Completa todos los campos obligatorios.");
    return;
  }

  if (codigoEsObligatorio && !bienUso) {
    alert(`Debes ingresar el ${textosCodigo.label.toLowerCase()} para este tipo de asistencia.`);
    return;
  }

  const fechaActual = new Date();
  const tickets = obtenerTickets();

  tickets.push({
    id: obtenerSiguienteId(),

    /*
      El ticket pertenece operativamente a la sucursal/dependencia.
      El usuario queda como creador para auditoría.
    */
    usuarioCreador: usuarioActual.cedula,
    usuarioCreadorNombre: usuarioActual.nombre || "",

    /*
      Compatibilidad con versiones anteriores.
    */
    usuario: usuarioActual.cedula,

    tipoDependencia,
    dependencia,
    dependenciaVisible,
    claveDependencia,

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
    tipoCodigoReferencia: codigoEsObligatorio ? textosCodigo.label : "Código",
    codigoReferencia: codigoEsObligatorio ? bienUso : "No aplica",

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
    fechaFinalizado: "",

    usuarioConforme: "",
    usuarioConformeNombre: "",
    usuarioNoConforme: "",
    usuarioNoConformeNombre: ""
  });

  guardarTickets(tickets);

  document.getElementById("asistenciaEn").value = "";
  document.getElementById("tipoAsistencia").innerHTML = `<option value="">Seleccione primero asistencia en</option>`;
  document.getElementById("bienUso").value = "";
  document.getElementById("bienUso").disabled = true;
  document.getElementById("bienUso").placeholder = "No aplica para este tipo de asistencia";
  document.getElementById("labelCodigoReferencia").textContent = "Código";
  document.getElementById("descripcion").value = "";

  mostrarDependenciaUsuario();
  cargarTickets();

  alert("Ticket creado correctamente para " + dependenciaVisible + ".");
}

function obtenerTicketsDependenciaActual() {
  const claveActual = obtenerClaveDependenciaActual();

  return obtenerTickets()
    .filter(ticket => {
      if (ticket.estado === "Finalizado") {
        return false;
      }

      const claveTicket = obtenerClaveDependenciaTicket(ticket);

      return claveTicket === claveActual;
    })
    .sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
}

function calcularDiasPendiente(ticket) {
  if (!ticket || !ticket.fechaISO) {
    return 0;
  }

  const fechaCreacion = new Date(ticket.fechaISO);
  const fechaActual = new Date();

  if (isNaN(fechaCreacion.getTime())) {
    return 0;
  }

  const diferenciaMs = fechaActual - fechaCreacion;
  const dias = Math.floor(diferenciaMs / (1000 * 60 * 60 * 24));

  return dias;
}

function obtenerClasePendiente(ticket) {
  const dias = calcularDiasPendiente(ticket);

  /*
    0 a 6 días: verde
    7 a 13 días: amarillo
    14 días o más: rojo
  */

  if (dias >= 14) {
    return "badge-pendiente-rojo";
  }

  if (dias >= 7) {
    return "badge-pendiente-amarillo";
  }

  return "badge-pendiente-verde";
}

function badgeEstado(estado, ticket = null) {
  if (estado === "Pendiente") {
    const clasePendiente = obtenerClasePendiente(ticket);
    return `<span class="badge ${clasePendiente}">Pendiente</span>`;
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
  const tickets = obtenerTicketsDependenciaActual();

  if (!contenedor) return;

  actualizarResumenTickets(tickets);

  if (tickets.length === 0) {
    contenedor.innerHTML = `
      <div class="sin-tickets-card">
        <div class="sin-tickets-icono">✓</div>
        <strong>No hay tickets activos en esta sucursal</strong>
        <p>Cuando se registre un ticket para esta dependencia, aparecerá aquí para su seguimiento.</p>
      </div>
    `;
    return;
  }

  contenedor.innerHTML = "";

  tickets.forEach(t => {
    const dependenciaVisible = obtenerDependenciaVisibleTicket(t);
    const creadorVisible = obtenerCreadorTicketVisible(t);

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
            <p><span>Creado por</span>${escaparHTML(creadorVisible)}</p>
          </div>
        </div>

        <div class="ticket-card-accion">
          ${badgeEstado(t.estado, t)}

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

  const tipoDependencia = obtenerTipoDependenciaTicket(ticket);
  const dependenciaVisible = obtenerDependenciaVisibleTicket(ticket);

  const tipoCodigoReferencia = ticket.tipoCodigoReferencia || "Código";
  const codigoReferencia = ticket.codigoReferencia || ticket.bienUso || "No aplica";
  const creadorVisible = obtenerCreadorTicketVisible(ticket);

  document.getElementById("detalleTicketId").textContent = "#" + ticket.id;
  document.getElementById("detalleTicketCreador").textContent = creadorVisible;
  document.getElementById("detalleTicketTipoDependencia").textContent = tipoDependencia;
  document.getElementById("detalleTicketDependencia").textContent = dependenciaVisible;
  document.getElementById("detalleTicketAsistenciaEn").textContent = ticket.asistenciaEn || ticket.equipo || "-";
  document.getElementById("detalleTicketEquipo").textContent = ticket.tipoAsistencia || "-";
  document.getElementById("detalleLabelCodigoReferencia").textContent = `${tipoCodigoReferencia}:`;
  document.getElementById("detalleTicketBienUso").textContent = codigoReferencia;
  document.getElementById("detalleTicketEstado").innerHTML = badgeEstado(ticket.estado, ticket);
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
  document.getElementById("detalleTicketCreador").textContent = "";
  document.getElementById("detalleTicketTipoDependencia").textContent = "";
  document.getElementById("detalleTicketDependencia").textContent = "";
  document.getElementById("detalleTicketAsistenciaEn").textContent = "";
  document.getElementById("detalleTicketEquipo").textContent = "";
  document.getElementById("detalleLabelCodigoReferencia").textContent = "Código:";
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
  const usuarioActual = obtenerUsuarioActivoActual();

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

      /*
        Auditoría:
        puede confirmar otro usuario de la misma sucursal.
      */
      t.usuarioConforme = usuarioActual.cedula;
      t.usuarioConformeNombre = usuarioActual.nombre || "";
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
  const usuarioActual = obtenerUsuarioActivoActual();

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

      /*
        Auditoría:
        puede marcar no conforme otro usuario de la misma sucursal.
      */
      t.usuarioNoConforme = usuarioActual.cedula;
      t.usuarioNoConformeNombre = usuarioActual.nombre || "";

      t.comentariosNoConforme.push({
        comentario: motivo,
        fecha: fechaActual.toLocaleString("es-PY"),
        usuario: usuarioActual.cedula,
        nombre: usuarioActual.nombre || ""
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