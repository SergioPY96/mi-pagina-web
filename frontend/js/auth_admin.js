/* =========================
   LOGIN DE SOPORTE CON API
========================= */

function limpiarSesionAdmin() {
  localStorage.removeItem("soporteActivo");
  localStorage.removeItem("soporteNombreActivo");
  localStorage.removeItem("soporteTipoActivo");
  localStorage.removeItem("soporteIdActivo");
  localStorage.removeItem("soporteRolActivo");
}

function guardarSesionAdmin(usuario) {
  localStorage.setItem(
    "soporteActivo",
    usuario.cedula || ""
  );

  localStorage.setItem(
    "soporteNombreActivo",
    usuario.nombreCompleto || "Soporte IT"
  );

  localStorage.setItem(
    "soporteTipoActivo",
    "Soporte IT"
  );

  localStorage.setItem(
    "soporteIdActivo",
    String(usuario.id || "")
  );

  localStorage.setItem(
    "soporteRolActivo",
    usuario.rol || ""
  );
}

function mostrarError(mensaje) {
  const mensajeError =
    document.getElementById("mensajeError");

  if (!mensajeError) {
    alert(mensaje);
    return;
  }

  mensajeError.textContent = mensaje;
  mensajeError.style.display = "block";
}

function limpiarError() {
  const mensajeError =
    document.getElementById("mensajeError");

  if (!mensajeError) {
    return;
  }

  mensajeError.textContent = "";
  mensajeError.style.display = "none";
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

async function cambiarPasswordObligatoria(
  passwordActual,
  usuario
) {
  const passwordNueva = window.prompt(
    "Debe cambiar su contraseña antes de continuar. Ingrese la nueva contraseña:"
  );

  if (passwordNueva === null) {
    await cerrarSesionBackend();
    return false;
  }

  const confirmacion = window.prompt(
    "Confirme la nueva contraseña:"
  );

  if (passwordNueva !== confirmacion) {
    mostrarError(
      "Las contraseñas nuevas no coinciden."
    );

    await cerrarSesionBackend();
    return false;
  }

  const respuesta = await fetch(
    "/api/auth/cambiar-password",
    {
      method: "PATCH",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        passwordActual,
        passwordNueva
      })
    }
  );

  const datos =
    await obtenerRespuestaJson(respuesta);

  if (!respuesta.ok) {
    mostrarError(
      datos.error ||
      "No fue posible cambiar la contraseña."
    );

    await cerrarSesionBackend();
    return false;
  }

  usuario.debeCambiarPassword = false;

  alert("Contraseña actualizada correctamente.");
  return true;
}

async function iniciarSesionAdmin() {
  limpiarError();
  limpiarSesionAdmin();

  await cerrarSesionBackend();

  const usuarioInput =
    document.getElementById("usuario");

  const passwordInput =
    document.getElementById("password");

  const boton =
    document.querySelector(".btn-login");

  const cedula = usuarioInput.value.trim();
  const password = passwordInput.value;

  if (!cedula || !password) {
    mostrarError(
      "Ingrese usuario y contraseña."
    );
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
      mostrarError(
        datos.error ||
        "Usuario o contraseña incorrectos."
      );

      passwordInput.value = "";
      passwordInput.focus();
      return;
    }

    const usuario = datos.usuario;

    if (!usuario) {
      mostrarError(
        "El servidor no devolvió los datos del usuario."
      );
      return;
    }

    const rolesPermitidos = [
      "SOPORTE_IT",
      "ADMINISTRADOR"
    ];

    if (!rolesPermitidos.includes(usuario.rol)) {
      await cerrarSesionBackend();

      mostrarError(
        "Este acceso es exclusivo para Soporte IT."
      );

      passwordInput.value = "";
      return;
    }

    if (usuario.debeCambiarPassword) {
      const cambioCorrecto =
        await cambiarPasswordObligatoria(
          password,
          usuario
        );

      if (!cambioCorrecto) {
        return;
      }
    }

    guardarSesionAdmin(usuario);

    window.location.href = "index.html";
  } catch (error) {
    console.error(
      "Error al iniciar sesión administrativa:",
      error
    );

    mostrarError(
      "No fue posible comunicarse con el servidor."
    );
  } finally {
    if (boton) {
      boton.disabled = false;
      boton.textContent =
        "Ingresar como administrador";
    }
  }
}

async function cerrarSesionAdmin() {
  await cerrarSesionBackend();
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

document.addEventListener(
  "keydown",
  function(event) {
    if (event.key === "Enter") {
      iniciarSesionAdmin();
    }
  }
);

window.addEventListener("load", () => {
  limpiarSesionAdmin();

  const usuarioInput =
    document.getElementById("usuario");

  if (usuarioInput) {
    usuarioInput.focus();
  }
});
