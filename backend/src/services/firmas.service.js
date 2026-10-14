import { createHash } from 'node:crypto';
import { PNG } from 'pngjs';
import { conflicto } from './traslados-respaldo.service.js';

const MAX_BYTES = 256 * 1024;
const hash = contenido => createHash('sha256').update(contenido).digest('hex');

export function normalizarFirma(imagen) {
  if (typeof imagen !== 'string' || imagen.length > Math.ceil(MAX_BYTES / 3) * 4 + 22 ||
      !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(imagen)) {
    throw conflicto('La firma debe ser PNG y no superar 256 KiB.', 400);
  }
  const binario = Buffer.from(imagen.slice(22), 'base64');
  if (binario.length > MAX_BYTES || binario.length < 33 ||
      binario.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
      binario.readUInt32BE(8) !== 13 || binario.toString('ascii', 12, 16) !== 'IHDR') {
    throw conflicto('Imagen de firma inválida.', 400);
  }
  // Limitar antes de descomprimir. Solo PNG RGBA/RGB de 8 bits sin entrelazado.
  const ancho = binario.readUInt32BE(16), alto = binario.readUInt32BE(20);
  if (ancho < 100 || ancho > 1200 || alto < 50 || alto > 600 || binario[24] !== 8 ||
      ![2, 6].includes(binario[25]) || binario[26] || binario[27] || binario[28]) {
    throw conflicto('Use un PNG de 100–1200 por 50–600 píxeles, RGB/RGBA de 8 bits.', 400);
  }
  let fin = false;
  for (let offset = 8; offset < binario.length;) {
    if (offset + 12 > binario.length) throw conflicto('PNG incompleto.', 400);
    const longitud = binario.readUInt32BE(offset);
    const tipo = binario.toString('ascii', offset + 4, offset + 8);
    if (offset + longitud + 12 > binario.length || (tipo === 'IHDR' && offset !== 8) || tipo === 'acTL') {
      throw conflicto('Estructura PNG inválida.', 400);
    }
    offset += longitud + 12;
    if (tipo === 'IEND') {
      fin = longitud === 0 && offset === binario.length;
      break;
    }
  }
  if (!fin) throw conflicto('PNG incompleto o con contenido adicional.', 400);
  let png;
  try { png = PNG.sync.read(binario, { checkCRC: true }); }
  catch { throw conflicto('No se pudo leer la firma PNG.', 400); }
  let tinta = 0, fondo = 0;
  for (let i = 0; i < png.data.length; i += 4) {
    const alpha = png.data[i + 3] / 255;
    for (let canal = 0; canal < 3; canal++) png.data[i + canal] = Math.round(png.data[i + canal] * alpha + 255 * (1 - alpha));
    png.data[i + 3] = 255;
    const luminosidad = (png.data[i] + png.data[i + 1] + png.data[i + 2]) / 3;
    if (luminosidad < 220) tinta++;
    if (luminosidad > 245) fondo++;
  }
  if (tinta < 30 || fondo < ancho * alto * 0.1) throw conflicto('Realice su firma antes de continuar.', 400);
  const contenido = PNG.sync.write({ width: ancho, height: alto, data: png.data }, { colorType: 6, bitDepth: 8 });
  if (contenido.length > MAX_BYTES) throw conflicto('La firma normalizada supera 256 KiB.', 400);
  return { contenido, ancho, alto, hash: hash(contenido) };
}

// El llamador abre la transacción. Bloquear usuario serializa cambios de versión.
export async function bloquearTitular(cliente, id, permitirSoporte = false) {
  const u = (await cliente.query('SELECT * FROM public.usuarios WHERE id = $1 FOR UPDATE', [id])).rows[0];
  if (!u || u.estado !== 'ACTIVO' || u.debe_cambiar_password) throw conflicto('Usuario no habilitado para firmar.', 403);
  if (permitirSoporte && ['SOPORTE_IT', 'ADMINISTRADOR'].includes(u.rol)) return u;
  if (u.rol !== 'USUARIO') throw conflicto('Usuario no habilitado para firmar.', 403);
  const d = (await cliente.query('SELECT * FROM public.dependencias WHERE id = $1 FOR SHARE', [u.dependencia_id])).rows[0];
  if (!d || !d.activa || d.tipo !== 'Sucursal') throw conflicto('La firma requiere una sucursal activa.', 403);
  return { ...u, dependencia: d };
}

export async function firmaVigente(cliente, usuario) {
  if (!usuario.firma_actual_id) return null;
  return obtenerFirmaTitular(cliente, usuario.firma_actual_id, 'USUARIO', usuario.id);
}

export async function obtenerFirmaTitular(cliente, id, tipo, titularId) {
  const f = (await cliente.query('SELECT * FROM public.firmas WHERE id = $1 FOR SHARE', [id])).rows[0];
  const propio = tipo === 'USUARIO' ? f?.titular_usuario_id : f?.titular_personal_logistica_id;
  const otro = tipo === 'USUARIO' ? f?.titular_personal_logistica_id : f?.titular_usuario_id;
  if (!f || f.titular_tipo !== tipo || String(propio) !== String(titularId) ||
      otro != null || f.clase !== 'FIRMA_REGISTRADA') throw conflicto('La firma vigente no pertenece al usuario o titular indicado.', 409);
  if (!Buffer.isBuffer(f.contenido) || f.tipo_mime !== 'image/png' || f.contenido.length !== f.tamano_bytes || hash(f.contenido) !== f.hash_sha256) {
    throw conflicto('La firma registrada no es válida.', 409);
  }
  const validada = normalizarFirma('data:image/png;base64,' + f.contenido.toString('base64'));
  if (validada.ancho !== f.ancho || validada.alto !== f.alto) throw conflicto('Dimensiones de firma inválidas.', 409);
  return f;
}

export async function crearFirma(cliente, usuario, imagen) {
  const f = normalizarFirma(imagen);
  const guardada = (await cliente.query(`INSERT INTO public.firmas
    (contenido,tipo_mime,tamano_bytes,ancho,alto,hash_sha256,registrado_por_id,clase,titular_tipo,titular_usuario_id)
    VALUES ($1,'image/png',$2,$3,$4,$5,$6,'FIRMA_REGISTRADA','USUARIO',$6) RETURNING id, fecha_registro`,
  [f.contenido, f.contenido.length, f.ancho, f.alto, f.hash, usuario.id])).rows[0];
  await cliente.query('UPDATE public.usuarios SET firma_actual_id = $2 WHERE id = $1', [usuario.id, guardada.id]);
  return guardada;
}

export function validarAutorizacion(body) {
  if (body?.metodoRecepcion === 'FIRMA_MANUAL' && body.confirmarFirmaManual === true &&
      Object.keys(body).every(k => ['metodoRecepcion', 'confirmarFirmaManual'].includes(k))) return;
  if (!body || typeof body !== 'object' || Array.isArray(body) || body.autorizarFirma !== true ||
      Object.keys(body).some(k => !['autorizarFirma', 'firmaNueva'].includes(k))) {
    throw conflicto('Confirme expresamente el uso de su firma para esta recepción.', 400);
  }
}

export async function registrarFirmaRecepcion(cliente, traslado, usuario, body) {
  validarAutorizacion(body);
  if (body.metodoRecepcion === 'FIRMA_MANUAL') {
    await cliente.query(`INSERT INTO public.equipo_respaldo_recepciones
      (traslado_id,firma_id,recibido_por_id,recibido_por_nombre_historico,dependencia_id,
       dependencia_nombre_historico,fecha_recepcion,metodo,firma_autorizada_en,firma_autorizada_por_id)
      VALUES ($1,NULL,$2,$3,$4,$5,NOW(),'FIRMA_MANUAL',NOW(),$2)`,
    [traslado.id, usuario.id, usuario.nombre_completo, usuario.dependencia_id, usuario.dependencia.nombre]);
    return;
  }
  const vigente = await firmaVigente(cliente, usuario);
  const firma = Object.hasOwn(body, 'firmaNueva') ? await crearFirma(cliente, usuario, body.firmaNueva) : vigente;
  if (!firma) throw conflicto('Registre su firma para recepcionar el equipo.', 400);
  await cliente.query(`INSERT INTO public.equipo_respaldo_recepciones
    (traslado_id,firma_id,recibido_por_id,recibido_por_nombre_historico,dependencia_id,
     dependencia_nombre_historico,fecha_recepcion,metodo,firma_autorizada_en,firma_autorizada_por_id)
    VALUES ($1,$2,$3,$4,$5,$6,NOW(),'FIRMA_REGISTRADA',NOW(),$3)`,
  [traslado.id, firma.id, usuario.id, usuario.nombre_completo, usuario.dependencia_id, usuario.dependencia.nombre]);
}

export async function crearFirmaLogistica(cliente, persona, actor, imagen) {
  const f = normalizarFirma(imagen);
  const guardada = (await cliente.query(`INSERT INTO public.firmas
    (contenido,tipo_mime,tamano_bytes,ancho,alto,hash_sha256,registrado_por_id,clase,titular_tipo,titular_personal_logistica_id)
    VALUES ($1,'image/png',$2,$3,$4,$5,$6,'FIRMA_REGISTRADA','PERSONAL_LOGISTICA',$7) RETURNING id, fecha_registro`,
  [f.contenido, f.contenido.length, f.ancho, f.alto, f.hash, actor.id, persona.id])).rows[0];
  await cliente.query('UPDATE public.personal_logistica SET firma_actual_id = $2, fecha_actualizacion = NOW() WHERE id = $1', [persona.id, guardada.id]);
  return guardada;
}

// Orden común: usuario antes de recursos de la operación y de Logística.
// Despacho: usuario -> traslado/equipo -> Logística. Firma: usuario -> Logística.
// QR: usuario -> [Logística] -> token -> [traslado -> equipo].
// Los llamadores deben adquirir este lock antes de bloquear ticket/traslado/equipo.
export async function bloquearUsuarioDespacho(cliente, usuarioId) {
  const u = (await cliente.query('SELECT id, firma_actual_id, estado, rol, debe_cambiar_password FROM public.usuarios WHERE id = $1 FOR SHARE', [usuarioId])).rows[0];
  if (!u || u.estado !== 'ACTIVO' || u.debe_cambiar_password || !['USUARIO','SOPORTE_IT','ADMINISTRADOR'].includes(u.rol)) throw conflicto('Remitente no habilitado.', 403);
  return u;
}

// Se llama exclusivamente durante el despacho físico y dentro de su transacción.
export async function firmasDelDespacho(cliente, usuarioId, logisticaId) {
  const u = await bloquearUsuarioDespacho(cliente, usuarioId);
  const p = (await cliente.query('SELECT id, firma_actual_id, activo FROM public.personal_logistica WHERE id = $1 FOR SHARE', [logisticaId])).rows[0];
  if (!p?.activo) throw conflicto('Personal de Logística no habilitado.', 409);
  const remitente = await firmaVigente(cliente, u);
  const logistica = p.firma_actual_id ? await obtenerFirmaTitular(cliente, p.firma_actual_id, 'PERSONAL_LOGISTICA', p.id) : null;
  return { remitenteId: remitente?.id ?? null, logisticaId: logistica?.id ?? null };
}
