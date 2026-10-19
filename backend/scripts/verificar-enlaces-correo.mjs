// Prueba sin SMTP, credenciales ni base de datos: captura el mensaje generado.
import assert from 'node:assert/strict';
import nodemailer from 'nodemailer';
import {configuracionCorreo,enviarNotificacionTicket,enviarRecuperacion} from '../src/services/email.service.js';
const env={EMAIL_ENABLED:'true',NODE_ENV:'production',SMTP_HOST:'smtp.example.test',SMTP_PORT:'587',SMTP_FROM:'prueba@example.test',SMTP_SECURE:'false',APP_BASE_URL:'https://compat.example.test'};
const original=nodemailer.createTransport;
let mensaje;
nodemailer.createTransport=()=>({async sendMail(m){mensaje=m;return {};},close(){}});
const correo={ticket_id:123,tipo:'TICKET_CREADO',destinatario_email:'prueba@example.test',numero_ticket_historico:'TEST-123'};
try {
 for(const nuevas of [
  {APP_USER_BASE_URL:'https://ticket.laplata.com.py',APP_ADMIN_BASE_URL:'https://soporteit.laplata.com.py'},
  {},
  {APP_USER_BASE_URL:'https://ticket.laplata.com.py'},
  {APP_ADMIN_BASE_URL:'https://soporteit.laplata.com.py'},
  {APP_USER_BASE_URL:'',APP_ADMIN_BASE_URL:' '}
 ]){
  const config=configuracionCorreo({...env,...nuevas});
  for(const rol of ['USUARIO','ADMINISTRADOR']){
   const base=(rol==='USUARIO'?nuevas.APP_USER_BASE_URL:nuevas.APP_ADMIN_BASE_URL)?.trim()||env.APP_BASE_URL;
   const url=base+(rol==='USUARIO'?'/tickets.html':'/panel_soporte.html')+'?ticket=123';
   await enviarNotificacionTicket(correo,{rol,nombre_completo:'Prueba'},config);
   assert(mensaje.text.includes(url));assert(mensaje.html.includes(url));
   assert.equal(mensaje.to,correo.destinatario_email);
  }
  await enviarRecuperacion({email:'prueba@example.test',nombre:'Prueba',token:'token-sintetico'},config);
  assert(mensaje.text.includes((nuevas.APP_ADMIN_BASE_URL?.trim()||env.APP_BASE_URL)+'/restablecer_password.html#token-sintetico'));
 }
 const nuevas={APP_USER_BASE_URL:'https://ticket.laplata.com.py',APP_ADMIN_BASE_URL:'https://soporteit.laplata.com.py'};
 assert(configuracionCorreo({...env,...nuevas,APP_BASE_URL:undefined}));
 for(const invalida of ['http://inseguro.example.test','https://user:pass@example.test','javascript:alert(1)'])
  assert.throws(()=>configuracionCorreo({...env,...nuevas,APP_ADMIN_BASE_URL:invalida}));
 console.log('OK: dominios por rol, rutas, HTML/texto, fallback individual, recuperación administrativa y validación de URL. Sin envíos reales.');
} finally {nodemailer.createTransport=original;}
