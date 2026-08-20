import "dotenv/config";
import pool from "../src/config/database.js";
import {
  listarMigraciones,
  prepararTablaMigraciones,
  prepararSql,
  validarSqlNoDestructivo,
  obtenerAplicadas,
  comprobarIntegridad
} from "./lib/migraciones.js";

const BLOQUEO_MIGRACIONES = 741_202_608;
const modo = process.env.MODO_MIGRACION || process.argv[2] || "up";
const cliente = await pool.connect();

async function verificarEsquemaExistente() {
  const resultado = await cliente.query(`
    SELECT
      to_regclass('public.dependencias') IS NOT NULL AS dependencias,
      to_regclass('public.usuarios') IS NOT NULL AS usuarios,
      to_regclass('public.tickets') IS NOT NULL AS tickets
  `);

  const estado = resultado.rows[0];

  if (!estado.dependencias || !estado.usuarios || !estado.tickets) {
    throw new Error(
      "No se puede crear el baseline: falta parte del esquema principal"
    );
  }
}

async function mostrarEstado(migraciones, aplicadas) {
  comprobarIntegridad(migraciones, aplicadas);

  for (const migracion of migraciones) {
    const estado = aplicadas.has(migracion.nombre)
      ? "APLICADA"
      : "PENDIENTE";

    console.log(`${estado.padEnd(10)} ${migracion.nombre}`);
  }

  const pendientes = migraciones.filter(
    migracion => !aplicadas.has(migracion.nombre)
  );

  console.log(`Total: ${migraciones.length} | Pendientes: ${pendientes.length}`);
}

async function crearBaseline(migraciones, aplicadas) {
  if (process.env.CONFIRMAR_BASELINE_MIGRACIONES !== "SI") {
    throw new Error(
      "Defina CONFIRMAR_BASELINE_MIGRACIONES=SI para autorizar el baseline"
    );
  }

  if (aplicadas.size !== 0) {
    throw new Error("El baseline solo puede ejecutarse sin registros previos");
  }

  const hasta = process.argv[3];

  if (!hasta) {
    throw new Error("Indique como argumento la última migración existente");
  }

  const indice = migraciones.findIndex(
    migracion => migracion.nombre === hasta
  );

  if (indice === -1) {
    throw new Error(`No existe la migración indicada: ${hasta}`);
  }

  await verificarEsquemaExistente();
  await cliente.query("BEGIN");

  try {
    for (const migracion of migraciones.slice(0, indice + 1)) {
      await cliente.query(
        `INSERT INTO public.schema_migrations (nombre, checksum) VALUES ($1, $2)`,
        [migracion.nombre, migracion.checksum]
      );
      console.log(`BASELINE   ${migracion.nombre}`);
    }

    await cliente.query("COMMIT");
  } catch (error) {
    await cliente.query("ROLLBACK");
    throw error;
  }
}

async function aplicarPendientes(migraciones, aplicadas) {
  comprobarIntegridad(migraciones, aplicadas);
  const pendientes = migraciones.filter(
    migracion => !aplicadas.has(migracion.nombre)
  );

  if (!pendientes.length) {
    console.log("La base de datos ya está actualizada.");
    return;
  }

  for (const migracion of pendientes) {
    const sql = prepararSql(migracion.sqlOriginal);
    validarSqlNoDestructivo(migracion.nombre, sql);

    await cliente.query("BEGIN");

    try {
      await cliente.query(sql);
      await cliente.query(
        `INSERT INTO public.schema_migrations (nombre, checksum) VALUES ($1, $2)`,
        [migracion.nombre, migracion.checksum]
      );
      await cliente.query("COMMIT");
      console.log(`APLICADA   ${migracion.nombre}`);
    } catch (error) {
      await cliente.query("ROLLBACK");
      throw new Error(`${migracion.nombre}: ${error.message}`);
    }
  }
}

try {
  await cliente.query("SELECT pg_advisory_lock($1)", [BLOQUEO_MIGRACIONES]);
  await prepararTablaMigraciones(cliente);

  const migraciones = await listarMigraciones();
  const aplicadas = await obtenerAplicadas(cliente);

  if (modo === "status") {
    await mostrarEstado(migraciones, aplicadas);
  } else if (modo === "baseline") {
    await crearBaseline(migraciones, aplicadas);
  } else if (modo === "up") {
    await aplicarPendientes(migraciones, aplicadas);
  } else {
    throw new Error(`Modo desconocido: ${modo}`);
  }
} catch (error) {
  console.error(`Error de migraciones: ${error.message}`);
  process.exitCode = 1;
} finally {
  try {
    await cliente.query("SELECT pg_advisory_unlock($1)", [BLOQUEO_MIGRACIONES]);
  } catch (_) {
    // La conexión se cerrará igualmente.
  }

  cliente.release();
  await pool.end();
}
