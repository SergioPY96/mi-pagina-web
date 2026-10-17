import nodemailer from 'nodemailer';
const escape = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function configuracionCorreo(env = process.env) {
  if (env.EMAIL_ENABLED !== 'true') return null;
  const base = new URL(env.APP_BASE_URL);
  if (!['http:','https:'].includes(base.protocol) || base.username || base.password || base.search || base.hash ||
      (env.NODE_ENV === 'production' && base.protocol !== 'https:')) throw new Error('CONFIG_EMAIL');
  if (!env.SMTP_HOST || !env.SMTP_FROM || /[\r\n]/.test(env.SMTP_FROM)) throw new Error('CONFIG_EMAIL');
  const port = Number(env.SMTP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('CONFIG_EMAIL');
  return { base, options: {host:env.SMTP_HOST,port,secure:env.SMTP_SECURE === 'true',
    requireTLS:env.NODE_ENV === 'production',
    auth:env.SMTP_USER ? {user:env.SMTP_USER,pass:env.SMTP_PASSWORD} : undefined,
    connectionTimeout:5000,greetingTimeout:5000,socketTimeout:10000}, from:env.SMTP_FROM };
}
export async function enviarRecuperacion({email,nombre,token}, config = configuracionCorreo()) {
  if (!config) throw new Error('EMAIL_DISABLED');
  const url = new URL('/restablecer_password.html',config.base);url.hash=token;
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
  const url=new URL(usuario.rol==='ADMINISTRADOR'?'/panel_soporte.html':'/tickets.html',config.base);
  url.searchParams.set('ticket',correo.ticket_id);
  const lineas=[`Hola, ${usuario.nombre_completo}.`,correo.titulo,
    `Ticket: ${correo.numero_ticket_historico}`,`Dependencia: ${correo.dependencia_nombre_historico}`,
    `Estado: ${correo.estado_ticket_historico}`,correo.mensaje];
  return enviarMensaje({to:correo.destinatario_email,messageId:correo.message_id,
    subject:'[La Plata - Soporte IT] '+correo.titulo,
    text:lineas.join('\n')+'\nVer ticket: '+url.href+'\nSoporte IT — La Plata',
    html:lineas.map(l=>'<p>'+escape(l)+'</p>').join('')+`<p><a href="${escape(url.href)}">Ver ticket</a></p><p>Soporte IT — La Plata</p>`},config);
}
