import { Router } from 'express';
import pool from '../config/database.js';
import { cargarUsuarioVigente, exigirPasswordVigente } from '../middleware/usuario-sucursal.middleware.js';
import { requerirRol } from '../middleware/auth.middleware.js';

const router = Router();
router.use(cargarUsuarioVigente, exigirPasswordVigente, requerirRol('SOPORTE_IT', 'ADMINISTRADOR'));
const columnas = 'id, nombre, activo, (firma_actual_id IS NOT NULL) AS "tieneFirma", fecha_registro AS "fechaRegistro", fecha_actualizacion AS "fechaActualizacion"';
const nombreValido = nombre => typeof nombre === 'string' && nombre.trim().length > 0 && [...nombre.trim()].length <= 150;
function validarBody(req, permitidos) {
  return req.is('application/json') && req.body && typeof req.body === 'object' && !Array.isArray(req.body)
    && Object.keys(req.body).length > 0 && Object.keys(req.body).every(k => permitidos.includes(k));
}

router.get('/', async (req, res, next) => {
  const estado = req.query.estado ?? 'activos';
  if (!['activos', 'inactivos', 'todos'].includes(estado)) return res.status(400).json({ error: 'Filtro de estado inválido.' });
  try {
    const resultado = await pool.query(`SELECT ${columnas} FROM personal_logistica${estado === 'todos' ? '' : ' WHERE activo = $1'} ORDER BY activo DESC, nombre ASC, id ASC`, estado === 'todos' ? [] : [estado === 'activos']);
    res.json(resultado.rows);
  } catch (error) { next(error); }
});

router.post('/', async (req, res, next) => {
  if (!validarBody(req, ['nombre']) || !nombreValido(req.body.nombre)) return res.status(400).json({ error: 'Indique únicamente un nombre de 1 a 150 caracteres.' });
  try {
    const resultado = await pool.query(`INSERT INTO personal_logistica (nombre) VALUES ($1) RETURNING ${columnas}`, [req.body.nombre.trim()]);
    res.status(201).json(resultado.rows[0]);
  } catch (error) { next(error); }
});

router.patch('/:id', async (req, res, next) => {
  if (!/^[1-9]\d*$/.test(req.params.id) || BigInt(req.params.id) > 9223372036854775807n) return res.status(400).json({ error: 'ID inválido.' });
  if (!validarBody(req, ['nombre', 'activo']) || ('nombre' in req.body && !nombreValido(req.body.nombre)) || ('activo' in req.body && typeof req.body.activo !== 'boolean')) {
    return res.status(400).json({ error: 'Indique nombre válido y/o activo booleano, sin campos adicionales.' });
  }
  try {
    const resultado = await pool.query(`UPDATE personal_logistica SET nombre = COALESCE($2, nombre), activo = COALESCE($3, activo), fecha_actualizacion = NOW() WHERE id = $1 RETURNING ${columnas}`,
      [req.params.id, 'nombre' in req.body ? req.body.nombre.trim() : null, req.body.activo ?? null]);
    if (!resultado.rowCount) return res.status(404).json({ error: 'Persona no encontrada.' });
    res.json(resultado.rows[0]);
  } catch (error) { next(error); }
});

router.use((error, req, res, next) => {
  console.error('Error en catálogo de Logística:', error);
  res.status(500).json({ error: 'No fue posible completar la operación del catálogo.' });
});
export default router;
