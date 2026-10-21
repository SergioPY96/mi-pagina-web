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
  recientes.querySelector('h2').textContent='Tickets finalizados recientemente';
  recientes.querySelector('.dashboard-eyebrow').textContent='Finalizados';
  recientes.querySelector('.dashboard-panel-header p').remove();
  const listaFinalizados=document.getElementById('ultimosTickets');
  const paginacion=nodo('div',null,'inicio-paginacion');
  listaFinalizados.after(paginacion);
  let paginaFinalizados=0;
  const porPagina=5;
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
    const finalizados=tickets
      .filter(t=>t.estado==='Finalizado')
      .sort((a,b)=>new Date(b.fechaFinalizado||b.fechaISO||0)-new Date(a.fechaFinalizado||a.fechaISO||0));
    const totalPaginas=Math.ceil(finalizados.length/porPagina);
    paginaFinalizados=Math.min(paginaFinalizados,Math.max(0,totalPaginas-1));
    listaFinalizados.replaceChildren();
    paginacion.replaceChildren();
    if(!finalizados.length){listaFinalizados.append(nodo('p','Todavía no hay tickets finalizados.','inicio-sin-finalizados'));return;}
    const tabla=nodo('table');tabla.innerHTML='<thead><tr><th>N.º</th><th>Solicitud</th><th>Solicitante</th><th>Fecha de finalización</th></tr></thead>';
    const body=nodo('tbody');
    const inicioPagina=paginaFinalizados*porPagina;
    finalizados.slice(inicioPagina,inicioPagina+porPagina).forEach(t=>{
      const tr=nodo('tr');
      const link=nodo('a',t.numeroTicket||String(t.id));link.href='panel_soporte.html?ticket='+encodeURIComponent(t.id);
      const fechaFinalizado=t.fechaFinalizado||t.fechaISO;
      const fecha=fechaFinalizado?new Date(fechaFinalizado).toLocaleString('es-PY'):'Fecha no disponible';
      for(const valor of [link,obtenerDescripcionBreve(t.descripcion),t.usuarioCreadorNombre||t.usuarioCreador,fecha]){const td=nodo('td');if(valor instanceof Node)td.append(valor);else td.textContent=valor||'—';tr.append(td);}body.append(tr);
    });
    tabla.append(body);listaFinalizados.append(tabla);
    if(totalPaginas>1){
      const anterior=nodo('button','← Anterior','inicio-pagina-btn');anterior.type='button';anterior.disabled=paginaFinalizados===0;
      anterior.addEventListener('click',()=>{paginaFinalizados--;window.actualizarInicioVisual();});
      const estado=nodo('span',`Página ${paginaFinalizados+1} de ${totalPaginas}`,'inicio-pagina-estado');
      const siguiente=nodo('button','Siguiente →','inicio-pagina-btn');siguiente.type='button';siguiente.disabled=paginaFinalizados>=totalPaginas-1;
      siguiente.addEventListener('click',()=>{paginaFinalizados++;window.actualizarInicioVisual();});
      paginacion.append(anterior,estado,siguiente);
    }
  };
})();
