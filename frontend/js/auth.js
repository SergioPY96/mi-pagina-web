/* =========================
   LOGIN DE USUARIO CON API
========================= */

let passwordActualTemporal = "";
let usuarioPendienteCambio = null;

function limpiarSesionUsuario() {
  localStorage.removeItem("usuarioActivo");
  localStorage.removeItem("usuarioIdActivo");
  localStorage.removeItem("nombreActivo");
  localStorage.removeItem("tipoUsuarioActivo");
  localStorage.removeItem("rolActivo");
  localStorage.removeItem("sucursalActivo");
  localStorage.removeItem("tipoDependenciaActivo");
  localStorage.removeItem("dependenciaActivo");
  localStorage.removeItem("dependenciaIdActivo");
}

function guardarSesionUsuario(usuario) {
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
}

async function obtenerRespuestaJson(respuesta) {
  try {
    return await respuesta.json();
  } catch {
    return {};
  }
}

async function cerrarSesionBackend() {
  try {
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "same-origin"
    });
  } catch (error) {
    console.error(
      "No se pudo cerrar la sesión:",
      error
    );
  }
}

async function iniciarSesion(event) {
  event.preventDefault();

  limpiarSesionUsuario();

  const formulario = event.currentTarget;
  const boton = formulario.querySelector(
    'button[type="submit"]'
  );

  const usuarioInput =
    document.getElementById("usuario");

  const passwordInput =
    document.getElementById("password");

  const cedula = usuarioInput.value.trim();
  const password = passwordInput.value;

  if (!cedula) {
    alert("Debe ingresar su usuario o cédula.");
    usuarioInput.focus();
    return;
  }

  if (!password) {
    alert("Debe ingresar su contraseña.");
    passwordInput.focus();
    return;
  }

  if (boton) {
    boton.disabled = true;
    boton.textContent = "Verificando...";
  }

  try {
    const respuesta = await fetch(
      "/api/auth/login",
      {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          cedula,
          password
        })
      }
    );

    const datos =
      await obtenerRespuestaJson(respuesta);

    if (!respuesta.ok) {
      alert(
        datos.error ||
        "No fue posible iniciar sesión."
      );

      passwordInput.value = "";
      passwordInput.focus();
      return;
    }

    const usuario = datos.usuario;

    if (!usuario) {
      alert(
        "El servidor no devolvió los datos del usuario."
      );
      return;
    }

    if (usuario.rol !== "USUARIO") {
      await cerrarSesionBackend();

      alert(
        "Esta cuenta corresponde a Soporte IT. Utilice el acceso administrativo."
      );

      passwordInput.value = "";
      return;
    }

    if (usuario.debeCambiarPassword) {
      passwordActualTemporal = password;
      usuarioPendienteCambio = usuario;

      mostrarCambioPassword(usuario);
      return;
    }

    guardarSesionUsuario(usuario);

    window.location.href = "tickets.html";
  } catch (error) {
    console.error(
      "Error de conexión al iniciar sesión:",
      error
    );

    alert(
      "No fue posible comunicarse con el servidor."
    );
  } finally {
    if (boton) {
      boton.disabled = false;
      boton.textContent = "Ingresar";
    }
  }
}

/* =========================
   CAMBIO DE CONTRASEÑA
========================= */

function mostrarCambioPassword(usuario) {
  const bloqueLogin =
    document.getElementById("bloqueLogin");

  const bloqueCambioPassword =
    document.getElementById(
      "bloqueCambioPassword"
    );

  const usuarioCambio =
    document.getElementById("usuarioCambio");

  if (
    !bloqueLogin ||
    !bloqueCambioPassword ||
    !usuarioCambio
  ) {
    alert(
      "No se pudo mostrar el cambio de contraseña."
    );
    return;
  }

  sessionStorage.setItem(
    "usuarioCambioPasswordPendiente",
    usuario.cedula || ""
  );

  bloqueLogin.style.display = "none";
  bloqueCambioPassword.style.display = "block";

  usuarioCambio.value = usuario.cedula || "";

  const nuevaPassword =
    document.getElementById("nuevaPassword");

  const confirmarPassword =
    document.getElementById(
      "confirmarPassword"
    );

  nuevaPassword.value = "";
  confirmarPassword.value = "";

  nuevaPassword.focus();
}

async function cancelarCambioPassword() {
  sessionStorage.removeItem(
    "usuarioCambioPasswordPendiente"
  );

  passwordActualTemporal = "";
  usuarioPendienteCambio = null;

  await cerrarSesionBackend();

  const bloqueLogin =
    document.getElementById("bloqueLogin");

  const bloqueCambioPassword =
    document.getElementById(
      "bloqueCambioPassword"
    );

  bloqueLogin.style.display = "block";
  bloqueCambioPassword.style.display = "none";

  document.getElementById("password").value = "";
  document.getElementById("nuevaPassword").value = "";
  document.getElementById(
    "confirmarPassword"
  ).value = "";

  document.getElementById("password").focus();
}

function validarNuevaPassword(
  nuevaPassword,
  confirmarPassword
) {
  if (!nuevaPassword) {
    alert("Debe ingresar la nueva contraseña.");
    return false;
  }

  if (nuevaPassword.length < 10) {
    alert(
      "La nueva contraseña debe tener al menos 10 caracteres."
    );
    return false;
  }

  if (nuevaPassword !== confirmarPassword) {
    alert(
      "La nueva contraseña y la confirmación no coinciden."
    );
    return false;
  }

  if (
    nuevaPassword === passwordActualTemporal
  ) {
    alert(
      "La nueva contraseña debe ser diferente a la actual."
    );
    return false;
  }

  return true;
}

async function guardarNuevaPassword(event) {
  event.preventDefault();

  const formulario = event.currentTarget;
  const boton = formulario.querySelector(
    'button[type="submit"]'
  );

  const cedulaPendiente =
    sessionStorage.getItem(
      "usuarioCambioPasswordPendiente"
    );

  if (
    !cedulaPendiente ||
    !usuarioPendienteCambio ||
    !passwordActualTemporal
  ) {
    alert(
      "La sesión de cambio de contraseña venció. Inicie sesión nuevamente."
    );

    await cancelarCambioPassword();
    return;
  }

  const nuevaPassword =
    document.getElementById(
      "nuevaPassword"
    ).value;

  const confirmarPassword =
    document.getElementById(
      "confirmarPassword"
    ).value;

  if (
    !validarNuevaPassword(
      nuevaPassword,
      confirmarPassword
    )
  ) {
    return;
  }

  if (boton) {
    boton.disabled = true;
    boton.textContent = "Guardando...";
  }

  try {
    const respuesta = await fetch(
      "/api/auth/cambiar-password",
      {
        method: "PATCH",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          passwordActual:
            passwordActualTemporal,
          passwordNueva:
            nuevaPassword
        })
      }
    );

    const datos =
      await obtenerRespuestaJson(respuesta);

    if (!respuesta.ok) {
      alert(
        datos.error ||
        "No fue posible cambiar la contraseña."
      );
      return;
    }

    usuarioPendienteCambio.debeCambiarPassword =
      false;

    guardarSesionUsuario(
      usuarioPendienteCambio
    );

    sessionStorage.removeItem(
      "usuarioCambioPasswordPendiente"
    );

    passwordActualTemporal = "";

    alert(
      "Contraseña actualizada correctamente."
    );

    window.location.href = "tickets.html";
  } catch (error) {
    console.error(
      "Error al cambiar la contraseña:",
      error
    );

    alert(
      "No fue posible comunicarse con el servidor."
    );
  } finally {
    if (boton) {
      boton.disabled = false;
      boton.textContent =
        "Guardar nueva contraseña";
    }
  }
}

/* =========================
   INICIO
========================= */

window.addEventListener("load", () => {
  limpiarSesionUsuario();

  sessionStorage.removeItem(
    "usuarioCambioPasswordPendiente"
  );

  passwordActualTemporal = "";
  usuarioPendienteCambio = null;

  const usuarioInput =
    document.getElementById("usuario");

  if (usuarioInput) {
    usuarioInput.focus();
  }
});
