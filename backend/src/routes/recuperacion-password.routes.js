import { Router } from 'express';
import { createHash } from 'node:crypto';
import pool from '../config/database.js';
import { solicitarRecuperacion, restablecerPassword } from '../services/recuperacion-password.service.js';
export const MENSAJE_RECUPERACION='Si los datos corresponden a una cuenta habilitada, se enviarán instrucciones de recuperación.';
const router=Router(), limites=new Map();
function permitir(clave,max){
  const ahora=Date.now();for(const [k,v] of limites)if(v.fin<=ahora)limites.delete(k);
  if(limites.size>=10000 && !limites.has(clave)) return false;
  const v=limites.get(clave)||{n:0,fin:ahora+15*60000};v.n++;limites.set(clave,v);return v.n<=max;
}
router.use((req,res,next)=>{
  res.set('Cache-Control','no-store');
  if(process.env.NODE_ENV==='production' && !req.secure)return res.status(400).json({error:'Se requiere HTTPS.'});
  next();
});
router.post('/recuperar-password',(req,res)=>{
  const identificador=req.body?.identificador;
  const clave=createHash('sha256').update(String(identificador||'').trim().toLowerCase()).digest('hex');
  const aceptada=permitir('ip:'+req.ip,10) && permitir('cuenta:'+clave,3);
  // Respuesta independiente de la existencia de la cuenta y del tiempo SMTP.
  res.json({mensaje:MENSAJE_RECUPERACION});
  if(aceptada) setImmediate(()=>solicitarRecuperacion(pool,identificador).catch(()=>console.error('Recuperación: solicitud no completada.')));
});
router.post('/restablecer-password',async(req,res)=>{
  if(!permitir('confirmar:'+req.ip,20))return res.status(429).json({error:'Intente nuevamente más tarde.'});
  if(req.body?.nuevaPassword!==req.body?.confirmacionPassword)return res.status(400).json({error:'Las contraseñas no coinciden.'});
  try {await restablecerPassword(pool,req.body?.token,req.body?.nuevaPassword);res.json({mensaje:'Contraseña actualizada. Inicie sesión.'});}
  catch(e){res.status(e.status||500).json({error:e.status?e.message:'No fue posible completar la recuperación.'});}
});
export default router;
