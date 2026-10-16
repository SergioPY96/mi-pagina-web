import { randomBytes, createHash } from 'node:crypto';
import bcrypt from 'bcrypt';
import { normalizarEmail } from './email-validacion.js';
import { configuracionCorreo, enviarRecuperacion } from './email.service.js';
const hash = token => createHash('sha256').update(token).digest('hex');
const invalido = () => Object.assign(new Error('El enlace no es válido o venció. Solicite uno nuevo.'),{status:400});

export async function solicitarRecuperacion(pool, identificador, enviar = enviarRecuperacion, config = configuracionCorreo()) {
  if (!config) return;
  const texto = typeof identificador === 'string' ? identificador.trim() : '';
  if (!texto || texto.length>254 || /[\r\n]/.test(texto)) return;
  const token=randomBytes(32).toString('hex');
  let u,email,t;const c=await pool.connect();
  try {
    await c.query('BEGIN');
    const { rows } = await c.query(`SELECT id,nombre_completo,email FROM usuarios
      WHERE estado='ACTIVO' AND rol='ADMINISTRADOR' AND (cedula=$1 OR email=$2) ORDER BY id LIMIT 2 FOR UPDATE`,[texto,texto.toLowerCase()]);
    // Un email compartido no identifica inequívocamente a una cuenta: usar cédula.
    if(rows.length!==1){await c.query('ROLLBACK');return;}
    u=rows[0];
    try{email=normalizarEmail(u.email);}catch{await c.query('ROLLBACK');return;}
    if(!email){await c.query('ROLLBACK');return;}
    ({rows:[t]}=await c.query(`INSERT INTO recuperacion_password_tokens(usuario_id,token_hash,email_destino,expires_at)
      VALUES($1,$2,$3,now()+interval '15 minutes') RETURNING id`,[u.id,hash(token),email]));
    await c.query('COMMIT');
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  try {
    await enviar({email,nombre:u.nombre_completo,token},config);
    await pool.query('UPDATE recuperacion_password_tokens SET sent_at=now() WHERE id=$1 AND revoked_at IS NULL',[t.id]);
  } catch {
    await pool.query('UPDATE recuperacion_password_tokens SET revoked_at=now() WHERE id=$1',[t.id]);
    console.error('Recuperación: no fue posible entregar el correo.');
  }
}
export async function restablecerPassword(pool, token, nuevaPassword) {
  if(typeof token!=='string' || !/^[a-f0-9]{64}$/.test(token)) throw invalido();
  if(typeof nuevaPassword!=='string' || nuevaPassword.length<8 || Buffer.byteLength(nuevaPassword)>72)
    throw Object.assign(new Error('La contraseña debe tener al menos 8 caracteres y como máximo 72 bytes.'),{status:400});
  const c=await pool.connect();
  try {
    await c.query('BEGIN');
    const {rows:[ref]}=await c.query('SELECT usuario_id FROM recuperacion_password_tokens WHERE token_hash=$1',[hash(token)]);
    if(!ref) throw invalido();
    // Siempre usuario antes que token: dos enlaces de la misma cuenta se serializan.
    const {rows:[u]}=await c.query('SELECT * FROM usuarios WHERE id=$1 FOR UPDATE',[ref.usuario_id]);
    const {rows:[t]}=await c.query(`SELECT id FROM recuperacion_password_tokens WHERE token_hash=$1
      AND used_at IS NULL AND revoked_at IS NULL AND sent_at IS NOT NULL AND expires_at>now()
      AND email_destino=$2 FOR UPDATE`,[hash(token),u?.email]);
    if(!u || u.estado!=='ACTIVO' || u.rol!=='ADMINISTRADOR' || !t) throw invalido();
    const passwordHash=await bcrypt.hash(nuevaPassword,12);
    await c.query('UPDATE usuarios SET password_hash=$1,debe_cambiar_password=false WHERE id=$2',[passwordHash,u.id]);
    await c.query('UPDATE recuperacion_password_tokens SET used_at=now() WHERE id=$1',[t.id]);
    await c.query('UPDATE recuperacion_password_tokens SET revoked_at=now() WHERE usuario_id=$1 AND used_at IS NULL AND revoked_at IS NULL',[u.id]);
    await c.query("DELETE FROM sesiones WHERE sess->'usuario'->>'id'=$1",[String(u.id)]);
    await c.query(`INSERT INTO usuario_historial_cambios(usuario_id,usuario_cedula_historica,usuario_nombre_historico,
      tipo_cambio,campo_modificado,motivo,realizado_por_id,realizado_por_nombre_historico)
      VALUES($1,$2,$3,'RESTABLECIMIENTO_PASSWORD','password_hash','Recuperación por correo',$1,$3)`,[u.id,u.cedula,u.nombre_completo]);
    await c.query('COMMIT');
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}
