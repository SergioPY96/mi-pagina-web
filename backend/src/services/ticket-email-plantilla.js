// Presentación exclusivamente: no resuelve destinatarios ni habilita envíos.
const escapar = valor => String(valor ?? '').replace(/[&<>"']/g,
 caracter => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[caracter]));
const breve = (valor, limite=600) => {
 const texto=String(valor ?? '').trim();
 return texto.length>limite ? texto.slice(0,limite-1)+'…' : texto;
};
const EVENTOS_CORREO = {
 TICKET_CREADO: {
  etiqueta:'Nueva solicitud', asunto:n=>`Nuevo ticket ${n}`, titulo:'Nuevo ticket registrado',
  descripcion:()=> 'Se ha registrado una nueva solicitud de asistencia en el sistema de Soporte IT.',
  seccion:'Descripción', datos:['fecha','dependencia','solicitante','asistencia','tipo']
 },
 PENDIENTE_CONFORMIDAD: {
  etiqueta:'Pendiente de conformidad', asunto:n=>`Ticket ${n} pendiente de conformidad`, titulo:'Su solicitud fue atendida',
  descripcion:n=>`En referencia a su solicitud ${n}, le informamos que Soporte IT ha registrado una solución y el ticket se encuentra pendiente de su conformidad.`,
  seccion:'Solución / observaciones', datos:['fecha','dependencia','asistencia','tipo'], boton:'Revisar ticket',
  indicacion:'Por favor, ingrese al ticket para confirmar si la solución fue satisfactoria o indicar una no conformidad.'
 },
 COMENTARIO_USUARIO: {
  etiqueta:'Comentario del usuario', asunto:n=>`Nuevo comentario en ${n}`, titulo:'Nuevo comentario del usuario',
  descripcion:()=> 'Se agregó un nuevo comentario a un ticket bajo su atención.',
  seccion:'Comentario', datos:['dependencia']
 },
 COMENTARIO_SOPORTE: {
  etiqueta:'Actualización de Soporte IT', asunto:n=>`Nueva actualización en ${n}`, titulo:'Nueva actualización de Soporte IT',
  descripcion:()=> 'Se agregó una nueva respuesta a su solicitud.',
  seccion:'Comentario de Soporte IT', datos:[]
 },
 NO_CONFORMIDAD: {
  etiqueta:'Nueva revisión', asunto:n=>`No conformidad en ${n}`, titulo:'El usuario indicó una no conformidad',
  descripcion:()=> 'La solución registrada para el siguiente ticket no fue aceptada y la solicitud fue reabierta para una nueva revisión.',
  seccion:'Observación del usuario', datos:['dependencia'], boton:'Revisar ticket'
 },
 ASIGNACION_RESPONSABLE: {
  etiqueta:'Asignación', asunto:n=>`Ticket ${n} asignado a usted`, titulo:'Se le asignó un ticket',
  descripcion:()=> 'Se le ha asignado la atención de la siguiente solicitud.',
  datos:['dependencia','asistencia']
 },
 RESPUESTA_SOPORTE: {
  etiqueta:'Respuesta de Soporte IT', asunto:n=>`Nueva respuesta en ${n}`, titulo:'Nueva respuesta de Soporte IT',
  descripcion:()=> 'Soporte IT agregó una nueva respuesta a su solicitud.',
  seccion:'Respuesta', datos:[]
 }
};

export function fechaParaguay(valor) {
 if(!valor)return null;
 const fecha=new Date(valor);if(!Number.isFinite(fecha.getTime()))return null;
 const partes=new Intl.DateTimeFormat('es-PY',{timeZone:'America/Asuncion',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(fecha);
 const p=Object.fromEntries(partes.map(v=>[v.type,v.value]));
 return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

export function crearContenidoTicket(correo,usuario,url) {
 const evento=EVENTOS_CORREO[correo.tipo];
 if(!evento)throw new Error('EVENTO_SIN_PLANTILLA_EMAIL');
 const numero=breve(correo.numero_ticket_historico,100).replace(/[\r\n]+/g,' ');
 const descripcion=evento.descripcion(numero), boton=evento.boton||'Ver ticket';
 const opcionales={
  fecha:['Fecha de creación',fechaParaguay(correo.ticket_fecha_creacion)],
  dependencia:['Dependencia',correo.dependencia_nombre_historico],
  solicitante:['Solicitado por',correo.actor_nombre_historico],
  asistencia:['Asistencia solicitada',correo.asistencia_en],
  tipo:['Tipo de asistencia',correo.tipo_asistencia]
 };
 const datos=[['Ticket',numero],...evento.datos.map(k=>opcionales[k]),['Estado',correo.estado_ticket_historico]]
  .filter(([,valor])=>valor!=null && String(valor).trim()!=='').map(([label,valor])=>[label,breve(valor,300)]);
 const extracto=evento.seccion?breve(correo.mensaje):'';
 const saludo=`Hola, ${breve(usuario.nombre_completo,150)||'usuario'}.`;
 const firma='Atentamente,\nSoporte IT — La Plata';
 const automatico='Este correo fue generado automáticamente por la plataforma de Soporte IT.';
 const alternativa='Si el botón no funciona, copie y pegue este enlace:';
 const text=[evento.titulo,saludo,descripcion,datos.map(([k,v])=>`${k}: ${v}`).join('\n'),
  extracto?`${evento.seccion}\n${extracto}`:null,`${boton}: ${url.href}`,evento.indicacion,
  `${alternativa}\n${url.href}`,firma,automatico].filter(Boolean).join('\n\n');
 const filas=datos.map(([k,v])=>`<tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;"><div style="font-size:12px;color:#6b7280;margin-bottom:3px;">${escapar(k)}</div><div style="font-size:14px;color:#1f2937;overflow-wrap:anywhere;word-break:break-word;">${escapar(v)}</div></td></tr>`).join('');
 const html=`<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapar(evento.titulo)}</title></head>
<body style="margin:0;padding:0;background-color:#f4f6f8;color:#1f2937;font-family:Arial,Helvetica,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;background-color:#f4f6f8;table-layout:fixed;"><tr><td align="center" style="padding:20px 12px;">
<!--[if mso]><table role="presentation" width="640" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;max-width:640px;table-layout:fixed;background-color:#ffffff;border:1px solid #e5e7eb;border-radius:12px;">
<tr><td style="padding:24px;background-color:#0f1b2d;border-radius:12px 12px 0 0;color:#ffffff;"><div style="font-size:23px;font-weight:bold;letter-spacing:1px;">LA PLATA</div><div style="font-size:14px;margin-top:5px;">Soporte IT</div></td></tr>
<tr><td style="padding:24px;overflow-wrap:anywhere;word-break:break-word;">
<p style="margin:0 0 14px;font-size:12px;font-weight:bold;color:#1f3a6d;text-transform:uppercase;letter-spacing:.5px;">${escapar(evento.etiqueta)}</p>
<h1 style="margin:0 0 18px;font-size:24px;line-height:1.3;color:#0f1b2d;">${escapar(evento.titulo)}</h1>
<p style="font-size:15px;line-height:1.6;margin:0 0 12px;">${escapar(saludo)}</p>
<p style="font-size:15px;line-height:1.6;margin:0 0 20px;">${escapar(descripcion)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;table-layout:fixed;background-color:#f4f6f8;border:1px solid #e5e7eb;border-radius:8px;">${filas}</table>
${extracto?`<h2 style="font-size:17px;margin:24px 0 10px;color:#1f3a6d;">${escapar(evento.seccion)}</h2><p style="font-size:15px;line-height:1.6;margin:0;overflow-wrap:anywhere;word-break:break-word;">${escapar(extracto).replace(/\r\n|\r|\n/g,'<br>')}</p>`:''}
<table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:26px auto 18px;"><tr><td align="center" bgcolor="#1f3a6d" style="border-radius:7px;padding:13px 24px;background-color:#1f3a6d;"><a href="${escapar(url.href)}" style="color:#ffffff;font-size:15px;font-weight:bold;text-decoration:none;display:inline-block;">${escapar(boton)}</a></td></tr></table>
${evento.indicacion?`<p style="font-size:14px;line-height:1.6;margin:0 0 16px;">${escapar(evento.indicacion)}</p>`:''}
<p style="font-size:12px;line-height:1.6;color:#6b7280;margin:0;">${alternativa}<br><a href="${escapar(url.href)}" style="color:#1f3a6d;overflow-wrap:anywhere;word-break:break-all;">${escapar(url.href)}</a></p>
</td></tr>
<tr><td style="padding:20px 24px;border-top:1px solid #e5e7eb;"><p style="font-size:14px;line-height:1.6;margin:0 0 10px;">Atentamente,<br><strong>Soporte IT — La Plata</strong></p><p style="font-size:12px;line-height:1.6;color:#6b7280;margin:0;">${automatico}</p></td></tr>
</table><!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
 return {subject:'[La Plata - Soporte IT] '+evento.asunto(numero),html,text};
}
