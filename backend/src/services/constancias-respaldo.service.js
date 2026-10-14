import { conflicto } from './traslados-respaldo.service.js';
import { obtenerFirmaTitular } from './firmas.service.js';

export const PLANTILLA = 'FL-ADM-07-R00-20220518';
export async function trasladoAutorizado(c, id, usuario, bloquear = false) {
  const t = (await c.query('SELECT * FROM equipo_respaldo_traslados WHERE id = $1' + (bloquear ? ' FOR UPDATE' : ''), [id])).rows[0];
  const admin = ['SOPORTE_IT','ADMINISTRADOR'].includes(usuario.rol);
  const origen = String(t?.dependencia_origen_id) === String(usuario.dependenciaId);
  const destino = String(t?.dependencia_destino_id) === String(usuario.dependenciaId);
  const permitido = usuario.rol === 'USUARIO' && usuario.tipoDependencia === 'Sucursal' && usuario.dependenciaActiva === true && (
    (t?.tipo === 'Envío' && destino) || (t?.tipo === 'Devolución' && origen) ||
    (t?.tipo === 'Transferencia' && (origen || (destino && ['En traslado','Recibido'].includes(t.estado)))));
  if (!t || (!admin && !permitido)) throw conflicto('Traslado no encontrado o sin permiso.', 404);
  return t;
}
export async function listarConstancias(c, trasladoId, usuario) {
  await trasladoAutorizado(c, trasladoId, usuario);
  return (await c.query(`SELECT id, version, etapa, version_plantilla, fecha_emision
    FROM public.equipo_respaldo_constancias WHERE traslado_id = $1 ORDER BY version`, [trasladoId])).rows;
}
export async function obtenerConstancia(c, trasladoId, id, usuario) {
  await trasladoAutorizado(c, trasladoId, usuario);
  const registro = (await c.query('SELECT * FROM public.equipo_respaldo_constancias WHERE traslado_id = $1 AND id = $2', [trasladoId, id])).rows[0];
  if (!registro) throw conflicto('Constancia no encontrada.', 404);
  return registro;
}
export async function emitirConstancia(c, trasladoId, etapa, usuario) {
  if (!['SALIDA','RECEPCION'].includes(etapa)) throw conflicto('Etapa documental inválida.', 400);
  const t = await trasladoAutorizado(c, trasladoId, usuario, true);
  const anteriores = (await c.query('SELECT * FROM public.equipo_respaldo_constancias WHERE traslado_id = $1 ORDER BY version', [trasladoId])).rows;
  const existente = anteriores.find(a => a.etapa === etapa);
  if (existente) return existente; // Reimpresión idempotente: no releer equipo, nombres ni firmas vigentes.
  if (!t.fecha_salida || !['En traslado','Recibido'].includes(t.estado) || (etapa === 'RECEPCION' && t.estado !== 'Recibido')) {
    throw conflicto('El traslado no está en la etapa necesaria para emitir la remisión.', 409);
  }
  // En históricos recibidos se permite reconstruir SALIDA sin inventar receptor ni firmas.
  const salida = anteriores.find(a => a.etapa === 'SALIDA');
  let datos;
  if (salida) datos = { ...salida.datos_historicos };
  else {
    const e = (await c.query('SELECT * FROM equipos_respaldo WHERE id = $1 FOR SHARE', [t.equipo_id])).rows[0];
    if (!e) throw conflicto('Equipo no encontrado.', 404);
    const ticket = t.ticket_id ? (await c.query('SELECT numero_ticket FROM tickets WHERE id = $1', [t.ticket_id])).rows[0] : null;
    datos = {
      fecha_salida: t.fecha_salida, codigo_bien_uso: e.codigo_bien_uso, tipo_equipo: e.tipo_equipo,
      marca: e.marca, modelo: e.modelo, numero_serie: e.numero_serie || '',
      descripcion_visible: [e.tipo_equipo, e.marca, e.modelo, e.numero_serie ? 'Serie: ' + e.numero_serie : ''].filter(Boolean).join(' '),
      origen_nombre_historico: t.origen_nombre_historico, destino_nombre_historico: t.destino_nombre_historico,
      motivo: t.motivo || '', observacion: t.observacion || '', numero_ticket_visible: ticket?.numero_ticket || '',
      autorizado_por_nombre: t.tipo === 'Transferencia' ? t.aprobado_por_nombre_historico || '' : '',
      remitido_por_nombre: t.despachado_por_nombre_historico || '', personal_logistica_nombre: t.personal_logistica_nombre_historico || '',
      remitente_id: t.despachado_por_id, personal_logistica_id: t.personal_logistica_id,
      tipo_traslado: t.tipo, recibido_por_nombre: '', recibido_por_id: null, fecha_recepcion: null, metodo_recepcion: null
    };
  }
  let receptorId = null;
  if (etapa === 'RECEPCION') {
    const r = (await c.query('SELECT * FROM public.equipo_respaldo_recepciones WHERE traslado_id = $1', [t.id])).rows[0];
    datos.recibido_por_nombre = r?.recibido_por_nombre_historico || t.recibido_por_nombre_historico || '';
    datos.recibido_por_id = r?.recibido_por_id || t.recibido_por_id || null;
    datos.fecha_recepcion = r?.fecha_recepcion || t.fecha_recepcion;
    datos.metodo_recepcion = r?.metodo || null;
    receptorId = r?.metodo === 'FIRMA_REGISTRADA' ? r.firma_id : null;
  }
  const remitenteId = salida ? salida.firma_remitente_id : t.firma_remitente_id ?? null;
  const logisticaId = salida ? salida.firma_logistica_id : t.firma_logistica_id ?? null;
  // Validar las versiones congeladas; nunca consultar firma_actual_id al emitir/reimprimir.
  if (remitenteId) await obtenerFirmaTitular(c, remitenteId, 'USUARIO', datos.remitente_id);
  if (logisticaId) await obtenerFirmaTitular(c, logisticaId, 'PERSONAL_LOGISTICA', datos.personal_logistica_id);
  if (receptorId) await obtenerFirmaTitular(c, receptorId, 'USUARIO', datos.recibido_por_id);
  return (await c.query(`INSERT INTO public.equipo_respaldo_constancias
    (traslado_id,version,etapa,version_plantilla,datos_historicos,firma_remitente_id,firma_logistica_id,
     firma_receptor_id,emitido_por_id,emitido_por_nombre_historico)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
  [t.id, Math.max(0, ...anteriores.map(a => a.version)) + 1, etapa, PLANTILLA, JSON.stringify(datos), remitenteId, logisticaId, receptorId, usuario.id, usuario.nombreCompleto])).rows[0];
}
export async function imagenConstancia(c, trasladoId, id, puesto, usuario) {
  const configuracion = { remitente: ['firma_remitente_id','USUARIO','remitente_id'],
    logistica: ['firma_logistica_id','PERSONAL_LOGISTICA','personal_logistica_id'], receptor: ['firma_receptor_id','USUARIO','recibido_por_id'] };
  if (!Object.hasOwn(configuracion, puesto)) throw conflicto('Puesto inválido.', 400);
  const registro = await obtenerConstancia(c, trasladoId, id, usuario);
  const [campo, tipo, titular] = configuracion[puesto];
  if (!registro[campo]) throw conflicto('Este casillero no tiene firma registrada.', 404);
  return (await obtenerFirmaTitular(c, registro[campo], tipo, registro.datos_historicos[titular])).contenido;
}
