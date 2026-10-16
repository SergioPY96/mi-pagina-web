// Emergencia: ejecutar recovery:admin solo desde consola autorizada del servidor.
// No es un endpoint ni reemplaza la recuperacion por correo. Revoca sesiones y enlaces anteriores.
import "dotenv/config";
import bcrypt from "bcrypt";
import pool from "../src/config/database.js";

function variable(nombre, obligatoria = true) {
  const valor = String(process.env[nombre] ?? "").trim();

  if (obligatoria && !valor) {
    throw new Error(`Falta la variable ${nombre}`);
  }

  return valor;
}

const confirmacion = variable("CONFIRMAR_RECUPERACION_ADMIN");

if (confirmacion !== "SI") {
  throw new Error(
    "Defina CONFIRMAR_RECUPERACION_ADMIN=SI para autorizar la recuperación"
  );
}

const cedula = variable("ADMIN_CEDULA");
const nombreCompleto = variable("ADMIN_NOMBRE");
const password = variable("ADMIN_PASSWORD");
const dependenciaNombre = variable("ADMIN_DEPENDENCIA");
const dependenciaCodigo = variable("ADMIN_DEPENDENCIA_CODIGO", false);

if (password.length < 10) {
  throw new Error("La contraseña debe tener al menos 10 caracteres");
}

const cliente = await pool.connect();

try {
  await cliente.query("BEGIN");

  const dependenciaResultado = await cliente.query(
    `
      INSERT INTO dependencias (tipo, codigo, nombre, activa)
      VALUES ('Oficina Central', $1, $2, TRUE)
      ON CONFLICT (tipo, nombre)
      DO UPDATE SET
        codigo = COALESCE(EXCLUDED.codigo, dependencias.codigo),
        activa = TRUE
      RETURNING id, nombre
    `,
    [dependenciaCodigo || null, dependenciaNombre]
  );

  const dependencia = dependenciaResultado.rows[0];
  const passwordHash = await bcrypt.hash(password, 12);

  const usuarioResultado = await cliente.query(
    `
      INSERT INTO usuarios (
        cedula,
        nombre_completo,
        dependencia_id,
        rol,
        estado,
        password_hash,
        debe_cambiar_password
      )
      VALUES ($1, $2, $3, 'ADMINISTRADOR', 'ACTIVO', $4, FALSE)
      ON CONFLICT (cedula)
      DO UPDATE SET
        nombre_completo = EXCLUDED.nombre_completo,
        dependencia_id = EXCLUDED.dependencia_id,
        rol = 'ADMINISTRADOR',
        estado = 'ACTIVO',
        password_hash = EXCLUDED.password_hash,
        debe_cambiar_password = FALSE
      RETURNING id, cedula, nombre_completo, rol, estado
    `,
    [cedula, nombreCompleto, dependencia.id, passwordHash]
  );

  const idRecuperado=usuarioResultado.rows[0].id;
  await cliente.query("DELETE FROM sesiones WHERE sess->'usuario'->>'id'=$1",[String(idRecuperado)]);
  await cliente.query("UPDATE recuperacion_password_tokens SET revoked_at=now() WHERE usuario_id=$1 AND used_at IS NULL AND revoked_at IS NULL",[idRecuperado]);
  await cliente.query("COMMIT");

  const administrador = usuarioResultado.rows[0];
  console.log("Administrador recuperado correctamente.");
  console.log(`Usuario: ${administrador.cedula}`);
  console.log(`Estado: ${administrador.estado}`);
  console.log(`Dependencia: ${dependencia.nombre}`);
} catch (error) {
  await cliente.query("ROLLBACK");
  console.error(`No se pudo recuperar el administrador: ${error.message}`);
  process.exitCode = 1;
} finally {
  cliente.release();
  await pool.end();
}
