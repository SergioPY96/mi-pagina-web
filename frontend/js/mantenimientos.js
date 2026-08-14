const estado = {
  bienes: [],
  mantenimientos: [],
  editandoId: null
};

const $ = id => document.getElementById(id);

function fechaLocal(valor) {
  if (!valor) return "Sin definir";
  return new Intl.DateTimeFormat("es-PY", {
    day: "2-digit", month: "2-digit", year: "numeric"
  }).format(new Date(`${String(valor).slice(0, 10)}T12:00:00`));
}

function escapar(valor) {
  const div = document.createElement("div");
  div.textContent = valor ?? "";
  return div.innerHTML;
}

async function api(url, opciones = {}) {
  const respuesta = await fetch(url, {
    credentials: "same-origin",
    headers: { "Accept": "application/json", "Content-Type": "application/json", ...(opciones.headers || {}) },
    ...opciones
  });
  const datos = await respuesta.json().catch(() => ({}));
  if (respuesta.status === 401 || respuesta.status === 403) {
    window.location.replace("login_admin.html");
    throw new Error("Sesión no válida");
  }
  if (!respuesta.ok) throw new Error(datos.error || "Ocurrió un error inesperado");
  return datos;
}

function mostrarMensaje(texto, tipo) {
  const elemento = $("mensajeFormulario");
  elemento.textContent = texto;
  elemento.className = `form-message show ${tipo}`;
}

function poblarEquipos() {
  const selector = $("bienUsoId");
  selector.innerHTML = '<option value="">Seleccione un equipo</option>';
  estado.bienes
    .filter(bien => ["CPU", "Impresora", "Notebook"].includes(bien.tipo_equipo))
    .forEach(bien => {
      const opcion = document.createElement("option");
      opcion.value = bien.id;
      opcion.textContent = `${bien.codigo} · ${bien.tipo_equipo} · ${bien.dependencia}`;
      selector.appendChild(opcion);
    });
}

function actualizarDetalleEquipo() {
  const bien = estado.bienes.find(item => String(item.id) === $("bienUsoId").value);
  $("detalleEquipo").textContent = bien
    ? `${bien.descripcion} — ${bien.dependencia}`
    : "Solo se muestran CPU, impresoras y notebooks activos.";
}

function renderizar() {
  const consulta = $("buscar").value.trim().toLowerCase();
  const tipoEquipo = $("filtroTipoEquipo").value;
  const tipoMantenimiento = $("filtroMantenimiento").value;
  const items = estado.mantenimientos.filter(item => {
    const contenido = [item.codigo, item.tipo_equipo, item.descripcion, item.dependencia, item.tecnico, item.tareas_realizadas, item.resultado].join(" ").toLowerCase();
    return (!consulta || contenido.includes(consulta)) &&
      (!tipoEquipo || item.tipo_equipo === tipoEquipo) &&
      (!tipoMantenimiento || item.tipo_mantenimiento === tipoMantenimiento);
  });

  $("totalMantenimientos").textContent = estado.mantenimientos.length;
  if (!items.length) {
    $("listaMantenimientos").innerHTML = '<div class="empty-state">No hay mantenimientos que coincidan con la búsqueda.</div>';
    return;
  }

  $("listaMantenimientos").innerHTML = items.map(item => `
    <article class="maintenance-item">
      <div class="item-top">
        <div><div class="item-code">${escapar(item.codigo)} · ${escapar(item.tipo_equipo)}</div><div class="item-meta">${escapar(item.descripcion)} — ${escapar(item.dependencia)}</div></div>
        <div class="badges"><span class="badge ${item.tipo_mantenimiento === "Correctivo" ? "correctivo" : ""}">${escapar(item.tipo_mantenimiento)}</span><span class="badge ${item.estado_equipo === "Fuera de servicio" ? "fuera" : ""}">${escapar(item.estado_equipo)}</span></div>
      </div>
      <div class="item-details">
        <div class="detail"><strong>Fecha</strong><span>${fechaLocal(item.fecha_mantenimiento)}</span></div>
        <div class="detail"><strong>Próximo mantenimiento</strong><span>${fechaLocal(item.proximo_mantenimiento)}</span></div>
        <div class="detail wide"><strong>Tareas realizadas</strong><span>${escapar(item.tareas_realizadas)}</span></div>
        <div class="detail wide"><strong>Resultado</strong><span>${escapar(item.resultado)}</span></div>
        ${item.observaciones ? `<div class="detail wide"><strong>Observaciones</strong><span>${escapar(item.observaciones)}</span></div>` : ""}
      </div>
      <div class="item-footer"><span>Registrado por ${escapar(item.tecnico)}</span><div class="item-actions"><button type="button" data-edit="${item.id}">Editar</button><button type="button" class="delete" data-delete="${item.id}">Eliminar</button></div></div>
    </article>`).join("");
}

function limpiarFormulario() {
  estado.editandoId = null;
  $("formMantenimiento").reset();
  $("fechaMantenimiento").value = new Date().toISOString().slice(0, 10);
  $("tituloFormulario").textContent = "Nuevo mantenimiento";
  $("guardarMantenimiento").textContent = "Guardar mantenimiento";
  $("cancelarEdicion").hidden = true;
  $("mensajeFormulario").className = "form-message";
  actualizarDetalleEquipo();
}

function editar(id) {
  const item = estado.mantenimientos.find(registro => registro.id === id);
  if (!item) return;
  estado.editandoId = id;
  $("bienUsoId").value = item.bien_uso_id;
  $("tipoMantenimiento").value = item.tipo_mantenimiento;
  $("fechaMantenimiento").value = String(item.fecha_mantenimiento).slice(0, 10);
  $("tareasRealizadas").value = item.tareas_realizadas;
  $("resultado").value = item.resultado;
  $("estadoEquipo").value = item.estado_equipo;
  $("proximoMantenimiento").value = item.proximo_mantenimiento ? String(item.proximo_mantenimiento).slice(0, 10) : "";
  $("observaciones").value = item.observaciones || "";
  $("tituloFormulario").textContent = "Editar mantenimiento";
  $("guardarMantenimiento").textContent = "Guardar cambios";
  $("cancelarEdicion").hidden = false;
  actualizarDetalleEquipo();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function guardar(evento) {
  evento.preventDefault();
  const boton = $("guardarMantenimiento");
  const datos = {
    bienUsoId: $("bienUsoId").value,
    tipoMantenimiento: $("tipoMantenimiento").value,
    fechaMantenimiento: $("fechaMantenimiento").value,
    tareasRealizadas: $("tareasRealizadas").value,
    resultado: $("resultado").value,
    estadoEquipo: $("estadoEquipo").value,
    proximoMantenimiento: $("proximoMantenimiento").value,
    observaciones: $("observaciones").value
  };
  boton.disabled = true;
  try {
    const editando = estado.editandoId;
    await api(editando ? `/api/mantenimientos/${editando}` : "/api/mantenimientos", {
      method: editando ? "PATCH" : "POST", body: JSON.stringify(datos)
    });
    await cargarMantenimientos();
    limpiarFormulario();
    mostrarMensaje(editando ? "Mantenimiento actualizado correctamente." : "Mantenimiento registrado correctamente.", "success");
  } catch (error) {
    mostrarMensaje(error.message, "error");
  } finally {
    boton.disabled = false;
  }
}

async function eliminar(id) {
  if (!window.confirm("¿Desea eliminar este registro de mantenimiento?")) return;
  try {
    await api(`/api/mantenimientos/${id}`, { method: "DELETE" });
    await cargarMantenimientos();
    if (estado.editandoId === id) limpiarFormulario();
  } catch (error) {
    window.alert(error.message);
  }
}

async function cargarMantenimientos() {
  const datos = await api("/api/mantenimientos");
  estado.mantenimientos = datos.mantenimientos || [];
  renderizar();
}

async function iniciar() {
  while (!window.usuarioSesion) await new Promise(resolve => setTimeout(resolve, 20));
  $("nombreSoporteHeader").textContent = window.usuarioSesion.nombreCompleto || "Soporte IT";
  const [bienes] = await Promise.all([api("/api/bienes-uso"), cargarMantenimientos()]);
  estado.bienes = bienes.bienes || [];
  poblarEquipos();
  limpiarFormulario();
}

$("openBtn").addEventListener("click", () => { $("sidebar").classList.add("active"); $("overlay").classList.add("active"); });
[$("closeBtn"), $("overlay")].forEach(el => el.addEventListener("click", () => { $("sidebar").classList.remove("active"); $("overlay").classList.remove("active"); }));
$("bienUsoId").addEventListener("change", actualizarDetalleEquipo);
$("formMantenimiento").addEventListener("submit", guardar);
$("cancelarEdicion").addEventListener("click", limpiarFormulario);
[$("buscar"), $("filtroTipoEquipo"), $("filtroMantenimiento")].forEach(el => el.addEventListener("input", renderizar));
$("listaMantenimientos").addEventListener("click", evento => {
  const editarId = Number(evento.target.dataset.edit);
  const eliminarId = Number(evento.target.dataset.delete);
  if (editarId) editar(editarId);
  if (eliminarId) eliminar(eliminarId);
});
$("cerrarSesion").addEventListener("click", async () => {
  try { await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }); } finally { window.location.replace("login_admin.html"); }
});

document.addEventListener("DOMContentLoaded", () => iniciar().catch(error => {
  $("listaMantenimientos").innerHTML = `<div class="empty-state">${escapar(error.message)}</div>`;
}));
