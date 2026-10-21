import { createServer } from 'node:http';
// Chrome headless, datos sintÃ©ticos; no inicia servidor ni conecta a PostgreSQL.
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
  assert(puerto, 'Chrome no iniciÃ³; revise permisos o CHROME_PATH.');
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
   window.alert=()=>{};window.fixture={id:1,codigo:'TEST',tipo_equipo:'CPU',descripcion:'Equipo',activo:true,dependencia_id:1,dependencia:'Sucursal prueba'};
   const fetchReal=window.fetch.bind(window);
   window.fetch=async(u,o={})=>{
    if(!String(u).startsWith('/api/'))return fetchReal(u,o);
    let d={};
    if(u.includes('/auth/me'))d={autenticado:true,usuario:{id:1,rol:new URLSearchParams(location.search).get('rol')||'ADMINISTRADOR',tipoDependencia:'Sucursal',dependenciaActiva:true,nombreCompleto:'Prueba'}};
    else if(u.includes('/sucursales'))d={sucursales:[{id:1,nombre:'Sucursal prueba',activa:true},{id:2,nombre:'Sucursal vacia',activa:true}]};
    else if(u.includes('/historial'))d={historial:[]};
    else if(o.method==='PATCH'){const b=JSON.parse(o.body);fixture.activo=b.accion!=='BAJA';d={bien:fixture};}
    else {const params=new URL(u,location.origin).searchParams;const estado=params.get('estado')||'activos';d={bienes:[fixture].filter(b=>(!params.get('dependenciaId')||String(b.dependencia_id)===params.get('dependenciaId'))&&(estado==='todos'||b.activo===(estado==='activos')))};}
    return new Response(JSON.stringify(d),{status:200});
   };
  `});
  for(const rol of ['ADMINISTRADOR','USUARIO']){
   await cdp('Page.navigate',{url:origen+'/registro_bien_uso.html?rol='+rol});await pausa(700);
   assert(await evaluar('document.body.style.display!=="none"'));
   assert.equal(await evaluar('!!document.getElementById("estadoBienes")'),rol==='ADMINISTRADOR');
   if(rol==='ADMINISTRADOR'){
    assert.equal(await evaluar('document.querySelector("header h1").textContent'),'La Plata Soporte IT');
    assert(await evaluar('!!document.querySelector(".notificaciones-boton") && !document.querySelector("[data-mi-firma]")'));
    await evaluar('document.getElementById("openBtn").click()');assert(await evaluar('document.getElementById("sidebar").classList.contains("active")'));
    await evaluar('document.getElementById("overlay").click()');assert(await evaluar('!document.getElementById("sidebar").classList.contains("active")'));
    assert(await evaluar('!document.getElementById("sucursalBienes") && document.querySelector(".panel-listado").hidden'));
    assert.equal(await evaluar('document.querySelector(".sucursales-bienes").options.length-1'),2);
    assert(await evaluar('document.querySelector(".sucursales-bienes").options[1].textContent.includes("1 equipo activo")'));
    for(const w of [320,390,768,1366,1920]){await ancho(w,w<800);assert(await evaluar('document.documentElement.scrollWidth<=innerWidth'));}
    await evaluar('document.querySelector(".sucursales-bienes").value="2";document.querySelector(".sucursales-bienes").dispatchEvent(new Event("change"))');await pausa(150);
    assert.equal(await evaluar('document.querySelectorAll(".bien-card").length'),0);
    await evaluar('document.getElementById("cambiarSucursalBienes").click()');await pausa(150);
    await evaluar('document.querySelector(".sucursales-bienes").value="1";document.querySelector(".sucursales-bienes").dispatchEvent(new Event("change"))');await pausa(150);
    await evaluar('gestionarBien(1)');assert(await evaluar('!!document.querySelector("dialog[open]")'));
    await evaluar('document.querySelector("dialog textarea[name=motivo]").value="Baja de prueba";document.querySelector("dialog form").requestSubmit()');await pausa(200);
    assert.equal(await evaluar('document.querySelectorAll(".bien-card").length'),0);
    await evaluar('document.getElementById("estadoBienes").value="bajas";cargarBienesUso()');await pausa(150);
    assert(await evaluar('document.querySelector(".bien-card .acciones-bien button").textContent.includes("Reactivar")'));
    await evaluar('gestionarBien(1)');assert(await evaluar('document.querySelector("dialog input[name=descripcion]").value==="Equipo"'));
    await evaluar('document.querySelector("dialog textarea[name=motivo]").value="Reasignar";document.querySelector("dialog form").requestSubmit()');await pausa(200);
    await evaluar('historialBien(1)');await pausa(100);assert(await evaluar('document.querySelector("dialog[open]").textContent.includes("Sin movimientos")'));await evaluar('document.querySelector("dialog[open]").close()');
   }
   for(const w of [320,390,768,1366,1920]){await ancho(w,w<800);await pausa(80);assert(await evaluar('document.documentElement.scrollWidth<=innerWidth'),'Overflow '+rol+' '+w);}
  }
  console.log('OK: interfaz por rol, baja, reactivacion, historial y responsive.');
}finally{socket?.close();chrome.kill();if(servidor)await new Promise(r=>servidor.close(r));}
