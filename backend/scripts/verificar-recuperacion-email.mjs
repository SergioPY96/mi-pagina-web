// SMTP de prueba en loopback: captura mensajes en memoria, no entrega correos externos.
import net from 'node:net';
import assert from 'node:assert/strict';
import { configuracionCorreo, enviarRecuperacion } from '../src/services/email.service.js';

let rechazar = false;
const mensajes = [];
const conexiones = new Set();
const servidor = net.createServer(socket => {
  conexiones.add(socket);socket.on('close', () => conexiones.delete(socket));
  socket.setEncoding('utf8');socket.write('220 localhost Prueba SMTP\r\n');
  let buffer = '', datos = false, mensaje = '';
  socket.on('data', chunk => {
    buffer += chunk;
    while (buffer.includes('\r\n')) {
      const fin = buffer.indexOf('\r\n'), linea = buffer.slice(0, fin);buffer = buffer.slice(fin + 2);
      if (datos) {
        if (linea === '.') { mensajes.push(mensaje);datos = false;socket.write('250 Guardado en memoria\r\n'); }
        else mensaje += linea.replace(/^\.\./, '.') + '\r\n';
      } else if (/^(EHLO|HELO)/.test(linea)) socket.write('250 localhost\r\n');
      else if (/^RCPT/.test(linea) && rechazar) socket.write('550 Rechazo simulado\r\n');
      else if (linea === 'DATA') { datos = true;mensaje = '';socket.write('354 Enviar datos\r\n'); }
      else if (linea === 'QUIT') socket.end('221 Fin\r\n');
      else socket.write('250 OK\r\n');
    }
  });
});
try {
  servidor.listen(0, '127.0.0.1');await new Promise(r => servidor.once('listening', r));
  const env = { EMAIL_ENABLED:'true',NODE_ENV:'test',SMTP_HOST:'127.0.0.1',SMTP_PORT:String(servidor.address().port),
    SMTP_FROM:'soporte@example.test',SMTP_SECURE:'false',APP_BASE_URL:'http://127.0.0.1:3000' };
  const config = configuracionCorreo(env), token = 'a'.repeat(64);
  await enviarRecuperacion({email:'admin@example.test',nombre:'<script>Prueba</script>',token}, config);
  assert.equal(mensajes.length, 1);
  const mensaje = mensajes[0].replace(/=\r\n/g, '').replace(/=3D/g, '=');
  assert.match(mensaje, /Content-Type: text\/plain/);
  assert.match(mensaje, /Content-Type: text\/html/);
  assert(mensaje.includes('/restablecer_password.html#' + token));
  assert(mensaje.includes('&lt;script&gt;Prueba&lt;/script&gt;'));
  assert(!mensaje.includes('SMTP_PASSWORD'));
  rechazar = true;
  await assert.rejects(enviarRecuperacion({email:'admin@example.test',nombre:'Prueba',token}, config));
  assert.equal(configuracionCorreo({EMAIL_ENABLED:'false'}), null);
  assert.throws(() => configuracionCorreo({...env,NODE_ENV:'production'}));
  assert.throws(() => configuracionCorreo({...env,SMTP_FROM:'x\r\nBcc: atacante@example.test'}));
  assert.equal(configuracionCorreo({...env,NODE_ENV:'production',APP_BASE_URL:'https://example.test'}).options.requireTLS, true);
  console.log('SMTP loopback: entrega capturada, HTML escapado, texto plano, enlace con fragmento, rechazo SMTP y HTTPS/TLS de producción OK. Sin correo externo.');
} finally {
  for (const socket of conexiones) socket.destroy();
  await new Promise(r => servidor.close(r));
}
