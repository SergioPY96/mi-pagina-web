let bienSeleccionadoId = null;

function obtenerBienesUso() {
  return JSON.parse(localStorage.getItem("bienesUso")) || [];
}

function guardarBienesUso(bienes) {
  localStorage.setItem("bienesUso", JSON.stringify(bienes));
}

function obtenerSiguienteBienId() {
  let ultimoId = parseInt(localStorage.getItem("ultimoBienUsoId")) || 0;
  ultimoId++;

  localStorage.setItem("ultimoBienUsoId", ultimoId);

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

function volverTickets() {
  window.location.href = "tickets.html";
}

function mostrarUsuario() {
  const usuario = localStorage.getItem("usuarioActivo");
  document.getElementById("usuarioLogueado").textContent = usuario || "Usuario";
}

function limpiarFormulario() {
  document.getElementById("codigoBien").value = "";
  document.getElementById("tipoEquipo").value = "";
  document.getElementById("marca").value = "";
  document.getElementById("modelo").value = "";
  document.getElementById("serie").value = "";
  document.getElementById("observacion").value = "";
}

function guardarBienUso() {
  const codigoBien = document.getElementById("codigoBien").value.trim();
  const tipoEquipo = document.getElementById("tipoEquipo").value;
  const marca = document.getElementById("marca").value.trim();
  const modelo = document.getElementById("modelo").value.trim();
  const serie = document.getElementById("serie").value.trim();
  const observacion = document.getElementById("observacion").value.trim();
  const usuario = localStorage.getItem("usuarioActivo");

  if (!codigoBien || !tipoEquipo || !marca || !modelo || !serie) {
    alert("Completa todos los campos obligatorios.");
    return;
  }

  const bienes = obtenerBienesUso();

  const existeCodigo = bienes.some(item =>
    String(item.codigoBien).toLowerCase() === codigoBien.toLowerCase()
  );

  if (existeCodigo) {
    const confirmar = confirm(
      "Ya existe un registro con este código de bien de uso. ¿Deseas registrarlo de todas formas?"
    );

    if (!confirmar) return;
  }

  const fechaActual = new Date();

  bienes.push({
    id: obtenerSiguienteBienId(),
    usuario,
    codigoBien,
    tipoEquipo,
    marca,
    modelo,
    serie,
    observacion,
    fecha: fechaActual.toLocaleString("es-PY"),
    fechaISO: fechaActual.toISOString()
  });

  guardarBienesUso(bienes);
  limpiarFormulario();
  cargarBienesUso();

  alert("Registro guardado correctamente.");
}

function obtenerBienesUsuario() {
  const usuario = localStorage.getItem("usuarioActivo");

  return obtenerBienesUso()
    .filter(item => item.usuario === usuario)
    .sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
}

function cargarBienesUso() {
  const tabla = document.getElementById("tablaBienesUso");
  const bienes = obtenerBienesUsuario();

  if (bienes.length === 0) {
    tabla.innerHTML = `
      <tr>
        <td colspan="2" class="sin-registros">
          No hay equipos registrados.
        </td>
      </tr>
    `;
    return;
  }

  tabla.innerHTML = "";

  bienes.forEach(item => {
    tabla.innerHTML += `
      <tr>
        <td class="codigo-bien-listado">${escaparHTML(item.codigoBien)}</td>
        <td>
          <button class="btn-ver" onclick="abrirDetalle(${Number(item.id)})">
            Ver detalle
          </button>
        </td>
      </tr>
    `;
  });
}

function abrirDetalle(id) {
  bienSeleccionadoId = id;

  const bienes = obtenerBienesUso();
  const item = bienes.find(x => Number(x.id) === Number(id));

  if (!item) return;

  document.getElementById("detalleCodigo").textContent = item.codigoBien || "-";
  document.getElementById("detalleTipo").textContent = item.tipoEquipo || "-";
  document.getElementById("detalleMarca").textContent = item.marca || "-";
  document.getElementById("detalleModelo").textContent = item.modelo || "-";
  document.getElementById("detalleSerie").textContent = item.serie || "-";
  document.getElementById("detalleUsuario").textContent = item.usuario || "-";
  document.getElementById("detalleFecha").textContent = item.fecha || "-";
  document.getElementById("detalleObservacion").textContent =
    item.observacion || "Sin observación registrada.";

  document.getElementById("modalDetalle").style.display = "flex";
}

function cerrarModalDetalle() {
  document.getElementById("modalDetalle").style.display = "none";

  document.getElementById("detalleCodigo").textContent = "";
  document.getElementById("detalleTipo").textContent = "";
  document.getElementById("detalleMarca").textContent = "";
  document.getElementById("detalleModelo").textContent = "";
  document.getElementById("detalleSerie").textContent = "";
  document.getElementById("detalleUsuario").textContent = "";
  document.getElementById("detalleFecha").textContent = "";
  document.getElementById("detalleObservacion").textContent = "";

  bienSeleccionadoId = null;
}

window.onload = () => {
  mostrarUsuario();
  cargarBienesUso();
};