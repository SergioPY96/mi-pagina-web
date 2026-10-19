import { Router } from 'express';
import pool from '../config/database.js';
import { cargarUsuarioVigente } from '../middleware/usuario-sucursal.middleware.js';
import { requerirAutenticacion,requerirPasswordActualizada } from '../middleware/auth.middleware.js';
const router=Router();
router.use(cargarUsuarioVigente,requerirAutenticacion,requerirPasswordActualizada);
router.use((req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
const idValido=v=>typeof v==='string' && /^[1-9]\d{0,18}$/.test(v) && BigInt(v)<=9223372036854775807n;
// No mostrar el snapshot sensible si se perdió acceso al ticket/dependencia.
// La campana consulta el estado vigente; los eventos históricos se conservan.
const acceso=`EXISTS(SELECT 1 FROM tickets t WHERE t.id=e.ticket_id AND t.estado <> 'Finalizado' AND ($2='ADMINISTRADOR' OR
 (t.dependencia_id=$3 AND EXISTS(SELECT 1 FROM dependencias d WHERE d.id=$3 AND d.activa))))`;
const params=req=>[req.usuario.id,req.usuario.rol,req.usuario.dependenciaId];
router.get('/no-leidas/count',async(req,res,next)=>{
 try{const {rows:[r]}=await pool.query(`SELECT count(*)::int count FROM ticket_notificaciones n JOIN ticket_notificacion_eventos e ON e.id=n.evento_id
 WHERE n.destinatario_usuario_id=$1 AND n.fecha_lectura IS NULL AND ${acceso}`,params(req));res.json(r);}catch(e){next(e);}
});
router.get('/',async(req,res,next)=>{
 const limite=Math.min(50,Math.max(1,Number(req.query.limite)||20));
 if(req.query.antesId && !idValido(req.query.antesId))return res.status(400).json({error:'Cursor inválido.'});
 try{const {rows}=await pool.query(`SELECT n.id,e.tipo,e.titulo,e.mensaje,e.ticket_id "ticketId",e.numero_ticket_historico "numeroTicket",
 n.created_at fecha,(n.fecha_lectura IS NOT NULL) leida,n.fecha_lectura "fechaLectura"
 FROM ticket_notificaciones n JOIN ticket_notificacion_eventos e ON e.id=n.evento_id
 WHERE n.destinatario_usuario_id=$1 AND ${acceso} AND ($4::bigint IS NULL OR (n.created_at,n.id)<
 (SELECT created_at,id FROM ticket_notificaciones WHERE id=$4 AND destinatario_usuario_id=$1))
 ORDER BY n.created_at DESC,n.id DESC LIMIT $5`,[...params(req),req.query.antesId||null,Math.floor(limite)]);res.json({notificaciones:rows});}catch(e){next(e);}
});
router.patch('/leidas',async(req,res,next)=>{
 const hasta=String(req.body?.hastaId||'');if(!idValido(hasta))return res.status(400).json({error:'Corte inválido.'});
 try{await pool.query(`UPDATE ticket_notificaciones n SET fecha_lectura=now() FROM ticket_notificacion_eventos e
 WHERE e.id=n.evento_id AND n.destinatario_usuario_id=$1 AND n.id<=$4 AND n.fecha_lectura IS NULL AND ${acceso}`,[...params(req),hasta]);res.json({ok:true});}catch(e){next(e);}
});
router.patch('/:id/leida',async(req,res,next)=>{
 if(!idValido(req.params.id))return res.status(404).json({error:'Notificación no encontrada.'});
 try{const {rowCount}=await pool.query(`UPDATE ticket_notificaciones n SET fecha_lectura=COALESCE(n.fecha_lectura,now()) FROM ticket_notificacion_eventos e
 WHERE e.id=n.evento_id AND n.id=$4 AND n.destinatario_usuario_id=$1 AND ${acceso}`,[...params(req),req.params.id]);
 res.status(rowCount?200:404).json(rowCount?{ok:true}:{error:'Notificación no encontrada.'});}catch(e){next(e);}
});
export default router;
