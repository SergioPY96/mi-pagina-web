let usuarioSeleccionadoId = null;

function obtenerUsuarios() {
  return JSON.parse(localStorage.getItem("usuariosSistema")) || [];
}

function guardarUsuarios(usuarios) {
  localStorage.setItem("usuariosSistema", JSON.stringify(usuarios));
}

function obtenerSiguienteUsuarioId() {
  let ultimoId = parseInt(localStorage.getItem("ultimoUsuarioSistemaId")) || 0;
  ultimoId++;

  localStorage.setItem("ultimoUsuarioSistemaId", ultimoId);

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

function limpiarFormulario() {
  document.getElementById("usuarioEditandoId").value = "";
  document.getElementById("cedula").value = "";
  document.getElementById("nombre").value = "";
  document.getElementById("sucursal").value = "";
  document.getElementById("tipoUsuario").value = "";
  document.getElementById("password").value = "";
  document.getElementById("estado").value = "Activo";

  document.getElementById("tituloFormulario").textContent = "Nuevo usuario";
}

function cancelarEdicion() {
  limpiarFormulario();
}

function guardarUsuario() {
  const usuarioEditandoId = document.getElementById("usuarioEditandoId").value;
  const cedula = document.getElementById("cedula").value.trim();
  const nombre = document.getElementById("nombre").value.trim();
  const sucursal = document.getElementById("sucursal").value.trim();
  const tipoUsuario = document.getElementById("tipoUsuario").value;
  const password = document.getElementById("password").value.trim();
  const estado = document.getElementById("estado").value;

  if (!cedula || !nombre || !sucursal || !tipoUsuario || !password || !estado) {
    alert("Completa todos los campos.");
    return;
  }

  let usuarios = obtenerUsuarios();

  const cedulaDuplicada = usuarios.some(usuario =>
    usuario.cedula.toLowerCase() === cedula.toLowerCase() &&
    Number(usuario.id) !== Number(usuarioEditandoId)
  );

  if (cedulaDuplicada) {
    alert("Ya existe un usuario registrado con esa cédula.");
    return;
  }

  const fechaActual = new Date();

  if (usuarioEditandoId) {
    usuarios = usuarios.map(usuario => {
      if (Number(usuario.id) === Number(usuarioEditandoId)) {
        usuario.cedula = cedula;
        usuario.nombre = nombre;
        usuario.sucursal = sucursal;
        usuario.tipoUsuario = tipoUsuario;
        usuario.password = password;
        usuario.estado = estado;
        usuario.fechaModificacion = fechaActual.toLocaleString("es-PY");
      }

      return usuario;
    });

    guardarUsuarios(usuarios);
    limpiarFormulario();
    cargarUsuarios();

    alert("Usuario actualizado correctamente.");
    return;
  }

  usuarios.push({
    id: obtenerSiguienteUsuarioId(),
    cedula,
    nombre,
    sucursal,
    tipoUsuario,
    password,
    estado,
    fechaCreacion: fechaActual.toLocaleString("es-PY"),
    fechaModificacion: ""
  });

  guardarUsuarios(usuarios);
  limpiarFormulario();
  cargarUsuarios();

  alert("Usuario creado correctamente.");
}

function coincideBusqueda(usuario, busqueda) {
  const texto = normalizarTexto(busqueda);

  if (!texto) return true;

  const cedula = normalizarTexto(usuario.cedula);
  const nombre = normalizarTexto(usuario.nombre);
  const sucursal = normalizarTexto(usuario.sucursal);
  const tipoUsuario = normalizarTexto(usuario.tipoUsuario);
  const estado = normalizarTexto(usuario.estado);

  return (
    cedula.includes(texto) ||
    nombre.includes(texto) ||
    sucursal.includes(texto) ||
    tipoUsuario.includes(texto) ||
    estado.includes(texto)
  );
}

function badgeEstado(estado) {
  if (estado === "Activo") {
    return `<span class="badge badge-activo">Activo</span>`;
  }

  if (estado === "Inactivo") {
    return `<span class="badge badge-inactivo">Inactivo</span>`;
  }

  return `<span class="badge">${escaparHTML(estado || "-")}</span>`;
}

function badgeTipo(tipoUsuario) {
  if (tipoUsuario === "Soporte IT") {
    return `<span class="badge badge-soporte-it">Soporte IT</span>`;
  }

  if (tipoUsuario === "Usuario") {
    return `<span class="badge badge-usuario">Usuario</span>`;
  }

  return `<span class="badge">${escaparHTML(tipoUsuario || "-")}</span>`;
}

function cargarUsuarios() {
  const tabla = document.getElementById("tablaUsuarios");
  const busqueda = document.getElementById("busquedaUsuario")
    ? document.getElementById("busquedaUsuario").value
    : "";

  let usuarios = obtenerUsuarios();

  usuarios = usuarios
    .filter(usuario => coincideBusqueda(usuario, busqueda))
    .sort((a, b) => Number(b.id || 0) - Number(a.id || 0));

  if (usuarios.length === 0) {
    tabla.innerHTML = `
      <tr>
        <td colspan="6" class="sin-registros">
          No hay usuarios registrados.
        </td>
      </tr>
    `;
    return;
  }

  tabla.innerHTML = "";

  usuarios.forEach(usuario => {
    tabla.innerHTML += `
      <tr>
        <td>${escaparHTML(usuario.cedula)}</td>
        <td>${escaparHTML(usuario.nombre)}</td>
        <td>${escaparHTML(usuario.sucursal)}</td>
        <td>${badgeTipo(usuario.tipoUsuario)}</td>
        <td>${badgeEstado(usuario.estado)}</td>
        <td>
          <div class="acciones-tabla">
            <button class="btn-ver" onclick="abrirDetalle(${Number(usuario.id)})">Ver</button>
            <button class="btn-editar" onclick="editarUsuario(${Number(usuario.id)})">Editar</button>
            <button class="btn-estado" onclick="cambiarEstadoUsuario(${Number(usuario.id)})">
              ${usuario.estado === "Activo" ? "Inactivar" : "Activar"}
            </button>
          </div>
        </td>
      </tr>
    `;
  });
}

function editarUsuario(id) {
  const usuarios = obtenerUsuarios();
  const usuario = usuarios.find(item => Number(item.id) === Number(id));

  if (!usuario) return;

  document.getElementById("usuarioEditandoId").value = usuario.id;
  document.getElementById("cedula").value = usuario.cedula || "";
  document.getElementById("nombre").value = usuario.nombre || "";
  document.getElementById("sucursal").value = usuario.sucursal || "";
  document.getElementById("tipoUsuario").value = usuario.tipoUsuario || "";
  document.getElementById("password").value = usuario.password || "";
  document.getElementById("estado").value = usuario.estado || "Activo";

  document.getElementById("tituloFormulario").textContent = "Editar usuario";

  window.scrollTo({
    top: 0,
    behavior: "smooth"
  });
}

function cambiarEstadoUsuario(id) {
  let usuarios = obtenerUsuarios();

  usuarios = usuarios.map(usuario => {
    if (Number(usuario.id) === Number(id)) {
      usuario.estado = usuario.estado === "Activo" ? "Inactivo" : "Activo";
      usuario.fechaModificacion = new Date().toLocaleString("es-PY");
    }

    return usuario;
  });

  guardarUsuarios(usuarios);
  cargarUsuarios();
}

function abrirDetalle(id) {
  usuarioSeleccionadoId = id;

  const usuarios = obtenerUsuarios();
  const usuario = usuarios.find(item => Number(item.id) === Number(id));

  if (!usuario) return;

  document.getElementById("detalleCedula").textContent = usuario.cedula || "-";
  document.getElementById("detalleNombre").textContent = usuario.nombre || "-";
  document.getElementById("detalleSucursal").textContent = usuario.sucursal || "-";
  document.getElementById("detalleTipo").textContent = usuario.tipoUsuario || "-";
  document.getElementById("detalleEstado").textContent = usuario.estado || "-";
  document.getElementById("detalleFecha").textContent = usuario.fechaCreacion || "-";

  document.getElementById("modalDetalleUsuario").style.display = "flex";
}

function cerrarModalDetalle() {
  document.getElementById("modalDetalleUsuario").style.display = "none";

  document.getElementById("detalleCedula").textContent = "";
  document.getElementById("detalleNombre").textContent = "";
  document.getElementById("detalleSucursal").textContent = "";
  document.getElementById("detalleTipo").textContent = "";
  document.getElementById("detalleEstado").textContent = "";
  document.getElementById("detalleFecha").textContent = "";

  usuarioSeleccionadoId = null;
}

/* SIDEBAR */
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
  cargarUsuarios();
});