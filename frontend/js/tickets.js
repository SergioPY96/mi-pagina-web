let ticketDetalleSeleccionadoId = null;
let ticketsApi = [];
let bienesUsoApi = [];

/* =========================
   STORAGE
========================= */

function obtenerTickets() {
  return ticketsApi;
}

async function obtenerRespuestaJson(respuesta) {
  try {
    return await respuesta.json();
  } catch {
    return {};
  }
}

function normalizarTicketApi(ticket) {
  const fechaCreacion = ticket.fecha_creacion
    ? new Date(ticket.fecha_creacion)
    : null;

  const datosAdicionales =
    ticket.datos_adicionales || {};

  return {
    id: Number(ticket.id),
    numeroTicket: ticket.numero_ticket,

    usuarioCreador:
      ticket.usuario_creador_cedula ||
      localStorage.getItem("usuarioActivo") ||
      "",

    usuarioCreadorNombre:
      ticket.usuario_creador ||
      localStorage.getItem("nombreActivo") ||
      "",

    tipoDependencia:
      ticket.tipo_dependencia || "",

    dependencia:
      ticket.dependencia || "",

    dependenciaVisible:
      ticket.tipo_dependencia === "Oficina Central"
        ? `Oficina Central - ${ticket.dependencia}`
        : ticket.dependencia,

    asistenciaEn:
      ticket.asistencia_en || "",

    tipoAsistencia:
      ticket.tipo_asistencia || "",

    tipoEquipoReportado:
      datosAdicionales.tipoEquipoReportado || "",

    tipoCodigoReferencia:
      ticket.tipo_codigo_referencia || "Código",

    codigoReferencia:
      ticket.codigo_referencia || "No aplica",

    bienUso:
      ticket.codigo_referencia || "No aplica",

    descripcion:
      ticket.descripcion || "",

    estado:
      ticket.estado || "Pendiente",

    respuesta:
      ticket.respuesta_soporte || "",

    datosCreacionUsuario:
      datosAdicionales.datosCreacionUsuario || null,

    fecha:
      fechaCreacion
        ? fechaCreacion.toLocaleString("es-PY")
        : "",

    fechaISO:
      ticket.fecha_creacion || ""
  };
}

async function cargarTicketsDesdeApi() {
  const respuesta = await fetch("/api/tickets", {
    method: "GET",
    credentials: "same-origin"
  });

  const datos = await obtenerRespuestaJson(respuesta);

  if (respuesta.status === 401) {
    window.location.href = "login.html";
    return false;
  }

  if (
    respuesta.status === 403 &&
    datos.codigo === "CAMBIO_PASSWORD_REQUERIDO"
  ) {
    alert(datos.error);
    window.location.href = "login.html";
    return false;
  }

  if (!respuesta.ok) {
    throw new Error(
      datos.error ||
      "No fue posible consultar los tickets"
    );
  }

  ticketsApi = Array.isArray(datos.tickets)
    ? datos.tickets.map(normalizarTicketApi)
    : [];

  return true;
}

async function cargarBienesUsoDesdeApi() {
  const respuesta = await fetch("/api/bienes-uso", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store"
  });

  const datos = await obtenerRespuestaJson(respuesta);

  if (respuesta.status === 401) {
    window.location.href = "login.html";
    return false;
  }

  if (!respuesta.ok) {
    throw new Error(
      datos.error ||
      "No fue posible consultar los bienes de uso"
    );
  }

  bienesUsoApi = Array.isArray(datos.bienes)
    ? datos.bienes.map(bien => ({
        id: Number(bien.id),
        codigo: bien.codigo || "",
        tipoEquipo: bien.tipo_equipo || "",
        descripcion: bien.descripcion || "",
        observacion: bien.observacion || ""
      }))
    : [];

  actualizarSelectorBienesUso();
  return true;
}

function actualizarSelectorBienesUso() {
  const selector = document.getElementById(
    "bienUsoRegistrado"
  );
  const ayuda = document.getElementById(
    "ayudaBienUsoRegistrado"
  );

  if (!selector) {
    return;
  }

  selector.innerHTML = `
    <option value="">Seleccionar bien de uso</option>
  `;

  bienesUsoApi.forEach(bien => {
    const opcion = document.createElement("option");
    opcion.value = String(bien.id);
    opcion.textContent =
      `${bien.codigo} · ${bien.tipoEquipo} · ${bien.descripcion}`;
    selector.appendChild(opcion);
  });

  if (ayuda) {
    ayuda.textContent = bienesUsoApi.length > 0
      ? "Se muestran los equipos registrados para su dependencia."
      : "No hay equipos registrados. Use el botón “Registro de código bien de uso” para agregar uno.";
  }
}

function obtenerBienUsoSeleccionado() {
  const id = Number(
    document.getElementById("bienUsoRegistrado")?.value
  );

  return bienesUsoApi.find(bien => bien.id === id) || null;
}

function guardarTickets(tickets) {
  localStorage.setItem("tickets", JSON.stringify(tickets));
}

function obtenerUsuariosSistema() {
  return JSON.parse(localStorage.getItem("usuariosSistema")) || [];
}

function obtenerSiguienteIdTicket() {
  let ultimoId = parseInt(localStorage.getItem("ultimoTicketId")) || 0;
  ultimoId++;

  localStorage.setItem("ultimoTicketId", ultimoId);

  return ultimoId;
}

/* =========================
   UTILIDADES
========================= */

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
  const match = texto.match(/(\d+)/);

  if (!match) {
    return "";
  }

  return String(parseInt(match[1], 10));
}

function parsearFechaTicket(fechaTexto) {
  if (!fechaTexto) return null;

  const fechaDirecta = new Date(fechaTexto);
  if (!isNaN(fechaDirecta.getTime())) return fechaDirecta;

  const partes = String(fechaTexto).match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{4}),?\s*(\d{1,2}):(\d{2}):(\d{2})$/
  );

  if (!partes) return null;

  const dia = parseInt(partes[1], 10);
  const mes = parseInt(partes[2], 10) - 1;
  const anio = parseInt(partes[3], 10);
  const hora = parseInt(partes[4], 10);
  const minuto = parseInt(partes[5], 10);
  const segundo = parseInt(partes[6], 10);

  return new Date(anio, mes, dia, hora, minuto, segundo);
}

function obtenerFechaTicket(ticket) {
  if (ticket.fechaISO) {
    const fechaISO = new Date(ticket.fechaISO);

    if (!isNaN(fechaISO.getTime())) {
      return fechaISO;
    }
  }

  return parsearFechaTicket(ticket.fecha);
}

function obtenerDiasTranscurridos(ticket) {
  const fechaTicket = obtenerFechaTicket(ticket);

  if (!fechaTicket || isNaN(fechaTicket.getTime())) {
    return 0;
  }

  const ahora = new Date();
  const diferenciaMs = ahora - fechaTicket;

  return Math.floor(
    diferenciaMs / (1000 * 60 * 60 * 24)
  );
}

/* =========================
   SESIÓN USUARIO
========================= */

async function cerrarSesion() {
  try {
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "same-origin"
    });
  } catch (error) {
    console.error(
      "Error al cerrar la sesión:",
      error
    );
  } finally {
    localStorage.removeItem("usuarioActivo");
    localStorage.removeItem("nombreActivo");
    localStorage.removeItem("tipoUsuarioActivo");
    localStorage.removeItem("sucursalActivo");
    localStorage.removeItem("tipoDependenciaActivo");
    localStorage.removeItem("dependenciaActivo");

    window.location.href = "login.html";
  }
}

function sincronizarSesionUsuario(usuario) {
  const tipoDependencia =
    usuario.tipoDependencia || "";

  const dependencia =
    usuario.dependencia || "";

  localStorage.setItem(
    "usuarioActivo",
    usuario.cedula || ""
  );

  localStorage.setItem(
    "usuarioIdActivo",
    String(usuario.id || "")
  );

  localStorage.setItem(
    "nombreActivo",
    usuario.nombreCompleto || ""
  );

  localStorage.setItem(
    "tipoUsuarioActivo",
    "Usuario"
  );

  localStorage.setItem(
    "rolActivo",
    usuario.rol || ""
  );

  localStorage.setItem(
    "tipoDependenciaActivo",
    tipoDependencia
  );

  localStorage.setItem(
    "dependenciaActivo",
    dependencia
  );

  localStorage.setItem(
    "dependenciaIdActivo",
    String(usuario.dependenciaId || "")
  );

  localStorage.setItem(
    "sucursalActivo",
    tipoDependencia === "Oficina Central"
      ? `Oficina Central - ${dependencia}`
      : dependencia
  );
}

window.usuarioSucursalHabilitado = false;
let perfilTicketVigente = null;
function modoBienUsoTicket() {
  if (perfilTicketVigente?.rol !== "USUARIO" || perfilTicketVigente.dependenciaActiva !== true) return null;
  return perfilTicketVigente.tipoDependencia;
}
function actualizarAccesosSucursal(usuario) {
  const habilitado = usuario?.rol === 'USUARIO' && usuario.tipoDependencia === 'Sucursal' && usuario.dependenciaActiva === true;
  window.usuarioSucursalHabilitado = habilitado;
  document.getElementById('btnRegistroBienUso').hidden = !habilitado;
  document.getElementById('tabRespaldos').hidden = !habilitado;
  document.getElementById('tabMisTickets').hidden = !habilitado;
  document.getElementById('pestanasPortal').hidden = !habilitado;
  window.dispatchEvent(new CustomEvent('acceso-sucursal-actualizado', { detail: habilitado }));
}

async function validarSesionUsuarioBackend() {
  perfilTicketVigente = null;
  actualizarAccesosSucursal(null);
  try {
    const respuesta = await fetch(
      "/api/auth/me",
      {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin"
      }
    );

    const datos =
      await obtenerRespuestaJson(respuesta);

    if (
      !respuesta.ok ||
      !datos.autenticado ||
      !datos.usuario
    ) {
      window.location.replace("login.html");
      return false;
    }

    if (datos.usuario.rol !== "USUARIO") {
      alert(
        "La sesión activa corresponde a Soporte IT. " +
        "Abra el portal de usuario en otro navegador " +
        "o en una ventana de incógnito."
      );

      window.location.replace(
        "login_admin.html"
      );

      return false;
    }

    sincronizarSesionUsuario(
      datos.usuario
    );
    actualizarAccesosSucursal(datos.usuario);
    perfilTicketVigente = datos.usuario;
    mostrarUsuario(datos.usuario);

    return true;
  } catch (error) {
    console.error(
      "No fue posible validar la sesión:",
      error
    );

    window.location.replace("login.html");
    return false;
  }
}

function obtenerUsuarioActivoActual() {
  const usuarioActivo =
    localStorage.getItem("usuarioActivo");

  const usuarios =
    obtenerUsuariosSistema();

  const usuarioEncontrado = usuarios.find(
    usuario =>
      String(usuario.cedula).toLowerCase() ===
      String(usuarioActivo).toLowerCase()
  );

  if (usuarioEncontrado) {
    const tipoDependencia =
      usuarioEncontrado.tipoDependencia ||
      "Sucursal";

    const dependencia =
      usuarioEncontrado.dependencia ||
      usuarioEncontrado.sucursal ||
      usuarioEncontrado.oficina ||
      "";

    localStorage.setItem(
      "nombreActivo",
      usuarioEncontrado.nombre || ""
    );

    localStorage.setItem(
      "tipoDependenciaActivo",
      tipoDependencia
    );

    localStorage.setItem(
      "dependenciaActivo",
      dependencia
    );

    if (tipoDependencia === "Oficina Central") {
      localStorage.setItem(
        "sucursalActivo",
        `Oficina Central - ${dependencia}`
      );
    } else {
      localStorage.setItem(
        "sucursalActivo",
        dependencia
      );
    }

    return {
      cedula:
        usuarioEncontrado.cedula ||
        usuarioActivo,

      nombre:
        usuarioEncontrado.nombre ||
        "",

      tipoDependencia,
      dependencia
    };
  }

  return {
    cedula: usuarioActivo,

    nombre:
      localStorage.getItem("nombreActivo") ||
      "",

    tipoDependencia:
      localStorage.getItem("tipoDependenciaActivo") ||
      "Sucursal",

    dependencia:
      localStorage.getItem("dependenciaActivo") ||
      localStorage.getItem("sucursalActivo") ||
      ""
  };
}

function mostrarUsuario(perfil) {
  const resumen = document.getElementById('usuarioResumenHeader');
  if (!resumen) return;
  const nombre = String(perfil?.nombreCompleto ?? '').trim();
  const dependencia = String(perfil?.dependencia ?? '').trim();
  resumen.textContent = nombre
    ? (dependencia ? nombre + ' (' + dependencia + ')' : nombre)
    : 'Usuario';
}

function obtenerDependenciaVisible(
  tipoDependencia,
  dependencia
) {
  if (!dependencia) {
    return "";
  }

  if (tipoDependencia === "Oficina Central") {
    const texto = String(dependencia);

    if (
      texto
        .toLowerCase()
        .startsWith("oficina central")
    ) {
      return texto;
    }

    return `Oficina Central - ${dependencia}`;
  }

  return dependencia;
}

function obtenerDependenciaUsuarioActivo() {
  const usuarioActual =
    obtenerUsuarioActivoActual();

  return {
    tipoDependencia:
      usuarioActual.tipoDependencia ||
      "Sucursal",

    dependencia:
      usuarioActual.dependencia ||
      ""
  };
}

function mostrarDependenciaUsuario() {
  const datos =
    obtenerDependenciaUsuarioActivo();

  const tipoDependencia =
    datos.tipoDependencia || "";

  const dependencia =
    datos.dependencia || "";

  const dependenciaVisible =
    obtenerDependenciaVisible(
      tipoDependencia,
      dependencia
    );

  const label =
    document.getElementById(
      "labelDependenciaTicket"
    );

  const input =
    document.getElementById(
      "dependenciaTicket"
    );

  if (label && input) {
    if (tipoDependencia === "Oficina Central") {
      label.textContent =
        "Oficina asignada";
    } else {
      label.textContent =
        "Sucursal asignada";
    }

    input.value =
      dependenciaVisible || "";
  }
}

/* =========================
   DEPENDENCIA / SUCURSAL DEL TICKET
========================= */

function obtenerClaveDependencia(
  tipoDependencia,
  dependencia,
  dependenciaVisible
) {
  const tipo =
    tipoDependencia || "";

  const dependenciaBase =
    dependencia || "";

  const visible =
    dependenciaVisible ||
    dependenciaBase ||
    "";

  const tipoNormalizado =
    normalizarTexto(tipo);

  const visibleNormalizado =
    normalizarTexto(visible);

  if (
    tipoNormalizado === "oficina central" ||
    visibleNormalizado.startsWith(
      "oficina central"
    )
  ) {
    let oficina =
      dependenciaBase;

    if (!oficina && visible) {
      oficina = String(visible)
        .replace(/oficina central/gi, "")
        .replace(/-/g, "")
        .trim();
    }

    return `oficina:${normalizarTexto(
      oficina || visible
    )}`;
  }

  const numeroSucursal =
    extraerNumeroSucursal(
      visible ||
      dependenciaBase
    );

  if (numeroSucursal) {
    return `sucursal:${numeroSucursal}`;
  }

  return normalizarTexto(
    visible ||
    dependenciaBase
  );
}

function obtenerClaveDependenciaActual() {
  const datos =
    obtenerDependenciaUsuarioActivo();

  const dependenciaVisible =
    obtenerDependenciaVisible(
      datos.tipoDependencia,
      datos.dependencia
    );

  return obtenerClaveDependencia(
    datos.tipoDependencia,
    datos.dependencia,
    dependenciaVisible
  );
}

function obtenerDependenciaVisibleTicket(ticket) {
  if (ticket.dependenciaVisible) {
    return ticket.dependenciaVisible;
  }

  if (
    ticket.tipoDependencia ===
      "Oficina Central" &&
    ticket.dependencia
  ) {
    return `Oficina Central - ${ticket.dependencia}`;
  }

  return (
    ticket.sucursal ||
    ticket.dependencia ||
    "-"
  );
}

function obtenerTipoDependenciaTicket(ticket) {
  if (ticket.tipoDependencia) {
    return ticket.tipoDependencia;
  }

  const dependenciaVisible =
    obtenerDependenciaVisibleTicket(ticket);

  if (
    normalizarTexto(
      dependenciaVisible
    ).startsWith("oficina central")
  ) {
    return "Oficina Central";
  }

  return "Sucursal";
}

function obtenerClaveDependenciaTicket(ticket) {
  if (ticket.claveDependencia) {
    return ticket.claveDependencia;
  }

  return obtenerClaveDependencia(
    obtenerTipoDependenciaTicket(ticket),
    ticket.dependencia || "",
    obtenerDependenciaVisibleTicket(ticket)
  );
}

/* =========================
   TIPOS DE ASISTENCIA
========================= */

function cargarTiposAsistencia() {
  const asistenciaEn =
    document.getElementById(
      "asistenciaEn"
    ).value;

  const tipoAsistencia =
    document.getElementById(
      "tipoAsistencia"
    );

  tipoAsistencia.innerHTML = "";

  let opciones = [];

  if (
    asistenciaEn ===
    "Perfil de usuario"
  ) {
    opciones = [
      "Bizagi",
      "Creación de usuario",
      "Modificación de usuario",
      "Reseteo de contraseña LPsoft-SGO, dominio"
    ];
  }

  if (
    asistenciaEn ===
    "Reparación de equipo informático"
  ) {
    opciones = [
      "Equipo a la venta",
      "Equipo bien de uso",
      "Equipo empeñado o retirado"
    ];
  }

  if (
    asistenciaEn ===
    "Soporte técnico"
  ) {
    opciones = [
      "Instalación de software",
      "Instalación de hardware",
      "Problema de conexión",
      "Compra de hardware"
    ];
  }

  if (opciones.length === 0) {
    tipoAsistencia.innerHTML = `
      <option value="">
        Seleccione primero asistencia en
      </option>
    `;
  } else {
    tipoAsistencia.innerHTML = `
      <option value="">
        Seleccionar tipo de asistencia
      </option>
    `;

    opciones.forEach(opcion => {
      const etiqueta = opcion === 'Creación de usuario'
        ? 'Creación de usuario de dominio'
        : opcion === 'Modificación de usuario'
          ? 'Modificación de usuario de dominio'
          : opcion;
      tipoAsistencia.innerHTML += `
        <option value="${escaparHTML(opcion)}">
          ${escaparHTML(etiqueta)}
        </option>
      `;
    });
  }

  controlarBienUso();
  controlarCamposCreacionUsuario();
}

function requiereCodigoBienUso(
  asistenciaEn,
  tipoAsistencia
) {
  return (
    asistenciaEn ===
      "Reparación de equipo informático" &&
    (
      tipoAsistencia ===
        "Equipo bien de uso" ||
      tipoAsistencia ===
        "Equipo a la venta" ||
      tipoAsistencia ===
        "Equipo empeñado o retirado"
    )
  );
}

function obtenerTextoCodigoReferencia(
  tipoAsistencia
) {
  if (
    tipoAsistencia ===
      "Equipo a la venta" ||
    tipoAsistencia ===
      "Equipo empeñado o retirado"
  ) {
    return {
      label:
        "Código del artículo",

      placeholder:
        "Ej. código del artículo"
    };
  }

  if (
    tipoAsistencia ===
    "Equipo bien de uso"
  ) {
    return {
      label:
        "Código de bien de uso",

      placeholder:
        "Ej. 2019.143"
    };
  }

  return {
    label: "Código",

    placeholder:
      "No aplica para este tipo de asistencia"
  };
}

function controlarBienUso() {
  const asistenciaEn =
    document.getElementById(
      "asistenciaEn"
    ).value;

  const tipoAsistencia =
    document.getElementById(
      "tipoAsistencia"
    ).value;

  const bloque =
    document.getElementById(
      "bloqueCodigoReferencia"
    );

  const input =
    document.getElementById(
      "bienUso"
    );

  const label =
    document.getElementById(
      "labelCodigoReferencia"
    );

  const bloqueTipoEquipo =
    document.getElementById(
      "bloqueTipoEquipoReportado"
    );

  const tipoEquipoReportado =
    document.getElementById(
      "tipoEquipoReportado"
    );

  const bloqueBienUsoRegistrado =
    document.getElementById(
      "bloqueBienUsoRegistrado"
    );

  const bienUsoRegistrado =
    document.getElementById(
      "bienUsoRegistrado"
    );

  const solicitaEquipoBienUso =
    asistenciaEn ===
      "Reparación de equipo informático" &&
    tipoAsistencia ===
      "Equipo bien de uso";

  const esSucursal = solicitaEquipoBienUso && modoBienUsoTicket() === "Sucursal";
  const esOficina = solicitaEquipoBienUso && modoBienUsoTicket() === "Oficina Central";
  const codigoManual = document.getElementById("codigoBienUsoManual");
  document.getElementById("bloqueCodigoBienUsoManual").style.display = esOficina ? "flex" : "none";
  codigoManual.disabled = !esOficina;
  codigoManual.required = esOficina;
  if (!esOficina) codigoManual.value = "";

  if (
    bloqueTipoEquipo &&
    tipoEquipoReportado
  ) {
    bloqueTipoEquipo.style.display = esOficina ? "flex" : "none";
    tipoEquipoReportado.disabled = !esOficina;
    tipoEquipoReportado.required = esOficina;
    if (!esOficina) tipoEquipoReportado.value = "";
  }

  if (
    bloqueBienUsoRegistrado &&
    bienUsoRegistrado
  ) {
    bloqueBienUsoRegistrado.style.display =
      esSucursal ? "flex" : "none";
    bienUsoRegistrado.disabled =
      !esSucursal;
    bienUsoRegistrado.required = esSucursal;

    if (!esSucursal) {
      bienUsoRegistrado.value = "";
    }
  }

  if (!bloque || !input || !label) {
    return;
  }

  const textoCodigo =
    obtenerTextoCodigoReferencia(
      tipoAsistencia
    );

  if (solicitaEquipoBienUso) {
    bloque.style.display = "none";
    input.value = "";
    input.disabled = true;
    return;
  }

  if (
    requiereCodigoBienUso(
      asistenciaEn,
      tipoAsistencia
    )
  ) {
    bloque.style.display = "flex";
    label.textContent = textoCodigo.label;
    input.disabled = false;
    input.placeholder =
      textoCodigo.placeholder;

    return;
  }

  bloque.style.display = "none";
  label.textContent = "Código";
  input.value = "";
  input.disabled = true;

  input.placeholder =
    "No aplica para este tipo de asistencia";
}

/* =========================
   DATOS DE CREACIÓN DE USUARIO
========================= */

function esSolicitudCreacionUsuario() {
  const asistenciaEn =
    document.getElementById(
      "asistenciaEn"
    ).value;

  const tipoAsistencia =
    document.getElementById(
      "tipoAsistencia"
    ).value;

  return (
    asistenciaEn ===
      "Perfil de usuario" &&
    tipoAsistencia ===
      "Creación de usuario"
  );
}

function controlarCamposCreacionUsuario() {
  const bloque =
    document.getElementById(
      "bloqueCreacionUsuario"
    );

  if (!bloque) {
    return;
  }

  if (esSolicitudCreacionUsuario()) {
    bloque.style.display = "block";
    return;
  }

  bloque.style.display = "none";
  limpiarCamposCreacionUsuario();
}

function obtenerDatosCreacionUsuario() {
  if (!esSolicitudCreacionUsuario()) {
    return null;
  }

  return {
    ci:
      document.getElementById(
        "ciNuevoUsuario"
      ).value.trim(),

    nombreApellido:
      document.getElementById(
        "nombreNuevoUsuario"
      ).value.trim(),

    departamento:
      document.getElementById(
        "departamentoNuevoUsuario"
      ).value.trim(),

    cargo:
      document.getElementById(
        "cargoNuevoUsuario"
      ).value.trim()
  };
}

function validarDatosCreacionUsuario() {
  if (!esSolicitudCreacionUsuario()) {
    return true;
  }

  const datos =
    obtenerDatosCreacionUsuario();

  if (!datos.ci) {
    alert(
      "Debe ingresar el N° CI de la persona a quien se le creará el usuario."
    );

    return false;
  }

  if (!datos.nombreApellido) {
    alert(
      "Debe ingresar el nombre y apellido de la persona a quien se le creará el usuario."
    );

    return false;
  }

  if (!datos.departamento) {
    alert(
      "Debe ingresar el departamento de la persona a quien se le creará el usuario."
    );

    return false;
  }

  if (!datos.cargo) {
    alert(
      "Debe ingresar el cargo de la persona a quien se le creará el usuario."
    );

    return false;
  }

  return true;
}

function limpiarCamposCreacionUsuario() {
  const ciNuevoUsuario =
    document.getElementById(
      "ciNuevoUsuario"
    );

  const nombreNuevoUsuario =
    document.getElementById(
      "nombreNuevoUsuario"
    );

  const departamentoNuevoUsuario =
    document.getElementById(
      "departamentoNuevoUsuario"
    );

  const cargoNuevoUsuario =
    document.getElementById(
      "cargoNuevoUsuario"
    );

  if (ciNuevoUsuario) {
    ciNuevoUsuario.value = "";
  }

  if (nombreNuevoUsuario) {
    nombreNuevoUsuario.value = "";
  }

  if (departamentoNuevoUsuario) {
    departamentoNuevoUsuario.value = "";
  }

  if (cargoNuevoUsuario) {
    cargoNuevoUsuario.value = "";
  }
}

/* =========================
   CREAR TICKET
========================= */

async function crearTicket() {
  const asistenciaEn =
    document.getElementById(
      "asistenciaEn"
    ).value;

  const tipoAsistencia =
    document.getElementById(
      "tipoAsistencia"
    ).value;

  const solicitaEquipoBienUso =
    asistenciaEn ===
      "Reparación de equipo informático" &&
    tipoAsistencia ===
      "Equipo bien de uso";

  const esOficina = solicitaEquipoBienUso && modoBienUsoTicket() === "Oficina Central";
  const esSucursal = solicitaEquipoBienUso && modoBienUsoTicket() === "Sucursal";
  const codigoBienUsoManual = esOficina ? document.getElementById("codigoBienUsoManual").value.trim() : "";
  if (solicitaEquipoBienUso && !esOficina && !esSucursal) {
    alert("Debe tener una dependencia activa habilitada para esta solicitud.");
    return;
  }
  if (esOficina && (!codigoBienUsoManual || codigoBienUsoManual.length > 80)) {
    alert(!codigoBienUsoManual ? "Ingrese el código del bien de uso." : "El código no puede superar 80 caracteres.");
    return;
  }
  const bienUsoSeleccionado =
    esSucursal
      ? obtenerBienUsoSeleccionado()
      : null;

  const codigoInput =
    bienUsoSeleccionado?.codigo ||
    document.getElementById(
      "bienUso"
    ).value.trim();

  const tipoEquipoReportado =
    bienUsoSeleccionado?.tipoEquipo ||
    document.getElementById(
      "tipoEquipoReportado"
    )?.value || "";

  const descripcion =
    document.getElementById(
      "descripcion"
    ).value.trim();

  if (!asistenciaEn) {
    alert(
      "Debe seleccionar dónde requiere asistencia."
    );

    return;
  }

  if (!tipoAsistencia) {
    alert(
      "Debe seleccionar el tipo de asistencia."
    );

    return;
  }

  if (
    esSucursal &&
    !bienUsoSeleccionado
  ) {
    alert(
      "Debe seleccionar un bien de uso registrado"
    );

    return;
  }

  if (
    requiereCodigoBienUso(
      asistenciaEn,
      tipoAsistencia
    ) &&
    !solicitaEquipoBienUso &&
    !codigoInput
  ) {
    const textoCodigo =
      obtenerTextoCodigoReferencia(
        tipoAsistencia
      );

    alert(
      `Debe ingresar el ${textoCodigo.label.toLowerCase()}.`
    );

    return;
  }

  if (
    asistenciaEn ===
      "Reparación de equipo informático" &&
    tipoAsistencia ===
      "Equipo bien de uso" &&
    !tipoEquipoReportado
  ) {
    alert(
      esOficina ? "Seleccione el tipo de equipo." : "Debe seleccionar el equipo afectado."
    );

    return;
  }

  if (!descripcion) {
    alert(
      "Debe ingresar una descripción del problema o solicitud."
    );

    return;
  }

  if (!validarDatosCreacionUsuario()) {
    return;
  }

  const requiereCodigo =
    requiereCodigoBienUso(
      asistenciaEn,
      tipoAsistencia
    );

  const textoCodigo =
    obtenerTextoCodigoReferencia(
      tipoAsistencia
    );

  const datosCreacionUsuario =
    obtenerDatosCreacionUsuario();

  try {
    const respuesta = await fetch(
      "/api/tickets",
      {
        method: "POST",

        credentials:
          "same-origin",

        headers: {
          "Content-Type":
            "application/json"
        },

        body: JSON.stringify({
          asistenciaEn,
          tipoAsistencia,

          ...(esOficina
            ? { codigoBienUsoManual, tipoEquipoReportado }
            : { bienUsoId: bienUsoSeleccionado?.id || null }),

          tipoCodigoReferencia:
            requiereCodigo
              ? textoCodigo.label
              : null,

          codigoReferencia:
            requiereCodigo
              ? codigoInput
              : null,

          descripcion,

          datosAdicionales: {
            datosCreacionUsuario,
            tipoEquipoReportado:
              tipoEquipoReportado || null
          }
        })
      }
    );

    const datos =
      await obtenerRespuestaJson(
        respuesta
      );

    if (respuesta.status === 401) {
      window.location.href =
        "login.html";

      return;
    }

    if (
      respuesta.status === 403 &&
      datos.codigo ===
        "CAMBIO_PASSWORD_REQUERIDO"
    ) {
      alert(datos.error);

      window.location.href =
        "login.html";

      return;
    }

    if (!respuesta.ok) {
      alert(
        datos.error ||
        "No fue posible crear el ticket."
      );

      return;
    }

    limpiarFormularioTicket();
    await cargarTickets();
  } catch (error) {
    console.error(
      "Error al crear el ticket:",
      error
    );

    alert(
      "No fue posible comunicarse con el servidor."
    );
  }
}

function limpiarFormularioTicket() {
  document.getElementById(
    "asistenciaEn"
  ).value = "";

  document.getElementById(
    "tipoAsistencia"
  ).innerHTML = `
    <option value="">
      Seleccione primero asistencia en
    </option>
  `;

  const bienUso =
    document.getElementById(
      "bienUso"
    );

  controlarBienUso();

  const bloqueCodigoReferencia =
    document.getElementById(
      "bloqueCodigoReferencia"
    );

  if (bienUso) {
    bienUso.value = "";
    bienUso.disabled = true;

    bienUso.placeholder =
      "No aplica para este tipo de asistencia";
  }

  if (bloqueCodigoReferencia) {
    bloqueCodigoReferencia.style.display =
      "none";
  }

  const bloqueTipoEquipo =
    document.getElementById(
      "bloqueTipoEquipoReportado"
    );

  const tipoEquipoReportado =
    document.getElementById(
      "tipoEquipoReportado"
    );

  if (bloqueTipoEquipo) {
    bloqueTipoEquipo.style.display = "none";
  }

  if (tipoEquipoReportado) {
    tipoEquipoReportado.value = "";
    tipoEquipoReportado.disabled = true;
  }

  const bloqueBienUsoRegistrado =
    document.getElementById(
      "bloqueBienUsoRegistrado"
    );

  const bienUsoRegistrado =
    document.getElementById(
      "bienUsoRegistrado"
    );

  if (bloqueBienUsoRegistrado) {
    bloqueBienUsoRegistrado.style.display = "none";
  }

  if (bienUsoRegistrado) {
    bienUsoRegistrado.value = "";
    bienUsoRegistrado.disabled = true;
  }

  const labelCodigo =
    document.getElementById(
      "labelCodigoReferencia"
    );

  if (labelCodigo) {
    labelCodigo.textContent =
      "Código";
  }

  document.getElementById(
    "descripcion"
  ).value = "";

  limpiarCamposCreacionUsuario();

  const bloqueCreacionUsuario =
    document.getElementById(
      "bloqueCreacionUsuario"
    );

  if (bloqueCreacionUsuario) {
    bloqueCreacionUsuario.style.display =
      "none";
  }
}

/* =========================
   LISTADO DE TICKETS
========================= */

function obtenerTicketsDependenciaActual() {
  const claveActual =
    obtenerClaveDependenciaActual();

  return obtenerTickets()
    .filter(ticket => {
      if (
        ticket.estado ===
        "Finalizado"
      ) {
        return false;
      }

      const claveTicket =
        obtenerClaveDependenciaTicket(
          ticket
        );

      return claveTicket === claveActual;
    })
    .sort(
      (a, b) =>
        Number(b.id || 0) -
        Number(a.id || 0)
    );
}

function obtenerClasePendiente(ticket) {
  const dias =
    obtenerDiasTranscurridos(ticket);

  if (dias >= 14) {
    return "badge-pendiente-rojo";
  }

  if (dias >= 7) {
    return "badge-pendiente-amarillo";
  }

  return "badge-pendiente-verde";
}

function badgeEstado(
  estado,
  ticket = null
) {
  if (estado === "Pendiente") {
    const clasePendiente =
      obtenerClasePendiente(ticket);

    return `
      <span class="badge ${clasePendiente}">
        Pendiente
      </span>
    `;
  }

  if (estado === "En proceso") {
    return `
      <span class="badge badge-proceso">
        En proceso
      </span>
    `;
  }

  if (
    estado ===
    "Pendiente de conformidad"
  ) {
    return `
      <span class="badge badge-resuelto">
        Por confirmar
      </span>
    `;
  }

  if (estado === "Reabierto") {
    return `
      <span class="badge badge-reabierto">
        Reabierto
      </span>
    `;
  }

  if (estado === "Finalizado") {
    return `
      <span class="badge badge-finalizado">
        Finalizado
      </span>
    `;
  }

  return `
    <span class="badge">
      ${escaparHTML(estado || "-")}
    </span>
  `;
}

function obtenerNombreUsuario(cedula) {
  const usuarios =
    obtenerUsuariosSistema();

  const usuario = usuarios.find(
    item =>
      String(item.cedula).toLowerCase() ===
      String(cedula).toLowerCase()
  );

  return usuario
    ? usuario.nombre
    : "";
}

function obtenerCreadorVisible(ticket) {
  const cedula =
    ticket.usuarioCreador ||
    ticket.usuario ||
    "-";

  const nombre =
    ticket.usuarioCreadorNombre ||
    obtenerNombreUsuario(cedula);

  if (
    nombre &&
    nombre !== cedula
  ) {
    return `${nombre} (${cedula})`;
  }

  return cedula;
}

function obtenerAsistenciaEnTicket(ticket) {
  return (
    ticket.asistenciaEn ||
    ticket.equipo ||
    "-"
  );
}

function obtenerTipoAsistenciaTicket(ticket) {
  if (ticket.tipoAsistencia) {
    return ticket.tipoAsistencia;
  }

  if (ticket.asistenciaEn) {
    return "Sin clasificar";
  }

  return (
    ticket.equipo ||
    "Sin clasificar"
  );
}

function obtenerTipoCodigoReferenciaTicket(
  ticket
) {
  if (ticket.tipoCodigoReferencia) {
    return ticket.tipoCodigoReferencia;
  }

  if (
    ticket.codigoReferencia &&
    ticket.codigoReferencia !==
      "No aplica"
  ) {
    return "Código";
  }

  if (
    ticket.bienUso &&
    ticket.bienUso !== "No aplica"
  ) {
    return "Código de bien de uso";
  }

  return "Código";
}

function obtenerCodigoReferenciaTicket(ticket) {
  return obtenerReferenciaVisibleTicket(ticket);
}

function actualizarResumenTickets(tickets) {
  const resumen =
    document.getElementById(
      "resumenTickets"
    );

  if (!resumen) {
    return;
  }

  const pendientes = tickets.filter(
    ticket =>
      ticket.estado === "Pendiente"
  ).length;

  const porConfirmar = tickets.filter(
    ticket =>
      ticket.estado ===
      "Pendiente de conformidad"
  ).length;

  const reabiertos = tickets.filter(
    ticket =>
      ticket.estado === "Reabierto"
  ).length;

  resumen.innerHTML = `
    <div class="resumen-item">
      <span>Activos</span>
      <strong>${tickets.length}</strong>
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

function formatearFechaListaTicket(ticket) {
  const fecha = ticket.fechaISO ? new Date(ticket.fechaISO) : null;
  if (!fecha || Number.isNaN(fecha.getTime())) return ticket.fecha || "-";
  const dia = fecha.toLocaleDateString("es-PY");
  const hora = fecha.toLocaleTimeString("es-PY", {
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  });
  return `${dia} · ${hora}`;
}

async function cargarTickets() {
  const listaTickets =
    document.getElementById(
      "listaTickets"
    );

  if (listaTickets) {
    listaTickets.innerHTML = `
      <div class="sin-tickets-card">
        <strong>
          Cargando tickets...
        </strong>
      </div>
    `;
  }

  try {
    const sesionValida =
      await cargarTicketsDesdeApi();

    if (!sesionValida) {
      return;
    }
  } catch (error) {
    console.error(
      "Error al cargar los tickets:",
      error
    );

    if (listaTickets) {
      listaTickets.innerHTML = `
        <div class="sin-tickets-card">
          <strong>
            No fue posible cargar los tickets
          </strong>

          <p>
            ${escaparHTML(error.message)}
          </p>
        </div>
      `;
    }

    return;
  }

  const tickets =
    obtenerTicketsDependenciaActual();

  if (!listaTickets) {
    return;
  }

  listaTickets.innerHTML = "";

  actualizarResumenTickets(
    tickets
  );

  if (tickets.length === 0) {
    listaTickets.innerHTML = `
      <div class="sin-tickets-card">

        <div class="sin-tickets-icono">
          ✓
        </div>

        <strong>
          No hay tickets activos
        </strong>

        <p>
          No existen solicitudes activas en este momento.
        </p>

      </div>
    `;

    return;
  }

  tickets.forEach(ticket => {
    const asistenciaEn =
      obtenerAsistenciaEnTicket(
        ticket
      );

    const tipoAsistencia =
      obtenerTipoAsistenciaTicket(
        ticket
      );

    const codigoReferencia =
      obtenerCodigoReferenciaTicket(
        ticket
      );

    const creador =
      obtenerCreadorVisible(
        ticket
      );

    const dependenciaVisible =
      obtenerDependenciaVisibleTicket(
        ticket
      );

    const card =
      document.createElement("div");

    card.className =
      "ticket-card";

    card.onclick = () =>
      abrirDetalleTicket(
        ticket.id, card.querySelector(".btn-ver-detalle")
      );

    card.innerHTML = `
      <div class="ticket-card-main">

        <div class="ticket-card-header">
          <span class="ticket-id">
            N.º ${escaparHTML(
              ticket.numeroTicket ||
              ticket.id ||
              "-"
            )}
          </span>
        </div>

        <h4>
          ${escaparHTML(
            ticket.descripcion ||
            "Solicitud de soporte"
          )}
        </h4>

        <div class="ticket-meta-resumen">
          <p>${escaparHTML(creador)} · ${escaparHTML(dependenciaVisible)}</p>
          <p>${escaparHTML(asistenciaEn)} · ${escaparHTML(tipoAsistencia)}</p>
          <p>${escaparHTML(formatearFechaListaTicket(ticket))}${codigoReferencia ? ` · Código: <strong>${escaparHTML(codigoReferencia)}</strong>` : ""}</p>
        </div>
      </div>

      <div class="ticket-card-accion">

        ${badgeEstado(
          ticket.estado,
          ticket
        )}

        <button
          type="button"
          class="btn-ver-detalle"
          onclick="event.stopPropagation(); abrirDetalleTicket(${Number(ticket.id)}, this);">
          Ver detalle
        </button>

      </div>
    `;

    listaTickets.appendChild(
      card
    );
  });
}

/* =========================
   DETALLE DEL TICKET
========================= */

let contextoDetalleTicket = null;

function activarDetalleTicket(origen) {
  const modal = document.getElementById("modalDetalleTicket");
  if (!contextoDetalleTicket) {
    contextoDetalleTicket = {
      origen,
      overflow: document.body.style.overflow,
      overflowRaiz: document.documentElement.style.overflow,
      fondo: [...document.body.children].filter(n => n !== modal && !["SCRIPT", "STYLE"].includes(n.tagName)).map(n => [n, n.inert])
    };
    contextoDetalleTicket.fondo.forEach(([n]) => { n.inert = true; });
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
  }
  modal.style.display = "flex";
  modal.querySelector(".modal-contenido").scrollTop = 0;
  document.getElementById("tituloDetalleTicket").focus({ preventScroll: true });
}

document.addEventListener("keydown", event => {
  if (!contextoDetalleTicket) return;
  const modal = document.getElementById("modalDetalleTicket");
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    cerrarDetalleTicket();
  } else if (event.key === "Tab") {
    const controles = [...modal.querySelectorAll('button, input, select, textarea, a[href], [tabindex]')]
      .filter(n => !n.disabled && n.tabIndex >= 0 && n.getClientRects().length && getComputedStyle(n).visibility !== "hidden");
    const primero = controles[0];
    const ultimo = controles[controles.length - 1];
    const actual = controles.indexOf(document.activeElement);
    if (!primero) {
      event.preventDefault();
      document.getElementById("tituloDetalleTicket").focus();
    } else if (actual < 0 || (event.shiftKey && document.activeElement === primero) || (!event.shiftKey && document.activeElement === ultimo)) {
      event.preventDefault();
      (event.shiftKey ? ultimo : primero).focus();
    }
  }
});

window.abrirTicketNotificacion = async ticket => { const normalizado=normalizarTicketApi(ticket);ticketsApi=ticketsApi.filter(t=>Number(t.id)!==Number(ticket.id));ticketsApi.push(normalizado);await abrirDetalleTicket(ticket.id,document.activeElement,normalizado); };
async function abrirDetalleTicket(id, origen = document.activeElement, ticketDirecto = null) {
  const tickets =
    obtenerTickets();

  const ticket = ticketDirecto || tickets.find(
    item =>
      Number(item.id) ===
      Number(id)
  );

  if (!ticket) {
    alert(
      "No se encontró el ticket seleccionado."
    );

    return;
  }

  ticketDetalleSeleccionadoId =
    ticket.id;

  const creador =
    obtenerCreadorVisible(ticket);

  const tipoDependencia =
    obtenerTipoDependenciaTicket(
      ticket
    );

  const dependenciaVisible =
    obtenerDependenciaVisibleTicket(
      ticket
    );

  const asistenciaEn =
    obtenerAsistenciaEnTicket(
      ticket
    );

  const tipoAsistencia =
    obtenerTipoAsistenciaTicket(
      ticket
    );

  const tipoCodigoReferencia =
    obtenerTipoCodigoReferenciaTicket(
      ticket
    );

  const codigoReferencia =
    obtenerCodigoReferenciaTicket(
      ticket
    );

  document.getElementById(
    "detalleTicketId"
  ).textContent =
    `N.º ${ticket.numeroTicket || ticket.id}`;

  document.getElementById(
    "detalleTicketCreador"
  ).textContent =
    creador;

  document.getElementById(
    "detalleTicketTipoDependencia"
  ).textContent =
    tipoDependencia;

  document.getElementById(
    "detalleTicketDependencia"
  ).textContent =
    tipoDependencia && !normalizarTexto(dependenciaVisible).includes(normalizarTexto(tipoDependencia))
      ? `${dependenciaVisible} · ${tipoDependencia}` : dependenciaVisible;

  document.getElementById(
    "detalleTicketAsistenciaEn"
  ).textContent =
    asistenciaEn;

  document.getElementById(
    "detalleTicketEquipo"
  ).textContent =
    tipoAsistencia;

  document.getElementById("detalleTicketBienUso").closest("p").hidden = !codigoReferencia;

  document.getElementById(
    "detalleLabelCodigoReferencia"
  ).textContent =
    `${tipoCodigoReferencia}:`;

  document.getElementById(
    "detalleTicketBienUso"
  ).textContent =
    tipoAsistencia === "Equipo bien de uso" && typeof ticket.tipoEquipoReportado === "string" && ticket.tipoEquipoReportado
      ? `${codigoReferencia} · ${ticket.tipoEquipoReportado}` : codigoReferencia;

  document.getElementById(
    "detalleTicketEstado"
  ).innerHTML =
    badgeEstado(
      ticket.estado,
      ticket
    );

  document.getElementById(
    "detalleTicketFecha"
  ).textContent =
    formatearFechaListaTicket(ticket);

  document.getElementById(
    "detalleTicketDescripcion"
  ).textContent =
    ticket.descripcion || "-";

  mostrarDetalleCreacionUsuario(
    ticket
  );

  prepararAccionesDetalle(
    ticket
  );

  await cargarConversacionTicket(
    ticket.id
  );

  activarDetalleTicket(origen);
}

function mostrarDetalleCreacionUsuario(ticket) {
  const bloqueDetalleCreacionUsuario =
    document.getElementById(
      "bloqueDetalleCreacionUsuario"
    );

  const detalleCiNuevoUsuario =
    document.getElementById(
      "detalleCiNuevoUsuario"
    );

  const detalleNombreNuevoUsuario =
    document.getElementById(
      "detalleNombreNuevoUsuario"
    );

  const detalleDepartamentoNuevoUsuario =
    document.getElementById(
      "detalleDepartamentoNuevoUsuario"
    );

  const detalleCargoNuevoUsuario =
    document.getElementById(
      "detalleCargoNuevoUsuario"
    );

  if (!bloqueDetalleCreacionUsuario) {
    return;
  }

  if (ticket.datosCreacionUsuario) {
    bloqueDetalleCreacionUsuario.style.display =
      "block";

    detalleCiNuevoUsuario.textContent =
      ticket.datosCreacionUsuario.ci ||
      "-";

    detalleNombreNuevoUsuario.textContent =
      ticket.datosCreacionUsuario.nombreApellido ||
      "-";

    detalleDepartamentoNuevoUsuario.textContent =
      ticket.datosCreacionUsuario.departamento ||
      "-";

    detalleCargoNuevoUsuario.textContent =
      ticket.datosCreacionUsuario.cargo ||
      "-";
  } else {
    bloqueDetalleCreacionUsuario.style.display =
      "none";

    detalleCiNuevoUsuario.textContent =
      "";

    detalleNombreNuevoUsuario.textContent =
      "";

    detalleDepartamentoNuevoUsuario.textContent =
      "";

    detalleCargoNuevoUsuario.textContent =
      "";
  }
}

function prepararAccionesDetalle(ticket) {
  const acciones =
    document.getElementById(
      "accionesDetalleTicket"
    );

  const campoUnico =
    document.getElementById(
      "nuevoComentarioTicket"
    );

  const ayudaCampo =
    document.getElementById(
      "ayudaComentarioTicket"
    );

  const botonEnviarMensaje =
    document.getElementById(
      "btnAgregarComentario"
    );

  if (!acciones || !campoUnico) {
    return;
  }

  acciones.innerHTML = "";
  campoUnico.value = "";

  if (
    ticket.estado ===
    "Pendiente de conformidad"
  ) {
    campoUnico.placeholder =
      "Escriba una observación de conformidad o el motivo de no conformidad...";

    if (ayudaCampo) {
      ayudaCampo.textContent =
        "La observación es opcional al finalizar y obligatoria para marcar no conforme.";
    }

    if (botonEnviarMensaje) {
      botonEnviarMensaje.style.display =
        "none";
    }

    acciones.innerHTML = `
      <button
        type="button"
        class="btn-conforme"
        onclick="confirmarConformidadDetalle()">
        Conforme y finalizar
      </button>

      <button
        type="button"
        class="btn-no-conforme"
        onclick="marcarNoConformeDetalle()">
        No conforme
      </button>

      <button
        type="button"
        class="btn-cancelar"
        onclick="cerrarDetalleTicket()">
        Cerrar
      </button>
    `;

    return;
  }

  campoUnico.placeholder =
    "Escriba un mensaje para Soporte IT...";

  if (ayudaCampo) {
    ayudaCampo.textContent =
      "Use este campo para agregar un mensaje a la conversación del ticket.";
  }

  if (botonEnviarMensaje) {
    botonEnviarMensaje.style.display =
      "";
  }

  acciones.innerHTML = `
    <button
      type="button"
      class="btn-cancelar"
      onclick="cerrarDetalleTicket()">
      Cerrar
    </button>
  `;
}

async function cargarConversacionTicket(
  ticketId
) {
  const lista =
    document.getElementById(
      "listaConversacionTicket"
    );

  const campoComentario =
    document.getElementById(
      "nuevoComentarioTicket"
    );

  if (!lista) {
    return;
  }

  lista.innerHTML = `
    <p>
      Cargando conversación...
    </p>
  `;

  if (campoComentario) {
    campoComentario.value = "";
  }

  try {
    const [
      respuestaHistorial,
      respuestaComentarios
    ] = await Promise.all([
      fetch(
        `/api/tickets/${ticketId}/historial`,
        {
          method: "GET",

          credentials:
            "same-origin",

          headers: {
            "Accept":
              "application/json"
          }
        }
      ),

      fetch(
        `/api/tickets/${ticketId}/comentarios`,
        {
          method: "GET",

          credentials:
            "same-origin",

          headers: {
            "Accept":
              "application/json"
          }
        }
      )
    ]);

    const datosHistorial =
      await obtenerRespuestaJson(
        respuestaHistorial
      );

    const datosComentarios =
      await obtenerRespuestaJson(
        respuestaComentarios
      );

    if (
      respuestaHistorial.status === 401 ||
      respuestaComentarios.status === 401
    ) {
      window.location.href =
        "login.html";

      return;
    }

    if (!respuestaHistorial.ok) {
      throw new Error(
        datosHistorial.error ||
        "No fue posible consultar las respuestas de soporte."
      );
    }

    if (!respuestaComentarios.ok) {
      throw new Error(
        datosComentarios.error ||
        "No fue posible consultar los mensajes del ticket."
      );
    }

    const respuestasSoporte =
      Array.isArray(
        datosHistorial.historial
      )
        ? datosHistorial.historial
            .filter(
              item =>
                [
                  "RESPUESTA_SOPORTE",
                  "EQUIPO_RESPALDO_ENVIADO",
                  "EQUIPO_RESPALDO_DESPACHADO",
                  "EQUIPO_RESPALDO_RECIBIDO",
                  "EQUIPO_RESPALDO_DEVOLUCION_INICIADA",
                  "EQUIPO_RESPALDO_DEVUELTO"
                ].includes(item.accion)
            )
            .map(item => ({
              id:
                `historial-${item.id}`,

              origen:
                ["EQUIPO_RESPALDO_RECIBIDO", "EQUIPO_RESPALDO_DEVOLUCION_INICIADA"].includes(item.accion) ? "USUARIO" : "SOPORTE",

              tipo:
                item.accion,

              usuario:
                item.usuario ||
                "Soporte IT",

              mensaje:
                item.detalle ||
                "Sin detalle registrado.",

              fecha:
                item.created_at ||
                null
            }))
        : [];

    const comentarios =
      Array.isArray(
        datosComentarios.comentarios
      )
        ? datosComentarios.comentarios
            .filter(item =>
              [
                "USUARIO",
                "SOPORTE",
                "NO_CONFORMIDAD"
              ].includes(
                String(
                  item.tipo || ""
                ).toUpperCase()
              )
            )
            .map(item => {
              const tipo =
                String(
                  item.tipo || ""
                ).toUpperCase();

              const esSoporte =
                tipo === "SOPORTE";

              return {
                id:
                  `comentario-${item.id}`,

                origen:
                  esSoporte
                    ? "SOPORTE"
                    : "USUARIO",

                tipo,

                usuario:
                  item.usuario ||
                  (
                    esSoporte
                      ? "Soporte IT"
                      : "Usuario"
                  ),

                mensaje:
                  item.comentario ||
                  "Sin mensaje registrado.",

                fecha:
                  item.created_at ||
                  null
              };
            })
        : [];

    const conversacion = [
      ...respuestasSoporte,
      ...comentarios
    ].sort(
      (
        mensajeA,
        mensajeB
      ) => {
        const fechaA =
          new Date(
            mensajeA.fecha || 0
          ).getTime();

        const fechaB =
          new Date(
            mensajeB.fecha || 0
          ).getTime();

        if (fechaA !== fechaB) {
          return fechaA - fechaB;
        }

        return String(
          mensajeA.id
        ).localeCompare(
          String(mensajeB.id)
        );
      }
    );

    lista.innerHTML = "";

    if (
      conversacion.length === 0
    ) {
      lista.innerHTML = `
        <p>
          No hay mensajes registrados.
        </p>
      `;

      return;
    }

    conversacion.forEach(
      mensaje => {
        const esSoporte =
          mensaje.origen ===
          "SOPORTE";

        const esNoConformidad =
          mensaje.tipo ===
          "NO_CONFORMIDAD";

        const esEventoEquipo = [
          "EQUIPO_RESPALDO_ENVIADO", "EQUIPO_RESPALDO_DESPACHADO",
          "EQUIPO_RESPALDO_RECIBIDO", "EQUIPO_RESPALDO_DEVOLUCION_INICIADA",
          "EQUIPO_RESPALDO_DEVUELTO"
        ].includes(mensaje.tipo);

        const bloque =
          document.createElement(
            "article"
          );

        bloque.className = [
          "mensaje-conversacion",

          esEventoEquipo ? "mensaje-conversacion-evento" : esSoporte
            ? "mensaje-conversacion-soporte"
            : "mensaje-conversacion-usuario",

          esNoConformidad
            ? "mensaje-conversacion-no-conforme"
            : ""
        ]
          .filter(Boolean)
          .join(" ");

        const encabezado =
          document.createElement(
            "div"
          );

        encabezado.className =
          "mensaje-conversacion-header";

        const autor =
          document.createElement(
            "strong"
          );

        if (esNoConformidad) {
          autor.textContent =
            `Usuario · ${mensaje.usuario} · No conforme`;
        } else if (esEventoEquipo) {
          autor.textContent = "Movimiento de equipo";
        } else if (esSoporte) {
          autor.textContent =
            `Soporte · ${mensaje.usuario}`;
        } else {
          autor.textContent =
            `Usuario · ${mensaje.usuario}`;
        }

        const fecha =
          document.createElement(
            "small"
          );

        fecha.textContent =
          mensaje.fecha
            ? new Date(
                mensaje.fecha
              ).toLocaleString(
                "es-PY"
              )
            : "";

        const texto =
          document.createElement(
            "p"
          );

        texto.textContent =
          mensaje.mensaje;

        encabezado.appendChild(
          autor
        );

        encabezado.appendChild(
          fecha
        );

        bloque.appendChild(
          encabezado
        );

        bloque.appendChild(
          texto
        );

        if (esEventoEquipo) {
          const registro = document.createElement("small");
          registro.className = "evento-registro";
          registro.textContent = `Registrado por ${mensaje.usuario} · ${fecha.textContent}`;
          fecha.remove();
          bloque.appendChild(registro);
        }

        lista.appendChild(
          bloque
        );
      }
    );

    if (contextoDetalleTicket) {
      const contenido = document.querySelector("#modalDetalleTicket .modal-contenido");
      contenido.scrollTop = contenido.scrollHeight;
    }
  } catch (error) {
    console.error(
      "Error al cargar la conversación:",
      error
    );

    lista.innerHTML = `
      <p>
        No fue posible cargar la conversación del ticket.
      </p>
    `;
  }
}

async function agregarComentarioTicket() {
  const ticketId =
    Number(
      ticketDetalleSeleccionadoId
    );

  const campo =
    document.getElementById(
      "nuevoComentarioTicket"
    );

  const boton =
    document.getElementById(
      "btnAgregarComentario"
    );

  const comentario =
    campo?.value.trim();

  if (!ticketId) {
    alert(
      "No se pudo identificar el ticket."
    );

    return;
  }

  if (!comentario) {
    alert(
      "Escriba un mensaje antes de continuar."
    );

    campo?.focus();

    return;
  }

  try {
    if (boton) {
      boton.disabled = true;
      boton.textContent =
        "Enviando...";
    }

    const respuesta = await fetch(
      `/api/tickets/${ticketId}/comentarios`,
      {
        method: "POST",

        headers: {
          "Content-Type":
            "application/json"
        },

        credentials:
          "same-origin",

        body: JSON.stringify({
          comentario
        })
      }
    );

    const datos =
      await obtenerRespuestaJson(
        respuesta
      );

    if (respuesta.status === 401) {
      window.location.href =
        "login.html";

      return;
    }

    if (!respuesta.ok) {
      throw new Error(
        datos.error ||
        "No fue posible registrar el comentario."
      );
    }

    campo.value = "";

    await cargarConversacionTicket(
      ticketId
    );
  } catch (error) {
    console.error(
      "Error al registrar comentario:",
      error
    );

    alert(error.message);
  } finally {
    if (boton) {
      boton.disabled = false;
      boton.textContent =
        "Enviar mensaje";
    }
  }
}

function cerrarDetalleTicket() {
  if (contextoDetalleTicket) {
    const contexto = contextoDetalleTicket;
    contextoDetalleTicket = null;
    document.body.style.overflow = contexto.overflow;
    document.documentElement.style.overflow = contexto.overflowRaiz;
    contexto.fondo.forEach(([n, inert]) => { n.inert = inert; });
    const destino = contexto.origen?.isConnected && contexto.origen !== document.body
      ? contexto.origen : document.querySelector("#listaTickets .btn-ver-detalle") || document.getElementById("asistenciaEn");
    destino?.focus({ preventScroll: true });
  }
  const modal =
    document.getElementById(
      "modalDetalleTicket"
    );

  if (modal) {
    modal.style.display =
      "none";
  }

  document.getElementById(
    "detalleTicketId"
  ).textContent = "";

  document.getElementById(
    "detalleTicketCreador"
  ).textContent = "";

  document.getElementById(
    "detalleTicketTipoDependencia"
  ).textContent = "";

  document.getElementById(
    "detalleTicketDependencia"
  ).textContent = "";

  document.getElementById(
    "detalleTicketAsistenciaEn"
  ).textContent = "";

  document.getElementById(
    "detalleTicketEquipo"
  ).textContent = "";

  document.getElementById(
    "detalleLabelCodigoReferencia"
  ).textContent = "Código:";

  document.getElementById(
    "detalleTicketBienUso"
  ).textContent = "";

  document.getElementById(
    "detalleTicketEstado"
  ).innerHTML = "";

  document.getElementById(
    "detalleTicketFecha"
  ).textContent = "";

  document.getElementById(
    "detalleTicketDescripcion"
  ).textContent = "";

  const acciones =
    document.getElementById(
      "accionesDetalleTicket"
    );

  const listaConversacion =
    document.getElementById(
      "listaConversacionTicket"
    );

  const campoUnico =
    document.getElementById(
      "nuevoComentarioTicket"
    );

  const ayudaCampo =
    document.getElementById(
      "ayudaComentarioTicket"
    );

  if (acciones) {
    acciones.innerHTML = "";
  }

  if (listaConversacion) {
    listaConversacion.innerHTML = `
      <p>
        No hay mensajes registrados.
      </p>
    `;
  }

  if (campoUnico) {
    campoUnico.value = "";
    campoUnico.placeholder =
      "Escriba un mensaje para Soporte IT...";
  }

  if (ayudaCampo) {
    ayudaCampo.textContent =
      "Use este único campo para enviar un mensaje, confirmar la solución o indicar una no conformidad.";
  }

  const bloqueDetalleCreacionUsuario =
    document.getElementById(
      "bloqueDetalleCreacionUsuario"
    );

  const detalleCiNuevoUsuario =
    document.getElementById(
      "detalleCiNuevoUsuario"
    );

  const detalleNombreNuevoUsuario =
    document.getElementById(
      "detalleNombreNuevoUsuario"
    );

  const detalleDepartamentoNuevoUsuario =
    document.getElementById(
      "detalleDepartamentoNuevoUsuario"
    );

  const detalleCargoNuevoUsuario =
    document.getElementById(
      "detalleCargoNuevoUsuario"
    );

  if (bloqueDetalleCreacionUsuario) {
    bloqueDetalleCreacionUsuario.style.display =
      "none";
  }

  if (detalleCiNuevoUsuario) {
    detalleCiNuevoUsuario.textContent =
      "";
  }

  if (detalleNombreNuevoUsuario) {
    detalleNombreNuevoUsuario.textContent =
      "";
  }

  if (detalleDepartamentoNuevoUsuario) {
    detalleDepartamentoNuevoUsuario.textContent =
      "";
  }

  if (detalleCargoNuevoUsuario) {
    detalleCargoNuevoUsuario.textContent =
      "";
  }

  ticketDetalleSeleccionadoId =
    null;
}

/* =========================
   CONFORMIDAD / NO CONFORMIDAD
========================= */

async function confirmarConformidadDetalle() {
  const ticketId =
    Number(
      ticketDetalleSeleccionadoId
    );

  const campoUnico =
    document.getElementById(
      "nuevoComentarioTicket"
    );

  if (!ticketId) {
    alert(
      "No hay ticket seleccionado."
    );

    return;
  }

  const observacionConforme =
    campoUnico?.value.trim() ||
    "";

  try {
    const respuesta = await fetch(
      `/api/tickets/${ticketId}/conformidad`,
      {
        method: "PATCH",

        headers: {
          "Content-Type":
            "application/json"
        },

        credentials:
          "same-origin",

        body: JSON.stringify({
          observacionConforme
        })
      }
    );

    const datos =
      await obtenerRespuestaJson(
        respuesta
      );

    if (respuesta.status === 401) {
      window.location.href =
        "login.html";

      return;
    }

    if (!respuesta.ok) {
      throw new Error(
        datos.error ||
        "No fue posible registrar la conformidad."
      );
    }

    if (campoUnico) {
      campoUnico.value = "";
    }

    cerrarDetalleTicket();
    await cargarTickets();
  } catch (error) {
    console.error(
      "Error al registrar la conformidad:",
      error
    );

    alert(error.message);
  }
}

async function marcarNoConformeDetalle() {
  const ticketId =
    Number(
      ticketDetalleSeleccionadoId
    );

  const campoUnico =
    document.getElementById(
      "nuevoComentarioTicket"
    );

  if (!ticketId) {
    alert(
      "No hay ticket seleccionado."
    );

    return;
  }

  const comentario =
    campoUnico?.value.trim() ||
    "";

  if (!comentario) {
    alert(
      "Debe ingresar el motivo de no conformidad."
    );

    campoUnico?.focus();

    return;
  }

  try {
    const respuesta = await fetch(
      `/api/tickets/${ticketId}/comentarios`,
      {
        method: "POST",

        headers: {
          "Content-Type":
            "application/json"
        },

        credentials:
          "same-origin",

        body: JSON.stringify({
          comentario,
          tipo: "NO_CONFORMIDAD"
        })
      }
    );

    const datos =
      await obtenerRespuestaJson(
        respuesta
      );

    if (respuesta.status === 401) {
      window.location.href =
        "login.html";

      return;
    }

    if (!respuesta.ok) {
      throw new Error(
        datos.error ||
        "No fue posible registrar la no conformidad."
      );
    }

    if (campoUnico) {
      campoUnico.value = "";
    }

    cerrarDetalleTicket();
    await cargarTickets();
  } catch (error) {
    console.error(
      "Error al registrar la no conformidad:",
      error
    );

    alert(error.message);
  }
}

/* =========================
   INICIO
========================= */

window.addEventListener(
  "load",
  async () => {
    const sesionValida =
      await validarSesionUsuarioBackend();

    if (!sesionValida) {
      return;
    }

    mostrarDependenciaUsuario();

    try {
      await cargarBienesUsoDesdeApi();
    } catch (error) {
      console.error(
        "Error al cargar bienes de uso:",
        error
      );
      alert(error.message);
    }

    await cargarTickets();
  }
);
