import { Router } from 'express';
import pool from '../config/database.js';
import { CONSULTA_TRANSFERENCIA_PENDIENTE } from '../services/transferencias-respaldo.service.js';
import { requerirUsuarioSucursal } from '../middleware/usuario-sucursal.middleware.js';

const router = Router();
router.use(...requerirUsuarioSucursal);

// Primero identificar el último cambio real de estado/custodia. No buscar simplemente
// el último traslado recibido: podría pertenecer a una asignación anterior.
const recepcionActual = `(SELECT json_build_object(
    'trasladoId', t.id,
    'recibidoPor', COALESCE(NULLIF(r.recibido_por_nombre_historico, ''), t.recibido_por_nombre_historico),
    'fechaRecepcion', COALESCE(r.fecha_recepcion, t.fecha_recepcion),
    'metodo', r.metodo, 'constanciaId', c.id, 'constanciaEtapa', c.etapa)
  FROM (SELECT m.* FROM equipo_respaldo_movimientos m WHERE m.equipo_id = e.id
    AND (m.estado_anterior IS DISTINCT FROM m.estado_nuevo
      OR m.ubicacion_anterior IS DISTINCT FROM m.ubicacion_nueva)
    ORDER BY m.created_at DESC, m.id DESC LIMIT 1) actual
  JOIN equipo_respaldo_traslados t ON t.id = actual.traslado_id AND t.equipo_id = e.id
  LEFT JOIN equipo_respaldo_recepciones r ON r.traslado_id = t.id
  LEFT JOIN LATERAL (SELECT id, etapa FROM equipo_respaldo_constancias
    WHERE traslado_id = t.id AND etapa IN ('RECEPCION','SALIDA')
    ORDER BY CASE WHEN etapa = 'RECEPCION' THEN 0 ELSE 1 END, version DESC, id DESC LIMIT 1) c ON TRUE
  WHERE actual.tipo_movimiento IN ('Recepción','Transferencia recibida')
    AND actual.estado_nuevo = 'En uso' AND actual.dependencia_destino_id = e.dependencia_actual_id
    AND t.tipo IN ('Envío','Transferencia') AND t.estado = 'Recibido'
    AND t.dependencia_destino_id = e.dependencia_actual_id) AS recepcion_actual`;

const consulta = (detalle = false) => `SELECT ${detalle ? recepcionActual + ',' : ''} ${CONSULTA_TRANSFERENCIA_PENDIENTE},
  EXISTS(SELECT 1 FROM dependencias d WHERE d.id = e.dependencia_actual_id AND d.activa AND d.tipo = 'Sucursal') AS puede_transferir,
  e.id, e.codigo_bien_uso, e.tipo_equipo, e.marca, e.modelo,
  e.numero_serie, e.estado, e.estado_fisico, e.ubicacion_actual, e.dependencia_actual_id,
  COALESCE((SELECT MAX(m.created_at) FROM equipo_respaldo_movimientos m
    WHERE m.equipo_id = e.id), e.created_at) AS fecha_ultimo_movimiento,
  (SELECT t.id FROM equipo_respaldo_traslados t
    WHERE t.equipo_id = e.id AND t.estado = 'En traslado' LIMIT 1) AS traslado_activo_id
  FROM equipos_respaldo e
  WHERE e.dependencia_actual_id = $1 AND e.estado = 'En uso'`;

function formatear(equipo) {
  return {
    id: equipo.id,
    codigoBienUso: equipo.codigo_bien_uso,
    tipoEquipo: equipo.tipo_equipo,
    marca: equipo.marca,
    modelo: equipo.modelo,
    numeroSerie: equipo.numero_serie,
    estado: equipo.estado,
    estadoFisico: equipo.estado_fisico,
    ubicacionActual: equipo.ubicacion_actual,
    dependenciaActualId: equipo.dependencia_actual_id,
    fechaUltimoMovimiento: equipo.fecha_ultimo_movimiento,
    ...(Object.hasOwn(equipo, 'recepcion_actual') ? { recepcionActual: equipo.recepcion_actual } : {}),
    solicitudTransferenciaPendiente: equipo.solicitud_transferencia_pendiente || null,
    accionesPermitidas: equipo.estado === 'En uso' && !equipo.traslado_activo_id && !equipo.solicitud_transferencia_pendiente
      ? ['devolver', ...(equipo.puede_transferir ? ['solicitar-transferencia'] : [])] : [],
    trasladoActivo: equipo.traslado_activo_id
      ? { id: equipo.traslado_activo_id, estado: 'En traslado' } : null
  };
}

router.get('/', async (req, res, next) => {
  try {
    const resultado = await pool.query(consulta() + ' ORDER BY e.id DESC', [req.usuario.dependenciaId]);
    res.json({ equipos: resultado.rows.map(formatear) });
  } catch (error) { next(error); }
});

router.get('/:id', async (req, res, next) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ error: 'ID de equipo inválido' });
  try {
    const resultado = await pool.query(consulta(true) + ' AND e.id = $2', [req.usuario.dependenciaId, id]);
    if (!resultado.rowCount) return res.status(404).json({ error: 'Equipo no encontrado o sin permiso de acceso' });
    res.json({ equipo: formatear(resultado.rows[0]) });
  } catch (error) { next(error); }
});

router.use((error, req, res, next) => {
  console.error('Error al consultar equipos asignados:', error);
  res.status(500).json({ error: 'No fue posible consultar los equipos asignados' });
});
export default router;
