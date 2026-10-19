// PostgreSQL local, fixtures y migración dentro de rollback. Consume secuencias.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import express from 'express';
import pool from '../src/config/database.js';
import rutas from '../src/routes/bienes-uso.routes.js';
assert(process.argv.includes('--postgres-local'));
assert(['localhost','127.0.0.1','::1'].includes(process.env.DB_HOST));
assert(['development','test'].includes(process.env.NODE_ENV));
const c=await pool.connect(),originalQuery=pool.query,originalConnect=pool.connect;
let server,actor,fallar=false;
const q=(s,p)=>c.query(s,p),uno=async(s,p)=>(await q(s,p)).rows[0];
try{
 await q('BEGIN');
 if(!(await uno("SELECT to_regclass('public.bienes_uso_historial') tabla")).tabla){
  const sql=await fs.readFile(new URL('../migrations/024_bienes_uso_historial.sql',import.meta.url),'utf8');
  await q(sql.replace(/^BEGIN;/,'').replace(/COMMIT;\s*$/,''));
 }
 pool.query=q;pool.connect=async()=>({release(){},query(s,p){
  if(fallar&&s.includes('INSERT INTO bienes_uso_historial'))throw Error('fallo simulado');
  return q(s==='BEGIN'?'SAVEPOINT operacion':s==='COMMIT'?'RELEASE SAVEPOINT operacion':s==='ROLLBACK'?'ROLLBACK TO SAVEPOINT operacion':s,p);
 }});
 const deps=[];for(let i=0;i<2;i++)deps.push(await uno("INSERT INTO dependencias(tipo,nombre,activa) VALUES('Sucursal',$1,true) RETURNING *",['TEST-'+randomUUID()]));
 const usuarios=[];for(const [rol,d] of [['ADMINISTRADOR',deps[0]],['USUARIO',deps[0]],['USUARIO',deps[1]]])usuarios.push(await uno("INSERT INTO usuarios(cedula,nombre_completo,rol,estado,dependencia_id,debe_cambiar_password) VALUES($1,'Prueba bienes',$2,'ACTIVO',$3,false) RETURNING *",[randomUUID().slice(0,25),rol,d.id]));
 const app=express();app.use(express.json());app.use((req,res,next)=>{req.session={usuario:{id:actor.id}};next();});app.use('/bienes',rutas);app.use((e,req,res,next)=>res.status(500).json({error:'Fallo de prueba'}));
 server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const api=async(path='',method='GET',body)=>{const r=await fetch('http://127.0.0.1:'+server.address().port+'/bienes'+path,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});return {status:r.status,...await r.json()};};
 actor=usuarios[1];const codigo='TEST-'+randomUUID();const creado=await api('','POST',{codigo,tipoEquipo:'CPU',descripcion:'Equipo anterior'});assert.equal(creado.status,201);const id=creado.bien.id;
 const datos={accion:'BAJA',motivo:'Equipo averiado'};
 assert.equal((await api('/'+id+'/gestion','PATCH',datos)).status,403);
 assert.equal((await api('/'+id+'/historial')).status,403);
 actor=usuarios[2];assert(!(await api('?estado=todos&dependenciaId='+deps[0].id)).bienes.some(b=>b.id===id));
 actor=usuarios[0];assert((await api('?estado=todos&dependenciaId='+deps[0].id)).bienes.some(b=>b.id===id));
 assert.equal((await api('/'+id+'/gestion','PATCH',{...datos,motivo:' '})).status,400);
 fallar=true;assert.equal((await api('/'+id+'/gestion','PATCH',datos)).status,500);fallar=false;
 assert.equal((await uno('SELECT activo FROM bienes_uso WHERE id=$1',[id])).activo,true);
 assert.equal((await api('/'+id+'/gestion','PATCH',datos)).status,200);
 assert.equal((await api('/'+id+'/gestion','PATCH',datos)).status,409);
 actor=usuarios[1];assert(!(await api('?estado=todos')).bienes.some(b=>b.id===id));
 await q('SAVEPOINT duplicado');
 assert.equal((await api('','POST',{codigo,tipoEquipo:'CPU',descripcion:'Duplicado'})).status,409);
 await q('ROLLBACK TO SAVEPOINT duplicado');
 actor=usuarios[0];const nuevo={accion:'REACTIVACION_REASIGNACION',motivo:'Reemplazo por equipo nuevo',tipoEquipo:'Notebook',descripcion:'Equipo nuevo',dependenciaId:deps[1].id};
 assert.equal((await api('/'+id+'/gestion','PATCH',nuevo)).status,200);
 const hist=(await api('/'+id+'/historial')).historial;assert.equal(hist.length,2);assert.equal(hist[0].datos_anteriores.descripcion,'Equipo anterior');assert.equal(hist[0].datos_nuevos.descripcion,'Equipo nuevo');assert.equal(hist[0].datos_nuevos.codigo,codigo);
 actor=usuarios[2];assert((await api()).bienes.some(b=>b.id===id));actor=usuarios[1];assert(!(await api()).bienes.some(b=>b.id===id));
 assert.equal((await uno('SELECT count(*)::int n FROM bienes_uso WHERE codigo=$1',[codigo])).n,1);
 console.log('OK: permisos, filtros, baja, reasignación, código único, historial y rollback ante fallo documental.');
}finally{if(server)await new Promise(r=>server.close(r));pool.query=originalQuery;pool.connect=originalConnect;await q('ROLLBACK');c.release();await pool.end();console.log('Rollback local completo; migración no aplicada permanentemente.');}
