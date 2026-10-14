// Chrome real, HTTP local efímero y API simulada. Sin PostgreSQL/dispositivos reales.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import { normalizarFirma } from '../src/services/firmas.service.js';
const leer = p => fs.readFileSync(new URL('../../frontend/' + p, import.meta.url), 'utf8');
const servidor = http.createServer((req, res) => {
  const archivos = { '/firma_movil.html': ['firma_movil.html', 'text/html'], '/css/firma_movil.css?v=1': ['css/firma_movil.css', 'text/css'], '/js/firma_movil.js?v=2': ['js/firma_movil.js', 'text/javascript'] };
  if (archivos[req.url]) { const [p, tipo] = archivos[req.url]; res.setHeader('Content-Type', tipo + '; charset=utf-8'); res.end(leer(p)); }
  else res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><button id="abrir">Recepcionar</button></body></html>');
});
await new Promise(r => servidor.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + servidor.address().port;
const temporal = fs.mkdtempSync(path.join(os.tmpdir(), 'firma-movil-ui-'));
const chrome = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', '--user-data-dir=' + temporal, 'about:blank'],
  { windowsHide: true, stdio: 'ignore' });
let socket;
const pausa = ms => new Promise(r => setTimeout(r, ms));
try {
  let puerto;
  for (let i = 0; i < 60; i++) { try { puerto = fs.readFileSync(path.join(temporal, 'DevToolsActivePort'), 'utf8').split('\n')[0]; break; } catch { await pausa(200); } }
  assert(puerto, 'Chrome no inició.');
  const paginas = await (await fetch(`http://127.0.0.1:${puerto}/json`)).json();
  socket = new WebSocket(paginas.find(p => p.type === 'page').webSocketDebuggerUrl);
  await new Promise(r => socket.addEventListener('open', r, { once: true }));
  let secuencia = 0; const pendientes = new Map();
  socket.addEventListener('message', e => { const m = JSON.parse(e.data), p = pendientes.get(m.id); if (p) { pendientes.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); } });
  const cdp = (method, params = {}) => new Promise((resolve, reject) => { const id = ++secuencia; pendientes.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
  const evaluar = async expression => { const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); assert(!r.exceptionDetails, JSON.stringify(r.exceptionDetails)); return r.result.value; };
  const esperar = async expression => { for (let i = 0; i < 100; i++) { if (await evaluar(expression)) return; await pausa(30); } assert.fail('Tiempo agotado: ' + expression + ' · ' + await evaluar('document.body.innerText')); };
  const ancho = width => cdp('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: width < 800 });
  await cdp('Page.enable'); await ancho(1200);
  await cdp('Page.navigate', { url: base }); await esperar('document.readyState === "complete"');
  await evaluar(`document.head.insertAdjacentHTML('beforeend', '<style>'+${JSON.stringify(leer('css/firma_usuario.css'))}+'</style>')`);
  const qr = await QRCode.toDataURL('http://firma.test/firma_movil.html#' + 'a'.repeat(43));
  await evaluar(`window.envios=[]; window.peticiones=[]; window.llego=false; window.vencio=false; window.conFirma=false; window.siguiente=0;
    window.qrPrueba=${JSON.stringify(qr)};
    window.fetch=async(url,o={})=>{
      peticiones.push({url,method:o.method||'GET',headers:o.headers,body:o.body});
      if(url.endsWith('/imagen')) return {ok:true,blob:async()=>new Blob([Uint8Array.from(atob(qrPrueba.split(',')[1]),c=>c.charCodeAt(0))],{type:'image/png'})};
      if(url.endsWith('/estado')) return {ok:!vencio,json:async()=>vencio?{error:'Código vencido.'}:{estado:llego?'FIRMA_RECIBIDA':'PENDIENTE'}};
      if(url.endsWith('/revocar')) return {ok:true,json:async()=>({revocado:true})};
      if(o.method==='POST') return {ok:true,json:async()=>({id:++siguiente,qr:qrPrueba,fechaExpiracion:new Date(Date.now()+600000).toISOString()})};
      return {ok:true,json:async()=>({tieneFirma:conFirma,permiteFirmaMovil:true})};
    };
    const timeoutOriginal=window.setTimeout; window.setTimeout=(fn,ms,...args)=>timeoutOriginal(fn,ms===2500?25:ms,...args);
    window.t={trasladoId:1,equipo:{codigoBienUso:'2013.258',tipoEquipo:'Impresora',marca:'Epson',modelo:'Prueba'},origen:{nombre:'Soporte IT'}};`);
  await evaluar(leer('js/firma_usuario.js'));
  const abrir = () => evaluar('abrirFirmaRecepcion(t,async b=>envios.push(b))');
  const click = a => evaluar(`document.querySelector('[data-accion="${a}"]').click()`);
  await abrir(); assert(await evaluar('!document.querySelector(".firma-opciones").hidden'));
  assert(await evaluar('document.querySelector("[data-accion=confirmar]").hidden'));
  await click('movil'); await esperar('!document.querySelector(".firma-qr").hidden');
  assert.equal(await evaluar('envios.length'), 0);
  assert(await evaluar('JSON.parse(peticiones.find(p=>p.method==="POST").body).trasladoId===1'));
  for (const w of [320, 390, 768, 1200]) { await ancho(w); assert(await evaluar('document.querySelector("dialog").scrollWidth<=document.querySelector("dialog").clientWidth')); }
  await evaluar('llego=true'); await esperar('!document.querySelector(".firma-preview").hidden');
  assert.match(await evaluar('document.querySelector(".firma-movil-estado").textContent'), /Firma recibida/);
  assert.equal(await evaluar('envios.length'), 0);
  await click('confirmar'); await esperar('!document.querySelector("dialog").open');
  assert.deepEqual(await evaluar('envios[0]'), { autorizarFirma: true, tokenId: 1 });
  await pausa(60); let cantidad = await evaluar('peticiones.length'); await pausa(90); assert.equal(await evaluar('peticiones.length'), cantidad);
  // Firma vigente evita QR; actualización vuelve a ofrecer ambos métodos.
  await evaluar('conFirma=true'); await abrir(); assert.match(await evaluar('document.querySelector(".firma-mensaje").textContent'), /firma registrada vigente/);
  await click('actualizar'); assert(await evaluar('!document.querySelector(".firma-opciones").hidden'));
  await click('movil'); await esperar('siguiente===2'); await click('regenerar'); await esperar('siguiente===3');
  await click('cancelar'); await esperar('peticiones.some(p=>p.url.endsWith("/3/revocar"))');
  cantidad = await evaluar('peticiones.length'); await pausa(90); assert.equal(await evaluar('peticiones.length'), cantidad);
  assert.equal(await evaluar('envios.length'), 1);
  await abrir(); await click('actualizar'); await click('movil'); await esperar('siguiente===4');
  await evaluar('vencio=true'); await esperar('document.querySelector(".firma-movil-estado").textContent.includes("vencido")');
  assert(await evaluar('document.querySelector("[data-accion=confirmar]").hidden')); await click('cancelar');
  console.log('PC: QR, polling, preview privada, confirmación explícita tokenId, cancelación, regeneración, vencimiento, firma vigente y actualización OK. 320/390/768/1200 sin overflow.');

  await evaluar('vencio=false; llego=true; conFirma=false; window.guardados=0; peticiones=[]');
  for (const endpoint of ['/api/firmas/mi-firma', '/api/personal-logistica/5/firma']) {
    await evaluar(`abrirRegistroFirma({endpoint:${JSON.stringify(endpoint)},nombre:'Titular de prueba',onSaved:()=>guardados++})`);
    assert(await evaluar('!document.querySelector(".firma-opciones").hidden && !document.querySelector("[data-accion=png]").hidden'));
    await click('movil'); await esperar('!document.querySelector(".firma-preview").hidden');
    assert.equal(await evaluar('document.querySelector("[data-accion=confirmar]").textContent'), 'Confirmar registro');
    assert(!(await evaluar('document.querySelector(".firma-mensaje").textContent.includes("recepción")')));
    const generacion = await evaluar(`peticiones.findLast(p=>p.url===${JSON.stringify(endpoint + '/token-movil')} && p.method==='POST')`);
    assert.deepEqual(JSON.parse(generacion.body), endpoint.includes('personal-logistica') ? {} : { proposito: 'REGISTRO_FIRMA_USUARIO' });
    await click('confirmar'); await esperar('!document.querySelector("dialog").open');
    assert.deepEqual(JSON.parse((await evaluar('peticiones.findLast(p=>p.url.endsWith("/confirmar"))')).body), { confirmarRegistro: true });
  }
  assert.equal(await evaluar('guardados'), 2);
  assert(!(await evaluar('peticiones.some(p=>p.url.includes("recepcionar"))')));
  await evaluar('conFirma=true');
  await evaluar('abrirRegistroFirma({endpoint:"/api/personal-logistica/5/firma",nombre:"Diego",editar:true})');
  assert.equal(await evaluar('document.querySelector("[data-accion=movil]").textContent'), 'Actualizar con celular');
  await click('cancelar');
  console.log('Soporte/Logística PC: opciones PC/celular/PNG, preview, Confirmar registro sin recepcionar, actualización y refresco de catálogo OK.');

  // Página móvil real; el mock se instala antes del script de la página.
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.envios=[]; window.peticiones=[];
    window.propositoPrueba=location.hash.startsWith('#lll')?'REGISTRO_FIRMA_LOGISTICA':location.hash.startsWith('#uuu')?'REGISTRO_FIRMA_USUARIO':'REGISTRO_FIRMA_RECEPCION';
    window.fetch=async(url,o={})=>{peticiones.push({url,headers:o.headers,credentials:o.credentials});if(o.method==='POST')envios.push(JSON.parse(o.body));
      return {ok:true,json:async()=>({estado:o.method==='POST'?'FIRMA_RECIBIDA':'PENDIENTE',proposito:propositoPrueba,titular:'Diego Prueba',codigoBienUso:'2013.258',equipo:'Impresora de prueba',destino:'Sucursal 18'})};};` });
  await ancho(390);
  await cdp('Page.navigate', { url: base + '/firma_movil.html#' + 'b'.repeat(43) });
  await esperar('document.getElementById("captura") && !document.getElementById("captura").hidden');
  assert.equal(await evaluar('location.hash'), '');
  assert(await evaluar('peticiones.every(p=>p.credentials==="omit" && p.headers.Authorization.startsWith("Bearer ") && !p.url.includes("bbbb"))'));
  await evaluar('document.getElementById("enviar").click()');
  assert.match(await evaluar('document.getElementById("error").textContent'), /Realice su firma/);
  async function dibujarMovil() {
    const b = await evaluar('(()=>{const r=document.querySelector("canvas").getBoundingClientRect();return {x:r.x+25,y:r.y+45};})()');
    await cdp('Emulation.setTouchEmulationEnabled', { enabled: true });
    await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [b] });
    for (let i = 1; i <= 15; i++) await cdp('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: b.x + i * 10, y: b.y + Math.sin(i) * 15 }] });
    await cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  await dibujarMovil();
  const png = await evaluar('document.querySelector("canvas").toDataURL()'); normalizarFirma(png);
  for (const w of [320, 390, 768]) { await ancho(w); assert.equal(await evaluar('document.querySelector("canvas").toDataURL()'), png); assert(await evaluar('document.documentElement.scrollWidth<=innerWidth')); }
  await evaluar('document.getElementById("enviar").click()'); await esperar('envios.length===1');
  normalizarFirma((await evaluar('envios[0]')).firmaNueva);
  assert.deepEqual(Object.keys(await evaluar('envios[0]')), ['firmaNueva']);
  assert.match(await evaluar('document.getElementById("estado").textContent'), /Vuelva al equipo/);
  await evaluar('document.getElementById("enviar").click()'); assert.equal(await evaluar('envios.length'), 1);
  assert(!(await evaluar('peticiones.some(p=>p.url.includes("recepcionar"))')));
  console.log('Móvil: token fuera de URL tras cargar, header privado, touch real, vacío rechazado, PNG válido, resize conserva trazos, envío único sin recepción OK.');
  for (const letra of ['l','u']) {
    await cdp('Page.navigate', { url: base + '/firma_movil.html#' + letra.repeat(43) });
    await esperar('document.getElementById("datosTitular") && !document.getElementById("datosTitular").hidden');
    assert(await evaluar('document.getElementById("datosTraslado").hidden'));
    assert.equal(await evaluar('document.getElementById("titular").textContent'), 'Diego Prueba');
    await dibujarMovil(); await evaluar('document.getElementById("enviar").click()'); await esperar('envios.length===1');
    assert.match(await evaluar('document.getElementById("estado").textContent'), letra === 'l' ? /personal de Soporte/ : /inició el registro/);
    assert.deepEqual(Object.keys(await evaluar('envios[0]')), ['firmaNueva']);
  }
  console.log('Móvil administrativo: titular visible, sin datos de traslado, imagen como único dato enviado y mensajes propios por propósito OK.');
} finally { socket?.close(); chrome.kill(); await new Promise(r => servidor.close(r)); }
