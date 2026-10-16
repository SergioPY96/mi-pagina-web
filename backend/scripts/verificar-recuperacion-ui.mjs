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
    try{const p=req.url.split('?')[0].slice(1);if(!['recuperar_password.html','restablecer_password.html','js/recuperacion_password.js','css/login.css'].includes(p)){res.writeHead(404);return res.end();}
      res.setHeader('Content-Type',p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'text/html');res.end(leer(p));
    }catch{res.writeHead(404);res.end();}
  }).listen(0,'127.0.0.1');await new Promise(r=>servidor.once('listening',r));
  const origen='http://127.0.0.1:'+servidor.address().port;
  for(const reset of [false,true]){
    await cdp('Page.navigate',{url:origen+'/'+(reset?'restablecer_password.html#'+'a'.repeat(64):'recuperar_password.html')});
    for(let i=0;i<50;i++){if(await evaluar('!!document.getElementById("'+(reset?'restablecimiento':'recuperacion')+'")'))break;await pausa(50);}
    await pausa(100);
    assert.equal(await evaluar('location.hash'),'');
    assert.equal(await evaluar('localStorage.length+sessionStorage.length'),0);
    await evaluar('window.enviados=[];window.fetch=async(url,o)=>{enviados.push({url,body:JSON.parse(o.body)});return new Response(JSON.stringify({mensaje:"Operación completada"}));}');
    if(reset)await evaluar('document.getElementById("nuevaPassword").value="ClaveNueva123!";document.getElementById("confirmacionPassword").value="ClaveNueva123!"');
    else await evaluar('document.getElementById("identificador").value="admin@example.com"');
    await evaluar('document.querySelector("form").requestSubmit()');await pausa(80);
    assert.equal(await evaluar('enviados.length'),1);
    if(reset){assert.equal(await evaluar('enviados[0].body.token'),'a'.repeat(64));assert(await evaluar('document.querySelector("button").disabled'));}
    assert(await evaluar('document.getElementById("mensaje").textContent.includes("completada")'));
    for(const w of [320,390,768,1440]){await ancho(w,w<800);assert(await evaluar('document.documentElement.scrollWidth<=innerWidth'),'Overflow '+w);}
  }
  await pausa(400);
  assert(await evaluar('document.querySelector("h1").getBoundingClientRect().height>0'));
  const shot=await cdp('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(temporal,'recuperacion.png'),Buffer.from(shot.data,'base64'));
  console.log('Solicitud y confirmación, token solo en memoria/POST, fragmento eliminado, sin almacenamiento, bloqueo de doble envío, 320/390/768/1440 sin overflow OK. Captura: '+path.join(temporal,'recuperacion.png'));
}finally{socket?.close();chrome.kill();if(servidor)await new Promise(r=>servidor.close(r));}
