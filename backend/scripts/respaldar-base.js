import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const directorioActual = path.dirname(fileURLToPath(import.meta.url));
const directorioRespaldo = path.resolve(
  process.env.BACKUP_DIR || path.join(directorioActual, "../backups")
);

const requerido = nombre => {
  const valor = String(process.env[nombre] ?? "").trim();
  if (!valor) throw new Error(`Falta la variable ${nombre}`);
  return valor;
};

const host = requerido("DB_HOST");
const puerto = requerido("DB_PORT");
const base = requerido("DB_NAME");
const usuario = requerido("DB_USER");
const password = requerido("DB_PASSWORD");
const ejecutable = process.env.PG_DUMP_PATH || "pg_dump";
const fecha = new Date().toISOString().replace(/[:.]/g, "-");
const archivo = path.join(
  directorioRespaldo,
  `${base}_${fecha}.dump`
);

fs.mkdirSync(directorioRespaldo, { recursive: true });

const proceso = spawn(
  ejecutable,
  [
    "--host", host,
    "--port", puerto,
    "--username", usuario,
    "--dbname", base,
    "--format", "custom",
    "--file", archivo
  ],
  {
    stdio: "inherit",
    windowsHide: true,
    env: { ...process.env, PGPASSWORD: password }
  }
);

proceso.on("error", error => {
  console.error(`No se pudo iniciar pg_dump: ${error.message}`);
  process.exitCode = 1;
});

proceso.on("exit", codigo => {
  if (codigo !== 0) {
    console.error(`El respaldo falló con código ${codigo}`);
    process.exitCode = codigo || 1;
    return;
  }

  const tamano = fs.statSync(archivo).size;

  if (tamano === 0) {
    console.error("El archivo de respaldo quedó vacío");
    process.exitCode = 1;
    return;
  }

  console.log(`Respaldo creado: ${archivo}`);
  console.log(`Tamaño: ${tamano} bytes`);
});
