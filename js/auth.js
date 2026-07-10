/* =========================
   LOGIN USUARIO NORMAL
========================= */

function obtenerUsuariosSistema() {
  return JSON.parse(localStorage.getItem("usuariosSistema")) || [];
}

function guardarUsuariosSistema(usuarios) {
  localStorage.setItem("usuariosSistema", JSON.stringify(usuarios));
}

function normalizarTexto(valor) {
  return String(valor || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function usuarioRequiereCambioPassword(usuario) {
  return (
    usuario.requiereCambioPassword === true ||
    usuario.requiereCambioPassword === "true" ||
    usuario.passwordTemporal === true ||
    usuario.passwordTemporal === "true"
  );
}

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

  const dependencia =
    usuario.dependencia ||
    usuario.sucursal ||
    usuario.oficina ||
    "";

  localStorage.setItem("usuarioActivo", usuario.cedula || "");
  localStorage.setItem("nombreActivo", usuario.nombre || "");
  localStorage.setItem("tipoUsuarioActivo", "Usuario");
  localStorage.setItem("tipoDependenciaActivo", tipoDependencia);
  localStorage.setItem("dependenciaActivo", dependencia);

  if (tipoDependencia === "Oficina Central") {
    localStorage.setItem("sucursalActivo", `Oficina Central - ${dependencia}`);
  } else {
    localStorage.setItem("sucursalActivo", dependencia);
  }
}

function buscarUsuarioNormal(usuarioIngresado) {
  const usuarios = obtenerUsuariosSistema();
  const usuarioNormalizado = normalizarTexto(usuarioIngresado);

  return usuarios.find(usuario => {
    const cedula = normalizarTexto(usuario.cedula);
    const usuarioCampo = normalizarTexto(usuario.usuario);
    const tipoUsuario = normalizarTexto(usuario.tipoUsuario);

    return (
      tipoUsuario === "usuario" &&
      (
        cedula === usuarioNormalizado ||
        usuarioCampo === usuarioNormalizado
      )
    );
  });
}

function iniciarSesion(event) {
  event.preventDefault();

  limpiarSesionUsuario();

  const usuarioInput = document.getElementById("usuario");
  const passwordInput = document.getElementById("password");

  const usuarioIngresado = usuarioInput.value.trim();
  const passwordIngresado = passwordInput.value;

  if (!usuarioIngresado) {
    alert("Debe ingresar su usuario o cédula.");
    usuarioInput.focus();
    return;
  }

  if (!passwordIngresado) {
    alert("Debe ingresar su contraseña.");
    passwordInput.focus();
    return;
  }

  const usuario = buscarUsuarioNormal(usuarioIngresado);

  if (!usuario) {
    alert("Usuario no encontrado o no corresponde a un usuario del portal.");
    return;
  }

  if (usuario.estado && normalizarTexto(usuario.estado) !== "activo") {
    alert("El usuario se encuentra inactivo. Contacte con Soporte IT.");
    return;
  }

  if (String(usuario.password || "") !== String(passwordIngresado)) {
    alert("Contraseña incorrecta.");
    passwordInput.value = "";
    passwordInput.focus();
    return;
  }

  /*
    Si la contraseña es temporal, no enviamos todavía a tickets.html.
    Primero mostramos el bloque para cambiar contraseña.
  */
  if (usuarioRequiereCambioPassword(usuario)) {
    mostrarCambioPassword(usuario);
    return;
  }

  guardarSesionUsuario(usuario);
  window.location.href = "tickets.html";
}

/* =========================
   CAMBIO DE CONTRASEÑA INICIAL
========================= */

function mostrarCambioPassword(usuario) {
  const bloqueLogin = document.getElementById("bloqueLogin");
  const bloqueCambioPassword = document.getElementById("bloqueCambioPassword");
  const usuarioCambio = document.getElementById("usuarioCambio");

  if (!bloqueLogin || !bloqueCambioPassword || !usuarioCambio) {
    alert("No se pudo mostrar el cambio de contraseña. Verifique el HTML del login.");
    return;
  }

  sessionStorage.setItem("usuarioCambioPasswordPendiente", usuario.cedula || "");

  bloqueLogin.style.display = "none";
  bloqueCambioPassword.style.display = "block";

  usuarioCambio.value = usuario.cedula || "";

  const nuevaPassword = document.getElementById("nuevaPassword");
  if (nuevaPassword) {
    nuevaPassword.value = "";
    nuevaPassword.focus();
  }

  const confirmarPassword = document.getElementById("confirmarPassword");
  if (confirmarPassword) {
    confirmarPassword.value = "";
  }
}

function cancelarCambioPassword() {
  sessionStorage.removeItem("usuarioCambioPasswordPendiente");

  const bloqueLogin = document.getElementById("bloqueLogin");
  const bloqueCambioPassword = document.getElementById("bloqueCambioPassword");

  if (bloqueLogin) {
    bloqueLogin.style.display = "block";
  }

  if (bloqueCambioPassword) {
    bloqueCambioPassword.style.display = "none";
  }

  document.getElementById("password").value = "";
  document.getElementById("nuevaPassword").value = "";
  document.getElementById("confirmarPassword").value = "";

  document.getElementById("password").focus();
}

function validarNuevaPassword(nuevaPassword, confirmarPassword, passwordActual) {
  if (!nuevaPassword) {
    alert("Debe ingresar la nueva contraseña.");
    return false;
  }

  if (nuevaPassword.length < 6) {
    alert("La nueva contraseña debe tener al menos 6 caracteres.");
    return false;
  }

  if (nuevaPassword !== confirmarPassword) {
    alert("La nueva contraseña y la confirmación no coinciden.");
    return false;
  }

  if (String(nuevaPassword) === String(passwordActual)) {
    alert("La nueva contraseña no puede ser igual a la contraseña inicial.");
    return false;
  }

  return true;
}

function guardarNuevaPassword(event) {
  event.preventDefault();

  const cedulaPendiente = sessionStorage.getItem("usuarioCambioPasswordPendiente");

  if (!cedulaPendiente) {
    alert("No hay usuario pendiente de cambio de contraseña.");
    cancelarCambioPassword();
    return;
  }

  const nuevaPassword = document.getElementById("nuevaPassword").value;
  const confirmarPassword = document.getElementById("confirmarPassword").value;

  const usuarios = obtenerUsuariosSistema();

  const indiceUsuario = usuarios.findIndex(usuario =>
    String(usuario.cedula).toLowerCase() === String(cedulaPendiente).toLowerCase()
  );

  if (indiceUsuario === -1) {
    alert("No se encontró el usuario para actualizar la contraseña.");
    cancelarCambioPassword();
    return;
  }

  const usuario = usuarios[indiceUsuario];

  if (!validarNuevaPassword(nuevaPassword, confirmarPassword, usuario.password)) {
    return;
  }

  usuarios[indiceUsuario].password = nuevaPassword;
  usuarios[indiceUsuario].passwordTemporal = false;
  usuarios[indiceUsuario].requiereCambioPassword = false;
  usuarios[indiceUsuario].fechaCambioPassword = new Date().toLocaleString("es-PY");
  usuarios[indiceUsuario].fechaModificacion = new Date().toLocaleString("es-PY");

  guardarUsuariosSistema(usuarios);

  sessionStorage.removeItem("usuarioCambioPasswordPendiente");

  guardarSesionUsuario(usuarios[indiceUsuario]);

  alert("Contraseña actualizada correctamente.");

  window.location.href = "tickets.html";
}

/* =========================
   INICIO
========================= */

window.addEventListener("load", () => {
  limpiarSesionUsuario();

  const usuarioInput = document.getElementById("usuario");

  if (usuarioInput) {
    usuarioInput.focus();
  }
});