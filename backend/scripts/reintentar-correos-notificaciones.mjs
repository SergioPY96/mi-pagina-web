// Consola administrativa. INCIERTO puede haberse entregado: --incluir-incierto acepta ese riesgo.
import pool from '../src/config/database.js';
import { procesarCorreos } from '../src/services/ticket-notificacion-correos.service.js';
const flags=new Set(process.argv.slice(2));
if([...flags].some(f=>!['--incluir-error','--incluir-incierto'].includes(f))) throw new Error('Flags: --incluir-error --incluir-incierto');
try {
 console.log('Correos procesados:',await procesarCorreos(pool,{incluirError:flags.has('--incluir-error'),incluirIncierto:flags.has('--incluir-incierto')}));
} finally {await pool.end();}
