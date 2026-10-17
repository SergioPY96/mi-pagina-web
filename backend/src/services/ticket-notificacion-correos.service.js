import { configuracionCorreo, enviarNotificacionTicket } from './email.service.js';
import { destinatarioVigente } from './ticket-notificaciones.service.js';

// Reserva breve en DB; nunca mantener transacción abierta durante SMTP.
// Una reserva vencida es ambigua y no vuelve automáticamente a PENDIENTE.
export async function procesarCorreos(pool,{eventos=null,incluirError=false,incluirIncierto=false,limite=20,enviar=enviarNotificacionTicket}={}) {
 await pool.query("UPDATE ticket_notificacion_correos SET estado='INCIERTO',ultimo_error_codigo='RESERVA_VENCIDA',bloqueado_hasta=NULL WHERE estado='ENVIANDO' AND bloqueado_hasta<now()");
 const estados=['PENDIENTE',...(incluirError?['ERROR']:[]),...(incluirIncierto?['INCIERTO']:[])];
 const {rows:reservas}=await pool.query(`WITH elegidos AS (
 SELECT id FROM ticket_notificacion_correos WHERE estado=ANY($1::varchar[]) AND ($2::bigint[] IS NULL OR evento_id=ANY($2))
 ORDER BY created_at,id FOR UPDATE SKIP LOCKED LIMIT $3)
 UPDATE ticket_notificacion_correos c SET estado='ENVIANDO',bloqueado_hasta=now()+interval '10 minutes'
 FROM elegidos x WHERE c.id=x.id RETURNING c.id`,[estados,eventos,Math.min(20,Math.max(1,limite))]);
 for(const {id} of reservas) {
  try {
   const {rows:[correo]}=await pool.query(`SELECT c.*,e.ticket_id,e.actor_usuario_id,e.tipo,e.titulo,e.mensaje,
    e.numero_ticket_historico,e.dependencia_nombre_historico,e.estado_ticket_historico,e.actor_nombre_historico,
    t.fecha_creacion ticket_fecha_creacion,t.asistencia_en,t.tipo_asistencia
    FROM ticket_notificacion_correos c JOIN ticket_notificacion_eventos e ON e.id=c.evento_id
    LEFT JOIN tickets t ON t.id=e.ticket_id WHERE c.id=$1`,[id]);
   const usuario=await destinatarioVigente(pool,correo);
   let config;
   try { config=configuracionCorreo(); } catch {
    await pool.query("UPDATE ticket_notificacion_correos SET estado='ERROR',ultimo_error_codigo='CONFIG_EMAIL',bloqueado_hasta=NULL WHERE id=$1",[id]);continue;
   }
   if(!usuario || !config) {
    await pool.query("UPDATE ticket_notificacion_correos SET estado='OMITIDO',motivo_omision=$2,bloqueado_hasta=NULL WHERE id=$1",[id,!usuario?'DESTINATARIO_NO_VIGENTE':'EMAIL_DESHABILITADO']);continue;
   }
   await pool.query('UPDATE ticket_notificacion_correos SET intentos=intentos+1,fecha_ultimo_intento=now() WHERE id=$1',[id]);
   try {
    await enviar(correo,usuario,config);
   } catch(error) {
    const claro=['EAUTH','EENVELOPE','ECONNECTION','EDNS'].includes(error.code) || Number(error.responseCode)>=400;
    await pool.query('UPDATE ticket_notificacion_correos SET estado=$2,ultimo_error_codigo=$3,bloqueado_hasta=NULL WHERE id=$1',
     [id,claro?'ERROR':'INCIERTO',claro?'SMTP_RECHAZADO':'SMTP_RESULTADO_INCIERTO']);continue;
   }
   await pool.query("UPDATE ticket_notificacion_correos SET estado='ENVIADO',fecha_envio=now(),ultimo_error_codigo=NULL,bloqueado_hasta=NULL WHERE id=$1",[id]);
  } catch {
   // Incluye caída después de aceptar SMTP: no asumir que se puede reenviar.
   await pool.query("UPDATE ticket_notificacion_correos SET estado='INCIERTO',ultimo_error_codigo='PROCESAMIENTO_INCIERTO',bloqueado_hasta=NULL WHERE id=$1 AND estado='ENVIANDO'",[id]);
  }
 }
 return reservas.length;
}
export function programarCorreos(pool,eventos) {
 if(!eventos.length)return;
 setImmediate(async()=>{
  try { while(await procesarCorreos(pool,{eventos})===20) { /* lotes acotados fuera de HTTP */ } }
  catch { console.error('Notificaciones: procesamiento de correo pendiente.'); }
 });
}
