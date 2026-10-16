import pool from '../config/database.js';

export async function consultarUsuarioVigente(id) {
  const { rows } = await pool.query(`SELECT u.id, u.cedula, u.nombre_completo, u.rol, u.estado,
    u.debe_cambiar_password, u.dependencia_id, d.tipo, d.codigo, d.nombre, d.activa
    FROM usuarios u LEFT JOIN dependencias d ON d.id = u.dependencia_id WHERE u.id = $1`, [id]);
  const u = rows[0];
  return u ? { id: u.id, cedula: u.cedula, nombreCompleto: u.nombre_completo,
    rol: u.rol, estado: u.estado, debeCambiarPassword: u.debe_cambiar_password,
    dependenciaId: u.dependencia_id, tipoDependencia: u.tipo,
    codigoDependencia: u.codigo, dependencia: u.nombre, dependenciaActiva: u.activa === true } : null;
}

export function esUsuarioSucursal(usuario) {
  return usuario?.rol === 'USUARIO' && !!usuario.dependenciaId &&
    usuario.tipoDependencia === 'Sucursal' && usuario.dependenciaActiva === true;
}

// Consulta vigente por petición. No impone Sucursal a las funcionalidades generales.
export async function cargarUsuarioVigente(req, res, next) {
  if (!req.session?.usuario?.id) return res.status(401).json({ autenticado: false, error: 'Debe iniciar sesión para acceder' });
  try {
    const usuario = await consultarUsuarioVigente(req.session.usuario.id);
    if (!usuario || usuario.estado !== 'ACTIVO' || !['USUARIO','ADMINISTRADOR'].includes(usuario.rol)) {
      await new Promise((resolve, reject) => req.session.destroy(error => error ? reject(error) : resolve()));
      return res.status(usuario ? 403 : 401).json({ autenticado: false, error: usuario ? 'El usuario se encuentra inactivo' : 'No hay una sesión activa' });
    }
    req.usuario = usuario;
    req.session.usuario = usuario;
    next();
  } catch (error) { next(error); }
}

export function exigirPasswordVigente(req, res, next) {
  if (req.usuario.debeCambiarPassword) return res.status(403).json({
    error: 'Debe cambiar su contraseña temporal antes de continuar', codigo: 'CAMBIO_PASSWORD_REQUERIDO'
  });
  next();
}

export function exigirUsuarioSucursal(req, res, next) {
  if (!esUsuarioSucursal(req.usuario)) return res.status(403).json({
    error: 'Esta funcionalidad está disponible únicamente para usuarios de sucursales activas.'
  });
  next();
}

export const requerirUsuarioSucursal = [cargarUsuarioVigente, exigirPasswordVigente, exigirUsuarioSucursal];
