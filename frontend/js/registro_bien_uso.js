let usuarioSesion = null;
let bienesUsoApi = [];

function escaparHTML(valor) {
  if (valor === null || valor === undefined) {
    return "";
  }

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

async function obtenerRespuestaJson(respuesta) {
  try {
    return await respuesta.json();
  } catch {
    return {};
  }
}

function limpiarDatosSesionLocal() {
  [
    "usuarioActivo",
    "nombreActivo",
    "tipoUsuarioActivo",
    "rolActivo",
    "sucursalActivo",
    "tipoDependenciaActivo",
    "dependenciaActivo",
    "dependenciaIdActivo"
  ].forEach(clave => localStorage.removeItem(clave));
}

async function cerrarSesion() {
  try {
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "same-origin"
    });
  } catch (error) {
    console.error("No fue posible cerrar la sesión:", error);
  } finally {
    limpiarDatosSesionLocal();
    window.location.href = "login.html";
  }
}

async function validarSesionUsuario() {
  try {
    const respuesta = await fetch("/api/auth/me", {
      credentials: "same-origin",
      cache: "no-store"
    });
    const datos = await obtenerRespuestaJson(respuesta);

    if (
      !respuesta.ok ||
      !datos.autenticado ||
      !datos.usuario
    ) {
      window.location.replace("login.html");
      return false;
    }

    if (datos.usuario.rol !== "USUARIO") {
      window.location.replace("login_admin.html");
      return false;
    }

    usuarioSesion = datos.usuario;
    return true;
  } catch (error) {
    console.error("No fue posible validar la sesión:", error);
    window.location.replace("login.html");
    return false;
  }
}

function obtenerDependenciaVisible() {
  if (!usuarioSesion?.dependencia) {
    return "";
  }

  if (
    usuarioSesion.tipoDependencia === "Oficina Central" &&
    !usuarioSesion.dependencia
      .toLowerCase()
      .startsWith("oficina central")
  ) {
    return `Oficina Central - ${usuarioSesion.dependencia}`;
  }

  return usuarioSesion.dependencia;
}

function mostrarDatosUsuario() {
  const usuarioLogueado =
    document.getElementById("usuarioLogueado");
  const tipoDependencia = document.getElementById(
    "tipoDependenciaUsuarioHeader"
  );
  const dependencia = document.getElementById(
    "dependenciaUsuarioHeader"
  );

  usuarioLogueado.textContent =
    `${usuarioSesion.nombreCompleto} (${usuarioSesion.cedula})`;
  tipoDependencia.textContent =
    usuarioSesion.tipoDependencia === "Oficina Central"
      ? "Oficina asignada"
      : "Sucursal asignada";
  dependencia.textContent =
    obtenerDependenciaVisible() || "Sin asignar";
}

function limpiarFormulario() {
  document.getElementById("codigoBienUso").value = "";
  document.getElementById("tipoEquipo").value = "";
  document.getElementById("descripcionEquipo").value = "";
  document.getElementById("observacionBienUso").value = "";
}

function normalizarBienApi(bien) {
  return {
    id: Number(bien.id),
    codigo: bien.codigo || "",
    tipoEquipo: bien.tipo_equipo || "",
    descripcion: bien.descripcion || "",
    observacion: bien.observacion || "",
    dependencia: bien.dependencia || "",
    registradoPor: bien.registrado_por || "",
    registradoPorCedula:
      bien.registrado_por_cedula || "",
    fechaRegistro: bien.created_at || null
  };
}

async function cargarBienesUso() {
  try {
    const respuesta = await fetch("/api/bienes-uso", {
      credentials: "same-origin",
      cache: "no-store"
    });
    const datos = await obtenerRespuestaJson(respuesta);

    if (respuesta.status === 401) {
      window.location.replace("login.html");
      return;
    }

    if (!respuesta.ok) {
      throw new Error(
        datos.error ||
        "No fue posible consultar los bienes de uso."
      );
    }

    bienesUsoApi = Array.isArray(datos.bienes)
      ? datos.bienes.map(normalizarBienApi)
      : [];

    renderizarBienesUso();
  } catch (error) {
    console.error("Error al consultar bienes de uso:", error);
    alert(error.message);
  }
}

async function guardarBienUso() {
  const codigo = document
    .getElementById("codigoBienUso")
    .value.trim();
  const tipoEquipo =
    document.getElementById("tipoEquipo").value;
  const descripcion = document
    .getElementById("descripcionEquipo")
    .value.trim();
  const observacion = document
    .getElementById("observacionBienUso")
    .value.trim();

  if (!codigo) {
    alert("Debe ingresar el código de bien de uso.");
    return;
  }

  if (!tipoEquipo) {
    alert("Debe seleccionar el tipo de equipo.");
    return;
  }

  if (!descripcion) {
    alert("Debe ingresar la descripción del equipo.");
    return;
  }

  const botonGuardar =
    document.querySelector(".btn-guardar");
  botonGuardar.disabled = true;

  try {
    const respuesta = await fetch("/api/bienes-uso", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        codigo,
        tipoEquipo,
        descripcion,
        observacion
      })
    });
    const datos = await obtenerRespuestaJson(respuesta);

    if (respuesta.status === 401) {
      window.location.replace("login.html");
      return;
    }

    if (!respuesta.ok) {
      throw new Error(
        datos.error ||
        "No fue posible registrar el bien de uso."
      );
    }

    limpiarFormulario();
    await cargarBienesUso();
    alert(
      `Bien de uso registrado correctamente para ${obtenerDependenciaVisible()}.`
    );
  } catch (error) {
    console.error("Error al registrar bien de uso:", error);
    alert(error.message);
  } finally {
    botonGuardar.disabled = false;
  }
}

function actualizarResumenBienes(bienes) {
  const resumen = document.getElementById("resumenBienes");
  const computadoras = bienes.filter(bien =>
    ["CPU", "Notebook"].includes(bien.tipoEquipo)
  ).length;
  const impresoras = bienes.filter(
    bien => bien.tipoEquipo === "Impresora"
  ).length;
  const monitores = bienes.filter(
    bien => bien.tipoEquipo === "Monitor"
  ).length;
  const routers = bienes.filter(
    bien => bien.tipoEquipo === "Router"
  ).length;

  resumen.innerHTML = `
    <div class="resumen-item">
      <span>Total</span>
      <strong>${bienes.length}</strong>
    </div>
    <div class="resumen-item">
      <span>PC / Notebook</span>
      <strong>${computadoras}</strong>
    </div>
    <div class="resumen-item">
      <span>Impresora / Monitor</span>
      <strong>${impresoras + monitores}</strong>
    </div>
    <div class="resumen-item">
      <span>Routers</span>
      <strong>${routers}</strong>
    </div>
  `;
}

function formatearFecha(fecha) {
  if (!fecha) {
    return "-";
  }

  return new Date(fecha).toLocaleString("es-PY");
}

function renderizarBienesUso() {
  const contenedor =
    document.getElementById("listaBienesUso");
  const busqueda = normalizarTexto(
    document.getElementById("busquedaBienUso")?.value
  );
  const tipoSeleccionado =
    document.getElementById("filtroTipoBienUso")?.value || "";

  actualizarResumenBienes(bienesUsoApi);

  const bienesFiltrados = bienesUsoApi.filter(bien => {
    const coincideBusqueda = normalizarTexto(
      [
        bien.codigo,
        bien.tipoEquipo,
        bien.descripcion,
        bien.dependencia,
        bien.registradoPor,
        bien.observacion
      ].join(" ")
    ).includes(busqueda);
    const coincideTipo =
      !tipoSeleccionado ||
      bien.tipoEquipo === tipoSeleccionado;

    return coincideBusqueda && coincideTipo;
  });

  const contador = document.getElementById("contadorBienes");

  if (contador) {
    contador.textContent =
      bienesFiltrados.length === bienesUsoApi.length
        ? `${bienesUsoApi.length} ${bienesUsoApi.length === 1 ? "equipo" : "equipos"}`
        : `${bienesFiltrados.length} de ${bienesUsoApi.length}`;
  }

  if (bienesFiltrados.length === 0) {
    contenedor.innerHTML = `
      <div class="sin-registros">
        <strong>No hay registros para mostrar</strong>
        <p>Los bienes registrados para esta dependencia aparecerán aquí.</p>
      </div>
    `;
    return;
  }

  contenedor.innerHTML = bienesFiltrados.map(bien => {
    const registradoPor = bien.registradoPor
      ? `${bien.registradoPor} (${bien.registradoPorCedula || "-"})`
      : bien.registradoPorCedula || "-";

    return `
      <article class="bien-card">
        <div class="bien-card-header">
          <div>
            <span class="bien-codigo-label">Código de bien de uso</span>
            <h4>${escaparHTML(bien.codigo)}</h4>
          </div>
          <span class="bien-tipo-chip">
            ${escaparHTML(bien.tipoEquipo)}
          </span>
        </div>

        <div class="bien-descripcion">
          <span>Descripción del equipo</span>
          <strong>${escaparHTML(bien.descripcion)}</strong>
        </div>

        <div class="bien-meta">
          <p><span>Registrado por</span>${escaparHTML(registradoPor)}</p>
          <p><span>Dependencia</span>${escaparHTML(bien.dependencia)}</p>
          <p><span>Fecha de registro</span>${escaparHTML(formatearFecha(bien.fechaRegistro))}</p>
          <p class="bien-meta-ancho"><span>Observación</span>${escaparHTML(bien.observacion || "Sin observación")}</p>
        </div>
      </article>
    `;
  }).join("");
}

window.addEventListener("load", async () => {
  const sesionValida = await validarSesionUsuario();

  if (!sesionValida) {
    return;
  }

  mostrarDatosUsuario();
  await cargarBienesUso();
});
