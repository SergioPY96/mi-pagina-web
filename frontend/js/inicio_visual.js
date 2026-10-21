(() => {
  const nodo=(tag,texto,clase)=>{const n=document.createElement(tag);if(texto)n.textContent=texto;if(clase)n.className=clase;return n;};
  const main=document.querySelector('.index-main');main.classList.add('inicio-visual');
  document.querySelector('.hero-actions').remove();
  // Conservar destinos del cálculo existente sin repetirlos en la pantalla.
  const anteriores=document.querySelector('.hero-right');anteriores.hidden=true;
  const grid=document.querySelector('.dashboard-grid');
  const resumen=document.querySelector('.dashboard-side > .dashboard-panel');
  const recientes=document.getElementById('ultimosTickets').closest('.dashboard-panel');
  grid.replaceChildren(recientes,resumen);
  recientes.querySelector('h2').textContent='Últimos tickets registrados';
  recientes.querySelector('.dashboard-eyebrow').textContent='Tickets recientes';
  recientes.querySelector('.dashboard-panel-header p').remove();
  resumen.querySelector('h2').textContent='Estado general del servicio';
  resumen.querySelector('.dashboard-panel-header p').textContent='Vista actual de la operación de Soporte IT.';
  resumen.querySelector('.operacion-lista').hidden=true;
  resumen.querySelector('.panel-link').remove();
  const grafico=nodo('div',null,'servicio-grafico');resumen.append(grafico);
  const actualizacion=nodo('p',null,'servicio-actualizacion');resumen.append(actualizacion);
  const decoracion=nodo('div',null,'hero-ilustracion');decoracion.setAttribute('aria-hidden','true');
  document.querySelector('.dashboard-hero').append(decoracion);
  window.actualizarInicioVisual=()=>{
    document.getElementById('textoBienvenidaSoporte').textContent='Monitoree solicitudes, administre usuarios, consulte el historial operativo y mantenga el servicio en funcionamiento.';
    const tickets=obtenerTickets();
    const grupos=[['Pendiente','Pendientes','#ffb619'],['En proceso','En atención','#2879ff'],['Pendiente de conformidad','Por confirmar','#19b77b'],['Reabierto','Reabiertos','#ff514b']];
    const activos=tickets.filter(t=>t.estado!=='Finalizado');
    const otros=activos.filter(t=>!grupos.some(g=>g[0]===t.estado)).length;
    const filas=grupos.map(([estado,label,color])=>[label,activos.filter(t=>t.estado===estado).length,color]);
    if(otros)filas.push(['Otros activos',otros,'#94a3b8']);
    grafico.replaceChildren();const aro=nodo('div',null,'servicio-aro'),leyenda=nodo('div',null,'servicio-leyenda');
    let inicio=0;const segmentos=[];
    for(const [label,total,color] of filas){const fin=inicio+(activos.length?total/activos.length*100:0);segmentos.push(`${color} ${inicio}% ${fin}%`);inicio=fin;const fila=nodo('div');const nombre=nodo('span',label);nombre.style.borderLeft='8px solid '+color;fila.append(nombre,nodo('strong',String(total)));leyenda.append(fila);}
    aro.style.background=activos.length?'conic-gradient('+segmentos.join(',')+')':'#e2e8f0';
    const centro=nodo('div');centro.append(nodo('strong',String(activos.length)),nodo('span','Tickets activos'));aro.append(centro);grafico.append(aro,leyenda);
    actualizacion.textContent='Última actualización · '+new Date().toLocaleString('es-PY');
    const lista=document.getElementById('ultimosTickets');lista.replaceChildren();
    if(!tickets.length){lista.append(nodo('p','No hay tickets recientes.'));return;}
    const tabla=nodo('table');tabla.innerHTML='<thead><tr><th>N.º</th><th>Título</th><th>Usuario</th><th>Estado</th><th>Prioridad</th><th>Fecha</th></tr></thead>';
    const body=nodo('tbody');
    [...tickets].sort((a,b)=>(obtenerFechaTicket(b)||0)-(obtenerFechaTicket(a)||0)).slice(0,5).forEach(t=>{
      const tr=nodo('tr');const link=nodo('a',t.numeroTicket||String(t.id));link.href='panel_soporte.html?ticket='+encodeURIComponent(t.id);
      const estado=nodo('span',t.estado,'estado-inicio');const color=grupos.find(g=>g[0]===t.estado)?.[2]||'#64748b';estado.style.borderColor=color;
      for(const valor of [link,t.descripcion,t.usuarioCreadorNombre,estado,t.prioridad||'Sin asignar',t.fecha]){const td=nodo('td');if(valor instanceof Node)td.append(valor);else td.textContent=valor||'—';tr.append(td);}body.append(tr);
    });tabla.append(body);lista.append(tabla);
  };
})();
