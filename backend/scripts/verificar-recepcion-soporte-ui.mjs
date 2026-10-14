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
  await cdp('Page.enable');
  const pagina = leer('registro_backup.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<link\b[^>]*>/gi, '').replace(/<img\b[^>]*>/gi, '');
  await cdp('Page.setDocumentContent', { frameId: (await cdp('Page.getFrameTree')).frameTree.frame.id,
    html: pagina + '<style>' + leer('css/panel_soporte.css') + leer('css/registro_backup.css') + leer('css/logo-global.css') + leer('css/firma_usuario.css') + '</style>' });
  await evaluar(`window.conFirma=true; window.envios=[]; window.recargas=0;
    window.escaparHTML=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;');
    window.buscarEquipoPorId=()=>({trasladoActivo:{id:1,destinoId:1,destinoEsSoporte:true}});
    window.cargarInventarioBackup=async()=>{recargas++};
    window.solicitarApi=async(url,op={})=>{
      if(url==='/api/firmas/mi-firma')return {tieneFirma:conFirma};
      if(op.method==='POST'){envios.push(JSON.parse(op.body));return {mensaje:'Recibido'};}
      return {traslado:{trasladoId:1,tipo:'Devolución',estado:'En traslado',fechaSalida:'2026-10-14',
        equipo:{codigoBienUso:'2022.003',tipoEquipo:'Notebook',marca:'HP',modelo:'Prueba'},
        origen:{id:18,nombre:'Sucursal 18'},destino:{id:1,nombre:'Soporte IT'}}};
    };
    window.fetch=async(url,op={})=>{
      if(op.method==='POST'){conFirma=true;return {ok:true,json:async()=>({})};}
      return {ok:true,json:async()=>({tieneFirma:conFirma,permiteFirmaMovil:true})};
    };
  `);
  await evaluar(leer('js/firma_usuario.js'));
  await evaluar(leer('js/devoluciones_soporte.js'));
  const clickId=id=>evaluar('document.getElementById('+JSON.stringify(id)+').click()');
  const click=accion=>evaluar(`document.querySelector('[data-accion="${accion}"]').click()`);
  for (const width of [1200,390]) {
    await ancho(width,width<600);
    await evaluar('abrirTrasladoInventario(2,true)');
    assert.match(await evaluar('document.getElementById("avisoFirmaRecepcionSoporte").textContent'),/Se utilizará su firma registrada/);
    assert.equal(await evaluar('envios.length'),0);
    assert.equal(await evaluar('document.getElementById("confirmarRecepcionSoporte").disabled'),false);
    assert(await evaluar('(()=>{const e=document.getElementById("formRecepcionSoporte");return e.scrollWidth<=e.clientWidth;})()'));
    await clickId('cancelarRecepcionSoporte');
    assert.equal(await evaluar('envios.length'),0);
    await clickId('cerrarDevolucionSoporte');
  }
  await evaluar('conFirma=false; abrirTrasladoInventario(2,true)');
  assert.match(await evaluar('document.getElementById("avisoFirmaRecepcionSoporte").textContent'),/No tiene una firma registrada/);
  assert(await evaluar('document.getElementById("confirmarRecepcionSoporte").disabled'));
  await clickId('registroFirmaRecepcionSoporte');
  assert(await evaluar('document.querySelector(".firma-usuario-dialogo").open'));
  assert(await evaluar(`document.querySelector('[data-accion="manual"]').hidden`));
  assert(!(await evaluar(`document.querySelector('[data-accion="movil"]').hidden`)));
  await click('local');
  const b=await evaluar('(()=>{const r=document.querySelector("canvas").getBoundingClientRect();return {x:r.x+25,y:r.y+35};})()');
  await cdp('Input.dispatchMouseEvent',{type:'mousePressed',...b,button:'left',clickCount:1});
  for(let i=1;i<12;i++)await cdp('Input.dispatchMouseEvent',{type:'mouseMoved',x:b.x+i*10,y:b.y+Math.sin(i)*10,button:'left',buttons:1});
  await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',x:b.x+110,y:b.y,button:'left',clickCount:1});
  await click('confirmar'); await pausa(80);
  assert.equal(await evaluar('document.querySelector(".firma-usuario-dialogo").open'),false);
  assert.equal(await evaluar('document.getElementById("confirmarRecepcionSoporte").disabled'),false);
  assert.equal(await evaluar('envios.length'),0);
  for(const estado of ['Disponible','En reparación']){
    await evaluar('abrirTrasladoInventario(2,true)');
    await evaluar('document.getElementById("estadoFinalSoporte").value='+JSON.stringify(estado)+'; document.getElementById("estadoFisicoSoporte").value="Bueno";');
    if(estado==='En reparación'){
      await clickId('confirmarRecepcionSoporte');
      assert.equal(await evaluar('envios.length'),1);
      assert.match(await evaluar('document.getElementById("errorRecepcionSoporte").textContent'),/observación/);
      await evaluar('document.getElementById("observacionRecepcionSoporte").value="Revisión"');
    }
    await clickId('confirmarRecepcionSoporte'); await pausa(30);
    assert.equal(await evaluar('envios.at(-1).estadoFinal'),estado);
    assert(await evaluar('envios.at(-1).autorizarFirma===true && !Object.hasOwn(envios.at(-1),"firmaId")'));
    assert(!(await evaluar('document.getElementById("modalDevolucionSoporte").classList.contains("activo")')));
  }
  assert.equal(await evaluar('recargas'),2);
  console.log('Chrome Soporte: confirmación explícita, cancelar sin recibir, falta de firma bloquea, registro PC compartido habilita recepción; QR disponible, estados y observación conservados, 390/1200px sin overflow OK.');
} finally { socket?.close(); chrome.kill(); }
