// Una sola fotografía SQL. No consulta firmas, emite documentos ni modifica operaciones.
export const CONSULTA_PENDIENTES = `WITH soporte AS (
  SELECT MIN(id) id, COUNT(*) cantidad FROM dependencias
  WHERE tipo='Oficina Central' AND nombre='Soporte' AND activa=TRUE
), operaciones AS (
  SELECT CASE WHEN t.estado='Pendiente de aprobación' THEN 'POR_APROBAR'
    WHEN t.tipo='Devolución' AND t.dependencia_destino_id=s.id THEN 'POR_RECIBIR'
    ELSE 'EN_TRANSITO' END AS categoria,
    e.id::text AS "equipoId",t.id::text AS "trasladoId",e.codigo_bien_uso AS "codigoBienUso",
    e.tipo_equipo AS "tipoEquipo",e.marca,e.modelo,t.tipo AS "tipoOperacion",
    t.origen_nombre_historico AS origen,t.destino_nombre_historico AS destino,
    e.ubicacion_actual AS ubicacion,
    CASE WHEN t.estado='Pendiente de aprobación' THEN t.fecha_solicitud ELSE t.fecha_salida END AS "fechaBase",
    CASE WHEN t.estado='Pendiente de aprobación' THEN t.solicitado_por_nombre_historico
      ELSE t.despachado_por_nombre_historico END AS responsable,
    CASE WHEN t.estado='En traslado' THEN t.personal_logistica_nombre_historico END AS logistica,
    t.motivo,t.observacion,tk.numero_ticket AS ticket
  FROM equipo_respaldo_traslados t JOIN equipos_respaldo e ON e.id=t.equipo_id
  CROSS JOIN soporte s LEFT JOIN tickets tk ON tk.id=t.ticket_id
  WHERE t.estado='En traslado' OR (t.tipo='Transferencia' AND t.estado='Pendiente de aprobación')
), reparaciones AS (
  SELECT 'EN_REPARACION' AS categoria,e.id::text AS "equipoId",NULL::text AS "trasladoId",
    e.codigo_bien_uso AS "codigoBienUso",e.tipo_equipo AS "tipoEquipo",e.marca,e.modelo,
    NULL::text AS "tipoOperacion",NULL::text AS origen,NULL::text AS destino,e.ubicacion_actual AS ubicacion,
    m.created_at AS "fechaBase",COALESCE(NULLIF(m.usuario_nombre_historico,''),u.nombre_completo) AS responsable,
    NULL::text AS logistica,m.motivo,m.observacion,m.ticket_relacionado AS ticket
  FROM equipos_respaldo e
  LEFT JOIN LATERAL (
    SELECT created_at,usuario_id,usuario_nombre_historico,motivo,observacion,ticket_relacionado
    FROM equipo_respaldo_movimientos WHERE equipo_id=e.id AND estado_nuevo='En reparación'
      AND estado_anterior IS DISTINCT FROM estado_nuevo ORDER BY created_at DESC,id DESC LIMIT 1
  ) m ON TRUE LEFT JOIN usuarios u ON u.id=m.usuario_id
  WHERE e.estado='En reparación'
    -- En un dato incompatible no duplicar equipo: la operación abierta tiene prioridad.
    AND NOT EXISTS(SELECT 1 FROM operaciones o WHERE o."equipoId"=e.id::text)
), items AS (SELECT * FROM operaciones UNION ALL SELECT * FROM reparaciones)
SELECT NOW() AS "generadoEn",s.cantidad AS "cantidadSoporte",
  COALESCE((SELECT json_agg(i ORDER BY i."fechaBase" ASC NULLS LAST,i."equipoId",i."trasladoId") FROM items i),'[]'::json) AS items
FROM soporte s`;

export function calcularAntiguedad(fecha, ahora) {
  if (!fecha) return null;
  const ms = new Date(ahora).getTime() - new Date(fecha).getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  const minutos = Math.floor(ms / 60000);
  const [valor, unidad, singular] = minutos >= 1440 ? [Math.floor(minutos / 1440), 'dias', 'día']
    : minutos >= 60 ? [Math.floor(minutos / 60), 'horas', 'hora'] : [minutos, 'minutos', 'minuto'];
  return { valor, unidad, texto: valor === 0 ? 'Hace menos de un minuto' : `Hace ${valor} ${singular}${valor === 1 ? '' : 's'}` };
}

export async function consultarPendientes(cliente) {
  const { rows: [datos] } = await cliente.query(CONSULTA_PENDIENTES);
  if (Number(datos.cantidadSoporte) !== 1) throw Object.assign(new Error('No se pudo identificar una única dependencia activa de Soporte.'), { status: 409 });
  const claves = { POR_APROBAR: 'porAprobar', POR_RECIBIR: 'porRecibir', EN_TRANSITO: 'enTransito', EN_REPARACION: 'enReparacion' };
  const acciones = { POR_APROBAR: ['VER_DETALLE','APROBAR','RECHAZAR'],
    POR_RECIBIR: ['VER_TRASLADO','RECEPCIONAR'],EN_TRANSITO: ['VER_TRASLADO'],EN_REPARACION: ['VER_DETALLE','CAMBIAR_ESTADO'] };
  const resumen = { porAprobar: 0, porRecibir: 0, enTransito: 0, enReparacion: 0, totalAtencion: 0 };
  const items = datos.items.map(item => {
    resumen[claves[item.categoria]]++; resumen.totalAtencion++;
    return { ...item, antiguedad: calcularAntiguedad(item.fechaBase,datos.generadoEn), acciones: acciones[item.categoria] };
  });
  return { generadoEn: datos.generadoEn, resumen, items };
}
