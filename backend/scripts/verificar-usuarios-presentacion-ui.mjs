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
   const real=fetch;window.alert=()=>{};
   window.fetch=async(u,o={})=>{if(!String(u).startsWith('/api/'))return real(u,o);let d={};
   if(u.includes('/auth/me'))d={autenticado:true,usuario:{rol:'ADMINISTRADOR',nombreCompleto:'Prueba'}};
   else if(u.includes('/usuarios'))d={usuarios:Array.from({length:23},(_,i)=>({id:i+1,nombre_completo:'Persona '+(i+1),cedula:String(i+1),rol:'USUARIO',estado:'ACTIVO'}))};
   else if(u.includes('/personal-logistica'))d=[];
   else d={dependencias:[]};return new Response(JSON.stringify(d));};
  `});
  await cdp('Page.navigate',{url:origen+'/creacion_usuario.html'});await pausa(700);
  assert.equal(await evaluar('document.querySelectorAll("#tablaUsuarios tr").length'),10);
  for(const w of [320,390,768,1366,1920]){await ancho(w,w<800);await pausa(60);assert(await evaluar('document.documentElement.scrollWidth<=innerWidth'),'Usuarios '+w);}
  await evaluar('document.querySelector(".menu-acciones-usuario summary").click()');
  assert(await evaluar('document.querySelector(".menu-acciones-usuario").open && document.querySelectorAll(".menu-acciones-usuario button").length===40'));
  await evaluar('document.getElementById("paginaUsuariosSiguiente").click()');assert.equal(await evaluar('document.querySelectorAll("#tablaUsuarios tr").length'),10);
  await evaluar('document.getElementById("paginaUsuariosSiguiente").click()');assert.equal(await evaluar('document.querySelectorAll("#tablaUsuarios tr").length'),3);
  await evaluar('document.getElementById("busquedaUsuario").value="Persona 23";cargarUsuarios()');assert.equal(await evaluar('document.querySelectorAll("#tablaUsuarios tr").length'),1);
  await evaluar('document.querySelector(".usuarios-navegacion .btn-guardar").click()');assert(await evaluar('document.getElementById("modalFormularioUsuario").open'));
  for(const w of [320,390,768,1366,1920]){await ancho(w,w<800);await pausa(60);assert(await evaluar('document.getElementById("modalFormularioUsuario").scrollWidth<=document.getElementById("modalFormularioUsuario").clientWidth+1'),'Modal '+w);}
  await evaluar('document.getElementById("modalFormularioUsuario").close();editarUsuario(23)');assert(await evaluar('document.getElementById("modalFormularioUsuario").open && document.getElementById("nombre").value==="Persona 23"'));
  await evaluar('document.getElementById("modalFormularioUsuario").close();document.querySelectorAll(".usuarios-pestanas button")[1].click()');assert(await evaluar('!document.getElementById("personalLogistica").hidden && document.querySelector(".layout-usuarios").hidden'));
  for(const w of [320,390,768,1366,1920]){await ancho(w,w<800);await pausa(60);assert(await evaluar('document.documentElement.scrollWidth<=innerWidth'),'Pagina '+w);}
  console.log('OK: 23 usuarios, paginas 10/10/3, busqueda, modal nuevo/editar, pestanas y responsive.');
}finally{socket?.close();chrome.kill();if(servidor)await new Promise(r=>servidor.close(r));}
