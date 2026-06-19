function obtenerBienesUso() {
  return JSON.parse(localStorage.getItem("bienesUsoRegistrados")) || [];
}

function guardarBienesUso(bienes) {
  localStorage.setItem("bienesUsoRegistrados", JSON.stringify(bienes));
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

function extraerNumeroSucursal(valor) {
  const texto = String(valor || "");
  const coincidencias = texto.match(/\d+/g);

  if (!coincidencias || coincidencias.length === 0) {
    return "";
  }

  const ultimoNumero = coincidencias[coincidencias.length - 1];

  return String(parseInt(ultimoNumero, 10));
}

function cerrarSesion() {
  localStorage.removeItem("usuarioActivo");
  localStorage.removeItem("nombreActivo");
  localStorage.removeItem("tipoUsuarioActivo");
  localStorage.removeItem("sucursalActivo");
  localStorage.removeItem("tipoDependenciaActivo");
  localStorage.removeItem("dependenciaActivo");

  window.location.href = "login.html";
}

function mostrarUsuario() {
  const usuario = localStorage.getItem("usuarioActivo");
  const usuarioLogueado = document.getElementById("usuarioLogueado");

  if (usuarioLogueado) {
    usuarioLogueado.textContent = usuario || "Usuario";
  }
}

function obtenerDependenciaUsuarioActivo() {
  let tipoDependencia = localStorage.getItem("tipoDependenciaActivo");
  let dependencia = localStorage.getItem("dependenciaActivo");

  if (tipoDependencia && dependencia) {
    return {
      tipoDependencia,
      dependencia
    };
  }

  const usuarioActivo = localStorage.getItem("usuarioActivo");
  const usuarios = JSON.parse(localStorage.getItem("usuariosSistema")) || [];

  const usuarioEncontrado = usuarios.find(usuario =>
    String(usuario.cedula).toLowerCase() === String(usuarioActivo).toLowerCase()
  );

  if (!usuarioEncontrado) {
    return {
      tipoDependencia: "",
      dependencia: ""
    };
  }

  tipoDependencia = usuarioEncontrado.tipoDependencia || "Sucursal";
  dependencia = usuarioEncontrado.dependencia || usuarioEncontrado.sucursal || usuarioEncontrado.oficina || "";

  localStorage.setItem("tipoDependenciaActivo", tipoDependencia);
  localStorage.setItem("dependenciaActivo", dependencia);

  if (tipoDependencia === "Oficina Central") {
    localStorage.setItem("sucursalActivo", `Oficina Central - ${dependencia}`);
  } else {
    localStorage.setItem("sucursalActivo", dependencia);
  }

  return {
    tipoDependencia,
    dependencia
  };
}

function obtenerDependenciaVisible(tipoDependencia, dependencia) {
  if (tipoDependencia === "Oficina Central") {
    return `Oficina Central - ${dependencia}`;
  }

  return dependencia;
}

function obtenerClaveDependencia(tipoDependencia, dependencia, dependenciaVisible) {
  const tipo = tipoDependencia || "";
  const dependenciaBase = dependencia || "";
  const visible = dependenciaVisible || dependenciaBase || "";

  const tipoNormalizado = normalizarTexto(tipo);
  const visibleNormalizado = normalizarTexto(visible);

  if (
    tipoNormalizado === "oficina central" ||
    visibleNormalizado.startsWith("oficina central")
  ) {
    let oficina = dependenciaBase;

    if (!oficina && visible) {
      oficina = String(visible)
        .replace(/oficina central/gi, "")
        .replace(/-/g, "")
        .trim();
    }

    return `oficina:${normalizarTexto(oficina || visible)}`;
  }

  const numeroSucursal = extraerNumeroSucursal(visible || dependenciaBase);

  if (numeroSucursal) {
    return `sucursal:${numeroSucursal}`;
  }

  return normalizarTexto(visible || dependenciaBase);
}

function obtenerClaveDependenciaActual() {
  const datos = obtenerDependenciaUsuarioActivo();
  const dependenciaVisible = obtenerDependenciaVisible(datos.tipoDependencia, datos.dependencia);

  return obtenerClaveDependencia(
    datos.tipoDependencia,
    datos.dependencia,
    dependenciaVisible
  );
}

function obtenerClaveDependenciaBien(bien) {
  return obtenerClaveDependencia(
    bien.tipoDependencia,
    bien.dependencia,
    bien.dependenciaVisible || bien.sucursal
  );
}

function mostrarDependenciaUsuario() {
  const datos = obtenerDependenciaUsuarioActivo();
  const label = document.getElementById("labelDependenciaRegistro");
  const input = document.getElementById("dependenciaRegistro");

  if (!label || !input) return;

  if (datos.tipoDependencia === "Oficina Central") {
    label.textContent = "Oficina asignada";
  } else {
    label.textContent = "Sucursal asignada";
  }

  input.value = obtenerDependenciaVisible(datos.tipoDependencia, datos.dependencia);
}

function limpiarFormulario() {
  document.getElementById("codigoBienUso").value = "";
  document.getElementById("tipoEquipo").value = "";
  document.getElementById("descripcionEquipo").value = "";
  document.getElementById("observacionBienUso").value = "";
}

function guardarBienUso() {
  const usuario = localStorage.getItem("usuarioActivo");
  const datosDependencia = obtenerDependenciaUsuarioActivo();

  const tipoDependencia = datosDependencia.tipoDependencia;
  const dependencia = datosDependencia.dependencia;
  const dependenciaVisible = obtenerDependenciaVisible(tipoDependencia, dependencia);
  const claveDependencia = obtenerClaveDependencia(tipoDependencia, dependencia, dependenciaVisible);

  const codigoBienUso = document.getElementById("codigoBienUso").value.trim();
  const tipoEquipo = document.getElementById("tipoEquipo").value;
  const descripcionEquipo = document.getElementById("descripcionEquipo").value.trim();
  const observacion = document.getElementById("observacionBienUso").value.trim();

  if (!tipoDependencia || !dependencia) {
    alert("Tu usuario no tiene una dependencia asignada. Contacta con Soporte IT.");
    return;
  }

  if (!codigoBienUso || !tipoEquipo || !descripcionEquipo) {
    alert("Completa el código de bien de uso, tipo de equipo y descripción.");
    return;
  }

  const bienes = obtenerBienesUso();

  /*
    El código de bien de uso se valida a nivel sistema.
    Así evitamos que el mismo código se registre en otra sucursal o dependencia.
  */
  const codigoDuplicado = bienes.some(bien =>
    normalizarTexto(bien.codigoBienUso) === normalizarTexto(codigoBienUso)
  );

  if (codigoDuplicado) {
    alert("Este código de bien de uso ya está registrado en el sistema.");
    return;
  }

  const fechaActual = new Date();

  bienes.push({
    id: Date.now(),

    /*
      El usuario queda solo como referencia de quién realizó el registro.
      El bien NO pertenece al usuario.
    */
    usuarioRegistro: usuario,

    /*
      Se conserva usuario por compatibilidad con datos anteriores,
      pero ya no se usa para filtrar los bienes.
    */
    usuario,

    /*
      Estos campos son los que determinan a qué sucursal/dependencia pertenece el bien.
    */
    tipoDependencia,
    dependencia,
    dependenciaVisible,
    claveDependencia,

    /*
      Compatibilidad con pantallas anteriores.
    */
    sucursal: dependenciaVisible,

    codigoBienUso,
    tipoEquipo,
    descripcionEquipo,
    observacion,
    fechaRegistro: fechaActual.toLocaleString("es-PY"),
    fechaISO: fechaActual.toISOString()
  });

  guardarBienesUso(bienes);
  limpiarFormulario();
  cargarBienesUso();

  alert("Bien de uso registrado correctamente para " + dependenciaVisible + ".");
}

function actualizarResumenBienes(bienesDependencia) {
  const resumen = document.getElementById("resumenBienes");

  if (!resumen) return;

  const total = bienesDependencia.length;

  const computadoras = bienesDependencia.filter(b =>
    b.tipoEquipo === "Computadora" ||
    b.tipoEquipo === "Notebook"
  ).length;

  const impresoras = bienesDependencia.filter(b =>
    b.tipoEquipo === "Impresora"
  ).length;

  resumen.innerHTML = `
    <div class="resumen-item">
      <span>Total</span>
      <strong>${total}</strong>
    </div>

    <div class="resumen-item">
      <span>PC / Notebook</span>
      <strong>${computadoras}</strong>
    </div>

    <div class="resumen-item">
      <span>Impresoras</span>
      <strong>${impresoras}</strong>
    </div>
  `;
}

function obtenerBienesDeDependenciaActual() {
  const claveActual = obtenerClaveDependenciaActual();

  if (!claveActual) {
    return [];
  }

  return obtenerBienesUso()
    .filter(bien => {
      const claveBien = bien.claveDependencia || obtenerClaveDependenciaBien(bien);

      return claveBien === claveActual;
    })
    .sort((a, b) => new Date(b.fechaISO || 0) - new Date(a.fechaISO || 0));
}

function cargarBienesUso() {
  const contenedor = document.getElementById("listaBienesUso");
  const busqueda = (document.getElementById("busquedaBienUso")?.value || "").trim().toLowerCase();

  if (!contenedor) return;

  let bienesDependencia = obtenerBienesDeDependenciaActual();

  actualizarResumenBienes(bienesDependencia);

  if (busqueda) {
    bienesDependencia = bienesDependencia.filter(bien => {
      const texto = `
        ${bien.codigoBienUso || ""}
        ${bien.tipoEquipo || ""}
        ${bien.descripcionEquipo || ""}
        ${bien.dependenciaVisible || ""}
        ${bien.sucursal || ""}
        ${bien.observacion || ""}
      `.toLowerCase();

      return texto.includes(busqueda);
    });
  }

  if (bienesDependencia.length === 0) {
    contenedor.innerHTML = `
      <div class="sin-registros">
        <strong>No hay registros para mostrar</strong>
        <p>Cuando se registre un código de bien de uso para esta dependencia, aparecerá en este listado.</p>
      </div>
    `;
    return;
  }

  contenedor.innerHTML = "";

  bienesDependencia.forEach(bien => {
    contenedor.innerHTML += `
      <div class="bien-card">
        <h4>${escaparHTML(bien.codigoBienUso)}</h4>

        <div class="bien-meta">
          <p>
            <span>Equipo</span>
            ${escaparHTML(bien.tipoEquipo)}
          </p>

          <p>
            <span>Descripción</span>
            ${escaparHTML(bien.descripcionEquipo)}
          </p>

          <p>
            <span>Fecha</span>
            ${escaparHTML(bien.fechaRegistro || "-")}
          </p>
        </div>
      </div>
    `;
  });
}

window.onload = () => {
  mostrarUsuario();
  mostrarDependenciaUsuario();
  cargarBienesUso();
};