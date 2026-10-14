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
  await cdp('Page.enable'); await ancho(390, true);
  await cdp('Page.setDocumentContent', { frameId: (await cdp('Page.getFrameTree')).frameTree.frame.id,
    html: '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>' + leer('css/tickets.css') + leer('css/respaldos_usuario.css') + leer('css/firma_usuario.css') + '</style><button id="abrir">Recepcionar</button>' });
  await evaluar(`window.conFirma=false; window.envios=[]; window.fetch=async()=>({ok:true,json:async()=>({tieneFirma:conFirma})});
    window.t={equipo:{codigoBienUso:'2020.123',tipoEquipo:'Notebook',marca:'HP',modelo:'Stream'},origen:{nombre:'Soporte IT'}};`);
  await evaluar(leer('js/firma_usuario.js'));
  const abrir = () => evaluar('document.getElementById("abrir").focus(); abrirFirmaRecepcion(t,async b=>envios.push(b))');
  const click = accion => evaluar(`document.querySelector('[data-accion="${accion}"]').click()`);
  await abrir(); assert.equal(await evaluar('envios.length'), 0);
  await click('local');
  await click('confirmar'); assert.match(await evaluar('document.querySelector(".firma-error").textContent'), /Realice su firma/);
  async function dibujar(touch) {
    const b = await evaluar('(()=>{const r=document.querySelector("canvas").getBoundingClientRect();return {x:r.x+25,y:r.y+35};})()');
    if (touch) {
      await cdp('Emulation.setTouchEmulationEnabled', { enabled: true });
      await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [b] });
      for (let i = 1; i < 12; i++) await cdp('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: b.x + i * 10, y: b.y + Math.sin(i) * 10 }] });
      await cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...b, button: 'left', clickCount: 1 });
      for (let i = 1; i < 12; i++) await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: b.x + i * 10, y: b.y + Math.sin(i) * 10, button: 'left', buttons: 1 });
      await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x + 110, y: b.y, button: 'left', clickCount: 1 });
    }
  }
  await dibujar(false);
  const imagen = await evaluar('document.querySelector("canvas").toDataURL()');
  assert(await evaluar('document.querySelector("dialog").scrollWidth <= document.querySelector("dialog").clientWidth'));
  const captura = await cdp('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(temporal, 'mobile.png'), Buffer.from(captura.data, 'base64'));
  await ancho(1200, false); assert.equal(await evaluar('document.querySelector("canvas").toDataURL()'), imagen);
  await click('confirmar'); await pausa(30);
  assert(await evaluar('envios.length===1 && envios[0].autorizarFirma && envios[0].firmaNueva.startsWith("data:image/png;base64,")'));
  await evaluar('conFirma=true'); await abrir(); assert.equal(await evaluar('envios.length'), 1);
  await click('confirmar'); await pausa(30); assert(await evaluar('envios.length===2 && !envios[1].firmaNueva && envios[1].autorizarFirma'));
  await abrir(); await click('actualizar'); await click('local'); await ancho(390, true); await dibujar(true); await click('confirmar'); await pausa(30);
  assert.equal(await evaluar('envios.length'), 3);
  await abrir(); await click('cancelar'); assert.equal(await evaluar('envios.length'), 3);
  assert.equal(await evaluar('document.activeElement.id'), 'abrir');
  await evaluar('t.trasladoId=1; window.abiertas=[]; window.open=(...a)=>abiertas.push(a)');
  await abrir(); await click('manual');
  assert.equal(await evaluar('envios.length'),3);
  assert.match(await evaluar('abiertas[0][0]'), /constancia_traslado.html\?traslado=1&etapa=SALIDA/);
  await click('confirmar'); await pausa(30);
  assert(await evaluar('envios.length===4 && envios[3].metodoRecepcion==="FIRMA_MANUAL" && envios[3].confirmarFirmaManual && !envios[3].firmaNueva'), await evaluar('document.querySelector("dialog").innerText + " enviados="+envios.length'));
  // PNG sintético temporal; nunca utiliza firmas de personas reales.
  const pngTemporal = path.join(temporal,'firma-sintetica.png');
  fs.writeFileSync(pngTemporal,Buffer.from(imagen.split(',')[1],'base64'));
  await evaluar('window.registros=[]; window.fetch=async(url,opciones={})=>{if(opciones.method==="POST")registros.push({url,body:JSON.parse(opciones.body)});return {ok:true,json:async()=>({tieneFirma:false})};}');
  for (const endpoint of ['/api/firmas/mi-firma','/api/personal-logistica/1/firma']) {
    await evaluar(`abrirRegistroFirma({endpoint:${JSON.stringify(endpoint)},nombre:'Prueba'})`);
    await click('local');
    const raiz = await cdp('DOM.getDocument');
    const nodo = await cdp('DOM.querySelector',{nodeId:raiz.root.nodeId,selector:'.firma-archivo'});
    await cdp('DOM.setFileInputFiles',{nodeId:nodo.nodeId,files:[pngTemporal]}); await pausa(150);
    await click('confirmar'); await pausa(30);
  }
  assert.equal(await evaluar('registros.length'),2);
  assert(await evaluar('registros.every(r=>r.body.confirmarRegistro===true && r.body.firmaNueva.startsWith("data:image/png;base64,"))'));
  console.log('Manual: abrir impresión no recepciona; confirmación envía método sin firma. Registro PNG propio/Logística OK.');
  console.log('Chrome: mouse/touch, canvas vacío, 390/1200px sin overflow, resize sin pérdida, confirmación explícita, actualización y cancelación/foco OK.');
  console.log('Captura: ' + path.join(temporal, 'mobile.png'));
} finally { socket?.close(); chrome.kill(); }
