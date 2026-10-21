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
      if(p.endsWith('.png')){res.setHeader('Content-Type','image/png');res.end(fs.readFileSync(new URL('../../frontend/'+p,import.meta.url)));return;}
      res.setHeader('Content-Type',p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'text/html');res.end(leer(p));
    }catch{res.writeHead(404);res.end();}
  }).listen(0,'127.0.0.1');await new Promise(r=>servidor.once('listening',r));
  const origen='http://127.0.0.1:'+servidor.address().port;
  await cdp('Page.addScriptToEvaluateOnNewDocument',{source:`
   const real=fetch;window.errores=[];window.alert=m=>errores.push(m);window.addEventListener('error',e=>errores.push(e.message));
   window.fetch=async(u,o={})=>{if(!String(u).startsWith('/api/'))return real(u,o);let d={};
   if(u.includes('/auth/me'))d={autenticado:true,usuario:{rol:'ADMINISTRADOR',nombreCompleto:'Prueba'}};
   else if(u.includes('/notificaciones-tickets'))d={count:0,notificaciones:[]};
   else d={tickets:[],equipos:[]};return new Response(JSON.stringify(d));};
  `});
  await cdp('Page.navigate',{url:origen+'/index.html'});await pausa(900);
  assert.deepEqual(await evaluar('errores'),[]);
  assert(await evaluar('(async()=>{const i=new Image();i.src="assets/soporte-hero-notebook.png";await i.decode();return i.naturalWidth>0;})()'),'Imagen del banner disponible');
  await evaluar('ticketsApi=[{id:1,numeroTicket:"TEST",descripcion:"Solicitud de prueba",estado:"Pendiente",prioridad:"Alta",fechaISO:new Date().toISOString(),fecha:"Hoy",usuarioCreadorNombre:"Prueba"}];cargarMetricasInicio();cargarUltimosTickets();actualizarInicioVisual()');
  assert.equal(await evaluar('document.querySelectorAll("#ultimosTickets tbody tr").length'),1);
  assert.equal(await evaluar('document.querySelector(".servicio-aro strong").textContent'),'1');
  assert(await evaluar('document.querySelector("#ultimosTickets").textContent.includes("Alta")'));
  for(const w of [320,390,768,1366,1920]){await ancho(w,w<800);await pausa(80);assert(await evaluar('document.documentElement.scrollWidth<=innerWidth'),'Overflow '+w);}
  await ancho(1366,false);await pausa(120);
  const captura=await cdp('Page.captureScreenshot',{format:'png'});
  const ruta=path.join(temporal,'inicio-visual.png');fs.writeFileSync(ruta,Buffer.from(captura.data,'base64'));
  console.log('Captura: '+ruta);
  console.log('OK: Inicio, indicadores, tabla, gráfico y responsive 320–1920.');
}finally{socket?.close();chrome.kill();if(servidor)await new Promise(r=>servidor.close(r));}
