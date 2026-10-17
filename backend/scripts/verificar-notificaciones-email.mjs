// SMTP de prueba en loopback: captura mensajes en memoria, no entrega correos externos.
import net from 'node:net';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pool from '../src/config/database.js';
import { notificarTicket } from '../src/services/ticket-notificaciones.service.js';
import { procesarCorreos } from '../src/services/ticket-notificacion-correos.service.js';
import { crearContenidoTicket, fechaParaguay } from '../src/services/ticket-email-plantilla.js';
import { enviarNotificacionTicket } from '../src/services/email.service.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
assert(process.argv.includes('--postgres-local'));
assert(['localhost','127.0.0.1','::1'].includes(process.env.DB_HOST));
assert(['development','test'].includes(process.env.NODE_ENV));

let rechazar = false;
const mensajes = [];
const conexiones = new Set();
const servidor = net.createServer(socket => {
  conexiones.add(socket);socket.on('close', () => conexiones.delete(socket));
  socket.setEncoding('utf8');socket.write('220 localhost Prueba SMTP\r\n');
  let buffer = '', datos = false, mensaje = '';
  socket.on('data', chunk => {
    buffer += chunk;
    while (buffer.includes('\r\n')) {
      const fin = buffer.indexOf('\r\n'), linea = buffer.slice(0, fin);buffer = buffer.slice(fin + 2);
      if (datos) {
        if (linea === '.') { mensajes.push(mensaje);datos = false;socket.write('250 Guardado en memoria\r\n'); }
        else mensaje += linea.replace(/^\.\./, '.') + '\r\n';
      } else if (/^(EHLO|HELO)/.test(linea)) socket.write('250 localhost\r\n');
      else if (/^RCPT/.test(linea) && rechazar) socket.write('550 Rechazo simulado\r\n');
      else if (linea === 'DATA') { datos = true;mensaje = '';socket.write('354 Enviar datos\r\n'); }
      else if (linea === 'QUIT') socket.end('221 Fin\r\n');
      else socket.write('250 OK\r\n');
    }
  });
});
const c=await pool.connect();
const q=(sql,p)=>c.query(sql,p),uno=async(sql,p)=>(await q(sql,p)).rows[0];
try {
 await q('BEGIN');
 servidor.listen(0,'127.0.0.1');await new Promise(r=>servidor.once('listening',r));
 Object.assign(process.env,{EMAIL_ENABLED:'true',SMTP_HOST:'127.0.0.1',SMTP_PORT:String(servidor.address().port),SMTP_FROM:'soporte@example.test',SMTP_SECURE:'false',SMTP_USER:'',APP_BASE_URL:'http://127.0.0.1:3000'});
 const dep=await uno("INSERT INTO dependencias(tipo,nombre,activa) VALUES('Oficina Central',$1,true) RETURNING id",['TEST-'+randomUUID()]);
 const crear=async rol=>uno("INSERT INTO usuarios(cedula,nombre_completo,dependencia_id,rol,estado,email,debe_cambiar_password) VALUES($1,'<b>Prueba</b>',$2,$3,'ACTIVO','destino@example.test',false) RETURNING id",['TEST-'+randomUUID().slice(0,20),dep.id,rol]);
 const admin=await crear('ADMINISTRADOR'),user=await crear('USUARIO');
 const t=await uno("INSERT INTO tickets(usuario_creador_id,dependencia_id,asistencia_en,tipo_asistencia,descripcion,soporte_responsable_id) VALUES($1,$2,'Prueba','Prueba','Prueba',$3) RETURNING id",[user.id,dep.id,admin.id]);
 let seq=0;
 async function evento(tipo='TICKET_CREADO') {return notificarTicket(c,{ticketId:t.id,historialId:'smtp-'+randomUUID()+'-'+(++seq),tipo,actorId:tipo==='TICKET_CREADO'?user.id:admin.id,extracto:'<script>texto público</script>'});}
 let e=await evento();
 await Promise.all([procesarCorreos(c,{eventos:[e]}),procesarCorreos(c,{eventos:[e]})]);
 assert.equal(mensajes.length,1,'Reserva concurrente sin doble envío');
 let correo=await uno('SELECT * FROM ticket_notificacion_correos WHERE evento_id=$1',[e]);assert.equal(correo.estado,'ENVIADO');assert.equal(correo.intentos,1);
 const mensaje=mensajes[0].replace(/=\r\n/g,'').replace(/=3D/g,'=');
 assert.match(mensaje,/Content-Type: text\/plain/);assert.match(mensaje,/Content-Type: text\/html/);assert.match(mensaje,/To: destino@example.test/);assert.match(mensaje,/Subject:/);
 assert(mensaje.includes('/panel_soporte.html?ticket='+t.id));assert(mensaje.includes('&lt;script&gt;'));assert(mensaje.includes(correo.message_id));
 await procesarCorreos(c,{eventos:[e],incluirError:true,incluirIncierto:true});assert.equal(mensajes.length,1);
 e=await evento('RESPUESTA_SOPORTE');await procesarCorreos(c,{eventos:[e]});assert(mensajes[1].replace(/=\r\n/g,'').replace(/=3D/g,'=').includes('/tickets.html?ticket='+t.id));
 rechazar=true;e=await evento();await procesarCorreos(c,{eventos:[e]});correo=await uno('SELECT * FROM ticket_notificacion_correos WHERE evento_id=$1',[e]);assert.equal(correo.estado,'ERROR');assert.equal(correo.intentos,1);
 assert((await q('SELECT 1 FROM ticket_notificaciones WHERE evento_id=$1',[e])).rowCount);
 rechazar=false;await procesarCorreos(c,{eventos:[e]});assert.equal((await uno('SELECT intentos FROM ticket_notificacion_correos WHERE evento_id=$1',[e])).intentos,1);
 await procesarCorreos(c,{eventos:[e],incluirError:true});assert.equal((await uno('SELECT estado FROM ticket_notificacion_correos WHERE evento_id=$1',[e])).estado,'ENVIADO');
 e=await evento();await procesarCorreos(c,{eventos:[e],enviar:async()=>{throw Object.assign(Error('simulado'),{code:'ETIMEDOUT'});}});assert.equal((await uno('SELECT estado FROM ticket_notificacion_correos WHERE evento_id=$1',[e])).estado,'INCIERTO');
 await procesarCorreos(c,{eventos:[e],incluirError:true});assert.equal((await uno('SELECT intentos FROM ticket_notificacion_correos WHERE evento_id=$1',[e])).intentos,1);
 await procesarCorreos(c,{eventos:[e],incluirIncierto:true});assert.equal((await uno('SELECT estado FROM ticket_notificacion_correos WHERE evento_id=$1',[e])).estado,'ENVIADO');
 e=await evento();await q("UPDATE usuarios SET estado='INACTIVO' WHERE id=$1",[admin.id]);await procesarCorreos(c,{eventos:[e]});assert.equal((await uno('SELECT motivo_omision FROM ticket_notificacion_correos WHERE evento_id=$1',[e])).motivo_omision,'DESTINATARIO_NO_VIGENTE');
 const asuntos={TICKET_CREADO:'Nuevo ticket LP-TEST',COMENTARIO_USUARIO:'Nuevo comentario en LP-TEST',
  COMENTARIO_SOPORTE:'Nueva actualización en LP-TEST',RESPUESTA_SOPORTE:'Nueva respuesta en LP-TEST',
  PENDIENTE_CONFORMIDAD:'Ticket LP-TEST pendiente de conformidad',NO_CONFORMIDAD:'No conformidad en LP-TEST',ASIGNACION_RESPONSABLE:'Ticket LP-TEST asignado a usted'};
 const directorio=fs.mkdtempSync(path.join(os.tmpdir(),'emails-tickets-'));
 assert.equal(fechaParaguay('2026-10-17T12:35:00Z'),'17/10/2026 09:35');
 assert.equal(fechaParaguay('invalida'),null);
 for(const [tipo,asunto] of Object.entries(asuntos)) {
  const prueba={tipo,ticket_id:123,numero_ticket_historico:'LP-TEST',dependencia_nombre_historico:'Administración & Auditoría',
   estado_ticket_historico:'En proceso',actor_nombre_historico:'María <script>actor</script>',ticket_fecha_creacion:'2026-10-17T12:35:00Z',
   asistencia_en:'Asistencia <b>equipo</b>',tipo_asistencia:'Teléfono IP',mensaje:'<script>texto público</script> ñ á & "\n'+ 'X'.repeat(800),
   comentario_interno:'INTERNO_NO_ENVIAR',cedula:'CEDULA_NO_ENVIAR',destinatario_email:'destino@example.test',message_id:`<plantilla-${tipo}@example.test>`};
  const usuario={nombre_completo:'María <img src=x onerror=alert(1)>',rol:['TICKET_CREADO','COMENTARIO_USUARIO','NO_CONFORMIDAD','ASIGNACION_RESPONSABLE'].includes(tipo)?'ADMINISTRADOR':'USUARIO'};
  const url=new URL(usuario.rol==='ADMINISTRADOR'?'http://127.0.0.1:3000/panel_soporte.html?ticket=123':'http://127.0.0.1:3000/tickets.html?ticket=123');
  const contenido=crearContenidoTicket(prueba,usuario,url);
  assert.equal(contenido.subject,'[La Plata - Soporte IT] '+asunto);
  assert(contenido.html.includes('LA PLATA') && contenido.html.includes('max-width:640px'));
  assert(contenido.html.includes('&lt;img') && !contenido.html.includes('<img'));
  assert(!/<script\b|<link\b|display:\s*(flex|grid)/i.test(contenido.html));
  assert(contenido.html.includes(url.href) && contenido.text.includes(url.href));
  assert(contenido.text.includes('María') && contenido.text.includes('Soporte IT — La Plata'));
  for(const prohibido of ['INTERNO_NO_ENVIAR','CEDULA_NO_ENVIAR','Nro. de caso','Cantidad de Tickets','Informática LP','no responda']) {
   assert(!contenido.html.includes(prohibido));assert(!contenido.text.includes(prohibido));
  }
  if(tipo!=='ASIGNACION_RESPONSABLE') {assert(contenido.html.includes('&lt;script&gt;'));assert(!contenido.text.includes('X'.repeat(601)));assert(contenido.text.includes('…'));}
  if(['TICKET_CREADO','PENDIENTE_CONFORMIDAD'].includes(tipo))assert(contenido.text.includes('17/10/2026 09:35'));
  fs.writeFileSync(path.join(directorio,tipo+'.html'),contenido.html);fs.writeFileSync(path.join(directorio,tipo+'.txt'),contenido.text);
  const antes=mensajes.length;await enviarNotificacionTicket(prueba,usuario);assert.equal(mensajes.length,antes+1);
  assert.match(mensajes.at(-1),/Content-Type: text\/html/);assert.match(mensajes.at(-1),/Content-Type: text\/plain/);
 }
 for(const tipo of ['CONFORMIDAD_USUARIO','FINALIZACION_SOPORTE','INTERNO'])assert.throws(()=>crearContenidoTicket({tipo},{},new URL('http://example.test')));
 console.log('Siete plantillas: asuntos, texto/HTML, Unicode, extracto acotado, escape, fecha Paraguay y campos excluidos OK. Vistas previas: '+directorio);
 console.log('SMTP local + DB: HTML/texto/enlaces/escape, reserva concurrente, ENVIADO/ERROR/INCIERTO, flags y revalidación OK. Sin correo externo.');
} finally {
 for(const socket of conexiones)socket.destroy();await new Promise(r=>servidor.close(r));
 await q('ROLLBACK');c.release();await pool.end();
}
