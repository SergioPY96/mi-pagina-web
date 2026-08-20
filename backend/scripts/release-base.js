import "dotenv/config";
import { spawn } from "node:child_process";
import pool from "../src/config/database.js";

let poolCerrado = false;

function ejecutar(script, variables = {}) {
  return new Promise((resolve, reject) => {
    const proceso = spawn(process.execPath, [script], {
      stdio: "inherit",
      windowsHide: true,
      env: { ...process.env, ...variables }
    });

    proceso.on("error", reject);
    proceso.on("exit", codigo => {
      if (codigo === 0) {
        resolve();
        return;
      }

      reject(new Error(`${script} finalizó con código ${codigo}`));
    });
  });
}

try {
  const resultado = await pool.query(`
    SELECT
      COUNT(*)::int AS total_usuarios,
      COUNT(*) FILTER (
        WHERE rol = 'ADMINISTRADOR' AND estado = 'ACTIVO'
      )::int AS administradores_activos
    FROM usuarios
  `);

  const antes = resultado.rows[0];

  if (antes.total_usuarios < 1 || antes.administradores_activos < 1) {
    throw new Error(
      "La comprobación previa falló: faltan usuarios o administradores activos"
    );
  }

  console.log(`Usuarios antes del despliegue: ${antes.total_usuarios}`);
  console.log(
    `Administradores activos antes del despliegue: ${antes.administradores_activos}`
  );

  await pool.end();
  poolCerrado = true;
  await ejecutar("scripts/respaldar-base.js");
  await ejecutar("scripts/migrar.js", { MODO_MIGRACION: "up" });
  await ejecutar("scripts/verificar-base.js", {
    MINIMO_USUARIOS_ESPERADO: String(antes.total_usuarios),
    MINIMO_ADMINISTRADORES_ESPERADO: String(antes.administradores_activos)
  });

  console.log("Flujo de base de datos completado correctamente.");
} catch (error) {
  console.error(`Despliegue de base detenido: ${error.message}`);
  process.exitCode = 1;

  if (!poolCerrado) {
    await pool.end();
    poolCerrado = true;
  }
}
