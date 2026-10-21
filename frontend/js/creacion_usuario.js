// Estado de presentación; las operaciones de usuarios conservan sus endpoints.
let paginaUsuarios = 1;
let busquedaPaginaUsuarios = null;
let usuarioSeleccionadoId = null;
let usuariosApi = [];
let dependenciasApi = [];

window.usuariosApi = usuariosApi;

function obtenerUsuarios() {
  return usuariosApi;
}

async function obtenerRespuestaJson(respuesta) {
  try {
    return await respuesta.json();
  } catch {
    return {};
  }
}

function formatearFechaApi(fecha) {
  if (!fecha) {
    return "";
  }

  const valor = new Date(fecha);

  if (isNaN(valor.getTime())) {
    return String(fecha);
  }

  return valor.toLocaleString("es-PY");
}

function normalizarRolApi(rol) {


  if (rol === "ADMINISTRADOR") {
    return "Administrador";
  }

  return "Usuario";
}

function convertirRolApi(tipoUsuario) {


  if (tipoUsuario === "Administrador") {
    return "ADMINISTRADOR";
  }

  return "USUARIO";
}

function normalizarEstadoApi(estado) {
  return estado === "INACTIVO"
    ? "Inactivo"
    : "Activo";
}

function convertirEstadoApi(estado) {
  return estado === "Inactivo"
    ? "INACTIVO"
    : "ACTIVO";
}

function normalizarUsuarioApi(usuario) {
  return {
    id: usuario.id,
    cedula: usuario.cedula || "",
    nombre: usuario.nombre_completo || "",
    email: usuario.email || "",
    dependenciaId: usuario.dependencia_id,
    tipoDependencia:
      usuario.tipo_dependencia || "",
    dependencia:
      usuario.dependencia || "",
    tipoUsuario:
      normalizarRolApi(usuario.rol),
    estado:
      normalizarEstadoApi(usuario.estado),
    requiereCambioPassword:
      usuario.debe_cambiar_password === true,
    fechaCreacion:
      formatearFechaApi(usuario.created_at),
    fechaModificacion:
      formatearFechaApi(usuario.updated_at)
  };
}

async function cargarUsuariosDesdeApi() {
  const respuesta = await fetch(
    "/api/usuarios",
    {
      credentials: "same-origin"
    }
  );

  const datos =
    await obtenerRespuestaJson(respuesta);

  if (respuesta.status === 401) {
    window.location.href = "login_admin.html";
    return [];
  }

  if (!respuesta.ok) {
    throw new Error(
      datos.error ||
      "No fue posible consultar los usuarios."
    );
  }

  usuariosApi = Array.isArray(datos.usuarios)
    ? datos.usuarios.map(normalizarUsuarioApi)
    : [];

  window.usuariosApi = usuariosApi;

  return usuariosApi;
}

async function cargarDependenciasDesdeApi() {
  const respuesta = await fetch(
    "/api/dependencias",
    {
      credentials: "same-origin"
    }
  );

  const datos =
    await obtenerRespuestaJson(respuesta);

  if (respuesta.status === 401) {
    window.location.href = "login_admin.html";
    return [];
  }

  if (!respuesta.ok) {
    throw new Error(
      datos.error ||
      "No fue posible consultar las dependencias."
    );
  }

  dependenciasApi = Array.isArray(datos.dependencias)
    ? datos.dependencias.filter(
        dependencia =>
          dependencia.activa === true
      )
    : [];

  return dependenciasApi;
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

/* MIGRA USUARIOS VIEJOS QUE SOLO TENÍAN SUCURSAL */
function migrarUsuariosAntiguos() {
  return;
}

function generarOpcionesDependencias(tipo) {
  const dependencias = dependenciasApi
    .filter(
      dependencia =>
        dependencia.tipo === tipo &&
        dependencia.activa === true
    )
    .sort((a, b) => {
      if (tipo === "Sucursal") {
        const numeroA = Number(
          String(a.codigo || a.nombre)
            .replace(/\D/g, "")
        );

        const numeroB = Number(
          String(b.codigo || b.nombre)
            .replace(/\D/g, "")
        );

        return numeroA - numeroB;
      }

      return String(a.nombre).localeCompare(
        String(b.nombre),
        "es"
      );
    });

  let opciones = `
    <option value="">
      Seleccionar dependencia
    </option>
  `;

  dependencias.forEach(dependencia => {
    opciones += `
      <option value="${Number(dependencia.id)}">
        ${escaparHTML(dependencia.nombre)}
      </option>
    `;
  });

  return opciones;
}

function controlarTipoDependencia() {
  const tipoDependencia =
    document.getElementById(
      "tipoDependencia"
    ).value;

  const labelDependencia =
    document.getElementById(
      "labelDependencia"
    );

  const selectDependencia =
    document.getElementById(
      "dependencia"
    );

  if (tipoDependencia === "Sucursal") {
    labelDependencia.textContent =
      "Sucursal asignada";

    selectDependencia.innerHTML =
      generarOpcionesDependencias(
        "Sucursal"
      );

    return;
  }

  if (
    tipoDependencia ===
    "Oficina Central"
  ) {
    labelDependencia.textContent =
      "Oficina / Área asignada";

    selectDependencia.innerHTML =
      generarOpcionesDependencias(
        "Oficina Central"
      );

    return;
  }

  labelDependencia.textContent =
    "Dependencia";

  selectDependencia.innerHTML = `
    <option value="">
      Seleccione primero el tipo de dependencia
    </option>
  `;
}

function obtenerDependenciaVisible(usuario) {
  const tipoDependencia = usuario.tipoDependencia || "Sucursal";
  const dependencia = usuario.dependencia || usuario.sucursal || usuario.oficina || "";

  if (tipoDependencia === "Oficina Central") {
    const nombreDependencia = String(dependencia).trim();

    if (
      !nombreDependencia ||
      normalizarTexto(nombreDependencia) ===
        normalizarTexto(tipoDependencia)
    ) {
      return tipoDependencia;
    }

    return `${tipoDependencia} - ${nombreDependencia}`;
  }

  return dependencia;
}

function limpiarFormulario() {
  document.getElementById("usuarioEditandoId").value = "";
  document.getElementById("cedula").value = "";
  document.getElementById("nombre").value = "";
  document.getElementById("tipoDependencia").value = "";
  document.getElementById("tipoUsuario").value = "";
  document.getElementById("email").value = "";
  document.getElementById("password").value = "";
  document.getElementById("estado").value = "Activo";

  const motivoCambio =
    document.getElementById("motivoCambio");

  const grupoMotivoCambio =
    document.getElementById("grupoMotivoCambio");

  if (motivoCambio) {
    motivoCambio.value = "";
  }

  if (grupoMotivoCambio) {
    grupoMotivoCambio.style.display = "none";
  }

  document.getElementById("tituloFormulario").textContent = "Nuevo usuario";

  controlarTipoDependencia();
}

function cancelarEdicion() {
  limpiarFormulario();
}

function usuarioDebeCambiarPassword(tipoUsuario) {
  return ["Usuario","Administrador"].includes(tipoUsuario);
}

async function guardarUsuario() {
  const usuarioEditandoId =
    document.getElementById(
      "usuarioEditandoId"
    ).value;

  const cedula =
    document.getElementById(
      "cedula"
    ).value.trim();

  const nombre =
    document.getElementById(
      "nombre"
    ).value.trim();

  const tipoDependencia =
    document.getElementById(
      "tipoDependencia"
    ).value;

  const dependenciaId =
    document.getElementById(
      "dependencia"
    ).value;

  const tipoUsuario =
    document.getElementById(
      "tipoUsuario"
    ).value;

  const password =
    document.getElementById(
      "password"
    ).value.trim();

  const estado =
    document.getElementById(
      "estado"
    ).value;

  const motivoCambio = String(
    document.getElementById(
      "motivoCambio"
    )?.value || ""
  ).trim();

  if (
    !cedula ||
    !nombre ||
    !tipoDependencia ||
    !dependenciaId ||
    !tipoUsuario ||
    !estado
  ) {
    alert("Completa todos los campos obligatorios.");
    return;
  }

  if (!usuarioEditandoId && !password) {
    alert(
      "Debe ingresar una contraseña inicial."
    );

    return;
  }

  if (usuarioEditandoId && !motivoCambio) {
    alert(
      "Debe indicar el motivo de la modificación."
    );

    document.getElementById(
      "motivoCambio"
    )?.focus();

    return;
  }

  if (password && password.length < 8) {
    alert(
      "La contraseña debe tener al menos 8 caracteres."
    );

    return;
  }

  const boton =
    document.querySelector(
      ".btn-guardar"
    );

  try {
    if (boton) {
      boton.disabled = true;
      boton.textContent =
        usuarioEditandoId
          ? "Actualizando..."
          : "Guardando...";
    }

    const cuerpo = {
      cedula,
      nombreCompleto: nombre,
      email: document.getElementById("email").value,
      dependenciaId:
        Number(dependenciaId),
      rol:
        convertirRolApi(tipoUsuario),
      estado:
        convertirEstadoApi(estado)
    };

    if (password) {
      cuerpo.password = password;
    }

    if (usuarioEditandoId) {
      cuerpo.motivoCambio = motivoCambio;
    }

    const respuesta = await fetch(
      usuarioEditandoId
        ? `/api/usuarios/${usuarioEditandoId}`
        : "/api/usuarios",
      {
        method:
          usuarioEditandoId
            ? "PATCH"
            : "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(cuerpo)
      }
    );

    const datos =
      await obtenerRespuestaJson(respuesta);

    if (respuesta.status === 401) {
      window.location.href =
        "login_admin.html";

      return;
    }

    if (!respuesta.ok) {
      throw new Error(
        datos.error ||
        "No fue posible guardar el usuario."
      );
    }

    await cargarUsuariosDesdeApi();
    limpiarFormulario();
    document.getElementById("modalFormularioUsuario").close();
    cargarUsuarios();

    alert(
      datos.mensaje ||
      (
        usuarioEditandoId
          ? "Usuario actualizado correctamente."
          : "Usuario creado correctamente."
      )
    );
  } catch (error) {
    console.error(
      "Error al guardar usuario:",
      error
    );

    alert(error.message);
  } finally {
    if (boton) {
      boton.disabled = false;
      boton.textContent =
        "Guardar usuario";
    }
  }
}

function coincideBusqueda(usuario, busqueda) {
  const texto = normalizarTexto(busqueda);

  if (!texto) return true;

  return (
    normalizarTexto(usuario.cedula).includes(texto) ||
    normalizarTexto(usuario.nombre).includes(texto) ||
    normalizarTexto(usuario.tipoDependencia).includes(texto) ||
    normalizarTexto(usuario.dependencia || usuario.sucursal || usuario.oficina).includes(texto) ||
    normalizarTexto(obtenerDependenciaVisible(usuario)).includes(texto) ||
    normalizarTexto(usuario.tipoUsuario).includes(texto) ||
    normalizarTexto(usuario.estado).includes(texto)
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

function badgePassword(usuario) {
  if (!["Usuario","Administrador"].includes(usuario.tipoUsuario)) {
    return `<span class="badge">No aplica</span>`;
  }

  if (
    usuario.requiereCambioPassword === true ||
    usuario.requiereCambioPassword === "true" ||
    usuario.passwordTemporal === true ||
    usuario.passwordTemporal === "true"
  ) {
    return `<span class="badge badge-inactivo">Cambio pendiente</span>`;
  }

  return `<span class="badge badge-activo">Actualizada</span>`;
}

function cargarUsuarios() {
  const tabla =
    document.getElementById(
      "tablaUsuarios"
    );

  const busqueda =
    document.getElementById(
      "busquedaUsuario"
    )
      ? document.getElementById(
          "busquedaUsuario"
        ).value
      : "";

  let usuarios =
    obtenerUsuarios();

  usuarios = usuarios
    .filter(usuario =>
      coincideBusqueda(
        usuario,
        busqueda
      )
    )
    .sort(
      (a, b) =>
        Number(b.id || 0) -
        Number(a.id || 0)
    );

  if(busquedaPaginaUsuarios !== busqueda){paginaUsuarios=1;busquedaPaginaUsuarios=busqueda;}
  const totalPaginas=Math.max(1,Math.ceil(usuarios.length/10));
  paginaUsuarios=Math.min(paginaUsuarios,totalPaginas);
  document.getElementById('paginaUsuariosInfo').textContent='Página '+paginaUsuarios+' de '+totalPaginas+' · '+usuarios.length+' resultados';
  document.getElementById('paginaUsuariosAnterior').disabled=paginaUsuarios===1;
  document.getElementById('paginaUsuariosSiguiente').disabled=paginaUsuarios===totalPaginas;
  usuarios=usuarios.slice((paginaUsuarios-1)*10,paginaUsuarios*10);
  if (usuarios.length === 0) {
    tabla.innerHTML = `
      <tr>
        <td
          colspan="6"
          class="sin-registros">
          No hay usuarios registrados.
        </td>
      </tr>
    `;

    actualizarResumenUsuarios();
    return;
  }

  tabla.innerHTML = "";

  usuarios.forEach(usuario => {
    tabla.innerHTML += `
      <tr>
        <td>
          ${escaparHTML(usuario.cedula)}
        </td>

        <td>
          ${escaparHTML(usuario.nombre)}
        </td>

        <td>
          ${escaparHTML(
            obtenerDependenciaVisible(
              usuario
            )
          )}
        </td>

        <td>
          ${badgeTipo(usuario.tipoUsuario)}
        </td>

        <td>
          ${badgeEstado(usuario.estado)}
        </td>

        <td>
          <details class="menu-acciones-usuario"><summary>Acciones ▼</summary><div class="acciones-tabla">

            <button
              type="button"
              class="btn-ver"
              onclick="abrirDetalle(${Number(usuario.id)})">
              Ver
            </button>

            <button
              type="button"
              class="btn-editar"
              onclick="editarUsuario(${Number(usuario.id)})">
              Editar
            </button>

            <button
              type="button"
              class="btn-estado"
              onclick="cambiarEstadoUsuario(${Number(usuario.id)})">
              ${
                usuario.estado === "Activo"
                  ? "Inactivar"
                  : "Activar"
              }
            </button>

            <button
              type="button"
              class="btn-estado"
              onclick="eliminarUsuario(${Number(usuario.id)})">
              Eliminar
            </button>

          </div></details>
        </td>
      </tr>
    `;
  });

  actualizarResumenUsuarios();
}

function actualizarResumenUsuarios() {
  const usuarios =
    obtenerUsuarios();

  const activos = usuarios.filter(
    usuario =>
      usuario.estado === "Activo"
  ).length;

  const inactivos = usuarios.filter(
    usuario =>
      usuario.estado === "Inactivo"
  ).length;

  const soporte = usuarios.filter(
    usuario =>
      usuario.tipoUsuario ===
        "Soporte IT" ||
      usuario.tipoUsuario ===
        "Administrador"
  ).length;

  const asignaciones = [
    [
      "resumenTotalUsuarios",
      usuarios.length
    ],
    [
      "resumenUsuariosActivos",
      activos
    ],
    [
      "resumenUsuariosInactivos",
      inactivos
    ],
    [
      "resumenUsuariosSoporte",
      soporte
    ]
  ];

  asignaciones.forEach(
    ([id, valor]) => {
      const elemento =
        document.getElementById(id);

      if (elemento) {
        elemento.textContent = valor;
      }
    }
  );

  const contador =
    document.getElementById(
      "cantidadUsuariosVisibles"
    );

  const tabla =
    document.getElementById(
      "tablaUsuarios"
    );

  if (contador && tabla) {
    const filas = Array.from(
      tabla.querySelectorAll("tr")
    ).filter(
      fila =>
        !fila.querySelector(
          ".sin-registros"
        )
    );

    contador.textContent =
      filas.length;
  }
}

function editarUsuario(id) {
  const usuario = obtenerUsuarios().find(
    item =>
      Number(item.id) === Number(id)
  );

  if (!usuario) {
    return;
  }

  document.getElementById(
    "usuarioEditandoId"
  ).value = usuario.id;

  document.getElementById(
    "cedula"
  ).value = usuario.cedula || "";

  document.getElementById(
    "nombre"
  ).value = usuario.nombre || "";
  document.getElementById("email").value = usuario.email || "";

  document.getElementById(
    "tipoDependencia"
  ).value =
    usuario.tipoDependencia || "";

  controlarTipoDependencia();

  document.getElementById(
    "dependencia"
  ).value =
    String(usuario.dependenciaId || "");

  document.getElementById(
    "tipoUsuario"
  ).value =
    usuario.tipoUsuario || "";

  document.getElementById(
    "password"
  ).value = "";

  document.getElementById(
    "password"
  ).placeholder =
    "Dejar vacío para conservar la contraseña";

  document.getElementById(
    "estado"
  ).value =
    usuario.estado || "Activo";

  document.getElementById(
    "tituloFormulario"
  ).textContent =
    "Editar usuario";

  const grupoMotivoCambio =
    document.getElementById(
      "grupoMotivoCambio"
    );

  const motivoCambio =
    document.getElementById(
      "motivoCambio"
    );

  if (grupoMotivoCambio) {
    grupoMotivoCambio.style.display = "block";
  }

  if (motivoCambio) {
    motivoCambio.value = "";
  }

  document.getElementById("modalFormularioUsuario").showModal();
}

async function cambiarEstadoUsuario(id) {
  const usuario = obtenerUsuarios().find(
    item =>
      Number(item.id) === Number(id)
  );

  if (!usuario) {
    return;
  }

  const nuevoEstado =
    usuario.estado === "Activo"
      ? "INACTIVO"
      : "ACTIVO";

  const accion =
    nuevoEstado === "INACTIVO"
      ? "inactivar"
      : "reactivar";

  if (
    !confirm(
      `¿Confirma que desea ${accion} a ${usuario.nombre}?`
    )
  ) {
    return;
  }

  try {
    const respuesta = await fetch(
      `/api/usuarios/${id}/estado`,
      {
        method: "PATCH",
        credentials: "same-origin",
        headers: {
          "Content-Type":
            "application/json"
        },
        body: JSON.stringify({
          estado: nuevoEstado
        })
      }
    );

    const datos =
      await obtenerRespuestaJson(respuesta);

    if (!respuesta.ok) {
      throw new Error(
        datos.error ||
        "No fue posible cambiar el estado."
      );
    }

    await cargarUsuariosDesdeApi();
    cargarUsuarios();

    alert(datos.mensaje);
  } catch (error) {
    console.error(
      "Error al cambiar estado:",
      error
    );

    alert(error.message);
  }
}

async function eliminarUsuario(id) {
  const usuario = obtenerUsuarios().find(
    item =>
      Number(item.id) === Number(id)
  );

  if (!usuario) {
    return;
  }

  const confirmado = confirm(
    `¿Eliminar definitivamente la cuenta de ${usuario.nombre} (${usuario.cedula})?

La cuenta dejará de existir y no podrá iniciar sesión.
Sus tickets, comentarios, nombre, cédula e historial se conservarán para Soporte.

Esta acción no se puede deshacer.`
  );

  if (!confirmado) {
    return;
  }

  try {
    const respuesta = await fetch(
      `/api/usuarios/${id}`,
      {
        method: "DELETE",
        credentials: "same-origin"
      }
    );

    const datos =
      await obtenerRespuestaJson(respuesta);

    if (!respuesta.ok) {
      throw new Error(
        datos.error ||
        "No fue posible eliminar el usuario."
      );
    }

    await cargarUsuariosDesdeApi();
    cargarUsuarios();

    alert(
      datos.mensaje ||
      "Cuenta eliminada y trazabilidad conservada."
    );
  } catch (error) {
    console.error(
      "Error al eliminar usuario:",
      error
    );

    alert(error.message);
  }
}

function abrirDetalle(id) {
  usuarioSeleccionadoId = id;

  const usuarios = obtenerUsuarios();
  const usuario = usuarios.find(item => Number(item.id) === Number(id));

  if (!usuario) return;

  document.getElementById("detalleCedula").textContent = usuario.cedula || "-";
  document.getElementById("detalleNombre").textContent = usuario.nombre || "-";
  document.getElementById("detalleTipoDependencia").textContent = usuario.tipoDependencia || "Sucursal";
  document.getElementById("detalleDependencia").textContent = obtenerDependenciaVisible(usuario) || "-";
  document.getElementById("detalleTipo").textContent = usuario.tipoUsuario || "-";
  document.getElementById("detalleEstado").textContent = usuario.estado || "-";
  document.getElementById("detalleFecha").textContent = usuario.fechaCreacion || "-";

  reiniciarHistorialUsuario();

  document.getElementById("modalDetalleUsuario").style.display = "flex";
}

function obtenerEtiquetaTipoCambio(tipo) {
  const etiquetas = {
    CREACION: "Creación de cuenta",
    MODIFICACION: "Modificación de datos",
    TRASLADO: "Traslado de dependencia",
    CAMBIO_ROL: "Cambio de rol",
    CAMBIO_ESTADO: "Cambio de estado",
    RESTABLECIMIENTO_PASSWORD:
      "Restablecimiento de contraseña",
    ELIMINACION: "Eliminación de cuenta"
  };

  return etiquetas[tipo] || tipo || "Movimiento";
}

function reiniciarHistorialUsuario() {
  const seccion = document.getElementById(
    "seccionHistorialUsuario"
  );

  const contenido = document.getElementById(
    "historialUsuarioContenido"
  );

  const boton = document.getElementById(
    "btnVerHistorialUsuario"
  );

  if (seccion) {
    seccion.style.display = "none";
    seccion.dataset.cargado = "false";
  }

  if (contenido) {
    contenido.innerHTML = `
      <p class="historial-usuario-vacio">
        No se ha consultado el historial.
      </p>
    `;
  }

  if (boton) {
    boton.disabled = false;
    boton.textContent = "Ver historial";
  }
}

async function mostrarHistorialUsuario() {
  if (!usuarioSeleccionadoId) {
    return;
  }

  const seccion = document.getElementById(
    "seccionHistorialUsuario"
  );

  const contenido = document.getElementById(
    "historialUsuarioContenido"
  );

  const boton = document.getElementById(
    "btnVerHistorialUsuario"
  );

  if (!seccion || !contenido || !boton) {
    return;
  }

  if (
    seccion.style.display !== "none" &&
    seccion.dataset.cargado === "true"
  ) {
    seccion.style.display = "none";
    boton.textContent = "Ver historial";
    return;
  }

  seccion.style.display = "block";
  boton.disabled = true;
  boton.textContent = "Consultando...";

  contenido.innerHTML = `
    <p class="historial-usuario-vacio">
      Cargando movimientos...
    </p>
  `;

  try {
    const respuesta = await fetch(
      `/api/usuarios/historial?usuarioId=${
        encodeURIComponent(usuarioSeleccionadoId)
      }`,
      {
        credentials: "same-origin"
      }
    );

    const datos =
      await obtenerRespuestaJson(respuesta);

    if (respuesta.status === 401) {
      window.location.href = "login_admin.html";
      return;
    }

    if (!respuesta.ok) {
      throw new Error(
        datos.error ||
        "No fue posible consultar el historial."
      );
    }

    const movimientos =
      Array.isArray(datos.historial)
        ? datos.historial
        : [];

    if (movimientos.length === 0) {
      contenido.innerHTML = `
        <p class="historial-usuario-vacio">
          Este usuario todavía no tiene movimientos registrados.
        </p>
      `;
    } else {
      contenido.innerHTML = movimientos
        .map(movimiento => {
          const anterior =
            movimiento.valor_anterior || "—";

          const nuevo =
            movimiento.valor_nuevo || "—";

          return `
            <article class="historial-usuario-item">

              <div class="historial-usuario-item-header">
                <strong>
                  ${escaparHTML(
                    obtenerEtiquetaTipoCambio(
                      movimiento.tipo_cambio
                    )
                  )}
                </strong>

                <time>
                  ${escaparHTML(
                    formatearFechaApi(
                      movimiento.created_at
                    )
                  )}
                </time>
              </div>

              <div class="historial-usuario-valores">
                <div>
                  <span>Valor anterior</span>
                  <strong>
                    ${escaparHTML(anterior)}
                  </strong>
                </div>

                <div>
                  <span>Valor nuevo</span>
                  <strong>
                    ${escaparHTML(nuevo)}
                  </strong>
                </div>
              </div>

              <p class="historial-usuario-motivo">
                <strong>Motivo:</strong>
                ${escaparHTML(
                  movimiento.motivo || "Sin motivo registrado"
                )}
              </p>

              <p class="historial-usuario-responsable">
                Realizado por:
                <strong>
                  ${escaparHTML(
                    movimiento
                      .realizado_por_nombre_historico ||
                    "Administrador"
                  )}
                </strong>
              </p>

            </article>
          `;
        })
        .join("");
    }

    seccion.dataset.cargado = "true";
    boton.textContent = "Ocultar historial";
  } catch (error) {
    console.error(
      "Error al consultar historial:",
      error
    );

    contenido.innerHTML = `
      <p class="historial-usuario-vacio">
        ${escaparHTML(error.message)}
      </p>
    `;

    boton.textContent = "Reintentar";
  } finally {
    boton.disabled = false;
  }
}

function cerrarModalDetalle() {
  document.getElementById("modalDetalleUsuario").style.display = "none";

  reiniciarHistorialUsuario();

  document.getElementById("detalleCedula").textContent = "";
  document.getElementById("detalleNombre").textContent = "";
  document.getElementById("detalleTipoDependencia").textContent = "";
  document.getElementById("detalleDependencia").textContent = "";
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

window.addEventListener(
  "load",
  async () => {
    try {
      await Promise.all([
        cargarDependenciasDesdeApi(),
        cargarUsuariosDesdeApi()
      ]);

      controlarTipoDependencia();
      cargarUsuarios();
    } catch (error) {
      console.error(
        "Error al cargar Gestión de usuarios:",
        error
      );

      alert(error.message);
    }
  }
);

async function cerrarSesionAdmin() {
  try {
    await fetch(
      "/api/auth/logout",
      {
        method: "POST",
        credentials: "same-origin"
      }
    );
  } catch (error) {
    console.error(
      "No fue posible cerrar la sesión:",
      error
    );
  }

  localStorage.removeItem("soporteActivo");
  localStorage.removeItem(
    "soporteNombreActivo"
  );
  localStorage.removeItem(
    "soporteTipoActivo"
  );

  window.location.href =
    "login_admin.html";
}
