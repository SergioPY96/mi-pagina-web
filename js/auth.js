function obtenerUsuarios() {
  return JSON.parse(localStorage.getItem("usuariosSistema")) || [];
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

/*
  Limpia solamente la sesión del usuario normal.
  No toca la sesión de Soporte IT.
*/
function limpiarSesionUsuario() {
  localStorage.removeItem("usuarioActivo");
  localStorage.removeItem("nombreActivo");
  localStorage.removeItem("tipoUsuarioActivo");
  localStorage.removeItem("sucursalActivo");
  localStorage.removeItem("tipoDependenciaActivo");
  localStorage.removeItem("dependenciaActivo");
}

function guardarSesionUsuario(usuario) {
  const tipoDependencia = usuario.tipoDependencia || "Sucursal";
  const dependencia = usuario.dependencia || usuario.sucursal || usuario.oficina || "";

  localStorage.setItem("usuarioActivo", usuario.cedula);
  localStorage.setItem("nombreActivo", usuario.nombre);
  localStorage.setItem("tipoUsuarioActivo", usuario.tipoUsuario);
  localStorage.setItem("tipoDependenciaActivo", tipoDependencia);
  localStorage.setItem("dependenciaActivo", dependencia);

  if (tipoDependencia === "Oficina Central") {
    localStorage.setItem("sucursalActivo", `Oficina Central - ${dependencia}`);
  } else {
    localStorage.setItem("sucursalActivo", dependencia);
  }
}

function iniciarSesion() {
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
    mostrarError("El usuario se encuentra inactivo. Contacte con Soporte IT.");
    return;
  }

  if (usuarioEncontrado.tipoUsuario !== "Usuario") {
    mostrarError("Este acceso es solo para usuarios. Use el acceso de administrador.");
    return;
  }

  limpiarSesionUsuario();
  guardarSesionUsuario(usuarioEncontrado);

  window.location.href = "tickets.html";
}

function cerrarSesionUsuario() {
  limpiarSesionUsuario();
  window.location.href = "login.html";
}

function login() {
  iniciarSesion();
}

function acceder() {
  iniciarSesion();
}

function validarLogin() {
  iniciarSesion();
}

document.addEventListener("keydown", function(event) {
  if (event.key === "Enter") {
    iniciarSesion();
  }
});

window.addEventListener("load", () => {
  const usuarioActivo = localStorage.getItem("usuarioActivo");
  const tipoUsuarioActivo = localStorage.getItem("tipoUsuarioActivo");

  if (usuarioActivo && tipoUsuarioActivo === "Usuario") {
    window.location.href = "tickets.html";
  }
});