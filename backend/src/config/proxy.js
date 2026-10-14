// Solo un número explícito de saltos; no aceptar true, listas ni redes arbitrarias.
export function obtenerTrustProxyHops(valor = process.env.TRUST_PROXY_HOPS) {
  if (valor === undefined) return 0;
  if (typeof valor !== 'string' || !/^(0|[1-9]\d*)$/.test(valor) || !Number.isSafeInteger(Number(valor))) {
    throw new Error('TRUST_PROXY_HOPS debe ser un entero no negativo (0 si no hay proxy confiable).');
  }
  return Number(valor);
}
