// Desde backend: node scripts/verificar-roles-recuperacion.mjs --postgres-local
// PostgreSQL local con rollback exterior. Correo simulado; nunca entrega correo real.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import express from 'express';
import pool from '../src/config/database.js';
import usuarios from '../src/routes/usuarios.routes.js';
import dependencias from '../src/routes/dependencias.routes.js';
import tickets from '../src/routes/tickets.routes.js';
import recuperacion from '../src/routes/recuperacion-password.routes.js';
import { solicitarRecuperacion, restablecerPassword } from '../src/services/recuperacion-password.service.js';
import { normalizarEmail } from '../src/services/email-validacion.js';
assert(process.argv.includes('--postgres-local'));
assert(['localhost','127.0.0.1','::1'].includes(process.env.DB_HOST));
assert(['development','test'].includes(process.env.NODE_ENV));
const c=await pool.connect(),query=pool.query,connect=pool.connect;
let server;
const q=(sql,p)=>c.query(sql,p);
const cliente={query:(sql,p)=>q(sql==='BEGIN'?'SAVEPOINT operacion':sql==='COMMIT'?'RELEASE SAVEPOINT operacion':sql==='ROLLBACK'?'ROLLBACK TO SAVEPOINT operacion':sql,p),release(){}};
try {
 await q('BEGIN');
 pool.query=q;pool.connect=async()=>cliente;
 const {rows:[dep]}=await q("SELECT id FROM dependencias WHERE activa AND tipo='Oficina Central' ORDER BY id LIMIT 1");
 const {rows:[actor]}=await q(`INSERT INTO usuarios(cedula,nombre_completo,dependencia_id,rol,estado,debe_cambiar_password)
 VALUES($1,'Administrador prueba',$2,'ADMINISTRADOR','ACTIVO',false) RETURNING id`,['TEST-'+randomUUID().slice(0,20),dep.id]);
 let rol='ADMINISTRADOR';
 const app=express();app.use(express.json());app.use((req,res,next)=>{req.session={usuario:{id:actor.id,rol,estado:'ACTIVO',nombreCompleto:'Prueba',cedula:'TEST',debeCambiarPassword:false}};next();});
 app.use('/usuarios',usuarios);app.use('/dependencias',dependencias);app.use('/auth',recuperacion);app.use('/tickets',tickets);
 server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const request=async(path,method='GET',body)=>{const r=await fetch(`http://127.0.0.1:${server.address().port}${path}`,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});return {status:r.status,body:await r.json()};};
 for(const denied of ['USUARIO','SOPORTE_IT']){rol=denied;assert.equal((await request('/usuarios')).status,403);}rol='ADMINISTRADOR';
 assert.equal((await request('/dependencias','POST',{tipo:'Oficina Central',nombre:'TEST-'+randomUUID()})).status,201);
 const body={cedula:'TEST-'+randomUUID().slice(0,20),nombreCompleto:'Cuenta prueba',dependenciaId:dep.id,rol:'ADMINISTRADOR',estado:'ACTIVO',password:'Temporal123!',email:'  ADMIN@EXAMPLE.COM  '};
 assert.equal((await request('/usuarios','POST',{...body,rol:'SOPORTE_IT'})).status,400);
 assert.equal((await request('/usuarios','POST',{...body,email:'bad\r\nx'})).status,400);
 let r=await request('/usuarios','POST',body);assert.equal(r.status,201,JSON.stringify(r.body));
 const id=(await q('SELECT id FROM usuarios WHERE cedula=$1',[body.cedula])).rows[0].id;
 assert.equal((await q('SELECT email FROM usuarios WHERE id=$1',[id])).rows[0].email,'admin@example.com');
 assert.equal((await request('/usuarios','POST',{...body,cedula:'TEST-'+randomUUID().slice(0,20),rol:'USUARIO',email:''})).status,201);
 const {rows:[ticket]}=await q(`INSERT INTO tickets(usuario_creador_id,dependencia_id,asistencia_en,tipo_asistencia,descripcion)
 VALUES($1,$2,'Prueba','Prueba','Prueba roles') RETURNING id`,[actor.id,dep.id]);
 assert.equal((await request('/tickets/'+ticket.id+'/gestion','PATCH',{prioridad:'Media',soporteResponsableId:id})).status,200);
 const {rows:[comun]}=await q("SELECT id FROM usuarios WHERE rol='USUARIO' LIMIT 1");
 assert.equal((await request('/tickets/'+ticket.id+'/gestion','PATCH',{prioridad:'Media',soporteResponsableId:comun.id})).status,400);
 assert.equal((await q('SELECT soporte_responsable_id FROM tickets WHERE id=$1',[ticket.id])).rows[0].soporte_responsable_id,id);
 await q("INSERT INTO sesiones(sid,sess,expire) VALUES($1,$2,now()+interval '1 hour')",['test-'+id,JSON.stringify({usuario:{id}})]);
 r=await request('/usuarios/'+id,'PATCH',{...body,password:'TemporalNueva123!',motivoCambio:'Prueba'});assert.equal(r.status,200,JSON.stringify(r.body));
 assert.equal(r.body.usuario.debe_cambiar_password,true);
 assert.equal((await q('SELECT count(*)::int n FROM sesiones WHERE sid=$1',['test-'+id])).rows[0].n,0);
 assert.equal((await request('/usuarios/'+actor.id,'DELETE',{motivo:'Prueba'})).status,400);
 assert.equal((await request('/usuarios/'+actor.id+'/estado','PATCH',{estado:'INACTIVO'})).status,400);
 let token;const captura=async datos=>{token=datos.token;};const config={simulado:true};
 await solicitarRecuperacion(pool,body.cedula,captura,config);assert.match(token,/^[a-f0-9]{64}$/);
 const {rows:[registro]}=await q('SELECT * FROM recuperacion_password_tokens WHERE usuario_id=$1 ORDER BY id DESC LIMIT 1',[id]);
 assert.notEqual(registro.token_hash,token);assert(registro.sent_at);
 await q("INSERT INTO sesiones(sid,sess,expire) VALUES($1,$2,now()+interval '1 hour')",['test-'+id,JSON.stringify({usuario:{id}})]);
 await restablecerPassword(pool,token,'Definitiva123!');
 assert(await bcrypt.compare('Definitiva123!',(await q('SELECT password_hash FROM usuarios WHERE id=$1',[id])).rows[0].password_hash));
 assert.equal((await q('SELECT count(*)::int n FROM sesiones WHERE sid=$1',['test-'+id])).rows[0].n,0);
 await assert.rejects(restablecerPassword(pool,token,'OtraClave123!'),{status:400});
 await solicitarRecuperacion(pool,body.cedula,captura,config);
 await q("UPDATE recuperacion_password_tokens SET created_at=now()-interval '30 minutes',expires_at=now()-interval '1 minute' WHERE usuario_id=$1",[id]);
 await assert.rejects(restablecerPassword(pool,token,'OtraClave123!'),{status:400});
 await solicitarRecuperacion(pool,body.cedula,async()=>{throw new Error('SMTP secreto simulado');},config);
 assert((await q('SELECT revoked_at FROM recuperacion_password_tokens WHERE usuario_id=$1 ORDER BY id DESC LIMIT 1',[id])).rows[0].revoked_at);
 process.env.EMAIL_ENABLED='false';
 const existente=await request('/auth/recuperar-password','POST',{identificador:body.cedula});
 const ausente=await request('/auth/recuperar-password','POST',{identificador:'inexistente'});assert.deepEqual(existente,ausente);
 assert(!JSON.stringify(existente).includes('token'));
 assert.equal(normalizarEmail(''),null);assert.equal(normalizarEmail(' A@EXAMPLE.COM '),'a@example.com');
 for(const email of ['a@b.com,c@d.com','a@b.com\n','abc'])assert.throws(()=>normalizarEmail(email));
 await q('SAVEPOINT check_legacy');
 await assert.rejects(q("UPDATE usuarios SET rol='SOPORTE_IT' WHERE id=$1",[id]),{code:'23514'});
 await q('ROLLBACK TO SAVEPOINT check_legacy');
 const end=pool.end;pool.end=async()=>{};
 Object.assign(process.env,{CONFIRMAR_RECUPERACION_ADMIN:'SI',ADMIN_CEDULA:body.cedula,ADMIN_NOMBRE:'Prueba emergencia',ADMIN_PASSWORD:'EmergenciaPrueba123!',ADMIN_DEPENDENCIA:'TEST-EMERGENCIA-'+randomUUID()});
 try{await import('./recuperar-admin.js');}finally{pool.end=end;}
 assert(await bcrypt.compare('EmergenciaPrueba123!',(await q('SELECT password_hash FROM usuarios WHERE id=$1',[id])).rows[0].password_hash));
 console.log('recovery:admin ejecutado sobre cuenta temporal: OK; CHECK rechaza legacy.');
 console.log('Roles, alta/edición Admin y Usuario, email, dependencia, autoprotección, contraseña temporal, recuperación única/expirada, SMTP fallido, respuesta neutra y sesiones: OK.');
}finally{
 if(server)await new Promise(r=>server.close(r));pool.query=query;pool.connect=connect;
 await q('ROLLBACK');c.release();await pool.end();console.log('Rollback exterior completado; sin fixtures persistidos.');
}
