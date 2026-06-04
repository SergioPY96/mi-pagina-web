function obtenerUsuarios() {
  return JSON.parse(localStorage.getItem("usuariosSistema")) || [];
}

function guardarUsuarios(usuarios) {
  localStorage.setItem("usuariosSistema", JSON.stringify(usuarios));
}

function obtenerSiguienteIdUsuarioSistema(usuarios) {
  let ultimoId = parseInt(localStorage.getItem("ultimoUsuarioSistemaId")) || 0;

  usuarios.forEach(usuario => {
    if (Number(usuario.id) > ultimoId) {
      ultimoId = Number(usuario.id);
    }
  });

  ultimoId++;

  localStorage.setItem("ultimoUsuarioSistemaId", String(ultimoId));

  return ultimoId;
}

function crearUsuarioSoporteInicial() {
  let usuarios = obtenerUsuarios();
  const fechaActual = new Date();

  const adminExistente = usuarios.find(usuario =>
    String(usuario.cedula).toLowerCase() === "admin"
  );

  if (adminExistente) {
    adminExistente.nombre = adminExistente.nombre || "Administrador Soporte IT";
    adminExistente.sucursal = adminExistente.sucursal || "Soporte IT";
    adminExistente.tipoUsuario = "Soporte IT";
    adminExistente.password = "admin123";
    adminExistente.estado = "Activo";
    adminExistente.fechaModificacion = fechaActual.toLocaleString("es-PY");

    guardarUsuarios(usuarios);
    return;
  }

  usuarios.push({
    id: obtenerSiguienteIdUsuarioSistema(usuarios),
    cedula: "admin",
    nombre: "Administrador Soporte IT",
    sucursal: "Soporte IT",
    tipoUsuario: "Soporte IT",
    password: "admin123",
    estado: "Activo",
    fechaCreacion: fechaActual.toLocaleString("es-PY"),
    fechaModificacion: ""
  });

  guardarUsuarios(usuarios);
}

function mostrarError(mensaje) {
  const mensajeError = document.getElementById("mensajeError");

  if (!mensajeError) {
    alert(mensaje);
    return;
  }

  mensajeError.textContent = mensaje;
  mensajeError.style.display = "block";
}

function limpiarError() {
  const mensajeError = document.getElementById("mensajeError");

  if (!mensajeError) return;

  mensajeError.textContent = "";
  mensajeError.style.display = "none";
}

function limpiarSesionAnterior() {
  localStorage.removeItem("usuarioActivo");
  localStorage.removeItem("nombreActivo");
  localStorage.removeItem("tipoUsuarioActivo");
  localStorage.removeItem("sucursalActivo");
}

function guardarSesionUsuario(usuario) {
  localStorage.setItem("usuarioActivo", usuario.cedula);
  localStorage.setItem("nombreActivo", usuario.nombre);
  localStorage.setItem("tipoUsuarioActivo", usuario.tipoUsuario);
  localStorage.setItem("sucursalActivo", usuario.sucursal);
}

function iniciarSesionAdmin() {
  limpiarError();

  const usuarioIngresado = document.getElementById("usuario").value.trim();
  const passwordIngresado = document.getElementById("password").value.trim();

  if (!usuarioIngresado || !passwordIngresado) {
    mostrarError("Ingrese usuario y contraseña.");
    return;
  }

  const usuarios = obtenerUsuarios();

  const usuarioEncontrado = usuarios.find(usuario =>
    String(usuario.cedula).toLowerCase() === usuarioIngresado.toLowerCase() &&
    String(usuario.password) === passwordIngresado
  );

  if (!usuarioEncontrado) {
    mostrarError("Usuario o contraseña incorrectos.");
    return;
  }

  if (usuarioEncontrado.estado !== "Activo") {
    mostrarError("El usuario administrador se encuentra inactivo.");
    return;
  }

  if (usuarioEncontrado.tipoUsuario !== "Soporte IT") {
    mostrarError("Este acceso es solo para Soporte IT.");
    return;
  }

  limpiarSesionAnterior();
  guardarSesionUsuario(usuarioEncontrado);

  window.location.href = "index.html";
}

function login() {
  iniciarSesionAdmin();
}

function acceder() {
  iniciarSesionAdmin();
}

function validarLogin() {
  iniciarSesionAdmin();
}

document.addEventListener("keydown", function(event) {
  if (event.key === "Enter") {
    iniciarSesionAdmin();
  }
});

window.addEventListener("load", () => {
  crearUsuarioSoporteInicial();

  const usuarioActivo = localStorage.getItem("usuarioActivo");
  const tipoUsuarioActivo = localStorage.getItem("tipoUsuarioActivo");

  if (usuarioActivo && tipoUsuarioActivo === "Soporte IT") {
    window.location.href = "index.html";
  }
});