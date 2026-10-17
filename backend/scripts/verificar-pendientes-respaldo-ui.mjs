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
  const categorias=['POR_APROBAR','POR_RECIBIR','EN_TRANSITO','EN_REPARACION'];
  const acciones=[['VER_DETALLE','APROBAR','RECHAZAR'],['VER_TRASLADO','RECEPCIONAR'],['VER_TRASLADO'],['VER_DETALLE','CAMBIAR_ESTADO']];
  const items=categorias.map((categoria,i)=>({categoria,equipoId:String(i+1),trasladoId:i<3?String(i+10):null,
    codigoBienUso:'BU-'+i,tipoEquipo:'Notebook',marca:'Dell',modelo:'Latitude',origen:'Sucursal 02',destino:'Soporte',
    responsable:'Responsable',logistica:'Logística',motivo:'Prueba <img src=x onerror=alert(1)>',
    fechaBase:i===3?null:'2026-10-15T12:00:00Z',antiguedad:i===3?null:{texto:'Hace 6 horas'},acciones:acciones[i]}));
  const fixture={generadoEn:'2026-10-15T18:00:00Z',resumen:{totalAtencion:4,porAprobar:1,porRecibir:1,enTransito:1,enReparacion:1},items};
  const equipos=items.map((x,i)=>({id:Number(x.equipoId),codigoBienUso:x.codigoBienUso,tipoEquipo:x.tipoEquipo,marcaEquipo:'Dell',modeloEquipo:'Latitude',estado:i===3?'En reparación':'En traslado',ubicacionActual:'Soporte',trasladoActivo:i<3?{id:x.trasladoId}:null}));
  await evaluar('window.fixture='+JSON.stringify(fixture)+';window.inventario='+JSON.stringify(equipos)+';window.peticiones=[];window.abiertos=[];window.fetch=async(url,o={})=>{peticiones.push({url,method:o.method||"GET"});return new Response(JSON.stringify(url.endsWith("/pendientes")?fixture:{equipos:inventario}));};window.abrirTrasladoInventario=async(id,recibir)=>abiertos.push({id,recibir});abrirModalDetalleBackup=id=>abiertos.push({id,detalle:true});abrirModalCambioEstado=id=>abiertos.push({id,estado:true});');
  await evaluar(leer('js/pendientes_respaldo.js'));
  await evaluar('cargarInventarioBackup(true)');
  assert.equal(await evaluar('peticiones.length'),2,'Inventario y pendientes cargan juntos');
  assert.equal(await evaluar('document.querySelectorAll(".pendientes-resumen").length'),1);
  assert(await evaluar('document.getElementById("estadoPendientes").textContent.includes("4 pendientes")'));
  await evaluar('document.getElementById("verPendientes").click()');
  assert(await evaluar('document.getElementById("modalPendientes").open'));
  for(let i=0;i<4;i++){
    await evaluar('document.getElementById("pendiente-'+categorias[i]+'").click()');
    assert.equal(await evaluar('document.querySelectorAll(".pendiente-item").length'),1);
    assert.equal(await evaluar('document.querySelectorAll(".pendiente-item img").length'),0);
    assert.deepEqual(await evaluar('[...document.querySelectorAll("#listaPendientes [data-accion]")].map(b=>b.dataset.accion)'),acciones[i]);
  }
  assert(await evaluar('document.getElementById("listaPendientes").textContent.includes("Fecha no registrada")'));
  for(const w of [320,390,768,1024,1440]){
    await ancho(w,w<800);
    assert(await evaluar('document.documentElement.scrollWidth<=innerWidth'),'Overflow documento '+w);
    assert(await evaluar('[...document.querySelectorAll(".pendientes-resumen,#modalPendientes,.pendiente-item")].every(n=>n.scrollWidth<=n.clientWidth+1)'),'Overflow panel '+w);
    if(w===390||w===1440){
      const shot=await cdp('Page.captureScreenshot',{format:'png'});
      fs.writeFileSync(path.join(temporal,'pendientes-'+w+'.png'),Buffer.from(shot.data,'base64'));
    }
  }
  const esperar=()=>evaluar('new Promise(r=>setTimeout(r,60))');
  for(let i=0;i<4;i++)for(const accion of acciones[i]){
    await evaluar('document.getElementById("modalPendientes").close();document.getElementById("verPendientes").click();document.getElementById("pendiente-'+categorias[i]+'").click();document.querySelector("[data-accion='+accion+']").click()');
    await esperar();
    const abierto=await evaluar('abiertos.at(-1)');
    assert.equal(abierto.id,i+1);
    if(i<3)assert.equal(abierto.recibir,accion==='RECEPCIONAR');
    else assert(abierto[accion==='VER_DETALLE'?'detalle':'estado']);
  }
  assert.equal(await evaluar('abiertos.length'),8);
  await evaluar('document.getElementById("verPendientes").click();window.antes=peticiones.length;document.getElementById("actualizarPendientes").click()');await esperar();
  assert.equal(await evaluar('peticiones.length-antes'),2);
  // El dato cambia después de mostrarse: no abrir una operación antigua.
  await evaluar('window.numeroAbiertos=abiertos.length;fixture.items=[];fixture.resumen={totalAtencion:0,porAprobar:0,porRecibir:0,enTransito:0,enReparacion:0};document.querySelector("#listaPendientes [data-accion]").click()');await esperar();
  assert(await evaluar('abiertos.length===numeroAbiertos'));
  assert(await evaluar('document.getElementById("contadoresPendientes").hidden'));
  assert(await evaluar('document.getElementById("estadoPendientes").textContent.includes("No hay pendientes actualmente")'));
  assert(await evaluar('peticiones.every(p=>p.method==="GET")'),'El panel delega, no duplica mutaciones');
  console.log('Panel compacto, modal/tabs, acciones delegadas, estado vacío, refresh sincronizado, datos obsoletos, escape HTML y 320/390/768/1024/1440 sin overflow OK. Capturas: '+temporal);
} finally { socket?.close(); chrome.kill(); }
