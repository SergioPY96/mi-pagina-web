import "dotenv/config";
import bcrypt from "bcrypt";
import pool from "../src/config/database.js";

function obtenerVariable(nombre, obligatoria = true) {
  const valor = String(process.env[nombre] ?? "").trim();

  if (obligatoria && !valor) {
    throw new Error(`Falta la variable ${nombre}`);
  }

  return valor;
}

const cedula = obtenerVariable("ADMIN_CEDULA");
const nombreCompleto = obtenerVariable("ADMIN_NOMBRE");
const password = obtenerVariable("ADMIN_PASSWORD");
const dependenciaNombre = obtenerVariable(
  "ADMIN_DEPENDENCIA"
);
const dependenciaCodigo = obtenerVariable(
  "ADMIN_DEPENDENCIA_CODIGO",
  false
);

if (password.length < 10) {
  throw new Error(
    "La contraseña debe tener al menos 10 caracteres"
  );
}

const cliente = await pool.connect();

try {
  await cliente.query("BEGIN");

  const totalUsuarios = await cliente.query(
    "SELECT COUNT(*)::int AS total FROM usuarios"
  );

  if (totalUsuarios.rows[0].total !== 0) {
    throw new Error(
      "El alta inicial solo puede ejecutarse con la tabla de usuarios vacía"
    );
  }

  const resultadoDependencia = await cliente.query(
    `
      INSERT INTO dependencias (
        tipo,
        codigo,
        nombre,
        activa
      )
      VALUES (
        'Oficina Central',
        $1,
        $2,
        TRUE
      )
      ON CONFLICT (tipo, nombre)
      DO UPDATE SET
        codigo = COALESCE(
          EXCLUDED.codigo,
          dependencias.codigo
        ),
        activa = TRUE
      RETURNING
        id,
        tipo,
        codigo,
        nombre
    `,
    [
      dependenciaCodigo || null,
      dependenciaNombre
    ]
  );

  const dependencia =
    resultadoDependencia.rows[0];

  const passwordHash = await bcrypt.hash(
    password,
    12
  );

  const resultadoUsuario = await cliente.query(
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
      VALUES (
        $1,
        $2,
        $3,
        'ADMINISTRADOR',
        'ACTIVO',
        $4,
        FALSE
      )
      RETURNING
        id,
        cedula,
        nombre_completo,
        rol,
        estado
    `,
    [
      cedula,
      nombreCompleto,
      dependencia.id,
      passwordHash
    ]
  );

  const administrador =
    resultadoUsuario.rows[0];

  await cliente.query(
    `
      INSERT INTO usuario_historial_cambios (
        usuario_id,
        usuario_cedula_historica,
        usuario_nombre_historico,
        tipo_cambio,
        campo_modificado,
        valor_nuevo,
        dependencia_nueva_id,
        motivo,
        realizado_por_id,
        realizado_por_nombre_historico,
        realizado_por_cedula_historica,
        detalles
      )
      VALUES (
        $1,
        $2,
        $3,
        'CREACION',
        'cuenta',
        $4,
        $5,
        'Creación del administrador inicial del sistema',
        $1,
        $3,
        $2,
        $6::jsonb
      )
    `,
    [
      administrador.id,
      administrador.cedula,
      administrador.nombre_completo,
      `${dependencia.nombre} | ADMINISTRADOR | ACTIVO`,
      dependencia.id,
      JSON.stringify({
        origen: "bootstrap",
        dependencia,
        rol: administrador.rol,
        estado: administrador.estado,
        debeCambiarPassword: false
      })
    ]
  );

  await cliente.query("COMMIT");

  console.log(
    "Administrador inicial creado correctamente."
  );
  console.log(
    `Usuario: ${administrador.cedula}`
  );
  console.log(
    `Dependencia: ${dependencia.nombre}`
  );
} catch (error) {
  await cliente.query("ROLLBACK");
  console.error(`No se pudo crear el administrador: ${error.message}`);
  process.exitCode = 1;
} finally {
  cliente.release();
  await pool.end();
}
