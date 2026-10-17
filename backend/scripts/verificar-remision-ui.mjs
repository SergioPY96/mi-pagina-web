// Chrome headless, datos sintéticos; no inicia servidor ni conecta a PostgreSQL.
// CHROME_PATH permite seleccionar otro Chromium instalado.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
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
  const png = new PNG({width:800,height:300});png.data.fill(255);for(let x=50;x<260;x++){const i=((100+Math.round(Math.sin(x/20)*20))*800+x)*4;png.data.fill(0,i,i+3);}
  const firma=PNG.sync.write(png).toString('base64');
  const documento={id:9,version:1,etapa:'SALIDA',versionPlantilla:'FL-ADM-07-R00-20220518',firmas:{remitente:true,logistica:true,receptor:false},datos:{fecha_salida:'2026-10-12T12:00:00Z',codigo_bien_uso:'2020.123',descripcion_visible:'Notebook HP Stream · Serie: TEST-123',origen_nombre_historico:'Oficina Central - Soporte IT',destino_nombre_historico:'Sucursal 18',motivo:'Equipo de respaldo para continuidad operativa.',observacion:'',numero_ticket_visible:'',autorizado_por_nombre:'',remitido_por_nombre:'Sergio Test',personal_logistica_nombre:'Diego Test',recibido_por_nombre:''}};
  const inyectar = 'window.documento='+JSON.stringify(documento)+'; window.peticiones=[]; window.print=()=>{window.impresiones=(window.impresiones||0)+1;}; window.fetch=async(url,opciones={})=>{peticiones.push({url:String(url),method:opciones.method||"GET"}); if(String(url).endsWith("/api/traslados-respaldo/1"))return new Response(JSON.stringify({traslado:{estado:"Recibido"}})); if(String(url).includes("/firmas/")){const bytes=Uint8Array.from(atob('+JSON.stringify(firma)+'),c=>c.charCodeAt(0));return new Response(bytes,{headers:{"Content-Type":"image/png"}});} if(String(url).endsWith("/constancias")){return new Response(JSON.stringify(opciones.method==="POST"?documento:[{id:9,version:1,etapa:"SALIDA"}]));} return new Response(JSON.stringify(documento));};';
  await cdp('Page.addScriptToEvaluateOnNewDocument',{source:inyectar});
  const pagina=new URL('../../frontend/constancia_traslado.html',import.meta.url);pagina.search='?traslado=1&etapa=SALIDA';
  await cdp('Page.navigate',{url:pagina.href});
  for(let i=0;i<80;i++){if(await evaluar('!!document.getElementById("imprimir") && !document.getElementById("imprimir").disabled'))break;await pausa(100);}
  assert.equal(await evaluar('document.getElementById("imprimir").disabled'),false,await evaluar('document.getElementById("mensaje").textContent'));
  assert.equal(await evaluar('document.querySelectorAll(".copia").length'),2);
  assert(await evaluar('[...document.querySelectorAll(".copia")].every(n=>n.scrollHeight<=n.clientHeight+1)'));
  assert(await evaluar('[...document.querySelectorAll(".firma:last-child .firma-nombre")].every(n=>n.textContent==="")'));
  await evaluar('document.getElementById("imprimir").click()');
  assert.equal(await evaluar('impresiones'),1);assert(await evaluar('peticiones.every(p=>!p.url.includes("recepcionar"))'));
  await cdp('Emulation.setEmulatedMedia',{media:'print'});
  assert.equal(await evaluar('getComputedStyle(document.querySelector(".herramientas")).display'),'none');
  const pdf=await cdp('Page.printToPDF',{preferCSSPageSize:true,displayHeaderFooter:false,printBackground:true});
  const bytes=Buffer.from(pdf.data,'base64');assert.equal((bytes.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length,1,'Debe ser una única hoja A4');
  const caja = bytes.toString('latin1').match(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/);
  assert(caja && Math.abs(Number(caja[1])-595)<1 && Math.abs(Number(caja[2])-842)<1, 'A4 vertical en puntos PDF');
  fs.writeFileSync(path.join(temporal,'remision-a4.pdf'),bytes);
  const screenshot=await cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});fs.writeFileSync(path.join(temporal,'remision.png'),Buffer.from(screenshot.data,'base64'));
  // Reimpresión de ID histórico: nunca POST; misma imagen y datos del snapshot.
  const historica=new URL(pagina);historica.searchParams.set('constancia','9');await cdp('Page.navigate',{url:historica.href});
  for(let i=0;i<80;i++){if(await evaluar('!!document.getElementById("imprimir") && !document.getElementById("imprimir").disabled'))break;await pausa(100);}
  assert(await evaluar('peticiones.every(p=>p.method==="GET")'));
  assert.equal(await evaluar('document.getElementById("verRecepcion").hidden'),true,'Sin RECEPCION existente no debe ofrecer emisión histórica');
  await evaluar('document.getElementById("verRecepcion").click()');
  assert(await evaluar('peticiones.every(p=>p.method==="GET")'),'Incluso un click programático histórico no escribe');
  // El acceso operativo por etapa conserva la emisión explícita.
  await cdp('Page.navigate',{url:pagina.href});
  for(let i=0;i<80;i++){if(await evaluar('!!document.getElementById("imprimir") && !document.getElementById("imprimir").disabled'))break;await pausa(100);}
  await evaluar('documento={...documento,id:10,version:2,etapa:"RECEPCION",firmas:{...documento.firmas,receptor:true},datos:{...documento.datos,recibido_por_nombre:"Encargado Test",metodo_recepcion:"FIRMA_REGISTRADA"}}');
  for(let i=0;i<30;i++){if(await evaluar('!document.getElementById("verRecepcion").hidden'))break;await pausa(50);}
  assert.equal(await evaluar('document.getElementById("verRecepcion").hidden'),false);
  await evaluar('document.getElementById("verRecepcion").click()');
  for(let i=0;i<50;i++){if(await evaluar('document.getElementById("emisiones").value==="10"'))break;await pausa(50);}
  assert.equal(await evaluar('document.querySelectorAll(".firma-imagen img").length'),6);
  assert(await evaluar('[...document.querySelectorAll(".firma:last-child .firma-nombre")].every(n=>n.textContent==="Encargado Test")'));
  assert(await evaluar('peticiones.some(p=>p.method==="POST")'),'Emisión operativa conservada');
  // Documento de recepción ya existente: historial abre el ID exacto solo con GET.
  const recibida = { ...documento, id:10,version:2,etapa:'RECEPCION',firmas:{...documento.firmas,receptor:true},
    datos:{...documento.datos,recibido_por_nombre:'Encargado Test',metodo_recepcion:'FIRMA_REGISTRADA'} };
  await cdp('Page.addScriptToEvaluateOnNewDocument',{source:`
    if(new URLSearchParams(location.search).has('existente')) {
      const anterior=window.fetch, recibida=${JSON.stringify(recibida)};
      window.fetch=async(url,o={})=>{
        if(String(url).includes('/firmas/')) return anterior(url,o);
        peticiones.push({url:String(url),method:o.method||'GET'});
        return new Response(JSON.stringify(String(url).endsWith('/constancias')?
          [{id:9,version:1,etapa:'SALIDA'},{id:10,version:2,etapa:'RECEPCION'}]:String(url).endsWith('/10')?recibida:documento));
      };
    }`});
  const existente=new URL(historica);existente.searchParams.set('existente','1');
  await cdp('Page.navigate',{url:existente.href});
  for(let i=0;i<80;i++){if(await evaluar('!!document.getElementById("verRecepcion") && !document.getElementById("verRecepcion").hidden && !document.getElementById("imprimir").disabled'))break;await pausa(100);}
  await evaluar('document.getElementById("verRecepcion").click()');
  for(let i=0;i<80;i++){if(await evaluar('document.getElementById("emisiones").value==="10"'))break;await pausa(100);}
  assert.equal(await evaluar('document.getElementById("emisiones").value'),'10');
  assert(await evaluar('peticiones.every(p=>p.method==="GET")'));
  assert(await evaluar('peticiones.some(p=>p.url.endsWith("/constancias/10"))'));
  assert.equal(await evaluar('document.querySelectorAll(".firma-imagen img").length'),6);
  console.log('Solo lectura histórica: sin RECEPCION no emite; con RECEPCION abre ID exacto; botón y carga inicial solo GET.');
  console.log('Recepción posterior: acceso desde la remisión de salida y renderizado de 3 firmas por copia OK.');
  console.log('G/H: A4 portrait, una página, dos copias completas, sin overflow ni controles impresos; firma proporcionada y Recibo vacío. Imprimir no recepciona. Reimpresión solo GET.');
  console.log('PDF: '+path.join(temporal,'remision-a4.pdf'));console.log('Captura: '+path.join(temporal,'remision.png'));
} finally { socket?.close(); chrome.kill(); }
