import "dotenv/config";
import pool from "../src/config/database.js";
import {
  listarMigraciones,
  prepararTablaMigraciones,
  obtenerAplicadas,
  comprobarIntegridad
} from "./lib/migraciones.js";

try {
  const estado = await pool.query(`
    SELECT
      current_database() AS base,
      current_user AS usuario,
      (SELECT COUNT(*)::int FROM usuarios) AS total_usuarios,
      (
        SELECT COUNT(*)::int
        FROM usuarios
        WHERE rol = 'ADMINISTRADOR' AND estado = 'ACTIVO'
      ) AS administradores_activos
  `);

  await prepararTablaMigraciones(pool);
  const migraciones = await listarMigraciones();
  const aplicadas = await obtenerAplicadas(pool);
  comprobarIntegridad(migraciones, aplicadas);

  const pendientes = migraciones.filter(
    migracion => !aplicadas.has(migracion.nombre)
  );
  const datos = estado.rows[0];
  const minimoUsuarios = Number(
    process.env.MINIMO_USUARIOS_ESPERADO || 1
  );
  const minimoAdministradores = Number(
    process.env.MINIMO_ADMINISTRADORES_ESPERADO || 1
  );

  console.log(`Base: ${datos.base}`);
  console.log(`Usuario PostgreSQL: ${datos.usuario}`);
  console.log(`Usuarios registrados: ${datos.total_usuarios}`);
  console.log(`Administradores activos: ${datos.administradores_activos}`);
  console.log(`Migraciones pendientes: ${pendientes.length}`);

  if (datos.total_usuarios < minimoUsuarios) {
    throw new Error(
      `La cantidad de usuarios disminuyó: se esperaban al menos ${minimoUsuarios}`
    );
  }

  if (datos.administradores_activos < minimoAdministradores) {
    throw new Error(
      "La cantidad de administradores activos disminuyó"
    );
  }

  if (pendientes.length > 0) {
    throw new Error(
      `Existen migraciones pendientes: ${pendientes.map(m => m.nombre).join(", ")}`
    );
  }

  console.log("Verificación finalizada correctamente.");
} catch (error) {
  console.error(`Verificación fallida: ${error.message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
