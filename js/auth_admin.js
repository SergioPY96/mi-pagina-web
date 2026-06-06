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

/*
  Usuario administrador inicial.
  Se crea o se corrige automáticamente si falta.

  Usuario: admin
  Contraseña: admin123
*/
function asegurarAdminInicial() {
  let usuarios = obtenerUsuarios();
  const fechaActual = new Date();

  let admin = usuarios.find(usuario =>
    String(usuario.cedula).toLowerCase() === "admin"
  );

  if (!admin) {
    admin = {
      id: obtenerSiguienteIdUsuarioSistema(usuarios),
      cedula: "admin",
      nombre: "Administrador Soporte IT",
      tipoDependencia: "Oficina Central",
      dependencia: "Sistemas",
      sucursal: "",
      oficina: "Sistemas",
      tipoUsuario: "Soporte IT",
      password: "admin123",
      estado: "Activo",
      fechaCreacion: fechaActual.toLocaleString("es-PY"),
      fechaModificacion: ""
    };

    usuarios.push(admin);
    guardarUsuarios(usuarios);
    return;
  }

  admin.nombre = admin.nombre || "Administrador Soporte IT";
  admin.tipoDependencia = "Oficina Central";
  admin.dependencia = admin.dependencia || "Sistemas";
  admin.oficina = admin.dependencia;
  admin.sucursal = "";
  admin.tipoUsuario = "Soporte IT";
  admin.password = "admin123";
  admin.estado = "Activo";
  admin.fechaModificacion = fechaActual.toLocaleString("es-PY");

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

/*
  Limpia solamente la sesión de soporte.
  No toca usuarioActivo.
*/
function limpiarSesionAdmin() {
  localStorage.removeItem("soporteActivo");
  localStorage.removeItem("soporteNombreActivo");
  localStorage.removeItem("soporteTipoActivo");
}

function guardarSesionAdmin(usuario) {
  localStorage.setItem("soporteActivo", usuario.cedula);
  localStorage.setItem("soporteNombreActivo", usuario.nombre);
  localStorage.setItem("soporteTipoActivo", usuario.tipoUsuario);
}

function iniciarSesionAdmin() {
  limpiarError();
  asegurarAdminInicial();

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

  limpiarSesionAdmin();
  guardarSesionAdmin(usuarioEncontrado);

  window.location.href = "index.html";
}

function cerrarSesionAdmin() {
  limpiarSesionAdmin();
  window.location.href = "login_admin.html";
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
  asegurarAdminInicial();

  const soporteActivo = localStorage.getItem("soporteActivo");
  const soporteTipoActivo = localStorage.getItem("soporteTipoActivo");

  if (soporteActivo && soporteTipoActivo === "Soporte IT") {
    window.location.href = "index.html";
  }
});