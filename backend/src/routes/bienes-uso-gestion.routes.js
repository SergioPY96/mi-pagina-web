import { Router } from 'express';
import pool from '../config/database.js';
const router=Router();
const admin=(req,res,next)=>req.usuario.rol==='ADMINISTRADOR'?next():res.status(403).json({error:'Se requiere ADMINISTRADOR.'});
const idValido=v=>/^[1-9]\d{0,17}$/.test(String(v));
const texto=v=>typeof v==='string'?v.trim():'';

router.get('/sucursales',admin,async(req,res,next)=>{
  try {const {rows}=await pool.query("SELECT id,nombre,codigo,activa FROM dependencias WHERE tipo='Sucursal' ORDER BY nombre");res.json({sucursales:rows});}catch(e){next(e);}
});
router.get('/:id/historial',admin,async(req,res,next)=>{
  if(!idValido(req.params.id))return res.status(400).json({error:'ID inválido.'});
  try {
    if(!(await pool.query('SELECT id FROM bienes_uso WHERE id=$1',[req.params.id])).rowCount)return res.status(404).json({error:'Bien no encontrado.'});
    const {rows}=await pool.query('SELECT * FROM bienes_uso_historial WHERE bien_uso_id=$1 ORDER BY fecha DESC,id DESC',[req.params.id]);res.json({historial:rows});
  }catch(e){next(e);}
});
router.patch('/:id/gestion',admin,async(req,res,next)=>{
  const {accion}=req.body||{},motivo=texto(req.body?.motivo);
  if(!idValido(req.params.id)||!['BAJA','REACTIVACION_REASIGNACION'].includes(accion)||!motivo||motivo.length>2000)
    return res.status(400).json({error:'Acción y motivo (hasta 2000 caracteres) válidos son obligatorios.'});
  let c;
  try {
    c=await pool.connect();await c.query('BEGIN');
    const {rows:[antes]}=await c.query('SELECT b.*,d.nombre dependencia FROM bienes_uso b JOIN dependencias d ON d.id=b.dependencia_id WHERE b.id=$1 FOR UPDATE OF b',[req.params.id]);
    if(!antes){await c.query('ROLLBACK');return res.status(404).json({error:'Bien no encontrado.'});}
    if((accion==='BAJA')!==antes.activo){await c.query('ROLLBACK');return res.status(409).json({error:'El estado cambió. Actualice el listado.'});}
    if(accion==='BAJA')await c.query('UPDATE bienes_uso SET activo=false WHERE id=$1',[antes.id]);
    else {
      const tipo=texto(req.body.tipoEquipo),descripcion=texto(req.body.descripcion),observacion=texto(req.body.observacion);
      if(!idValido(req.body.dependenciaId)||!['CPU','Computadora de escritorio','Cámaras de circuito cerrado','Notebook','Impresora','Monitor','Router','Teléfono IP','Otro'].includes(tipo)||!descripcion||descripcion.length>200||observacion.length>4000){
        await c.query('ROLLBACK');return res.status(400).json({error:'Sucursal, tipo y descripción válidos son obligatorios.'});
      }
      if(!(await c.query("SELECT id FROM dependencias WHERE id=$1 AND tipo='Sucursal' AND activa FOR SHARE",[req.body.dependenciaId])).rowCount){
        await c.query('ROLLBACK');return res.status(400).json({error:'La sucursal destino debe estar activa.'});
      }
      await c.query('UPDATE bienes_uso SET activo=true,dependencia_id=$2,tipo_equipo=$3,descripcion=$4,observacion=$5 WHERE id=$1',[antes.id,req.body.dependenciaId,tipo,descripcion,observacion||null]);
    }
    const {rows:[despues]}=await c.query('SELECT b.*,d.nombre dependencia FROM bienes_uso b JOIN dependencias d ON d.id=b.dependencia_id WHERE b.id=$1',[antes.id]);
    await c.query(`INSERT INTO bienes_uso_historial(bien_uso_id,accion,administrador_id,administrador_nombre,motivo,datos_anteriores,datos_nuevos)
      VALUES($1,$2,$3,$4,$5,$6,$7)`,[antes.id,accion,req.usuario.id,req.usuario.nombreCompleto,motivo,JSON.stringify(antes),JSON.stringify(despues)]);
    await c.query('COMMIT');res.json({bien:despues});
  }catch(e){if(c)await c.query('ROLLBACK');next(e);}finally{c?.release();}
});
export default router;
