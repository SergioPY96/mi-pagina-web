import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const directorioScripts = path.dirname(
  fileURLToPath(import.meta.url)
);

export const directorioMigraciones = path.resolve(
  directorioScripts,
  "../../migrations"
);

export async function listarMigraciones() {
  const nombres = (await fs.readdir(directorioMigraciones))
    .filter(nombre => /^\d{3}_[a-z0-9_-]+\.sql$/i.test(nombre))
    .sort((a, b) => a.localeCompare(b, "en"));

  return Promise.all(
    nombres.map(async nombre => {
      const ruta = path.join(directorioMigraciones, nombre);
      const sqlOriginal = await fs.readFile(ruta, "utf8");
      const checksum = crypto
        .createHash("sha256")
        .update(sqlOriginal)
        .digest("hex");

      return { nombre, ruta, sqlOriginal, checksum };
    })
  );
}

export async function prepararTablaMigraciones(cliente) {
  await cliente.query(`
    CREATE TABLE IF NOT EXISTS public.schema_migrations (
      nombre text PRIMARY KEY,
      checksum character varying(64) NOT NULL,
      aplicada_en timestamp with time zone DEFAULT now() NOT NULL
    )
  `);
}

export function prepararSql(sqlOriginal) {
  let sql = sqlOriginal
    .replace(/^\s*\\(?:un)?restrict[^\r\n]*(?:\r?\n|$)/gim, "")
    .trim();

  const transaccionExterna = sql.match(
    /^BEGIN\s*;([\s\S]*)COMMIT\s*;\s*$/i
  );

  if (transaccionExterna) {
    sql = transaccionExterna[1].trim();
  }

  return sql;
}

export function validarSqlNoDestructivo(nombre, sql) {
  const reglasBloqueadas = [
    /\bDROP\s+DATABASE\b/i,
    /\bDROP\s+SCHEMA\b/i,
    /\bTRUNCATE\b/i,
    /\bDELETE\s+FROM\s+(?:public\.)?usuarios\b/i,
    /\bDROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:public\.)?usuarios\b/i
  ];

  const esDestructiva = reglasBloqueadas.some(regla => regla.test(sql));

  if (
    esDestructiva &&
    process.env.PERMITIR_MIGRACION_DESTRUCTIVA !== "SI"
  ) {
    throw new Error(
      `La migración ${nombre} contiene una operación destructiva bloqueada`
    );
  }
}

export async function obtenerAplicadas(cliente) {
  const resultado = await cliente.query(`
    SELECT nombre, checksum, aplicada_en
    FROM public.schema_migrations
    ORDER BY nombre ASC
  `);

  return new Map(
    resultado.rows.map(fila => [fila.nombre, fila])
  );
}

export function comprobarIntegridad(migraciones, aplicadas) {
  for (const migracion of migraciones) {
    const aplicada = aplicadas.get(migracion.nombre);

    if (aplicada && aplicada.checksum !== migracion.checksum) {
      throw new Error(
        `La migración aplicada ${migracion.nombre} fue modificada. ` +
        "Cree una migración nueva en lugar de editarla."
      );
    }
  }
}
