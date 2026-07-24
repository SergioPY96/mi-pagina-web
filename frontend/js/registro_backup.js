const CLAVE_EQUIPOS = "equiposRespaldo";
const CLAVE_ULTIMO_ID = "ultimoEquipoRespaldoId";
const UBICACION_SOPORTE = "Oficina Central - Soporte IT";

let equipoHistorialActualId = null;

function obtenerEquiposBackup() {
  try {
    const datos = JSON.parse(
      localStorage.getItem(CLAVE_EQUIPOS)
    );

    return Array.isArray(datos) ? datos : [];
  } catch {
    return [];
  }
}

function guardarEquiposBackup(equipos) {
  localStorage.setItem(
    CLAVE_EQUIPOS,
    JSON.stringify(equipos)
  );
}

function obtenerSiguienteIdEquipo() {
  const ultimoId =
    Number(localStorage.getItem(CLAVE_ULTIMO_ID)) || 0;

  const nuevoId = ultimoId + 1;

  localStorage.setItem(
    CLAVE_ULTIMO_ID,
    String(nuevoId)
  );

  return nuevoId;
}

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

function obtenerUsuarioActual() {
  const usuarioBackend = window.usuarioSesion;

  if (usuarioBackend) {
    return {
      identificador:
        usuarioBackend.cedula ||
        usuarioBackend.id ||
        "SOPORTE_IT",
      nombre:
        usuarioBackend.nombreCompleto ||
        usuarioBackend.nombre ||
        "Soporte IT"
    };
  }

  return {
    identificador:
      localStorage.getItem("soporteActivo") ||
      "SOPORTE_IT",
    nombre:
      localStorage.getItem("soporteNombreActivo") ||
      "Soporte IT"
  };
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

function generarOpcionesSucursales() {
  let opciones =
    '<option value="">Seleccionar sucursal</option>';

  for (let numero = 1; numero <= 100; numero++) {
    const sucursal = String(numero).padStart(2, "0");

    opciones += `
      <option value="Sucursal ${sucursal}">
        Sucursal ${sucursal}
      </option>
    `;
  }

  return opciones;
}

function generarOpcionesOficina() {
  return `
    <option value="">Seleccionar oficina o área</option>
    <option value="Soporte IT">Soporte IT</option>
    <option value="Administración">Administración</option>
    <option value="Gerencia">Gerencia</option>
    <option value="Depósito Central">Depósito Central</option>
    <option value="Sistemas">Sistemas</option>
    <option value="Auditoría">Auditoría</option>
    <option value="Marketing">Marketing</option>
    <option value="Oficina Central">Oficina Central</option>
  `;
}

function controlarDestinoBackup() {
  const tipoDestino =
    document.getElementById(
      "tipoDependenciaDestino"
    )?.value || "";

  const etiqueta =
    document.getElementById("labelDestinoBackup");

  const destino =
    document.getElementById("dependenciaDestino");

  if (!etiqueta || !destino) return;

  if (tipoDestino === "Sucursal") {
    etiqueta.textContent = "Sucursal destino *";
    destino.innerHTML = generarOpcionesSucursales();
    return;
  }

  if (tipoDestino === "Oficina Central") {
    etiqueta.textContent = "Oficina / Área destino *";
    destino.innerHTML = generarOpcionesOficina();
    return;
  }

  etiqueta.textContent = "Destino *";
  destino.innerHTML = `
    <option value="">
      Seleccione primero el tipo de destino
    </option>
  `;
}

function obtenerDestinoVisible(tipo, dependencia) {
  if (tipo === "Oficina Central") {
    return `Oficina Central - ${dependencia}`;
  }

  return dependencia;
}

function limpiarFormularioEquipo() {
  document.getElementById("codigoBienUso").value = "";
  document.getElementById("tipoEquipo").value = "";
  document.getElementById("marcaEquipo").value = "";
  document.getElementById("modeloEquipo").value = "";
  document.getElementById("numeroSerie").value = "";
  document.getElementById("estadoFisico").value = "";
  document.getElementById("observacionRegistro").value = "";
}

function existeCodigoBienUso(codigo) {
  const codigoNormalizado = normalizarTexto(codigo);

  return obtenerEquiposBackup().some(
    equipo =>
      normalizarTexto(equipo.codigoBienUso) ===
      codigoNormalizado
  );
}

function registrarEquipoBackup() {
  const codigoBienUso =
    document.getElementById(
      "codigoBienUso"
    ).value.trim();

  const tipoEquipo =
    document.getElementById("tipoEquipo").value;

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
    document.getElementById("estadoFisico").value;

  const observacion =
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

  if (existeCodigoBienUso(codigoBienUso)) {
    alert(
      "Ya existe un equipo registrado con este código de bien de uso."
    );
    return;
  }

  const usuario = obtenerUsuarioActual();
  const fecha = new Date();

  const equipo = {
    id: obtenerSiguienteIdEquipo(),
    codigoBienUso,
    tipoEquipo,
    marcaEquipo,
    modeloEquipo,
    numeroSerie,
    estadoFisico,

    estado: "Disponible",
    ubicacionActual: UBICACION_SOPORTE,

    observacionRegistro: observacion,

    fechaRegistro:
      fecha.toLocaleString("es-PY"),
    fechaRegistroISO:
      fecha.toISOString(),

    registradoPor: usuario.identificador,
    registradoPorNombre: usuario.nombre,

    ultimoMovimiento:
      fecha.toLocaleString("es-PY"),

    tipoDependenciaDestino: "",
    dependenciaDestino: "",
    ticketRelacionado: "",
    recibidoPor: "",
    motivoEnvio: "",
    observacionEnvio: "",

    historialMovimientos: [
      {
        tipo: "Registro",
        estadoAnterior: "",
        estadoNuevo: "Disponible",
        ubicacionAnterior: "",
        ubicacionNueva: UBICACION_SOPORTE,
        fecha: fecha.toLocaleString("es-PY"),
        fechaISO: fecha.toISOString(),
        usuario: usuario.identificador,
        nombre: usuario.nombre,
        observacion:
          observacion ||
          "Equipo incorporado al inventario de Soporte IT."
      }
    ]
  };

  const equipos = obtenerEquiposBackup();
  equipos.push(equipo);

  guardarEquiposBackup(equipos);
  limpiarFormularioEquipo();
  cargarInventarioBackup();

  alert(
    "Equipo registrado correctamente como disponible."
  );
}

function badgeEstadoBackup(estado) {
  const estadoSeguro = escaparHTML(estado || "-");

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
      ${estadoSeguro}
    </span>
  `;
}

function actualizarResumenBackup(equipos) {
  const resumen =
    document.getElementById("resumenBackup");

  if (!resumen) return;

  const disponible = equipos.filter(
    equipo => equipo.estado === "Disponible"
  ).length;

  const enviados = equipos.filter(
    equipo => equipo.estado === "Enviado"
  ).length;

  const reparacion = equipos.filter(
    equipo => equipo.estado === "En reparación"
  ).length;

  const bajas = equipos.filter(
    equipo => equipo.estado === "Baja"
  ).length;

  resumen.innerHTML = `
    <div class="resumen-item-backup">
      <span>Disponibles</span>
      <strong>${disponible}</strong>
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

function cargarInventarioBackup() {
  const cuerpoTabla =
    document.querySelector("#tablaBackup tbody");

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

  const todosLosEquipos = obtenerEquiposBackup()
    .sort(
      (a, b) =>
        Number(b.id || 0) - Number(a.id || 0)
    );

  actualizarResumenBackup(todosLosEquipos);

  let equipos = [...todosLosEquipos];

  if (estadoFiltro) {
    equipos = equipos.filter(
      equipo => equipo.estado === estadoFiltro
    );
  }

  if (tipoFiltro) {
    equipos = equipos.filter(
      equipo => equipo.tipoEquipo === tipoFiltro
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
        <td colspan="8" class="sin-registros">
          No hay equipos de respaldo registrados.
        </td>
      </tr>
    `;
    return;
  }

  equipos.forEach(equipo => {
    const fila = cuerpoTabla.insertRow();

    fila.insertCell(0).textContent =
      `#${equipo.id || "-"}`;

    fila.insertCell(1).textContent =
      equipo.codigoBienUso || "-";

    fila.insertCell(2).textContent =
      equipo.tipoEquipo || "-";

    fila.insertCell(3).textContent =
      `${equipo.marcaEquipo || ""} ${equipo.modeloEquipo || ""}`.trim() ||
      "-";

    fila.insertCell(4).textContent =
      equipo.ubicacionActual || "-";

    fila.insertCell(5).innerHTML =
      badgeEstadoBackup(equipo.estado);

    fila.insertCell(6).textContent =
      equipo.ultimoMovimiento || "-";

    const acciones = fila.insertCell(7);

    let botonEnvio = "";

    if (
      equipo.estado === "Disponible" ||
      equipo.estado === "Enviado"
    ) {
      botonEnvio = `
        <button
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

    if (equipo.estado !== "Baja") {
      botonEstado = `
        <button
          class="btn-estado-backup"
          onclick="abrirModalCambioEstado(${Number(equipo.id)})">
          Cambiar estado
        </button>
      `;
    }

    acciones.innerHTML = `
      <button
        class="btn-detalle-backup"
        onclick="abrirModalDetalleBackup(${Number(equipo.id)})">
        Ver detalle
      </button>

      <button
        class="btn-detalle-backup"
        onclick="abrirModalHistorialBackup(${Number(equipo.id)})">
        Historial
      </button>

      ${botonEnvio}
      ${botonEstado}
    `;
  });
}

function buscarEquipoPorId(id) {
  return obtenerEquiposBackup().find(
    equipo => Number(equipo.id) === Number(id)
  );
}

function limpiarFormularioEnvio() {
  document.getElementById("equipoEnvioId").value = "";
  document.getElementById("equipoEnvioResumen").textContent = "-";
  document.getElementById("tipoDependenciaDestino").value = "";
  document.getElementById("dependenciaDestino").innerHTML = `
    <option value="">
      Seleccione primero el tipo de destino
    </option>
  `;
  document.getElementById("labelDestinoBackup").textContent =
    "Destino *";
  document.getElementById("ticketRelacionado").value = "";
  document.getElementById("recibidoPor").value = "";
  document.getElementById("motivoEnvio").value = "";
  document.getElementById("observacionEnvio").value = "";
}

function abrirModalEnvioBackup(id) {
  const equipo = buscarEquipoPorId(id);

  if (!equipo) return;

  if (
    equipo.estado === "Baja" ||
    equipo.estado === "En reparación"
  ) {
    alert(
      "El equipo no está disponible para envío en su estado actual."
    );
    return;
  }

  limpiarFormularioEnvio();

  document.getElementById("equipoEnvioId").value =
    equipo.id;

  document.getElementById(
    "equipoEnvioResumen"
  ).textContent =
    `${equipo.codigoBienUso} - ${equipo.tipoEquipo} - ${equipo.marcaEquipo} ${equipo.modeloEquipo}`;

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
      : "Seleccione el destino y los datos de recepción.";

  document.getElementById(
    "modalEnvioBackup"
  ).classList.add("activo");
}

function cerrarModalEnvioBackup() {
  document.getElementById(
    "modalEnvioBackup"
  ).classList.remove("activo");

  limpiarFormularioEnvio();
}

function normalizarTicketRelacionado(valor) {
  return String(valor || "")
    .trim()
    .replace(/^#/, "")
    .trim();
}

function guardarEnvioEquipo() {
  const id =
    document.getElementById("equipoEnvioId").value;

  const tipoDestino =
    document.getElementById(
      "tipoDependenciaDestino"
    ).value;

  const dependencia =
    document.getElementById(
      "dependenciaDestino"
    ).value;

  const ticketRelacionado =
    normalizarTicketRelacionado(
      document.getElementById(
        "ticketRelacionado"
      ).value
    );

  const recibidoPor =
    document.getElementById(
      "recibidoPor"
    ).value.trim();

  const motivo =
    document.getElementById(
      "motivoEnvio"
    ).value.trim();

  const observacion =
    document.getElementById(
      "observacionEnvio"
    ).value.trim();

  if (
    !id ||
    !tipoDestino ||
    !dependencia ||
    !recibidoPor ||
    !motivo
  ) {
    alert(
      "Completa el destino, recibido por y motivo del envío."
    );
    return;
  }

  const destinoVisible =
    obtenerDestinoVisible(
      tipoDestino,
      dependencia
    );

  const usuario = obtenerUsuarioActual();
  const fecha = new Date();

  let equipos = obtenerEquiposBackup();

  equipos = equipos.map(equipo => {
    if (Number(equipo.id) !== Number(id)) {
      return equipo;
    }

    const estadoAnterior = equipo.estado;
    const ubicacionAnterior =
      equipo.ubicacionActual;

    equipo.estado = "Enviado";
    equipo.ubicacionActual = destinoVisible;
    equipo.tipoDependenciaDestino =
      tipoDestino;
    equipo.dependenciaDestino =
      dependencia;
    equipo.ticketRelacionado =
      ticketRelacionado;
    equipo.recibidoPor = recibidoPor;
    equipo.motivoEnvio = motivo;
    equipo.observacionEnvio = observacion;
    equipo.ultimoMovimiento =
      fecha.toLocaleString("es-PY");

    if (!Array.isArray(equipo.historialMovimientos)) {
      equipo.historialMovimientos = [];
    }

    equipo.historialMovimientos.push({
      tipo:
        estadoAnterior === "Enviado"
          ? "Transferencia"
          : "Envío",
      estadoAnterior,
      estadoNuevo: "Enviado",
      ubicacionAnterior,
      ubicacionNueva: destinoVisible,
      fecha: fecha.toLocaleString("es-PY"),
      fechaISO: fecha.toISOString(),
      usuario: usuario.identificador,
      nombre: usuario.nombre,
      ticketRelacionado,
      recibidoPor,
      motivo,
      observacion:
        observacion ||
        `Equipo enviado a ${destinoVisible}.`
    });

    return equipo;
  });

  guardarEquiposBackup(equipos);
  cerrarModalEnvioBackup();
  cerrarModalDetalleBackup();
  cargarInventarioBackup();

  alert(
    "Movimiento del equipo registrado correctamente."
  );
}

function abrirModalHistorialBackup(id) {
  const equipo = buscarEquipoPorId(id);

  if (!equipo) return;

  equipoHistorialActualId = Number(equipo.id);

  const buscador =
    document.getElementById("busquedaHistorialBackup");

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
    `${equipo.tipoEquipo || "Equipo"} · ` +
    `${equipo.marcaEquipo || ""} ` +
    `${equipo.modeloEquipo || ""}`.trim();

  mostrarHistorialMovimientos(equipo);

  document.getElementById(
    "modalHistorialBackup"
  ).classList.add("activo");
}

function cerrarModalHistorialBackup() {
  document.getElementById(
    "modalHistorialBackup"
  )?.classList.remove("activo");

  equipoHistorialActualId = null;

  const buscador =
    document.getElementById("busquedaHistorialBackup");

  if (buscador) {
    buscador.value = "";
  }
}

function abrirModalDetalleBackup(id) {
  const equipo = buscarEquipoPorId(id);

  if (!equipo) return;

  document.getElementById(
    "detalleId"
  ).textContent = `#${equipo.id || "-"}`;

  document.getElementById(
    "detalleEstado"
  ).innerHTML = badgeEstadoBackup(equipo.estado);

  document.getElementById(
    "detalleCodigoBienUso"
  ).textContent = equipo.codigoBienUso || "-";

  document.getElementById(
    "detalleTipoEquipo"
  ).textContent = equipo.tipoEquipo || "-";

  document.getElementById(
    "detalleMarcaModelo"
  ).textContent =
    `${equipo.marcaEquipo || ""} ${equipo.modeloEquipo || ""}`.trim() ||
    "-";

  document.getElementById(
    "detalleNumeroSerie"
  ).textContent = equipo.numeroSerie || "-";

  document.getElementById(
    "detalleEstadoFisico"
  ).textContent = equipo.estadoFisico || "-";

  document.getElementById(
    "detalleUbicacionActual"
  ).textContent =
    equipo.ubicacionActual || "-";

  document.getElementById(
    "detalleFechaRegistro"
  ).textContent =
    equipo.fechaRegistro || "-";

  document.getElementById(
    "detalleRegistradoPor"
  ).textContent =
    equipo.registradoPorNombre ||
    equipo.registradoPor ||
    "-";

  document.getElementById(
    "detalleObservacion"
  ).textContent =
    equipo.observacionRegistro ||
    "Sin observación.";

  const acciones =
    document.getElementById(
      "accionesDetalleBackup"
    );

  let botones = "";

  if (
    equipo.estado === "Disponible" ||
    equipo.estado === "Enviado"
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

  if (equipo.estado !== "Baja") {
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

function filtrarHistorialBackup() {
  if (!equipoHistorialActualId) return;

  const equipo =
    buscarEquipoPorId(equipoHistorialActualId);

  if (!equipo) return;

  const filtro =
    document.getElementById(
      "busquedaHistorialBackup"
    )?.value || "";

  mostrarHistorialMovimientos(equipo, filtro);
}

function mostrarHistorialMovimientos(equipo, filtro = "") {
  const bloque =
    document.getElementById(
      "bloqueHistorialEstados"
    );

  const contenedor =
    document.getElementById(
      "detalleHistorialEstados"
    );

  const historial =
    Array.isArray(equipo.historialMovimientos)
      ? equipo.historialMovimientos
      : [];

  if (historial.length === 0) {
    bloque.style.display = "none";
    contenedor.innerHTML = "";
    return;
  }

  bloque.style.display = "block";

  const filtroNormalizado =
    normalizarTexto(filtro);

  const historialFiltrado =
    filtroNormalizado
      ? historial.filter(movimiento => {
          const texto = normalizarTexto(`
            ${movimiento.tipo || ""}
            ${movimiento.estadoAnterior || ""}
            ${movimiento.estadoNuevo || ""}
            ${movimiento.ubicacionAnterior || ""}
            ${movimiento.ubicacionNueva || ""}
            ${movimiento.ticketRelacionado || ""}
            ${movimiento.recibidoPor || ""}
            ${movimiento.usuario || ""}
            ${movimiento.nombre || ""}
            ${movimiento.fecha || ""}
            ${movimiento.motivo || ""}
            ${movimiento.observacion || ""}
          `);

          return texto.includes(filtroNormalizado);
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

  contenedor.innerHTML = [...historialFiltrado]
    .reverse()
    .map(movimiento => {
      const usuario =
        movimiento.nombre ||
        movimiento.usuario ||
        "-";

      const cambioUbicacion =
        movimiento.ubicacionNueva
          ? `
            <span>
              ${escaparHTML(
                movimiento.ubicacionAnterior || "Sin ubicación"
              )}
              →
              ${escaparHTML(
                movimiento.ubicacionNueva
              )}
            </span>
          `
          : "";

      const ticket =
        movimiento.ticketRelacionado
          ? `
            <small>
              Ticket: ${escaparHTML(
                movimiento.ticketRelacionado
              )}
            </small>
          `
          : "";

      const receptor =
        movimiento.recibidoPor
          ? `
            <small>
              Recibido por: ${escaparHTML(
                movimiento.recibidoPor
              )}
            </small>
          `
          : "";

      return `
        <div class="historial-item-backup">

          <strong>
            ${escaparHTML(
              movimiento.tipo || "Movimiento"
            )}
            ·
            ${escaparHTML(
              movimiento.estadoAnterior || "Inicio"
            )}
            →
            ${escaparHTML(
              movimiento.estadoNuevo || "-"
            )}
          </strong>

          ${cambioUbicacion}

          <span>
            ${escaparHTML(
              movimiento.motivo ||
              movimiento.observacion ||
              "-"
            )}
          </span>

          ${ticket}
          ${receptor}

          <small>
            ${escaparHTML(movimiento.fecha || "")}
          </small>

          <small>
            Usuario: ${escaparHTML(usuario)}
          </small>

        </div>
      `;
    })
    .join("");
}

function abrirModalCambioEstado(id) {
  const equipo = buscarEquipoPorId(id);

  if (!equipo || equipo.estado === "Baja") return;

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

  document.getElementById(
    "modalCambioEstadoBackup"
  ).classList.add("activo");
}

function cerrarModalCambioEstado() {
  document.getElementById(
    "modalCambioEstadoBackup"
  ).classList.remove("activo");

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
}

function guardarCambioEstadoBackup() {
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

  const usuario = obtenerUsuarioActual();
  const fecha = new Date();

  let equipos = obtenerEquiposBackup();

  equipos = equipos.map(equipo => {
    if (Number(equipo.id) !== Number(id)) {
      return equipo;
    }

    const estadoAnterior = equipo.estado;
    const ubicacionAnterior =
      equipo.ubicacionActual;

    let ubicacionNueva =
      equipo.ubicacionActual;

    if (nuevoEstado === "Disponible") {
      ubicacionNueva = UBICACION_SOPORTE;
    }

    if (nuevoEstado === "En reparación") {
      ubicacionNueva =
        "Oficina Central - Soporte IT / Reparación";
    }

    if (nuevoEstado === "Baja") {
      ubicacionNueva = "Baja de inventario";
    }

    equipo.estado = nuevoEstado;
    equipo.ubicacionActual = ubicacionNueva;
    equipo.ultimoMovimiento =
      fecha.toLocaleString("es-PY");

    if (!Array.isArray(equipo.historialMovimientos)) {
      equipo.historialMovimientos = [];
    }

    equipo.historialMovimientos.push({
      tipo:
        nuevoEstado === "Disponible"
          ? "Devolución"
          : "Cambio de estado",
      estadoAnterior,
      estadoNuevo: nuevoEstado,
      ubicacionAnterior,
      ubicacionNueva,
      fecha: fecha.toLocaleString("es-PY"),
      fechaISO: fecha.toISOString(),
      usuario: usuario.identificador,
      nombre: usuario.nombre,
      recibidoPor: gestionadoPor,
      observacion
    });

    return equipo;
  });

  guardarEquiposBackup(equipos);
  cerrarModalCambioEstado();
  cerrarModalDetalleBackup();
  cargarInventarioBackup();

  alert(
    "Estado del equipo actualizado correctamente."
  );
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

window.addEventListener("DOMContentLoaded", () => {
  controlarDestinoBackup();
  cargarInventarioBackup();
});
