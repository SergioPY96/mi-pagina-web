import { crearContenidoTicket } from '../src/services/ticket-email-plantilla.js';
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
let socket;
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


  const tipos=['TICKET_CREADO','COMENTARIO_USUARIO','COMENTARIO_SOPORTE','RESPUESTA_SOPORTE','PENDIENTE_CONFORMIDAD','NO_CONFORMIDAD','ASIGNACION_RESPONSABLE'];
  for(const tipo of tipos) {
   const correo={tipo,numero_ticket_historico:'LP-2026-0123',dependencia_nombre_historico:'Administración y Auditoría',estado_ticket_historico:tipo==='PENDIENTE_CONFORMIDAD'?'Pendiente de conformidad':'En proceso',
    actor_nombre_historico:'María González',ticket_fecha_creacion:'2026-10-17T12:35:00Z',asistencia_en:'Reparación de equipo informático',tipo_asistencia:'Equipo bien de uso',
    mensaje:'Se verificó la conexión del equipo y se restableció el servicio. Por favor, compruebe el funcionamiento. <img src=x onerror=alert(1)> '+ 'X'.repeat(600)};
   const contenido=crearContenidoTicket(correo,{nombre_completo:'María González'},new URL('https://soporte.example.test/tickets.html?ticket=123'));
   const tree=await cdp('Page.getFrameTree');await cdp('Page.setDocumentContent',{frameId:tree.frameTree.frame.id,html:contenido.html});
   for(const w of [320,390,1440]) {
    await ancho(w,w<800);await pausa(100);
    assert(await evaluar('document.documentElement.scrollWidth<=innerWidth'),'Overflow '+tipo+' '+w);
    assert.equal(await evaluar('document.querySelectorAll("script,img,link").length'),0);
    assert(await evaluar('document.querySelector("h1").getBoundingClientRect().width<=innerWidth'));
    assert(await evaluar('[...document.querySelectorAll("a")].every(a=>a.href==="https://soporte.example.test/tickets.html?ticket=123")'));
    if(tipo==='PENDIENTE_CONFORMIDAD'){
     const shot=await cdp('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(temporal,'email-'+w+'.png'),Buffer.from(shot.data,'base64'));
    }
   }
  }
  console.log('Siete emails: render desktop/320/390 sin overflow, texto escapado y enlaces correctos. Capturas: '+temporal);
} finally {socket?.close();chrome.kill();}
