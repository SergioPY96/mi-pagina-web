import { createServer } from 'node:http';
// Chrome headless, datos sintéticos; no inicia servidor ni conecta a PostgreSQL.
// CHROME_PATH permite seleccionar otro Chromium instalado.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';

const temporal = fs.mkdtempSync(path.join(os.tmpdir(), 'firma-ui-'));
const chrome = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', '--user-data-dir=' + temporal, 'about:blank'],
  { windowsHide: true, stdio: 'ignore' });
let socket;let servidor;
const pausa = ms => new Promise(r => setTimeout(r, ms));
try {
  let puerto;
  for (let i = 0; i < 60; i++) {
    try { puerto = fs.readFileSync(path.join(temporal, 'DevToolsActivePort'), 'utf8').split('\n')[0]; break; } catch { await pausa(200); }
  }
  assert(puerto, 'Chrome no inició; revise permisos o CHROME_PATH.');
  const paginas = await (await fetch(`http://127.0.0.1:${puerto}/json`)).json();
  socket = new WebSocket(paginas.find(p => p.type === 'page').webSocketDebuggerUrl);
  await new Promise(r => socket.addEventListener('open', r, { once: true }));
  let secuencia = 0; const pendientes = new Map();
  socket.addEventListener('message', e => {
    const m = JSON.parse(e.data), p = pendientes.get(m.id);
    if (p) { pendientes.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); }
  });
  const cdp = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++secuencia; pendientes.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluar = async expression => {
    const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    assert(!r.exceptionDetails, JSON.stringify(r.exceptionDetails)); return r.result.value;
  };
  const ancho = (width, mobile) => cdp('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile });
  const leer = p => fs.readFileSync(new URL('../../frontend/' + p, import.meta.url), 'utf8');

  await cdp('Page.enable'); await ancho(1000, false);


  servidor=createServer((req,res)=>{
    try{const p=decodeURIComponent(req.url.split('?')[0].slice(1));if(p.includes('..')||!p.match(/^[a-zA-Z0-9_./-]+$/)){res.writeHead(404);return res.end();}
      res.setHeader('Content-Type',p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'text/html');res.end(leer(p));
    }catch{res.writeHead(404);res.end();}
  }).listen(0,'127.0.0.1');await new Promise(r=>servidor.once('listening',r));
  const origen='http://127.0.0.1:'+servidor.address().port;
  await cdp('Page.addScriptToEvaluateOnNewDocument',{source:`
   window.peticiones=[];window.alertas=[];window.alert=m=>alertas.push(m);window.noLeidas=1;
   const admin=location.pathname.includes('panel_soporte');
   localStorage.setItem('usuarioActivo','test');localStorage.setItem('soporteActivo','test');localStorage.setItem('soporteTipoActivo','Administrador');
   window.fixture={id:123,numero_ticket:'LP-TEST',estado:'Finalizado',descripcion:'Ticket finalizado de prueba',dependencia:'Sucursal 18',tipo_dependencia:'Sucursal',codigo_dependencia:'18',asistencia_en:'Otros',tipo_asistencia:'Consulta',fecha_creacion:new Date().toISOString(),usuario_creador:'Usuario prueba',datos_adicionales:{}};
   window.fetch=async(url,o={})=>{
    const u=String(url);peticiones.push({url:u,method:o.method||'GET',body:o.body});let d={};
    if(u.includes('/api/auth/me'))d={autenticado:true,usuario:{id:7,rol:admin?'ADMINISTRADOR':'USUARIO',estado:'ACTIVO',nombreCompleto:'Prueba',cedula:'test',dependenciaId:18,tipoDependencia:'Sucursal',dependencia:'Sucursal 18',dependenciaActiva:true,debeCambiarPassword:false}};
    else if(u.endsWith('/no-leidas/count'))d={count:fixture.estado==="Finalizado"?0:noLeidas};
    else if(u.includes('/api/notificaciones-tickets')){
     if(o.method==='PATCH'){noLeidas=0;d={ok:true};}
     else d={notificaciones:fixture.estado==="Finalizado"?[]:[{id:'91',ticketId:123,numeroTicket:'LP-TEST',titulo:'Nueva respuesta',mensaje:'<img src=x onerror=alert(1)>',fecha:new Date().toISOString(),leida:!noLeidas}]};
    }else if(u==='/api/tickets/123')d={ticket:fixture};
    else if(u.includes('/comentarios'))d={comentarios:[]};
    else if(u.includes('/historial'))d={historial:[]};
    else if(u==='/api/tickets')d={tickets:[]};
    else if(u.includes('/usuarios'))d={usuarios:[]};
    else if(u.includes('/bienes-uso'))d={bienes:[]};
    else d={equipos:[],traslados:[],tieneFirma:false};
    return new Response(JSON.stringify(d),{status:200,headers:{'Content-Type':'application/json'}});
   };
  `});
  for(const admin of [false,true]) {
   await cdp('Page.navigate',{url:origen+'/'+(admin?'panel_soporte.html':'tickets.html')+'?ticket=123'});
   for(let i=0;i<100;i++){if(await evaluar('!!document.querySelector(".notificaciones-badge") && document.querySelector(".notificaciones-badge").textContent==="0"'))break;await pausa(100);}
   await pausa(300);
   assert(await evaluar('peticiones.some(p=>p.url==="/api/tickets/123")'),'Detalle consultado por ID');
   const modal=admin?'modal':'modalDetalleTicket';
   assert(await evaluar('getComputedStyle(document.getElementById('+JSON.stringify(modal)+')).display!=="none"'),'Modal directo finalizado abierto '+modal);
   if(admin) {
    assert(await evaluar('document.getElementById("solucion").disabled && document.getElementById("gestionPrioridad").disabled && document.getElementById("gestionResponsable").disabled'));
    assert(await evaluar('[document.querySelector("#modal .detalle-respuesta"),document.getElementById("btnGuardarSolucion"),document.getElementById("btnGuardarGestion")].every(n=>getComputedStyle(n).display==="none")'),'D: acceso directo finalizado solo lectura');
   }
   await evaluar(admin?'cerrarModal()':'cerrarDetalleTicket()');
   await evaluar('fixture.estado="En proceso";window.dispatchEvent(new Event("focus"))');await pausa(100);
   await evaluar('document.querySelector(".notificaciones-boton").click()');await pausa(100);
   assert.equal(await evaluar('document.querySelectorAll(".notificacion-item").length'),1);
   assert.equal(await evaluar('document.querySelectorAll(".notificacion-item img").length'),0,'XSS escapado');
   for(const w of [320,390,768,1024,1440]){
    await ancho(w,w<800);await pausa(80);
    assert(await evaluar('document.querySelector(".notificaciones-panel").getBoundingClientRect().right<=innerWidth && document.querySelector(".notificaciones-panel").getBoundingClientRect().left>=0'),'Panel dentro de viewport '+w);
    assert(await evaluar('document.querySelector(".notificaciones-panel").scrollWidth<=document.querySelector(".notificaciones-panel").clientWidth+1'),'Panel sin overflow '+w);
    assert(await evaluar('document.documentElement.scrollWidth<=innerWidth'),'Documento sin overflow '+w);
   }
   await evaluar('document.querySelector(".notificacion-item").click()');await pausa(200);
   assert(await evaluar('peticiones.some(p=>p.method==="PATCH" && p.url.endsWith("/91/leida"))'));
   assert(await evaluar('document.querySelector(".notificaciones-badge").hidden'));
   assert(await evaluar('getComputedStyle(document.getElementById('+JSON.stringify(modal)+')).display!=="none"'));
   if(admin) {
    assert(await evaluar('!document.getElementById("solucion").disabled && !document.getElementById("gestionPrioridad").disabled'),'Activo conserva acciones');
   }
   await evaluar(admin?'cerrarModal()':'cerrarDetalleTicket()');
   await evaluar('document.querySelector(".notificaciones-boton").click()');await pausa(100);
   assert(await evaluar('!document.querySelector(".notificacion-item").classList.contains("no-leida")'),'Activo le?do visible');
   await evaluar('fixture.estado="Finalizado";window.dispatchEvent(new Event("focus"))');await pausa(200);
   assert.equal(await evaluar('document.querySelectorAll(".notificacion-item").length'),0,'Finalizado desaparece al refrescar');
   assert(await evaluar('document.querySelector(".notificaciones-badge").hidden'));
   await evaluar('fixture.estado="Reabierto";window.dispatchEvent(new Event("focus"))');await pausa(200);
   assert.equal(await evaluar('document.querySelectorAll(".notificacion-item").length'),1,'Reabierto visible');
   await evaluar('document.querySelector(".notificaciones-panel button").click()');await pausa(200);
   assert(await evaluar('peticiones.some(p=>p.method==="PATCH" && p.url.endsWith("/leidas"))'),'Marcar todas');
   await evaluar('document.querySelector(".notificaciones-boton").click()');
   await evaluar(admin?'cerrarModal()':'cerrarDetalleTicket()');
   await evaluar('window.visibilidadPrueba="hidden";Object.defineProperty(document,"visibilityState",{configurable:true,get:()=>visibilidadPrueba});document.dispatchEvent(new Event("visibilitychange"));window.cuentasAntes=peticiones.filter(p=>p.url.endsWith("/no-leidas/count")).length;window.dispatchEvent(new Event("focus"))');await pausa(80);
   assert(await evaluar('cuentasAntes===peticiones.filter(p=>p.url.endsWith("/no-leidas/count")).length'),'Sin polling oculto');
   await evaluar('visibilidadPrueba="visible";window.fetchOriginal=fetch;window.fetch=async(...args)=>{await new Promise(r=>setTimeout(r,80));return fetchOriginal(...args)};window.dispatchEvent(new Event("focus"));window.dispatchEvent(new Event("focus"))');await pausa(160);
   assert(await evaluar('cuentasAntes+1===peticiones.filter(p=>p.url.endsWith("/no-leidas/count")).length'),'Sin contador superpuesto');
   await evaluar('window.fetch=fetchOriginal;document.querySelector(".notificaciones-boton").click()');await pausa(150);
   await evaluar('fixture.estado="En proceso";noLeidas=0;window.dispatchEvent(new Event("focus"))');await pausa(160);
   assert(await evaluar('document.querySelector(".notificaciones-badge").hidden && !document.querySelector(".notificaciones-boton").classList.contains("notificacion-nueva")'),'Sin avisos: sin badge ni movimiento');
   await evaluar('noLeidas=3;window.dispatchEvent(new Event("focus"))');await pausa(160);
   assert(await evaluar('document.querySelector(".notificaciones-badge").textContent==="3" && document.querySelector(".notificaciones-boton").classList.contains("notificacion-nueva")'),'Aumento activa aviso visual');
   await pausa(1250);
   await evaluar('window.dispatchEvent(new Event("focus"))');await pausa(160);
   assert(await evaluar('!document.querySelector(".notificaciones-boton").classList.contains("notificacion-nueva")'),'Mismo contador no repite animación');
   await cdp('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
   await evaluar('noLeidas=4;window.dispatchEvent(new Event("focus"))');await pausa(160);
   assert.equal(await evaluar('getComputedStyle(document.querySelector(".notificaciones-boton"),"::before").animationName'),'none','Respeta movimiento reducido');
   await evaluar('noLeidas=0;window.dispatchEvent(new Event("focus"))');await pausa(160);
   assert(await evaluar('!document.querySelector(".notificaciones-boton").classList.contains("notificacion-nueva") && document.querySelector(".notificaciones-badge").hidden'),'Cero cancela el aviso');
   await cdp('Emulation.setEmulatedMedia',{features:[]});
   console.log((admin?'Administrador':'Usuario')+': campana, animación por aumento, movimiento reducido, badge, lectura, detalle y responsive OK.');
  }
  const shot=await cdp('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(temporal,'notificaciones.png'),Buffer.from(shot.data,'base64'));
  console.log('Captura: '+path.join(temporal,'notificaciones.png'));
}finally{socket?.close();chrome.kill();if(servidor)await new Promise(r=>servidor.close(r));}
