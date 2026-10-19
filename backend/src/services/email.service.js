import nodemailer from 'nodemailer';
import { crearContenidoTicket } from './ticket-email-plantilla.js';
const escape = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function configuracionCorreo(env = process.env) {
  if (env.EMAIL_ENABLED !== 'true') return null;
  const validarBase = valor => {
  const base = new URL(valor);
  if (!['http:','https:'].includes(base.protocol) || base.username || base.password || base.search || base.hash ||
      (env.NODE_ENV === 'production' && base.protocol !== 'https:')) throw new Error('CONFIG_EMAIL');
  return base;
  };
  const userBase = validarBase(env.APP_USER_BASE_URL?.trim() || env.APP_BASE_URL);
  const adminBase = validarBase(env.APP_ADMIN_BASE_URL?.trim() || env.APP_BASE_URL);
  if (!env.SMTP_HOST || !env.SMTP_FROM || /[\r\n]/.test(env.SMTP_FROM)) throw new Error('CONFIG_EMAIL');
  const port = Number(env.SMTP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('CONFIG_EMAIL');
  return { base: adminBase, userBase, adminBase, options: {host:env.SMTP_HOST,port,secure:env.SMTP_SECURE === 'true',
    requireTLS:env.NODE_ENV === 'production',
    auth:env.SMTP_USER ? {user:env.SMTP_USER,pass:env.SMTP_PASSWORD} : undefined,
    connectionTimeout:5000,greetingTimeout:5000,socketTimeout:10000}, from:env.SMTP_FROM };
}
export async function enviarRecuperacion({email,nombre,token}, config = configuracionCorreo()) {
  if (!config) throw new Error('EMAIL_DISABLED');
  const url = new URL('/restablecer_password.html',config.adminBase || config.base);url.hash=token;
  const text = `Hola, ${nombre}.\nSe solicitó restablecer la contraseña de tu cuenta administrativa.\n${url.href}\nEste enlace vence en 15 minutos.\nSi no solicitaste este cambio, ignorá este correo.\nSoporte IT — La Plata`;
  const html = `<p>Hola, ${escape(nombre)}.</p><p>Se solicitó restablecer la contraseña de tu cuenta administrativa.</p><p><a href="${escape(url.href)}">Restablecer contraseña</a></p><p>Este enlace vence en 15 minutos.</p><p>Si no solicitaste este cambio, ignorá este correo.</p><p>Soporte IT — La Plata</p>`;
  return enviarMensaje({to:email,subject:'[La Plata - Soporte IT] Recuperación de acceso',text,html},config);
}
async function enviarMensaje(mensaje,config) {
  const transporte=nodemailer.createTransport({...config.options, socketTimeout:10000});
  try { return await transporte.sendMail({from:config.from,...mensaje}); }
  finally { transporte.close(); }
}
export async function enviarNotificacionTicket(correo, usuario, config = configuracionCorreo()) {
  if(!config) throw new Error('EMAIL_DISABLED');
  const esAdmin=usuario.rol==='ADMINISTRADOR';
  const url=new URL(esAdmin?'/panel_soporte.html':'/tickets.html',(esAdmin?config.adminBase:config.userBase) || config.base);
  url.searchParams.set('ticket',correo.ticket_id);
  return enviarMensaje({to:correo.destinatario_email,messageId:correo.message_id,
    ...crearContenidoTicket(correo,usuario,url)},config);
}
