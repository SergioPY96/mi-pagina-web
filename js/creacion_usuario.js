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

/* MIGRA USUARIOS VIEJOS QUE SOLO TENÍAN SUCURSAL */
function migrarUsuariosAntiguos() {
  let usuarios = obtenerUsuarios();
  let huboCambios = false;

  usuarios = usuarios.map(usuario => {
    if (!usuario.tipoDependencia) {
      usuario.tipoDependencia = "Sucursal";
      usuario.dependencia = usuario.sucursal || usuario.dependencia || "";
      usuario.oficina = "";
      huboCambios = true;
    }

    if (!usuario.dependencia) {
      usuario.dependencia = usuario.sucursal || usuario.oficina || "";
      huboCambios = true;
    }

    if (usuario.tipoDependencia === "Sucursal") {
      usuario.sucursal = usuario.dependencia;
      usuario.oficina = "";
    }

    if (usuario.tipoDependencia === "Oficina Central") {
      usuario.oficina = usuario.dependencia;
      usuario.sucursal = "";
    }

    return usuario;
  });

  if (huboCambios) {
    guardarUsuarios(usuarios);
  }
}

function generarOpcionesSucursales() {
  let opciones = `<option value="">Seleccionar sucursal</option>`;

  for (let i = 1; i <= 100; i++) {
    const numero = String(i).padStart(2, "0");
    opciones += `<option value="Sucursal ${numero}">Sucursal ${numero}</option>`;
  }

  return opciones;
}

function generarOpcionesOficina() {
  return `
    <option value="">Seleccionar oficina / área</option>
    <option value="Administración">Administración</option>
    <option value="Contabilidad">Contabilidad</option>
    <option value="Tesorería">Tesorería</option>
    <option value="Recursos Humanos">Recursos Humanos</option>
    <option value="Compras">Compras</option>
    <option value="Facturación">Facturación</option>
    <option value="Gerencia">Gerencia</option>
    <option value="Depósito Central">Depósito Central</option>
    <option value="Informática">Informática</option>
    <option value="Auditoría">Auditoría</option>
    <option value="Marketing">Marketing</option>
    <option value="Call Center">Call Center</option>
  `;
}

function controlarTipoDependencia() {
  const tipoDependencia = document.getElementById("tipoDependencia").value;
  const labelDependencia = document.getElementById("labelDependencia");
  const selectDependencia = document.getElementById("dependencia");

  if (tipoDependencia === "Sucursal") {
    labelDependencia.textContent = "Sucursal asignada";
    selectDependencia.innerHTML = generarOpcionesSucursales();
    return;
  }

  if (tipoDependencia === "Oficina Central") {
    labelDependencia.textContent = "Oficina / Área asignada";
    selectDependencia.innerHTML = generarOpcionesOficina();
    return;
  }

  labelDependencia.textContent = "Dependencia";
  selectDependencia.innerHTML = `<option value="">Seleccione primero el tipo de dependencia</option>`;
}

function obtenerDependenciaVisible(usuario) {
  const tipoDependencia = usuario.tipoDependencia || "Sucursal";
  const dependencia = usuario.dependencia || usuario.sucursal || usuario.oficina || "";

  if (tipoDependencia === "Oficina Central") {
    return `Oficina Central - ${dependencia}`;
  }

  return dependencia;
}

function limpiarFormulario() {
  document.getElementById("usuarioEditandoId").value = "";
  document.getElementById("cedula").value = "";
  document.getElementById("nombre").value = "";
  document.getElementById("tipoDependencia").value = "";
  document.getElementById("tipoUsuario").value = "";
  document.getElementById("password").value = "";
  document.getElementById("estado").value = "Activo";
  document.getElementById("tituloFormulario").textContent = "Nuevo usuario";

  controlarTipoDependencia();
}

function cancelarEdicion() {
  limpiarFormulario();
}

function usuarioDebeCambiarPassword(tipoUsuario) {
  return tipoUsuario === "Usuario";
}

function guardarUsuario() {
  const usuarioEditandoId = document.getElementById("usuarioEditandoId").value;
  const cedula = document.getElementById("cedula").value.trim();
  const nombre = document.getElementById("nombre").value.trim();
  const tipoDependencia = document.getElementById("tipoDependencia").value;
  const dependencia = document.getElementById("dependencia").value;
  const tipoUsuario = document.getElementById("tipoUsuario").value;
  const password = document.getElementById("password").value.trim();
  const estado = document.getElementById("estado").value;

  if (!cedula || !nombre || !tipoDependencia || !dependencia || !tipoUsuario || !password || !estado) {
    alert("Completa todos los campos.");
    return;
  }

  let usuarios = obtenerUsuarios();

  const cedulaDuplicada = usuarios.some(usuario =>
    String(usuario.cedula).toLowerCase() === cedula.toLowerCase() &&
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
        const passwordAnterior = usuario.password || "";
        const tipoUsuarioAnterior = usuario.tipoUsuario || "";
        const cambioPassword = String(passwordAnterior) !== String(password);
        const cambioAUsuarioNormal = tipoUsuarioAnterior !== "Usuario" && tipoUsuario === "Usuario";

        usuario.cedula = cedula;
        usuario.nombre = nombre;
        usuario.tipoDependencia = tipoDependencia;
        usuario.dependencia = dependencia;
        usuario.sucursal = tipoDependencia === "Sucursal" ? dependencia : "";
        usuario.oficina = tipoDependencia === "Oficina Central" ? dependencia : "";
        usuario.tipoUsuario = tipoUsuario;
        usuario.password = password;
        usuario.estado = estado;
        usuario.fechaModificacion = fechaActual.toLocaleString("es-PY");

        /*
          Si es Usuario normal y Soporte modifica/asigna una contraseña,
          debe cambiarla en el próximo ingreso.
        */
        if (tipoUsuario === "Usuario" && (cambioPassword || cambioAUsuarioNormal)) {
          usuario.passwordTemporal = true;
          usuario.requiereCambioPassword = true;
          usuario.fechaPasswordTemporal = fechaActual.toLocaleString("es-PY");
        }

        /*
          Si es Soporte IT, no se obliga al cambio de contraseña inicial
          desde el login de usuarios normales.
        */
        if (tipoUsuario === "Soporte IT") {
          usuario.passwordTemporal = false;
          usuario.requiereCambioPassword = false;
        }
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
    tipoDependencia,
    dependencia,
    sucursal: tipoDependencia === "Sucursal" ? dependencia : "",
    oficina: tipoDependencia === "Oficina Central" ? dependencia : "",
    tipoUsuario,
    password,

    /*
      NUEVO:
      Los usuarios normales creados por Soporte IT deben cambiar
      la contraseña inicial en el primer ingreso.
    */
    passwordTemporal: usuarioDebeCambiarPassword(tipoUsuario),
    requiereCambioPassword: usuarioDebeCambiarPassword(tipoUsuario),
    fechaPasswordTemporal: usuarioDebeCambiarPassword(tipoUsuario)
      ? fechaActual.toLocaleString("es-PY")
      : "",

    estado,
    fechaCreacion: fechaActual.toLocaleString("es-PY"),
    fechaModificacion: ""
  });

  guardarUsuarios(usuarios);
  limpiarFormulario();
  cargarUsuarios();

  if (tipoUsuario === "Usuario") {
    alert("Usuario creado correctamente. Deberá cambiar la contraseña en el primer ingreso.");
  } else {
    alert("Usuario creado correctamente.");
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
  if (usuario.tipoUsuario !== "Usuario") {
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
        <td>${escaparHTML(obtenerDependenciaVisible(usuario))}</td>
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

  const tipoDependencia = usuario.tipoDependencia || "Sucursal";
  const dependencia = usuario.dependencia || usuario.sucursal || usuario.oficina || "";

  document.getElementById("usuarioEditandoId").value = usuario.id;
  document.getElementById("cedula").value = usuario.cedula || "";
  document.getElementById("nombre").value = usuario.nombre || "";
  document.getElementById("tipoDependencia").value = tipoDependencia;

  controlarTipoDependencia();

  document.getElementById("dependencia").value = dependencia;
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
  document.getElementById("detalleTipoDependencia").textContent = usuario.tipoDependencia || "Sucursal";
  document.getElementById("detalleDependencia").textContent = obtenerDependenciaVisible(usuario) || "-";
  document.getElementById("detalleTipo").textContent = usuario.tipoUsuario || "-";
  document.getElementById("detalleEstado").textContent = usuario.estado || "-";
  document.getElementById("detalleFecha").textContent = usuario.fechaCreacion || "-";

  document.getElementById("modalDetalleUsuario").style.display = "flex";
}

function cerrarModalDetalle() {
  document.getElementById("modalDetalleUsuario").style.display = "none";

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

window.addEventListener("load", () => {
  migrarUsuariosAntiguos();
  controlarTipoDependencia();
  cargarUsuarios();
});

function cerrarSesionAdmin() {
  localStorage.removeItem("soporteActivo");
  localStorage.removeItem("soporteNombreActivo");
  localStorage.removeItem("soporteTipoActivo");

  window.location.href = "login_admin.html";
}