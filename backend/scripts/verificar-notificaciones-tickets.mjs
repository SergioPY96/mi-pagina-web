// Datos sintéticos en PostgreSQL local; rollback exterior y SMTP deshabilitado.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import express from 'express';
import pool from '../src/config/database.js';
import tickets from '../src/routes/tickets.routes.js';
import notificaciones from '../src/routes/notificaciones-tickets.routes.js';
import { notificarTicket } from '../src/services/ticket-notificaciones.service.js';

export async function verificar(grupo='todos') {
 assert(process.argv.includes('--postgres-local'),'Requiere --postgres-local');
 assert(['localhost','127.0.0.1','::1'].includes(process.env.DB_HOST));
 assert(['development','test'].includes(process.env.NODE_ENV));
 process.env.EMAIL_ENABLED='false';
 const c=await pool.connect(),consulta=pool.query,conexion=pool.connect;
 let server,actor,fallar=false;
 const q=(sql,p)=>c.query(sql,p),uno=async(sql,p)=>(await q(sql,p)).rows[0];
 const cliente={query:(sql,p)=>{
  if(fallar && sql.includes('INSERT INTO ticket_notificacion_eventos'))throw Error('FALLO_EVENTO_PRUEBA');
  return q(sql==='BEGIN'?'SAVEPOINT operacion':sql==='COMMIT'?'RELEASE SAVEPOINT operacion':sql==='ROLLBACK'?'ROLLBACK TO SAVEPOINT operacion':sql,p);
 },release(){}};
 try {
  await q('BEGIN');pool.query=q;pool.connect=async()=>cliente;
  const dep=await uno("INSERT INTO dependencias(tipo,nombre,activa) VALUES('Oficina Central',$1,true) RETURNING id",['TEST-'+randomUUID()]);
  const otra=await uno("INSERT INTO dependencias(tipo,nombre,activa) VALUES('Oficina Central',$1,true) RETURNING id",['TEST-'+randomUUID()]);
  async function usuario(rol,email=null){return uno(`INSERT INTO usuarios(cedula,nombre_completo,dependencia_id,rol,estado,debe_cambiar_password,email)
   VALUES($1,'Prueba notificaciones',$2,$3,'ACTIVO',false,$4) RETURNING *`,['TEST-'+randomUUID().slice(0,20),dep.id,rol,email]);}
  const user=await usuario('USUARIO'),admin=await usuario('ADMINISTRADOR','admin@example.test'),admin2=await usuario('ADMINISTRADOR');actor=user;
  const app=express();app.use(express.json());app.use((req,res,next)=>{req.session={usuario:{id:actor.id,rol:actor.rol,estado:'ACTIVO',dependenciaId:actor.dependencia_id,nombreCompleto:actor.nombre_completo,debeCambiarPassword:false},destroy(cb){cb();}};next();});
  app.use('/tickets',tickets);app.use('/notificaciones',notificaciones);
  server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  const request=async(url,method='GET',body)=>{const r=await fetch(`http://127.0.0.1:${server.address().port}${url}`,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});return {status:r.status,body:await r.json()};};
  let r=await request('/tickets','POST',{asistenciaEn:'Otros',tipoAsistencia:'Consulta',descripcion:'Descripción pública <script>prueba</script>'});
  assert.equal(r.status,201,JSON.stringify(r.body));const id=r.body.ticket.id;
  const eventos=()=>q('SELECT * FROM ticket_notificacion_eventos WHERE ticket_id=$1 ORDER BY id',[id]);
  let e=(await eventos()).rows.at(-1);assert.equal(e.tipo,'TICKET_CREADO');
  assert((await q('SELECT 1 FROM ticket_notificaciones WHERE evento_id=$1 AND destinatario_usuario_id=$2',[e.id,admin.id])).rowCount);
  assert.equal((await uno('SELECT estado FROM ticket_notificacion_correos WHERE evento_id=$1 AND destinatario_usuario_id=$2',[e.id,admin.id])).estado,'OMITIDO');
  assert.equal((await uno('SELECT motivo_omision FROM ticket_notificacion_correos WHERE evento_id=$1 AND destinatario_usuario_id=$2',[e.id,admin2.id])).motivo_omision,'SIN_EMAIL');
  if(['todos','administrador'].includes(grupo)) {
   actor=admin;
   r=await request('/tickets/'+id+'/gestion','PATCH',{prioridad:'Alta',soporteResponsableId:admin2.id});assert.equal(r.status,200,JSON.stringify(r.body));
   e=(await eventos()).rows.at(-1);assert.equal(e.tipo,'ASIGNACION_RESPONSABLE');
   assert.equal((await uno('SELECT count(*)::int n FROM ticket_notificaciones WHERE evento_id=$1',[e.id])).n,1);
   const antes=(await eventos()).rowCount;
   await request('/tickets/'+id+'/gestion','PATCH',{prioridad:'Baja',soporteResponsableId:admin2.id});assert.equal((await eventos()).rowCount,antes);
   await request('/tickets/'+id+'/gestion','PATCH',{prioridad:'Baja',soporteResponsableId:admin.id});
   assert.equal((await eventos()).rows.at(-1).motivo_sin_destinatario,'ACTOR_EXCLUIDO');
   await q('UPDATE tickets SET soporte_responsable_id=$2 WHERE id=$1',[id,user.id]);actor=user;
   await request('/tickets/'+id+'/comentarios','POST',{comentario:'Responsable inválido',tipo:'USUARIO'});
   e=(await eventos()).rows.at(-1);assert.equal(e.tipo,'COMENTARIO_USUARIO');
   assert((await uno('SELECT count(*)::int n FROM ticket_notificaciones WHERE evento_id=$1',[e.id])).n>=2);
  }
  if(['todos','usuario'].includes(grupo)) {
   await q('UPDATE tickets SET soporte_responsable_id=$2 WHERE id=$1',[id,admin.id]);
   actor=admin;
   let antes=(await eventos()).rowCount;
   await request('/tickets/'+id+'/comentarios','POST',{comentario:'SECRETO_INTERNO',tipo:'INTERNO'});assert.equal((await eventos()).rowCount,antes);
   await request('/tickets/'+id+'/comentarios','POST',{comentario:'Comentario visible',tipo:'SOPORTE'});assert.equal((await eventos()).rows.at(-1).tipo,'COMENTARIO_SOPORTE');
   for(const [estado,tipo] of [['En proceso','RESPUESTA_SOPORTE'],['Pendiente de conformidad','PENDIENTE_CONFORMIDAD']]) {
    antes=(await eventos()).rowCount;r=await request('/tickets/'+id+'/responder','PATCH',{estado,respuestaSoporte:'Respuesta pública de soporte'});assert.equal(r.status,200,JSON.stringify(r.body));assert.equal((await eventos()).rowCount,antes+1);assert.equal((await eventos()).rows.at(-1).tipo,tipo);
   }
   actor=user;antes=(await eventos()).rowCount;
   r=await request('/tickets/'+id+'/comentarios','POST',{tipo:'NO_CONFORMIDAD',comentario:'El problema sigue ocurriendo'});assert.equal(r.status,201);assert.equal((await eventos()).rowCount,antes+1);assert.equal((await eventos()).rows.at(-1).tipo,'NO_CONFORMIDAD');
   assert.equal((await uno('SELECT estado FROM tickets WHERE id=$1',[id])).estado,'Reabierto');
   actor=admin;await request('/tickets/'+id+'/responder','PATCH',{estado:'Pendiente de conformidad',respuestaSoporte:'Segunda solución pública'});
   actor=user;r=await request('/tickets/'+id+'/conformidad','PATCH',{observacionConforme:'Resuelto'});assert.equal(r.status,200);e=(await eventos()).rows.at(-1);assert.equal(e.tipo,'CONFORMIDAD_USUARIO');
   assert.equal((await uno('SELECT motivo_omision FROM ticket_notificacion_correos WHERE evento_id=$1 LIMIT 1',[e.id])).motivo_omision,'EVENTO_SOLO_INTERNO');
   actor=admin;await request('/tickets/'+id+'/responder','PATCH',{estado:'Finalizado',respuestaSoporte:'Finalización directa de prueba'});e=(await eventos()).rows.at(-1);assert.equal(e.tipo,'FINALIZACION_SOPORTE');
   assert.equal((await uno('SELECT motivo_omision FROM ticket_notificacion_correos WHERE evento_id=$1 LIMIT 1',[e.id])).motivo_omision,'EVENTO_SOLO_INTERNO');
   assert(!(await eventos()).rows.some(e=>e.mensaje.includes('SECRETO_INTERNO')));
  }
  if(grupo==='todos') {
   // A–F: estado vigente, ambos roles y conservación del historial.
   for(const persona of [user,admin]) {
    actor=persona;
    await q("UPDATE tickets SET estado='Reabierto' WHERE id=$1",[id]);
    await q('UPDATE ticket_notificaciones SET fecha_lectura=NULL WHERE destinatario_usuario_id=$1',[actor.id]);
    const lista=(await request('/notificaciones')).body.notificaciones;
    const n=lista.find(n=>String(n.ticketId)===String(id));assert(n);
    const count=(await request('/notificaciones/no-leidas/count')).body.count;assert(count>0);
    assert.equal((await request('/notificaciones/'+n.id+'/leida','PATCH',{})).status,200);
    assert((await request('/notificaciones')).body.notificaciones.find(v=>v.id===n.id).leida);
    assert.equal((await request('/notificaciones/no-leidas/count')).body.count,count-1);
    const historicas=(await q('SELECT n.* FROM ticket_notificaciones n JOIN ticket_notificacion_eventos e ON e.id=n.evento_id WHERE e.ticket_id=$1 AND n.destinatario_usuario_id=$2 ORDER BY n.id',[id,actor.id])).rows;
    await q("UPDATE tickets SET estado='Finalizado' WHERE id=$1",[id]);
    assert.equal((await request('/notificaciones')).body.notificaciones.length,0);
    assert.equal((await request('/notificaciones/no-leidas/count')).body.count,0);
    assert.equal((await request('/notificaciones/'+n.id+'/leida','PATCH',{})).status,404);
    await request('/notificaciones/leidas','PATCH',{hastaId:String(Math.max(...lista.map(v=>Number(v.id))))});
    assert.deepEqual((await q('SELECT n.* FROM ticket_notificaciones n JOIN ticket_notificacion_eventos e ON e.id=n.evento_id WHERE e.ticket_id=$1 AND n.destinatario_usuario_id=$2 ORDER BY n.id',[id,actor.id])).rows,historicas);
    await q("UPDATE tickets SET estado='Reabierto' WHERE id=$1",[id]);
    assert.equal((await request('/notificaciones/no-leidas/count')).body.count,count-1);
   }
   actor=user;
   const otroTicket=await request('/tickets','POST',{asistenciaEn:'Otros',tipoAsistencia:'Consulta',descripcion:'Otro ticket sintético independiente'});
   assert.equal(otroTicket.status,201);
   actor=admin;
   await q("UPDATE tickets SET estado='Finalizado' WHERE id=$1",[id]);
   const restantes=(await request('/notificaciones')).body.notificaciones;
   assert(restantes.some(n=>String(n.ticketId)===String(otroTicket.body.ticket.id)));
   assert(!restantes.some(n=>String(n.ticketId)===String(id)));
   assert((await request('/notificaciones/no-leidas/count')).body.count>0);
   await q("UPDATE tickets SET estado='Reabierto' WHERE id=$1",[id]);
   console.log('Filtro de campana A–F: ambos roles, otro ticket activo e históricos intactos OK.');
  }
  if(['todos','permisos'].includes(grupo)) {
   await q("UPDATE tickets SET estado='Reabierto' WHERE id=$1",[id]);
   actor=admin;let lista=await request('/notificaciones');assert.equal(lista.status,200,JSON.stringify(lista.body));const n=lista.body.notificaciones[0];assert(n);
   actor=user;assert.equal((await request('/notificaciones/'+n.id+'/leida','PATCH',{})).status,404);
   actor=admin;assert.equal((await request('/notificaciones/'+n.id+'/leida','PATCH',{})).status,200);const lectura=await uno('SELECT fecha_lectura FROM ticket_notificaciones WHERE id=$1',[n.id]);
   await request('/notificaciones/'+n.id+'/leida','PATCH',{});assert.deepEqual(await uno('SELECT fecha_lectura FROM ticket_notificaciones WHERE id=$1',[n.id]),lectura);
   actor=user;await request('/tickets/'+id+'/comentarios','POST',{comentario:'Nueva notificación después del corte'});
   actor=admin;await request('/notificaciones/leidas','PATCH',{hastaId:n.id});assert((await request('/notificaciones/no-leidas/count')).body.count>0);
   actor=user;await q('UPDATE usuarios SET dependencia_id=$2 WHERE id=$1',[user.id,otra.id]);actor={...user,dependencia_id:otra.id};
   // Las rutas de tickets están protegidas en server con perfil vigente; aquí el stub usa el perfil actualizado.
   assert.equal((await request('/tickets/'+id)).status,404);
   assert.equal((await request('/notificaciones')).body.notificaciones.length,0);
   actor=admin;await request('/tickets/'+id+'/comentarios','POST',{comentario:'No enviar a usuario trasladado'});assert.equal((await eventos()).rows.at(-1).motivo_sin_destinatario,'SIN_DESTINATARIO_VALIDO');
   await q('UPDATE usuarios SET dependencia_id=$2 WHERE id=$1',[user.id,dep.id]);actor=user;
  }
  if(['todos','duplicadas'].includes(grupo)) {
   e=(await eventos()).rows[0];const antes=(await eventos()).rowCount;
   assert.equal(await notificarTicket(c,{ticketId:id,historialId:e.clave_evento.split(':')[1],tipo:e.tipo,actorId:user.id}),null);
   assert.equal((await eventos()).rowCount,antes);
   const comentarios=(await uno('SELECT count(*)::int n FROM ticket_comentarios WHERE ticket_id=$1',[id])).n;
   fallar=true;actor=user;
   const log=console.error;console.error=()=>{};try{r=await request('/tickets/'+id+'/comentarios','POST',{comentario:'Debe revertirse'});}finally{console.error=log;fallar=false;}
   assert.equal(r.status,500);assert.equal((await uno('SELECT count(*)::int n FROM ticket_comentarios WHERE ticket_id=$1',[id])).n,comentarios);assert.equal((await eventos()).rowCount,antes);
  }
  if(grupo==='todos') {
   actor=admin2;
   for(let i=0;i<20;i++)assert.equal((await request('/tickets/'+id+'/comentarios','POST',{comentario:''})).status,400);
   assert.equal((await request('/tickets/'+id+'/comentarios','POST',{comentario:'No debe crear spam'})).status,429);
  }
  console.log('Notificaciones '+grupo+': OK; eventos explícitos, destinatarios y operaciones verificadas.');
 } finally {
  if(server)await new Promise(r=>server.close(r));await new Promise(r=>setTimeout(r,80));
  pool.query=consulta;pool.connect=conexion;await q('ROLLBACK');c.release();await pool.end();console.log('Rollback local completado.');
 }
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) await verificar();
