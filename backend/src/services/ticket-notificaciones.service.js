import { normalizarEmail } from './email-validacion.js';

export const EVENTOS = Object.freeze({
 TICKET_CREADO: ['Nuevo ticket','admin',true],
 COMENTARIO_USUARIO: ['Nuevo comentario en','admin',true],
 NO_CONFORMIDAD: ['No conformidad en','admin',true],
 ASIGNACION_RESPONSABLE: ['Ticket asignado','responsable',true],
 CONFORMIDAD_USUARIO: ['Conformidad del usuario','responsable',false],
 COMENTARIO_SOPORTE: ['Nuevo comentario en','usuario',true],
 RESPUESTA_SOPORTE: ['Nueva respuesta en','usuario',true],
 PENDIENTE_CONFORMIDAD: ['Pendiente de conformidad','usuario',true],
 FINALIZACION_SOPORTE: ['Ticket finalizado','usuario',false]
});

// Se llama explícitamente desde la operación y con su mismo cliente transaccional.
export async function notificarTicket(c, {ticketId, historialId, tipo, actorId, extracto=''}) {
 const regla=EVENTOS[tipo];
 if(!regla || !historialId) throw new Error('EVENTO_INVALIDO');
 const {rows:[t]}=await c.query(`SELECT t.*,d.nombre dependencia_nombre,u.nombre_completo actor_nombre
 FROM tickets t JOIN dependencias d ON d.id=t.dependencia_id LEFT JOIN usuarios u ON u.id=$2 WHERE t.id=$1`,[ticketId,actorId]);
 if(!t) throw new Error('TICKET_NO_EXISTE');
 const {rows:[e]}=await c.query(`INSERT INTO ticket_notificacion_eventos
 (clave_evento,ticket_id,numero_ticket_historico,dependencia_id,dependencia_nombre_historico,tipo,
 estado_ticket_historico,actor_usuario_id,actor_nombre_historico,titulo,mensaje)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT(clave_evento) DO NOTHING RETURNING id`,
 ['historial:'+historialId,t.id,t.numero_ticket,t.dependencia_id,t.dependencia_nombre,tipo,t.estado,actorId,
 (t.actor_nombre||'Usuario').slice(0,150),regla[0]+' '+t.numero_ticket,String(extracto||regla[0]).replace(/\s+/g,' ').slice(0,300)]);
 if(!e) return null;
 let destinatarios=[];
 if(regla[1]==='usuario') {
  destinatarios=(await c.query(`SELECT u.* FROM usuarios u JOIN dependencias d ON d.id=u.dependencia_id
   WHERE u.id=$1 AND u.estado='ACTIVO' AND u.rol='USUARIO' AND u.dependencia_id=$2 AND d.activa`,[t.usuario_creador_id,t.dependencia_id])).rows;
 } else {
  destinatarios=(await c.query("SELECT * FROM usuarios WHERE id=$1 AND rol='ADMINISTRADOR' AND estado='ACTIVO'",[t.soporte_responsable_id])).rows;
  if(!destinatarios.length && regla[1]==='admin') destinatarios=(await c.query("SELECT * FROM usuarios WHERE rol='ADMINISTRADOR' AND estado='ACTIVO' ORDER BY id")).rows;
 }
 const habia=destinatarios.length;
 destinatarios=destinatarios.filter(u=>String(u.id)!==String(actorId));
 if(!destinatarios.length) await c.query('UPDATE ticket_notificacion_eventos SET motivo_sin_destinatario=$2 WHERE id=$1',
  [e.id,habia?'ACTOR_EXCLUIDO':'SIN_DESTINATARIO_VALIDO']);
 for(const u of destinatarios) {
  await c.query('INSERT INTO ticket_notificaciones(evento_id,destinatario_usuario_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[e.id,u.id]);
  let email=null;try{email=normalizarEmail(u.email);}catch{}
  const omision=!regla[2]?'EVENTO_SOLO_INTERNO':!email?'SIN_EMAIL':process.env.EMAIL_ENABLED!=='true'?'EMAIL_DESHABILITADO':null;
  await c.query(`INSERT INTO ticket_notificacion_correos(evento_id,destinatario_clave,destinatario_usuario_id,
   destinatario_email,estado,motivo_omision,message_id) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,
   [e.id,'usuario:'+u.id,u.id,email,omision?'OMITIDO':'PENDIENTE',omision,`<ticket-${e.id}-${u.id}@notificaciones.laplata.invalid>`]);
 }
 return e.id;
}

// Revalidación al enviar: no basta con la foto del destinatario en el evento.
export async function destinatarioVigente(c, correo) {
 const {rows:[r]}=await c.query(`SELECT u.*,t.usuario_creador_id,t.dependencia_id ticket_dependencia,
 t.soporte_responsable_id,d.activa dependencia_activa,
 EXISTS(SELECT 1 FROM usuarios a WHERE a.id=t.soporte_responsable_id AND a.rol='ADMINISTRADOR' AND a.estado='ACTIVO') responsable_valido
 FROM usuarios u JOIN tickets t ON t.id=$2 LEFT JOIN dependencias d ON d.id=u.dependencia_id WHERE u.id=$1`,
 [correo.destinatario_usuario_id,correo.ticket_id]);
 if(!r || r.estado!=='ACTIVO' || String(r.id)===String(correo.actor_usuario_id)) return null;
 const destino=EVENTOS[correo.tipo]?.[1];
 if(destino==='usuario') {
  if(r.rol!=='USUARIO' || !r.dependencia_activa || String(r.id)!==String(r.usuario_creador_id) || String(r.dependencia_id)!==String(r.ticket_dependencia)) return null;
 } else if(r.rol!=='ADMINISTRADOR' || ((destino==='responsable'||r.responsable_valido) && String(r.id)!==String(r.soporte_responsable_id))) return null;
 let email;try{email=normalizarEmail(r.email);}catch{return null;}
 return email && email===correo.destinatario_email ? r : null;
}
