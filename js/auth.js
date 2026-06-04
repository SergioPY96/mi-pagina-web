function obtenerUsuarios() {
  return JSON.parse(localStorage.getItem("usuariosSistema")) || [];
}

function guardarUsuarios(usuarios) {
  localStorage.setItem("usuariosSistema", JSON.stringify(usuarios));
}

/*
  Usuario inicial de emergencia.
  Si no existe, lo crea.
  Si existe pero está inactivo o mal configurado, lo corrige.

  Usuario: admin
  Contraseña: admin123
  Tipo: Soporte IT
*/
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

  const nuevoAdmin = {
    id: obtenerSiguienteIdUsuarioSistema(usuarios),
    cedula: "admin",
    nombre: "Administrador Soporte IT",
    sucursal: "Soporte IT",
    tipoUsuario: "Soporte IT",
    password: "admin123",
    estado: "Activo",
    fechaCreacion: fechaActual.toLocaleString("es-PY"),
    fechaModificacion: ""
  };

  usuarios.push(nuevoAdmin);
  guardarUsuarios(usuarios);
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

function obtenerInputUsuario() {
  return document.getElementById("usuario");
}

function obtenerInputPassword() {
  return document.getElementById("password");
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

  if (!mensajeError) {
    return;
  }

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

function redirigirPorTipoUsuario(tipoUsuario) {
  if (tipoUsuario === "Soporte IT") {
    window.location.href = "index.html";
    return;
  }

  if (tipoUsuario === "Usuario") {
    window.location.href = "tickets.html";
    return;
  }

  mostrarError("Tipo de usuario no reconocido.");
}

function iniciarSesion() {
  limpiarError();

  const inputUsuario = obtenerInputUsuario();
  const inputPassword = obtenerInputPassword();

  if (!inputUsuario || !inputPassword) {
    mostrarError("No se encontraron los campos de usuario o contraseña.");
    return;
  }

  const usuarioIngresado = inputUsuario.value.trim();
  const passwordIngresado = inputPassword.value.trim();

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
    mostrarError("El usuario se encuentra inactivo. Contacte con Soporte IT.");
    return;
  }

  limpiarSesionAnterior();
  guardarSesionUsuario(usuarioEncontrado);
  redirigirPorTipoUsuario(usuarioEncontrado.tipoUsuario);
}

/* Compatibilidad con otros nombres */
function login() {
  iniciarSesion();
}

function acceder() {
  iniciarSesion();
}

function validarLogin() {
  iniciarSesion();
}

function cerrarSesionCompleta() {
  limpiarSesionAnterior();
  window.location.href = "login.html";
}

document.addEventListener("keydown", function(event) {
  if (event.key === "Enter") {
    iniciarSesion();
  }
});

window.addEventListener("load", () => {
  crearUsuarioSoporteInicial();

  const usuarioActivo = localStorage.getItem("usuarioActivo");
  const tipoUsuarioActivo = localStorage.getItem("tipoUsuarioActivo");

  if (usuarioActivo && tipoUsuarioActivo === "Soporte IT") {
    window.location.href = "index.html";
    return;
  }

  if (usuarioActivo && tipoUsuarioActivo === "Usuario") {
    window.location.href = "tickets.html";
    return;
  }
});