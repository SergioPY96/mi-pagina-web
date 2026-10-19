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

    if (!['USUARIO','ADMINISTRADOR'].includes(datos.usuario.rol)) {
      window.location.replace("login_admin.html");
      return false;
    }

    if (datos.usuario.rol === 'USUARIO' && (datos.usuario.tipoDependencia !== 'Sucursal' || datos.usuario.dependenciaActiva !== true)) {
      window.location.replace('tickets.html');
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
  const resumen = document.getElementById('usuarioResumenHeader');
  const nombre = String(usuarioSesion?.nombreCompleto ?? '').trim();
  const dependencia = String(usuarioSesion?.dependencia ?? '').trim();
  resumen.textContent = nombre
    ? (dependencia ? nombre + ' (' + dependencia + ')' : nombre)
    : 'Usuario';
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
    activo: bien.activo,
    dependenciaId: bien.dependencia_id,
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
    const filtros = usuarioSesion?.rol === 'ADMINISTRADOR' ? '?' + new URLSearchParams({estado:document.getElementById('estadoBienes').value,dependenciaId:document.getElementById('sucursalBienes').value}) : '';
    const respuesta = await fetch("/api/bienes-uso" + filtros, {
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
        ${usuarioSesion.rol === 'ADMINISTRADOR' ? `<div class="acciones-bien"><strong>${bien.activo?'Activo':'Dado de baja'}</strong><button type="button" onclick="gestionarBien(${bien.id})">${bien.activo?'Dar de baja':'Reactivar / Reasignar equipo'}</button><button type="button" onclick="historialBien(${bien.id})">Ver historial</button></div>` : ''}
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
  if(usuarioSesion.rol === 'ADMINISTRADOR') await prepararAdministracionBienes();
  document.body.style.display = '';
  await cargarBienesUso();
});

let sucursalesBienes=[];
async function montarEncabezadoAdministrativoBienes(){
  // La página administrativa es la fuente única del encabezado y sus opciones.
  const [html,css]=await Promise.all(['panel_soporte.html','css/panel_soporte.css'].map(async url=>{
    const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw Error('No fue posible cargar la navegación administrativa.');return r.text();
  }));
  const plantilla=new DOMParser().parseFromString(html,'text/html');
  const hoja=new CSSStyleSheet();hoja.replaceSync(css);
  const selectorAdministrativo=/\.(?:topbar(?:-left|-right)?|portal-header|brand-header|brand-logo|brand-text|session-box|btn-salir-admin|menu-btn|sidebar(?:-[\w-]+)?|nav-icon|overlay)(?![\w-])/;
  function reglas(reglasCss){
    return Array.from(reglasCss).map(r=>{
      if(r.type===CSSRule.STYLE_RULE){const selectores=r.selectorText.split(',').filter(s=>selectorAdministrativo.test(s));return selectores.length?selectores.join(',')+'{'+r.style.cssText+'}':'';}
      if(r.type===CSSRule.MEDIA_RULE){const contenido=reglas(r.cssRules);return contenido?'@media '+r.conditionText+'{'+contenido+'}':'';}
      return '';
    }).join('\n');
  }
  const estilo=document.createElement('style');estilo.textContent=reglas(hoja.cssRules);document.head.append(estilo);
  const header=plantilla.querySelector('header.topbar');
  header.querySelector('.brand-text p').textContent='Consulte y gestione los bienes registrados por cada sucursal.';
  header.querySelector('#nombreSoporteHeader').textContent=usuarioSesion.nombreCompleto;
  header.querySelector('[onclick]').removeAttribute('onclick');
  header.querySelector('.btn-salir-admin:last-child').addEventListener('click',cerrarSesion);
  document.querySelector('header.topbar').replaceWith(header);
  const sidebar=plantilla.getElementById('sidebar'),overlay=plantilla.getElementById('overlay');
  document.body.prepend(sidebar,overlay);
  sidebar.querySelectorAll('a').forEach(a=>a.classList.toggle('activo',a.getAttribute('href')==='registro_bien_uso.html'));
  const abrir=()=>{sidebar.classList.add('active');overlay.classList.add('active');header.querySelector('#openBtn').setAttribute('aria-expanded','true');};
  const cerrar=()=>{sidebar.classList.remove('active');overlay.classList.remove('active');header.querySelector('#openBtn').setAttribute('aria-expanded','false');};
  header.querySelector('#openBtn').addEventListener('click',abrir);
  sidebar.querySelector('#closeBtn').addEventListener('click',cerrar);
  overlay.addEventListener('click',cerrar);
  sidebar.querySelectorAll('a').forEach(a=>a.addEventListener('click',cerrar));
  document.addEventListener('keydown',e=>{if(e.key==='Escape')cerrar();});
  for(const archivo of ['firma_usuario','notificaciones_tickets']){
    const link=document.createElement('link');link.rel='stylesheet';link.href='css/'+archivo+'.css';document.head.append(link);
  }
  window.abrirTicketNotificacion=ticket=>{location.href='panel_soporte.html?ticket='+encodeURIComponent(ticket.id);};
  for(const archivo of ['firma_usuario','notificaciones_tickets']){
    await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='js/'+archivo+'.js';script.onload=resolve;script.onerror=reject;document.body.append(script);});
  }
}
async function apiBienes(ruta,opciones={}) {
  const r=await fetch('/api/bienes-uso'+ruta,{credentials:'same-origin',cache:'no-store',...opciones});
  const d=await r.json();if(!r.ok)throw Error(d.error||'No fue posible completar la operación.');return d;
}
async function prepararAdministracionBienes(){
  document.querySelector('.panel-formulario').hidden=true;
  document.querySelector('.layout-registro').style.gridTemplateColumns='minmax(0,1fr)';
  document.querySelector('.bienvenida-texto h2').textContent='Bienes de uso de las sucursales';
  document.querySelector('.bienvenida-texto p').textContent='Consulte y gestione los bienes de uso y su historial.';
  document.querySelector('.panel-listado .panel-header p').textContent='Inventario de todas las sucursales.';
  await montarEncabezadoAdministrativoBienes();
  const filtros=document.createElement('div');filtros.className='acciones-bien';
  filtros.innerHTML='<label>Sucursal <select id="sucursalBienes"><option value="">Todas</option></select></label><label>Estado <select id="estadoBienes"><option value="activos">Activos</option><option value="bajas">Dados de baja</option><option value="todos">Todos</option></select></label>';
  document.querySelector('.toolbar-bienes').before(filtros);
  filtros.addEventListener('change',cargarBienesUso);
  try{
    sucursalesBienes=(await apiBienes('/sucursales')).sucursales;
    for(const d of sucursalesBienes)document.getElementById('sucursalBienes').add(new Option(d.nombre,d.id));
  }catch(e){alert(e.message);}
}
function dialogoBien(titulo){
  const d=document.createElement('dialog');d.className='dialogo-bien';
  const h=document.createElement('h3');h.textContent=titulo;
  const cerrar=document.createElement('button');cerrar.type='button';cerrar.textContent='Cerrar';cerrar.onclick=()=>d.close();
  d.append(h,cerrar);d.addEventListener('close',()=>d.remove());document.body.append(d);return d;
}
function gestionarBien(id){
  const b=bienesUsoApi.find(b=>b.id===id);if(!b)return;
  const d=dialogoBien((b.activo?'Dar de baja: ':'Reactivar / Reasignar: ')+b.codigo);
  const f=document.createElement('form');f.className='form-grid';
  f.innerHTML=(b.activo?'<p>El equipo dejará de estar disponible para la sucursal. Su historial se conservará.</p>':
    '<label>Sucursal destino<select name="dependenciaId" required></select></label><label>Tipo de equipo<select name="tipoEquipo" required></select></label><label>Descripción<input name="descripcion" maxlength="200" required></label><label>Observación<textarea name="observacion" maxlength="4000"></textarea></label>')+
    '<label>Motivo obligatorio<textarea name="motivo" maxlength="2000" required></textarea></label><p role="status"></p><button type="submit">Confirmar</button>';
  if(!b.activo){
    for(const s of sucursalesBienes.filter(s=>s.activa))f.elements.dependenciaId.add(new Option(s.nombre,s.id));
    f.elements.dependenciaId.value=b.dependenciaId;
    for(const t of ['CPU','Notebook','Impresora','Monitor','Router','Teléfono IP','Otro'])f.elements.tipoEquipo.add(new Option(t,t));
    f.elements.tipoEquipo.value=b.tipoEquipo;f.elements.descripcion.value=b.descripcion;f.elements.observacion.value=b.observacion;
  }
  f.onsubmit=async e=>{
    e.preventDefault();const boton=f.querySelector('[type=submit]');boton.disabled=true;
    try{
      await apiBienes('/'+id+'/gestion',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({...Object.fromEntries(new FormData(f)),accion:b.activo?'BAJA':'REACTIVACION_REASIGNACION'})});
      d.close();await cargarBienesUso();
    }catch(e){f.querySelector('[role=status]').textContent=e.message;}finally{boton.disabled=false;}
  };
  d.append(f);d.showModal();
}
async function historialBien(id){
  try{
    const {historial}=await apiBienes('/'+id+'/historial');const d=dialogoBien('Historial del bien');
    const campos={codigo:'Código',dependencia:'Sucursal',tipo_equipo:'Tipo',descripcion:'Descripción',observacion:'Observación',activo:'Activo',registrado_por_id:'Registrado por (ID)',created_at:'Fecha de registro',updated_at:'Última actualización'};
    for(const h of historial){
      const a=document.createElement('article');
      const t=document.createElement('h4');t.textContent=h.accion+' · '+formatearFecha(h.fecha)+' · '+h.administrador_nombre;
      const m=document.createElement('p');m.textContent='Motivo: '+h.motivo;a.append(t,m);
      for(const [nombre,datos] of [['Antes',h.datos_anteriores],['Después',h.datos_nuevos]]){
        const bloque=document.createElement('div'),titulo=document.createElement('strong');titulo.textContent=nombre;bloque.append(titulo);
        for(const [clave,etiqueta] of Object.entries(campos)){const p=document.createElement('p');p.textContent=etiqueta+': '+(datos[clave]??'—');bloque.append(p);}
        a.append(bloque);
      }d.append(a);
    }
    if(!historial.length){const p=document.createElement('p');p.textContent='Sin movimientos administrativos registrados. No se reconstruyen datos anteriores.';d.append(p);}
    d.showModal();
  }catch(e){alert(e.message);}
}
