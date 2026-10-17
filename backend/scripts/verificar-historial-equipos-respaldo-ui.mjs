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

  const html = leer('registro_backup.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link\b[^>]*>/gi,'');
  const tree=await cdp('Page.getFrameTree');
  await cdp('Page.setDocumentContent',{frameId:tree.frameTree.frame.id,html});
  await evaluar('document.head.insertAdjacentHTML("beforeend", "<style>"+'+JSON.stringify(leer('css/panel_soporte.css') + leer('css/registro_backup.css'))+'+"</style>")');
  await evaluar(leer('js/registro_backup_api.js'));
  const tipos=['Registro','Envío','Recepción','Devolución iniciada','Transferencia solicitada','Transferencia aprobada','Transferencia rechazada','Transferencia despachada','Transferencia recibida','Cambio de estado','Devolución','Cambio de estado'];
  const movimientos=tipos.map((tipo,i)=>({id:i+1,tipo,fecha:'2026-10-15T12:00:00Z',estadoAnterior:'Disponible',estadoNuevo:i===9?'En reparación':i===11?'Baja':'Disponible',
    motivo:'Motivo visible',observacion:'Observación visible <img src=x onerror=alert(1)>',usuarioNombre:'Actor histórico',
    trasladoId:i>0&&i<9?15:null,traslado:i>0&&i<9?{tipo:'Envío',origen:{nombre:'Origen congelado'},destino:{nombre:'Sucursal 18'},logistica:{nombre:'Diego Logística'},ticket:{numero:'LP-PRUEBA'}}:null,
    recepcion:tipo.includes('recib')||tipo==='Recepción'?{metodo:'FIRMA_REGISTRADA'}:null,
    constancias:i===2?{salida:{id:31},recepcion:{id:32}}:{salida:null,recepcion:null}}));
  movimientos.push({id:90,tipo:'Envío',fecha:null});
  await evaluar('equiposApi=[{id:1,codigoBienUso:"2022.003",tipoEquipo:"Notebook",marcaEquipo:"HP",modeloEquipo:"Prueba",estado:"En uso",ubicacionActual:"Sucursal 18"}]; window.fixture='+JSON.stringify(movimientos)+'; window.peticiones=[]; window.fetch=async(url,o={})=>{peticiones.push({url,method:o.method||"GET"}); return new Response(JSON.stringify({movimientos:fixture}));}');
  await evaluar('abrirModalHistorialBackup(1)');
  assert(await evaluar('document.getElementById("modalHistorialBackup").classList.contains("activo")'));
  assert.equal(await evaluar('document.querySelectorAll(".historial-evento-backup").length'),13);
  const texto=await evaluar('document.getElementById("detalleHistorialEstados").textContent');
  for(const esperado of ['Registro del equipo','Recepción del equipo','Solicitud de transferencia','Equipo enviado a reparación','Equipo disponible nuevamente','Equipo dado de baja','Motivo visible','Observación visible'])assert(texto.includes(esperado));
  assert(!/undefined|NaN|\bnull\b/.test(texto));
  assert.equal(await evaluar('document.querySelectorAll("#detalleHistorialEstados img").length'),0,'HTML escapado');
  assert.equal(await evaluar('document.querySelectorAll(".historial-documentos a").length'),2);
  assert(await evaluar('[...document.querySelectorAll(".historial-documentos a")].every(a=>a.href.includes("constancia=")&&!a.href.includes("etapa="))'));
  assert(await evaluar('[...document.querySelectorAll(".historial-evento-backup")].filter(n=>/Solicitud de transferencia|Transferencia aprobada|Transferencia rechazada/.test(n.querySelector("h5").textContent)).every(n=>!n.textContent.includes("Diego Logística"))'));
  assert(await evaluar('document.getElementById("equipoHistorialResumen").textContent.includes("En uso")'));
  for(const termino of ['Sucursal 18','LP-PRUEBA','Actor histórico','Motivo visible','reparación']){
    await evaluar('document.getElementById("busquedaHistorialBackup").value='+JSON.stringify(termino)+'; filtrarHistorialBackup()');
    assert(await evaluar('document.querySelectorAll(".historial-evento-backup").length>0'));
  }
  await evaluar('document.getElementById("busquedaHistorialBackup").value="sin-coincidencias";filtrarHistorialBackup()');
  assert.equal(await evaluar('document.querySelectorAll(".historial-evento-backup").length'),0);
  await evaluar('document.getElementById("busquedaHistorialBackup").value="";filtrarHistorialBackup()');
  for(const w of [320,390,768,1024,1440]){
    await ancho(w,w<800);
    assert(await evaluar('document.documentElement.scrollWidth<=innerWidth'),'Overflow documento '+w);
    assert(await evaluar('[...document.querySelectorAll("#modalHistorialBackup .modal-backup-contenido,.historial-evento-backup")].every(n=>n.scrollWidth<=n.clientWidth+1)'),'Overflow tarjeta '+w);
  }
  assert(await evaluar('peticiones.every(p=>p.method==="GET")'));
  const screenshot=await cdp('Page.captureScreenshot',{format:'png'});
  fs.writeFileSync(path.join(temporal,'historial.png'),Buffer.from(screenshot.data,'base64'));
  console.log('Modal, 13 eventos, documentos por ID, ausencia documental, XSS escapado, búsqueda, Logística por etapa y 320/390/768/1024/1440 sin overflow OK. Captura: '+path.join(temporal,'historial.png'));
} finally { socket?.close(); chrome.kill(); }
