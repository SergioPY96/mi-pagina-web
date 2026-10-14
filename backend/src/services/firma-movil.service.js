import { randomBytes, createHash } from 'node:crypto';
import QRCode from 'qrcode';
import { bloquearTitular, normalizarFirma, crearFirma, crearFirmaLogistica } from './firmas.service.js';
import { recibirEnSucursal } from './recepciones-respaldo.service.js';
import { emitirConstancia } from './constancias-respaldo.service.js';
import { conflicto } from './traslados-respaldo.service.js';

export const PROPOSITO = 'REGISTRO_FIRMA_RECEPCION';
export const PROPOSITO_USUARIO = 'REGISTRO_FIRMA_USUARIO';
export const PROPOSITO_LOGISTICA = 'REGISTRO_FIRMA_LOGISTICA';
export const digest = valor => createHash('sha256').update(valor).digest('hex');
const limpiar = 'firma_temporal = NULL, tipo_mime = NULL, tamano_bytes = NULL, ancho = NULL, alto = NULL, hash_sha256 = NULL';
export function idValido(id) {
  if (!/^[1-9]\d*$/.test(String(id)) || BigInt(id) > 9223372036854775807n) throw conflicto('Referencia inválida.', 400);
}
export function baseMovil() {
  let url;
  try { url = new URL(process.env.FIRMA_MOVIL_BASE_URL); } catch { throw conflicto('Configure FIRMA_MOVIL_BASE_URL con un host accesible desde el celular.', 503); }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
      /^(localhost|.*\.localhost|127\..*|0\.0\.0\.0|\[::(?:1)?\])$/i.test(url.hostname) ||
      (url.protocol !== 'https:' && process.env.NODE_ENV !== 'development' && process.env.NODE_ENV !== 'test')) {
    throw conflicto('La URL móvil debe ser un origen accesible; HTTPS es obligatorio fuera de development/test.', 503);
  }
  return url.origin;
}
function sesionHash(sesion) {
  if (typeof sesion !== 'string' || !sesion) throw conflicto('Sesión no válida.', 401);
  return digest(sesion);
}
export function validarToken(t, esperado) {
  if (!t) throw conflicto('Código no válido.', 404);
  if (![PROPOSITO, PROPOSITO_USUARIO, PROPOSITO_LOGISTICA].includes(t.proposito)) throw conflicto('Código no válido.', 404);
  if (new Date(t.fecha_expiracion).getTime() <= Date.now()) throw conflicto('El código para registrar la firma venció. Genere uno nuevo.', 410);
  if (t.estado === 'REVOCADO') throw conflicto('El código fue revocado. Genere uno nuevo.', 410);
  if (t.estado === 'CONSUMIDO') throw conflicto('El código ya fue utilizado.', 409);
  if (esperado && t.estado !== esperado) throw conflicto('La firma ya fue enviada o el código no está disponible.', 409);
}
async function trasladoParaFirma(c, id, usuario) {
  idValido(id);
  // Orden de bloqueo común: usuario, token (si existe), traslado, equipo.
  const t = (await c.query('SELECT * FROM equipo_respaldo_traslados WHERE id = $1 AND dependencia_destino_id = $2 FOR UPDATE', [id, usuario.dependencia_id])).rows[0];
  if (!t || !['Envío','Transferencia'].includes(t.tipo)) throw conflicto('Traslado no encontrado o sin permiso.', 404);
  if (t.estado !== 'En traslado') throw conflicto('El traslado no está disponible para recepción.', 409);
  const e = (await c.query('SELECT * FROM equipos_respaldo WHERE id = $1 FOR UPDATE', [t.equipo_id])).rows[0];
  if (!e || e.estado !== 'En traslado' || String(e.dependencia_actual_id) !== String(t.dependencia_origen_id)) throw conflicto('El equipo no está disponible para recepción.', 409);
  return { t, e };
}
export async function revocarOperacion(c, usuarioId, trasladoId) {
  await c.query(`UPDATE public.firma_registro_tokens SET estado = 'REVOCADO', fecha_revocacion = NOW(), ${limpiar}
    WHERE usuario_id = $1 AND traslado_id = $2 AND proposito = $3 AND estado IN ('PENDIENTE','FIRMA_RECIBIDA')`, [usuarioId, trasladoId, PROPOSITO]);
}
function autorizarProposito(u, proposito) {
  const permitido = proposito === PROPOSITO ? u.rol === 'USUARIO' :
    [PROPOSITO_USUARIO, PROPOSITO_LOGISTICA].includes(proposito) && ['SOPORTE_IT','ADMINISTRADOR'].includes(u.rol);
  if (!permitido) throw conflicto('No tiene permiso para registrar esta firma.', 403);
}
async function bloquearPersona(c, id) {
  idValido(id);
  const p = (await c.query('SELECT * FROM public.personal_logistica WHERE id = $1 FOR UPDATE', [id])).rows[0];
  if (!p) throw conflicto('Persona de Logística no encontrada.', 404);
  return p;
}
async function revocarRegistro(c, usuarioId, alcance) {
  // Logística: revocar incluso la autorización anterior de otro administrador.
  const logistica = alcance.proposito === PROPOSITO_LOGISTICA;
  await c.query(`UPDATE public.firma_registro_tokens SET estado = 'REVOCADO', fecha_revocacion = NOW(), ${limpiar}
    WHERE ${logistica ? 'personal_logistica_id' : 'usuario_id'} = $1 AND proposito = $2 AND estado IN ('PENDIENTE','FIRMA_RECIBIDA')`,
  [logistica ? alcance.personalLogisticaId : usuarioId, alcance.proposito]);
}
async function respuestaQR(t, secreto, base) {
  const url = base + '/firma_movil.html#' + secreto;
  return { id: t.id, fechaExpiracion: t.fecha_expiracion, url,
    qr: await QRCode.toDataURL(url, { errorCorrectionLevel: 'M', width: 280, margin: 4 }) };
}
export async function generarToken(c, usuarioId, sesion, trasladoId) {
  const base = baseMovil(), sh = sesionHash(sesion);
  const u = await bloquearTitular(c, usuarioId);
  // Revocar antes de bloquear traslado: conserva el orden de la confirmación.
  idValido(trasladoId);
  await revocarOperacion(c, u.id, trasladoId);
  await trasladoParaFirma(c, trasladoId, u);
  const secreto = randomBytes(32).toString('base64url'); // 256 bits; nunca guardar ni registrar en logs.
  const t = (await c.query(`INSERT INTO public.firma_registro_tokens
    (token_hash,sesion_hash,usuario_id,traslado_id,proposito,fecha_expiracion,creado_por_id)
    VALUES ($1,$2,$3,$4,$5,NOW() + INTERVAL '10 minutes',$3) RETURNING id, fecha_expiracion`,
  [digest(secreto), sh, u.id, trasladoId, PROPOSITO])).rows[0];
  // Fragmento: no se envía al servidor estático ni en Referer. API lo recibe en header.
  return respuestaQR(t, secreto, base);
}
export async function generarRegistro(c, usuarioId, sesion, alcance) {
  const base = baseMovil(), sh = sesionHash(sesion);
  const u = await bloquearTitular(c, usuarioId, true);
  autorizarProposito(u, alcance.proposito);
  if (![PROPOSITO_USUARIO, PROPOSITO_LOGISTICA].includes(alcance.proposito)) throw conflicto('Propósito de registro inválido.', 400);
  // Orden común con confirmación/subida: actor, persona de Logística, token.
  if (alcance.proposito === PROPOSITO_LOGISTICA) await bloquearPersona(c, alcance.personalLogisticaId);
  await revocarRegistro(c, u.id, alcance);
  const secreto = randomBytes(32).toString('base64url');
  const t = (await c.query(`INSERT INTO public.firma_registro_tokens
    (token_hash,sesion_hash,usuario_id,traslado_id,proposito,fecha_expiracion,creado_por_id,personal_logistica_id)
    VALUES ($1,$2,$3,NULL,$4,NOW() + INTERVAL '10 minutes',$3,$5) RETURNING id, fecha_expiracion`,
  [digest(secreto), sh, u.id, alcance.proposito, alcance.proposito === PROPOSITO_LOGISTICA ? alcance.personalLogisticaId : null])).rows[0];
  return respuestaQR(t, secreto, base);
}
async function tokenPropio(c, usuarioId, sesion, id, alcance = { proposito: PROPOSITO }) {
  idValido(id);
  const u = await bloquearTitular(c, usuarioId, true);
  autorizarProposito(u, alcance.proposito);
  const persona = alcance.proposito === PROPOSITO_LOGISTICA ? await bloquearPersona(c, alcance.personalLogisticaId) : null;
  const t = (await c.query(`SELECT * FROM public.firma_registro_tokens
    WHERE id = $1 AND usuario_id = $2 AND sesion_hash = $3 AND proposito = $4 FOR UPDATE`, [id, u.id, sesionHash(sesion), alcance.proposito])).rows[0];
  if (!t || (persona && String(t.personal_logistica_id) !== String(persona.id))) throw conflicto('Código no encontrado o sin permiso.', 404);
  return { t, u, persona };
}
export async function estadoToken(c, usuarioId, sesion, id, imagen = false, alcance) {
  const { t, u } = await tokenPropio(c, usuarioId, sesion, id, alcance);
  validarToken(t);
  if (t.proposito === PROPOSITO) await trasladoParaFirma(c, t.traslado_id, u);
  if (imagen) {
    validarToken(t, 'FIRMA_RECIBIDA');
    return { imagen: t.firma_temporal };
  }
  return { estado: t.estado, fechaExpiracion: t.fecha_expiracion };
}
export async function revocarToken(c, usuarioId, sesion, id, alcance) {
  const { t } = await tokenPropio(c, usuarioId, sesion, id, alcance);
  // Idempotente, incluso si venció. Un consumido conserva su auditoría.
  if (['PENDIENTE','FIRMA_RECIBIDA'].includes(t.estado)) {
    // Revocar solo este ID. Cancelar una ventana vieja no debe revocar un QR nuevo.
    await c.query(`UPDATE public.firma_registro_tokens SET estado = 'REVOCADO', fecha_revocacion = NOW(), ${limpiar} WHERE id = $1`, [t.id]);
  }
  return { revocado: t.estado !== 'CONSUMIDO' };
}
async function porSecreto(c, secreto) {
  if (typeof secreto !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(secreto)) throw conflicto('Código no válido.', 404);
  // Leer propietario para bloquear usuario antes del token (sin invertir bloqueos).
  const hash = digest(secreto);
  const referencia = (await c.query('SELECT usuario_id, proposito FROM public.firma_registro_tokens WHERE token_hash = $1', [hash])).rows[0];
  if (!referencia) throw conflicto('Código no válido.', 404);
  const u = await bloquearTitular(c, referencia.usuario_id, true);
  autorizarProposito(u, referencia.proposito);
  let persona = null;
  if (referencia.proposito === PROPOSITO_LOGISTICA) {
    const previo = (await c.query('SELECT * FROM public.firma_registro_tokens WHERE token_hash = $1', [hash])).rows[0];
    persona = await bloquearPersona(c, previo.personal_logistica_id);
  }
  const t = (await c.query('SELECT * FROM public.firma_registro_tokens WHERE token_hash = $1 FOR UPDATE', [hash])).rows[0];
  validarToken(t);
  if (persona && String(t.personal_logistica_id) !== String(persona.id)) throw conflicto('Titular inválido.', 409);
  const e = t.proposito === PROPOSITO ? (await trasladoParaFirma(c, t.traslado_id, u)).e : null;
  return { t, u, e, persona };
}
export async function consultarMovil(c, secreto) {
  const { t, u, e, persona } = await porSecreto(c, secreto);
  if (t.proposito !== PROPOSITO) return { estado: t.estado, proposito: t.proposito, titular: persona ? persona.nombre : u.nombre_completo };
  return { estado: t.estado, codigoBienUso: e.codigo_bien_uso,
    equipo: [e.tipo_equipo, e.marca, e.modelo].filter(Boolean).join(' '), destino: u.dependencia.nombre };
}
export async function enviarMovil(c, secreto, body) {
  if (!body || typeof body !== 'object' || Object.keys(body).length !== 1 || !Object.hasOwn(body, 'firmaNueva')) throw conflicto('Envíe únicamente la imagen de firma.', 400);
  const { t } = await porSecreto(c, secreto);
  validarToken(t, 'PENDIENTE');
  const f = normalizarFirma(body.firmaNueva);
  await c.query(`UPDATE public.firma_registro_tokens SET estado = 'FIRMA_RECIBIDA', fecha_firma_recibida = NOW(),
    firma_temporal = $2, tipo_mime = 'image/png', tamano_bytes = $3, ancho = $4, alto = $5, hash_sha256 = $6 WHERE id = $1`,
  [t.id, f.contenido, f.contenido.length, f.ancho, f.alto, f.hash]);
  return { estado: 'FIRMA_RECIBIDA' };
}
export async function confirmarMovil(c, usuarioId, sesion, trasladoId, body, ip) {
  if (!body || body.autorizarFirma !== true || Object.keys(body).length !== 2 || !Object.hasOwn(body, 'tokenId')) throw conflicto('Confirme el registro y la recepción.', 400);
  const { t, u } = await tokenPropio(c, usuarioId, sesion, body.tokenId);
  validarToken(t, 'FIRMA_RECIBIDA');
  if (String(t.traslado_id) !== String(trasladoId)) throw conflicto('El código corresponde a otra operación.', 403);
  if (!Buffer.isBuffer(t.firma_temporal) || digest(t.firma_temporal) !== t.hash_sha256) throw conflicto('Firma temporal inválida.', 409);
  await recibirEnSucursal(c, trasladoId, u.id, { autorizarFirma: true, firmaNueva: 'data:image/png;base64,' + t.firma_temporal.toString('base64') }, ip);
  await emitirConstancia(c, trasladoId, 'RECEPCION', { id: u.id, rol: u.rol, nombreCompleto: u.nombre_completo,
    dependenciaId: u.dependencia_id, tipoDependencia: u.dependencia.tipo, dependenciaActiva: u.dependencia.activa });
  await c.query(`UPDATE public.firma_registro_tokens SET estado = 'CONSUMIDO', fecha_consumo = NOW(), ${limpiar} WHERE id = $1`, [t.id]);
  // El llamador hace COMMIT; cualquier fallo revierte firma, recepción y consumo juntos.
}

export async function confirmarRegistro(c, usuarioId, sesion, id, body, alcance) {
  if (!body || body.confirmarRegistro !== true || Object.keys(body).length !== 1) throw conflicto('Confirme el registro de la firma.', 400);
  if (![PROPOSITO_USUARIO, PROPOSITO_LOGISTICA].includes(alcance?.proposito)) throw conflicto('Propósito de registro inválido.', 400);
  const { t, u, persona } = await tokenPropio(c, usuarioId, sesion, id, alcance);
  validarToken(t, 'FIRMA_RECIBIDA');
  if (t.traslado_id != null || !Buffer.isBuffer(t.firma_temporal) || digest(t.firma_temporal) !== t.hash_sha256) throw conflicto('Firma temporal inválida.', 409);
  const imagen = 'data:image/png;base64,' + t.firma_temporal.toString('base64');
  const f = persona ? await crearFirmaLogistica(c, persona, u, imagen) : await crearFirma(c, u, imagen);
  await c.query(`UPDATE public.firma_registro_tokens SET estado = 'CONSUMIDO', fecha_consumo = NOW(), ${limpiar} WHERE id = $1`, [t.id]);
  return { tieneFirma: true, firmaId: f.id, fechaRegistro: f.fecha_registro };
}
