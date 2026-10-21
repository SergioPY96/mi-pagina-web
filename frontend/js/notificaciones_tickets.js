(() => {
 const host=document.querySelector('[data-notificaciones-tickets]');if(!host)return;
 const elemento=(tag,texto,clase)=>{const n=document.createElement(tag);if(texto)n.textContent=texto;if(clase)n.className=clase;return n;};
 const boton=elemento('button','🔔','notificaciones-boton');boton.type='button';boton.setAttribute('aria-label','Notificaciones de tickets');boton.setAttribute('aria-expanded','false');
 const badge=elemento('span','0','notificaciones-badge');badge.hidden=true;boton.append(badge);
 const panel=elemento('section',null,'notificaciones-panel');panel.hidden=true;panel.setAttribute('aria-label','Notificaciones de tickets');
 const titulo=elemento('h3','Notificaciones');const todas=elemento('button','Marcar todas leídas');todas.type='button';todas.disabled=true;
 const estado=elemento('p');estado.setAttribute('role','status');const lista=elemento('div');
 const mas=elemento('button','Ver anteriores');mas.type='button';mas.hidden=true;
 panel.append(titulo,todas,estado,lista,mas);host.append(boton,panel);
 let ocupado=false,listando=false,temporizador,demora=30000,corte=null,cursor=null,iniciado=false;
 let conteoVisualAnterior=null,finAvisoVisual;
 function actualizarAvisoVisual(cantidad){
  if(!cantidad){clearTimeout(finAvisoVisual);boton.classList.remove('notificacion-nueva');}
  else if(conteoVisualAnterior!==null&&cantidad>conteoVisualAnterior){
   clearTimeout(finAvisoVisual);boton.classList.remove('notificacion-nueva');
   void boton.offsetWidth;
   boton.classList.add('notificacion-nueva');
   finAvisoVisual=setTimeout(()=>boton.classList.remove('notificacion-nueva'),1200);
  }
  conteoVisualAnterior=cantidad;
 }
 async function api(ruta,body){const r=await fetch('/api/notificaciones-tickets'+ruta,{method:body?'PATCH':'GET',credentials:'same-origin',cache:'no-store',headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined});if(!r.ok)throw Error('No fue posible actualizar las notificaciones.');return r.json();}
 async function contar(){
  if(!iniciado||ocupado||document.visibilityState!=='visible')return;
  ocupado=true;clearTimeout(temporizador);
  try{const r=await api('/no-leidas/count');badge.textContent=r.count>99?'99+':String(r.count);badge.hidden=!r.count;boton.setAttribute('aria-label',`Notificaciones de tickets: ${r.count} sin leer`);actualizarAvisoVisual(r.count);demora=30000;}
  catch{demora=Math.min(demora*2,300000);}finally{ocupado=false;temporizador=setTimeout(contar,demora);}
  if(!panel.hidden)await cargar();
 }
 function relativa(fecha){const minutos=Math.max(0,Math.floor((Date.now()-new Date(fecha))/60000));return minutos<1?'Ahora':minutos<60?`Hace ${minutos} min`:minutos<1440?`Hace ${Math.floor(minutos/60)} h`:new Date(fecha).toLocaleDateString('es-PY');}
 async function abrirTicket(id,desdeCampana=false){
  if(!/^[1-9]\d*$/.test(String(id)))return;
  try{const r=await fetch('/api/tickets/'+encodeURIComponent(id),{credentials:'same-origin',cache:'no-store'});if(!r.ok)throw Error();const {ticket}=await r.json();if(desdeCampana&&ticket.estado==='Finalizado'){await cargar();await contar();return;}await window.abrirTicketNotificacion(ticket);}
  catch{alert('El ticket ya no está disponible para esta cuenta.');}
 }
 async function cargar(anterior=false){
  if(listando)return;listando=true;estado.textContent='Consultando…';
  try{const r=await api(anterior&&cursor?'?antesId='+encodeURIComponent(cursor):'');
   if(!anterior){lista.replaceChildren();corte=null;}
   for(const n of r.notificaciones)if(!corte||BigInt(n.id)>BigInt(corte))corte=n.id;
   todas.disabled=!corte;
   for(const n of r.notificaciones){
    const item=elemento('button',null,'notificacion-item'+(n.leida?'':' no-leida'));item.type='button';
    item.append(elemento('strong',n.titulo),elemento('span',n.mensaje),elemento('small',(n.numeroTicket||'')+' · '+relativa(n.fecha)+(n.leida?'':' · Sin leer')));
    item.addEventListener('click',async()=>{if(item.disabled)return;item.disabled=true;try{await api('/'+n.id+'/leida',{});item.classList.remove('no-leida');await contar();panel.hidden=true;boton.setAttribute('aria-expanded','false');await abrirTicket(n.ticketId,true);}catch{await cargar();await contar();estado.textContent='La notificación ya no está disponible o no pudo abrirse.';}finally{item.disabled=false;}});lista.append(item);
   }
   cursor=r.notificaciones.at(-1)?.id;mas.hidden=r.notificaciones.length<20;estado.textContent=lista.children.length?'':'No hay notificaciones.';
  }catch(e){estado.textContent=e.message;}finally{listando=false;}
 }
 boton.addEventListener('click',()=>{panel.hidden=!panel.hidden;boton.setAttribute('aria-expanded',String(!panel.hidden));if(!panel.hidden)cargar();});
 todas.addEventListener('click',async()=>{if(!corte)return;todas.disabled=true;try{await api('/leidas',{hastaId:corte});await cargar();await contar();}catch{estado.textContent='No fue posible marcar las notificaciones.';}finally{todas.disabled=!corte;}});
 mas.addEventListener('click',()=>cargar(true));
 document.addEventListener('click',e=>{if(!host.contains(e.target)){panel.hidden=true;boton.setAttribute('aria-expanded','false');}});
 host.addEventListener('keydown',e=>{if(e.key==='Escape'){panel.hidden=true;boton.setAttribute('aria-expanded','false');boton.focus();}});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')contar();else clearTimeout(temporizador);});
 window.addEventListener('focus',()=>contar());
 const iniciar=async()=>{
  try{const r=await fetch('/api/auth/me',{credentials:'same-origin',cache:'no-store'});const d=await r.json();if(!r.ok||!d.autenticado||d.usuario?.debeCambiarPassword)return;iniciado=true;contar();const id=new URLSearchParams(location.search).get('ticket');if(id)await abrirTicket(id);}catch{estado.textContent='No fue posible consultar las notificaciones.';}
 };
 if(document.readyState==='complete')iniciar();else window.addEventListener('load',iniciar,{once:true});
})();
