// Una fila por movimiento. Las relaciones documentales son únicas por traslado/etapa.
// No se consultan firmas ni se emiten documentos desde esta lectura.
export const CONSULTA_HISTORIAL = `SELECT m.*,
  COALESCE(NULLIF(m.usuario_nombre_historico,''), NULLIF(CASE
    WHEN m.tipo_movimiento='Registro' THEN e.registrado_por_nombre_historico
    WHEN m.tipo_movimiento='Transferencia solicitada' THEN t.solicitado_por_nombre_historico
    WHEN m.tipo_movimiento='Transferencia aprobada' THEN t.aprobado_por_nombre_historico
    WHEN m.tipo_movimiento='Transferencia rechazada' THEN t.rechazado_por_nombre_historico
    WHEN m.tipo_movimiento IN ('Envío','Devolución iniciada','Transferencia despachada') THEN t.despachado_por_nombre_historico
    WHEN m.tipo_movimiento IN ('Recepción','Transferencia recibida') THEN COALESCE(r.recibido_por_nombre_historico,t.recibido_por_nombre_historico)
  END,''), u.nombre_completo) AS usuario_nombre,
  COALESCE(NULLIF(m.usuario_cedula_historica,''), u.cedula) AS usuario_cedula,
  COALESCE(NULLIF(t.personal_logistica_nombre_historico,''), pl.nombre) AS personal_logistica_nombre_historico,
  CASE WHEN t.id IS NOT NULL THEN json_build_object(
    'id',t.id,'tipo',t.tipo,'estado',t.estado,
    'origen',json_build_object('id',t.dependencia_origen_id,'nombre',t.origen_nombre_historico),
    'destino',json_build_object('id',t.dependencia_destino_id,'nombre',t.destino_nombre_historico),
    'fechaSolicitud',t.fecha_solicitud,'fechaAprobacion',t.fecha_aprobacion,
    'fechaRechazo',t.fecha_rechazo,'fechaDespacho',t.fecha_salida,'fechaRecepcion',t.fecha_recepcion,
    'motivoRechazo',t.motivo_rechazo,
    'solicitadoPor',json_build_object('id',t.solicitado_por_id,'nombre',COALESCE(NULLIF(t.solicitado_por_nombre_historico,''),sol.nombre_completo)),
    'aprobadoPor',json_build_object('id',t.aprobado_por_id,'nombre',COALESCE(NULLIF(t.aprobado_por_nombre_historico,''),apr.nombre_completo)),
    'rechazadoPor',json_build_object('id',t.rechazado_por_id,'nombre',COALESCE(NULLIF(t.rechazado_por_nombre_historico,''),rec.nombre_completo)),
    'despachadoPor',json_build_object('id',t.despachado_por_id,'nombre',COALESCE(NULLIF(t.despachado_por_nombre_historico,''),des.nombre_completo)),
    'recibidoPor',json_build_object('id',t.recibido_por_id,'nombre',COALESCE(NULLIF(t.recibido_por_nombre_historico,''),receptor.nombre_completo)),
    'logistica',CASE WHEN t.personal_logistica_id IS NOT NULL OR t.personal_logistica_nombre_historico IS NOT NULL
      THEN json_build_object('id',t.personal_logistica_id,'nombre',COALESCE(NULLIF(t.personal_logistica_nombre_historico,''),pl.nombre)) END,
    'ticket',CASE WHEN t.ticket_id IS NOT NULL OR m.ticket_relacionado IS NOT NULL THEN json_build_object(
      'id',t.ticket_id,'numero',COALESCE(NULLIF(m.ticket_relacionado,''),NULLIF(cs.datos_historicos->>'numero_ticket_visible',''),
        NULLIF(cr.datos_historicos->>'numero_ticket_visible',''),tk.numero_ticket)) END
  ) END AS traslado,
  CASE WHEN r.id IS NOT NULL THEN json_build_object('id',r.id,'fecha',r.fecha_recepcion,'metodo',r.metodo,
    'recibidoPor',json_build_object('id',r.recibido_por_id,'nombre',r.recibido_por_nombre_historico)) END AS recepcion,
  CASE WHEN m.estado_nuevo='Baja' THEN json_build_object('diagnostico',e.diagnostico_baja,
    'autorizadoPor',e.autorizado_por_baja,'destinoFinal',e.destino_final_baja,'documento',e.documento_baja,
    'borradoSeguro',e.borrado_seguro_baja,'equipoReemplazoId',e.equipo_reemplazo_id) END AS baja,
  json_build_object('salida',CASE WHEN cs.id IS NOT NULL THEN json_build_object('id',cs.id) END,
    'recepcion',CASE WHEN cr.id IS NOT NULL THEN json_build_object('id',cr.id) END) AS constancias
FROM equipo_respaldo_movimientos m
JOIN equipos_respaldo e ON e.id=m.equipo_id
LEFT JOIN usuarios u ON u.id=m.usuario_id
LEFT JOIN equipo_respaldo_traslados t ON t.id=m.traslado_id AND t.equipo_id=m.equipo_id
LEFT JOIN usuarios sol ON sol.id=t.solicitado_por_id
LEFT JOIN usuarios apr ON apr.id=t.aprobado_por_id
LEFT JOIN usuarios rec ON rec.id=t.rechazado_por_id
LEFT JOIN usuarios des ON des.id=t.despachado_por_id
LEFT JOIN usuarios receptor ON receptor.id=t.recibido_por_id
LEFT JOIN personal_logistica pl ON pl.id=t.personal_logistica_id
LEFT JOIN tickets tk ON tk.id=t.ticket_id
LEFT JOIN equipo_respaldo_recepciones r ON r.traslado_id=t.id
LEFT JOIN equipo_respaldo_constancias cs ON cs.traslado_id=t.id AND cs.etapa='SALIDA'
LEFT JOIN equipo_respaldo_constancias cr ON cr.traslado_id=t.id AND cr.etapa='RECEPCION'
WHERE m.equipo_id=$1
ORDER BY m.created_at DESC,m.id DESC`;

export async function consultarMovimientos(ejecutor, equipoId) {
  return (await ejecutor.query(CONSULTA_HISTORIAL, [equipoId])).rows;
}
