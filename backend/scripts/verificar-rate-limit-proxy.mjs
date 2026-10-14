// Getter req.ip real de Express y limitadores reales. Sin red ni PostgreSQL.
import assert from 'node:assert/strict';
import express from 'express';
import { obtenerTrustProxyHops } from '../src/config/proxy.js';
import { limitar, pcRouter, logisticaPCRouter, movilRouter } from '../src/routes/firma-movil.routes.js';

const previo = process.env.TRUST_PROXY_HOPS;
delete process.env.TRUST_PROXY_HOPS;
assert.equal(obtenerTrustProxyHops(), 0);
if (previo !== undefined) process.env.TRUST_PROXY_HOPS = previo;
for (const v of ['0', '1', '2']) assert.equal(obtenerTrustProxyHops(v), Number(v));
for (const v of ['', ' ', 'true', 'false', '-1', '1.5', '1x', '01', '+1', '1e2', ' 1', '1 ', 'Infinity', '9007199254740992', 1, null]) {
  assert.throws(() => obtenerTrustProxyHops(v), /TRUST_PROXY_HOPS/);
}
function solicitud(hops, cliente, socket = '10.0.0.5', usuario = '7') {
  const app = express(); app.set('trust proxy', obtenerTrustProxyHops(String(hops)));
  // Se simula únicamente el transporte. req.ip NO se asigna: se ejecuta el
  // getter heredado de Express y su resolución real de la cadena de proxies.
  const req = Object.create(express.request);
  req.app = app; req.socket = { remoteAddress: socket };
  req.headers = cliente ? { 'x-forwarded-for': cliente } : {};
  req.usuario = { id: usuario };
  return req;
}
function aplicar(middleware, req) {
  let codigo = 200, paso = false;
  const res = { set() { return this; }, status(n) { codigo = n; return this; }, json() {} };
  middleware(req, res, () => { paso = true; });
  assert.equal(paso, codigo === 200);
  return codigo;
}
const directo = solicitud(0, '203.0.113.10');
assert.equal(directo.ip, '10.0.0.5');
const limiteDirecto = limitar(1);
assert.equal(aplicar(limiteDirecto, directo), 200);
assert.equal(aplicar(limiteDirecto, solicitud(0, '203.0.113.11')), 429);
assert.equal(solicitud(0, undefined, '192.0.2.10').ip, '192.0.2.10');
console.log('A: conexión directa/LAN; X-Forwarded-For falsificado no cambia identidad.');

const uno = solicitud(1, '203.0.113.10'), dos = solicitud(1, '203.0.113.11');
assert.equal(uno.ip, '203.0.113.10'); assert.equal(dos.ip, '203.0.113.11');
assert.equal(solicitud(1, '198.51.100.9, 203.0.113.10').ip, uno.ip);
const limiteProxy = limitar(1);
assert.equal(aplicar(limiteProxy, uno), 200); assert.equal(aplicar(limiteProxy, dos), 200);
assert.equal(aplicar(limiteProxy, solicitud(1, '203.0.113.10')), 429);
console.log('B/C/D: un proxy, dos clientes independientes y misma IP conserva contador.');

const ipv6 = solicitud(1, '2001:db8::10', '::1');
assert.equal(ipv6.ip, '2001:db8::10');
const limite6 = limitar(1);
assert.equal(aplicar(limite6, ipv6), 200); assert.equal(aplicar(limite6, ipv6), 429);
assert.equal(aplicar(limite6, solicitud(1, '2001:db8::11', '::1')), 200);
assert.equal(solicitud(0, '203.0.113.10', '::ffff:192.0.2.10').ip, '::ffff:192.0.2.10');
console.log('E: IPv6 e IPv4 mapeada compatibles.');

for (const router of [pcRouter, logisticaPCRouter]) {
  for (const [ruta, metodo, maximo] of [['/', 'post', 10], ['/:tokenId/estado', 'get', 90],
    ['/:tokenId/imagen', 'get', 30], ['/:tokenId/revocar', 'post', 30], ['/:tokenId/confirmar', 'post', 15]]) {
    const middleware = router.stack.find(l => l.route?.path === ruta && l.route.methods[metodo]).route.stack[0].handle;
    for (let i = 0; i < maximo; i++) assert.equal(aplicar(middleware, solicitud(1, '203.0.113.10')), 200);
    assert.equal(aplicar(middleware, solicitud(1, '203.0.113.11')), 429); // mismo usuario, otra IP.
    assert.equal(aplicar(middleware, solicitud(1, '203.0.113.10', '10.0.0.5', '8')), 200);
  }
}
console.log('F: ambos routers administrativos conservan claves por usuario y límites 10/90/30/30/15.');

const total = movilRouter.stack[1].handle;
const enviar = movilRouter.stack.find(l => l.route?.path === '/firma').route.stack[0].handle;
for (const [middleware, maximo] of [[total, 60], [enviar, 10]]) {
  for (let i = 0; i < maximo; i++) assert.equal(aplicar(middleware, uno), 200);
  assert.equal(aplicar(middleware, uno), 429);
  assert.equal(aplicar(middleware, dos), 200);
}
console.log('G: limitadores móviles reales mantienen 60/min y 10/min por cliente resuelto.');
console.log('Configuración inválida rechazada. H: ejecutar además regresiones firma-movil, firma-movil-ui y firmas-recepcion.');
