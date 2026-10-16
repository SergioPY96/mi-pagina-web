import { normalizarEmail } from '../services/email-validacion.js';
import { Router } from "express";
import bcrypt from "bcrypt";
import pool from "../config/database.js";
import {
  requerirAutenticacion,
  requerirRol,
  requerirPasswordActualizada
} from "../middleware/auth.middleware.js";

const router = Router();

router.use(
  requerirAutenticacion,
  requerirPasswordActualizada
);

const ROLES_VALIDOS = [
  "USUARIO",
  "ADMINISTRADOR"
];

const ESTADOS_VALIDOS = [
  "ACTIVO",
  "INACTIVO"
];

function normalizarRol(rol) {
  const valor = String(rol || "")
    .trim()
    .toUpperCase();

  if (valor === "USUARIO") {
    return "USUARIO";
  }



  if (valor === "ADMINISTRADOR") {
    return "ADMINISTRADOR";
  }

  return valor;
}

function normalizarEstado(estado) {
  return String(estado || "ACTIVO")
    .trim()
    .toUpperCase();
}


async function registrarHistorialUsuario(
  ejecutor,
  {
    usuarioId,
    usuarioCedula,
    usuarioNombre,
    tipoCambio,
    campoModificado = null,
    valorAnterior = null,
    valorNuevo = null,
    dependenciaAnteriorId = null,
    dependenciaNuevaId = null,
    motivo,
    realizadoPor,
    detalles = {}
  }
) {
  await ejecutor.query(
    `
      INSERT INTO usuario_historial_cambios (
        usuario_id,
        usuario_cedula_historica,
        usuario_nombre_historico,
        tipo_cambio,
        campo_modificado,
        valor_anterior,
        valor_nuevo,
        dependencia_anterior_id,
        dependencia_nueva_id,
        motivo,
        realizado_por_id,
        realizado_por_nombre_historico,
        realizado_por_cedula_historica,
        detalles
      )
      VALUES (
        $1, $2, $3, $4,
        $5, $6, $7, $8,
        $9, $10, $11, $12,
        $13, $14::jsonb
      )
    `,
    [
      usuarioId || null,
      String(usuarioCedula || "").trim(),
      String(usuarioNombre || "").trim(),
      tipoCambio,
      campoModificado,
      valorAnterior,
      valorNuevo,
      dependenciaAnteriorId || null,
      dependenciaNuevaId || null,
      String(motivo || "").trim(),
      realizadoPor?.id || null,
      realizadoPor?.nombre_completo ||
        realizadoPor?.nombreCompleto ||
        realizadoPor?.nombre ||
        "Administrador",
      realizadoPor?.cedula || null,
      JSON.stringify(detalles || {})
    ]
  );
}

/*
 * GET /api/usuarios
 * Lista los usuarios registrados.
 */
router.get(
  "/",
  requerirRol("ADMINISTRADOR"),
  async (req, res) => {
  try {
    const resultado = await pool.query(`
      SELECT
        u.id,
        u.email,
        u.cedula,
        u.nombre_completo,
        u.dependencia_id,
        d.tipo AS tipo_dependencia,
        d.codigo AS codigo_dependencia,
        d.nombre AS dependencia,
        u.rol,
        u.estado,
        u.debe_cambiar_password,
        u.created_at,
        u.updated_at
      FROM usuarios u
      LEFT JOIN dependencias d
        ON d.id = u.dependencia_id
      ORDER BY
        u.nombre_completo ASC
    `);

    res.status(200).json({
      total: resultado.rowCount,
      usuarios: resultado.rows
    });
  } catch (error) {
    console.error(
      "Error al consultar usuarios:",
      error
    );

    res.status(500).json({
      error: "No fue posible consultar los usuarios"
    });
  }
});

/*
 * POST /api/usuarios
 * Crea un usuario con contraseña cifrada.
 */
router.post(
  "/",
  requerirRol("ADMINISTRADOR"),
  async (req, res) => {
    const cliente = await pool.connect();

    try {
      const {
        cedula,
        nombreCompleto,
        dependenciaId,
        rol,
        estado,
        password
      } = req.body;

      const cedulaLimpia =
        String(cedula || "").trim();

      const nombreLimpio =
        String(nombreCompleto || "").trim();

      let email;
      try { email = normalizarEmail(req.body.email); } catch(e) { return res.status(400).json({ error:e.message }); }

      const rolNormalizado =
        normalizarRol(rol);

      const estadoNormalizado =
        normalizarEstado(estado);

      if (
        !cedulaLimpia ||
        !nombreLimpio ||
        !dependenciaId ||
        !rolNormalizado ||
        !password
      ) {
        return res.status(400).json({
          error:
            "Cédula, nombre, dependencia, rol y contraseña son obligatorios"
        });
      }

      if (!ROLES_VALIDOS.includes(rolNormalizado)) {
        return res.status(400).json({
          error: "El rol indicado no es válido"
        });
      }

      if (!ESTADOS_VALIDOS.includes(estadoNormalizado)) {
        return res.status(400).json({
          error: "El estado indicado no es válido"
        });
      }

      if (String(password).length < 8) {
        return res.status(400).json({
          error:
            "La contraseña debe tener al menos 8 caracteres"
        });
      }

      await cliente.query("BEGIN");
      await cliente.query("SELECT pg_advisory_xact_lock(220016)");

      const dependencia = await cliente.query(
        `
          SELECT
            id,
            tipo,
            codigo,
            nombre,
            activa
          FROM dependencias
          WHERE id = $1
        `,
        [dependenciaId]
      );

      if (dependencia.rowCount === 0) {
        await cliente.query("ROLLBACK");

        return res.status(404).json({
          error: "La dependencia indicada no existe"
        });
      }

      if (!dependencia.rows[0].activa) {
        await cliente.query("ROLLBACK");

        return res.status(400).json({
          error:
            "No se puede asignar una dependencia inactiva"
        });
      }

      const passwordHash = await bcrypt.hash(
        String(password),
        12
      );

      const resultado = await cliente.query(
        `
          INSERT INTO usuarios (email,
            cedula,
            nombre_completo,
            dependencia_id,
            rol,
            estado,
            password_hash,
            debe_cambiar_password
          )
          VALUES (
            $7, $1, $2, $3, $4, $5, $6, TRUE
          )
          RETURNING
            id,
            cedula,
            nombre_completo,
            dependencia_id,
            rol,
            estado,
            debe_cambiar_password,
            created_at,
            updated_at
        `,
        [
          cedulaLimpia,
          nombreLimpio,
          dependenciaId,
          rolNormalizado,
          estadoNormalizado,
          passwordHash, email
        ]
      );

      const usuarioCreado =
        resultado.rows[0];

      const dependenciaCreada =
        dependencia.rows[0];

      await registrarHistorialUsuario(
        cliente,
        {
          usuarioId: usuarioCreado.id,
          usuarioCedula:
            usuarioCreado.cedula,
          usuarioNombre:
            usuarioCreado.nombre_completo,
          tipoCambio: "CREACION",
          campoModificado: "cuenta",
          valorAnterior: null,
          valorNuevo:
            `${dependenciaCreada.nombre} | ` +
            `${rolNormalizado} | ` +
            `${estadoNormalizado}`,
          dependenciaNuevaId:
            dependenciaCreada.id,
          motivo:
            "Creación inicial de la cuenta",
          realizadoPor: req.usuario,
          detalles: {
            dependencia: {
              id: dependenciaCreada.id,
              tipo: dependenciaCreada.tipo,
              codigo:
                dependenciaCreada.codigo,
              nombre:
                dependenciaCreada.nombre
            },
            rol: rolNormalizado,
            estado: estadoNormalizado,
            debeCambiarPassword: true
          }
        }
      );

      await cliente.query("COMMIT");

      res.status(201).json({
        mensaje: "Usuario creado correctamente",
        usuario: usuarioCreado
      });
    } catch (error) {
      await cliente.query("ROLLBACK");

      console.error(
        "Error al crear usuario:",
        error
      );

      if (error.code === "23505") {
        return res.status(409).json({
          error:
            "Ya existe un usuario con esa cédula"
        });
      }

      if (error.code === "23503") {
        return res.status(400).json({
          error:
            "La dependencia indicada no es válida"
        });
      }

      res.status(500).json({
        error:
          "No fue posible crear el usuario"
      });
    } finally {
      cliente.release();
    }
  }
);

/*
 * PATCH /api/usuarios/:id
 * Modifica los datos de un usuario.
 * La contraseña es opcional durante la edición.
 */
router.patch(
  "/:id",
  requerirRol("ADMINISTRADOR"),
  async (req, res) => {
    const cliente = await pool.connect();

    try {
      const usuarioId = Number(req.params.id);

      if (
        !Number.isInteger(usuarioId) ||
        usuarioId <= 0
      ) {
        return res.status(400).json({
          error: "El ID del usuario no es válido"
        });
      }

      const {
        cedula,
        nombreCompleto,
        dependenciaId,
        rol,
        estado,
        password
      } = req.body;

      const cedulaLimpia =
        String(cedula || "").trim();

      const nombreLimpio =
        String(nombreCompleto || "").trim();

      let email;
      try { email = normalizarEmail(req.body.email); } catch(e) { return res.status(400).json({ error:e.message }); }

      const rolNormalizado =
        normalizarRol(rol);

      const estadoNormalizado =
        normalizarEstado(estado);

      const motivoLimpio = String(
        req.body.motivoCambio ||
        req.body.motivo ||
        ""
      ).trim();

      if (
        !cedulaLimpia ||
        !nombreLimpio ||
        !dependenciaId ||
        !rolNormalizado ||
        !estadoNormalizado
      ) {
        return res.status(400).json({
          error:
            "Cédula, nombre, dependencia, rol y estado son obligatorios"
        });
      }

      if (!ROLES_VALIDOS.includes(rolNormalizado)) {
        return res.status(400).json({
          error: "El rol indicado no es válido"
        });
      }


      if (!ESTADOS_VALIDOS.includes(estadoNormalizado)) {
        return res.status(400).json({
          error: "El estado indicado no es válido"
        });
      }

      const passwordLimpia =
        String(password || "").trim();

      if (
        passwordLimpia &&
        passwordLimpia.length < 8
      ) {
        return res.status(400).json({
          error:
            "La contraseña debe tener al menos 8 caracteres"
        });
      }

      await cliente.query("BEGIN");
      await cliente.query("SELECT pg_advisory_xact_lock(220016)");

      const usuarioActual = await cliente.query(
        `
          SELECT
            id,
            cedula,
            nombre_completo,
            dependencia_id,
            (
              SELECT nombre
              FROM dependencias
              WHERE id = usuarios.dependencia_id
            ) AS dependencia_nombre,
            rol,
            estado
          FROM usuarios
          WHERE id = $1
          FOR UPDATE
        `,
        [usuarioId]
      );

      if (usuarioActual.rowCount === 0) {
        await cliente.query("ROLLBACK");

        return res.status(404).json({
          error: "El usuario no existe"
        });
      }

      const objetivo = usuarioActual.rows[0];
      if (objetivo.rol === "ADMINISTRADOR" && objetivo.estado === "ACTIVO" && (estadoNormalizado === "INACTIVO" || (typeof rolNormalizado !== "undefined" && rolNormalizado !== "ADMINISTRADOR"))) {
        const admins = await cliente.query("SELECT count(*)::int n FROM usuarios WHERE rol='ADMINISTRADOR' AND estado='ACTIVO'");
        if (admins.rows[0].n <= 1) { await cliente.query("ROLLBACK"); return res.status(409).json({error:"Debe conservar al menos un administrador activo."}); }
      }




      if (
        Number(req.usuario.id) === usuarioId &&
        (
          estadoNormalizado !== "ACTIVO" ||
          rolNormalizado !== objetivo.rol
        )
      ) {
        await cliente.query("ROLLBACK");

        return res.status(400).json({
          error:
            "No puede inactivar ni cambiar el rol de su propia cuenta"
        });
      }

      const dependencia = await cliente.query(
        `
          SELECT
            id,
            tipo,
            codigo,
            nombre,
            activa
          FROM dependencias
          WHERE id = $1
        `,
        [dependenciaId]
      );

      if (dependencia.rowCount === 0) {
        await cliente.query("ROLLBACK");

        return res.status(404).json({
          error: "La dependencia indicada no existe"
        });
      }

      if (!dependencia.rows[0].activa) {
        await cliente.query("ROLLBACK");

        return res.status(400).json({
          error:
            "No se puede asignar una dependencia inactiva"
        });
      }

      const nuevaDependencia =
        dependencia.rows[0];

      if (passwordLimpia && Number(req.usuario.id) === usuarioId) {
        await cliente.query("ROLLBACK");
        return res.status(400).json({ error:"Use el cambio de contraseña autenticado para su propia cuenta." });
      }
      const passwordHash = passwordLimpia
        ? await bcrypt.hash(passwordLimpia, 12)
        : null;

      const resultado = await cliente.query(
        `
          UPDATE usuarios
          SET
            email = CASE WHEN $9::boolean THEN $8::varchar ELSE email END,
            cedula = $1,
            nombre_completo = $2,
            dependencia_id = $3,
            rol = $4::varchar,
            estado = $5,
            password_hash =
              COALESCE($6, password_hash),
            debe_cambiar_password =
              CASE
                WHEN $6 IS NOT NULL OR rol IS DISTINCT FROM $4::varchar
                  THEN TRUE
                ELSE debe_cambiar_password
              END
          WHERE id = $7
          RETURNING
            id,
            cedula,
            nombre_completo,
            dependencia_id,
            rol,
            estado,
            debe_cambiar_password,
            created_at,
            updated_at
        `,
        [
          cedulaLimpia,
          nombreLimpio,
          dependenciaId,
          rolNormalizado,
          estadoNormalizado,
          passwordHash,
          usuarioId, email, Object.hasOwn(req.body, "email")
        ]
      );

      if (Object.hasOwn(req.body, "email")) {
        await registrarHistorialUsuario(cliente, {usuarioId,usuarioCedula:cedulaLimpia,usuarioNombre:nombreLimpio,tipoCambio:"MODIFICACION",campoModificado:"email",valorNuevo:email,motivo:motivoLimpio||"Actualización de correo",realizadoPor:req.usuario});
      }
      if (passwordHash || Object.hasOwn(req.body,"email") || estadoNormalizado === "INACTIVO" || objetivo.rol !== rolNormalizado) await cliente.query("UPDATE recuperacion_password_tokens SET revoked_at=now() WHERE usuario_id=$1 AND used_at IS NULL AND revoked_at IS NULL",[usuarioId]);
      const usuarioActualizado =
        resultado.rows[0];

      const cedulaCambio =
        objetivo.cedula !== cedulaLimpia;

      const nombreCambio =
        objetivo.nombre_completo !== nombreLimpio;

      if (cedulaCambio || nombreCambio) {
        const campos = [];

        if (cedulaCambio) {
          campos.push("cedula");
        }

        if (nombreCambio) {
          campos.push("nombre_completo");
        }

        await registrarHistorialUsuario(
          cliente,
          {
            usuarioId,
            usuarioCedula:
              usuarioActualizado.cedula,
            usuarioNombre:
              usuarioActualizado.nombre_completo,
            tipoCambio: "MODIFICACION",
            campoModificado:
              campos.join(","),
            valorAnterior:
              `${objetivo.cedula} | ` +
              `${objetivo.nombre_completo}`,
            valorNuevo:
              `${usuarioActualizado.cedula} | ` +
              `${usuarioActualizado.nombre_completo}`,
            motivo:
              motivoLimpio ||
              "Actualización de datos personales",
            realizadoPor: req.usuario,
            detalles: {
              anterior: {
                cedula: objetivo.cedula,
                nombreCompleto:
                  objetivo.nombre_completo
              },
              nuevo: {
                cedula:
                  usuarioActualizado.cedula,
                nombreCompleto:
                  usuarioActualizado.nombre_completo
              }
            }
          }
        );
      }

      if (
        Number(objetivo.dependencia_id) !==
        Number(nuevaDependencia.id)
      ) {
        await registrarHistorialUsuario(
          cliente,
          {
            usuarioId,
            usuarioCedula:
              usuarioActualizado.cedula,
            usuarioNombre:
              usuarioActualizado.nombre_completo,
            tipoCambio: "TRASLADO",
            campoModificado:
              "dependencia_id",
            valorAnterior:
              objetivo.dependencia_nombre ||
              String(objetivo.dependencia_id),
            valorNuevo:
              nuevaDependencia.nombre,
            dependenciaAnteriorId:
              objetivo.dependencia_id,
            dependenciaNuevaId:
              nuevaDependencia.id,
            motivo:
              motivoLimpio ||
              "Traslado realizado desde gestión de usuarios",
            realizadoPor: req.usuario,
            detalles: {
              dependenciaAnterior: {
                id: objetivo.dependencia_id,
                nombre:
                  objetivo.dependencia_nombre
              },
              dependenciaNueva: {
                id: nuevaDependencia.id,
                tipo: nuevaDependencia.tipo,
                codigo:
                  nuevaDependencia.codigo,
                nombre:
                  nuevaDependencia.nombre
              }
            }
          }
        );
      }

      if (objetivo.rol !== rolNormalizado) {
        await registrarHistorialUsuario(
          cliente,
          {
            usuarioId,
            usuarioCedula:
              usuarioActualizado.cedula,
            usuarioNombre:
              usuarioActualizado.nombre_completo,
            tipoCambio: "CAMBIO_ROL",
            campoModificado: "rol",
            valorAnterior: objetivo.rol,
            valorNuevo: rolNormalizado,
            motivo:
              motivoLimpio ||
              "Cambio de rol desde gestión de usuarios",
            realizadoPor: req.usuario
          }
        );
      }

      if (objetivo.estado !== estadoNormalizado) {
        await registrarHistorialUsuario(
          cliente,
          {
            usuarioId,
            usuarioCedula:
              usuarioActualizado.cedula,
            usuarioNombre:
              usuarioActualizado.nombre_completo,
            tipoCambio: "CAMBIO_ESTADO",
            campoModificado: "estado",
            valorAnterior: objetivo.estado,
            valorNuevo: estadoNormalizado,
            motivo:
              motivoLimpio ||
              "Cambio de estado desde gestión de usuarios",
            realizadoPor: req.usuario
          }
        );
      }

      if (passwordHash) {
        await registrarHistorialUsuario(
          cliente,
          {
            usuarioId,
            usuarioCedula:
              usuarioActualizado.cedula,
            usuarioNombre:
              usuarioActualizado.nombre_completo,
            tipoCambio:
              "RESTABLECIMIENTO_PASSWORD",
            campoModificado:
              "password_hash",
            valorAnterior: null,
            valorNuevo: null,
            motivo:
              motivoLimpio ||
              "Restablecimiento administrativo de contraseña",
            realizadoPor: req.usuario,
            detalles: {
              passwordAlmacenadaEnHistorial: false,
              debeCambiarPassword:
                usuarioActualizado
                  .debe_cambiar_password
            }
          }
        );
      }

      if (estadoNormalizado === "INACTIVO" || passwordHash || objetivo.rol !== rolNormalizado) {
        await cliente.query(
          `
            DELETE FROM sesiones
            WHERE sess->'usuario'->>'id' = $1::text
          `,
          [String(usuarioId)]
        );
      }

      await cliente.query("COMMIT");

      res.status(200).json({
        mensaje:
          "Usuario actualizado correctamente",
        usuario: usuarioActualizado
      });
    } catch (error) {
      await cliente.query("ROLLBACK");

      console.error(
        "Error al actualizar usuario:",
        error
      );

      if (error.code === "23505") {
        return res.status(409).json({
          error:
            "Ya existe un usuario con esa cédula"
        });
      }

      res.status(500).json({
        error:
          "No fue posible actualizar el usuario"
      });
    } finally {
      cliente.release();
    }
  }
);

/*
 * PATCH /api/usuarios/:id/estado
 * Activa o inactiva una cuenta.
 */
router.patch(
  "/:id/estado",
  requerirRol("ADMINISTRADOR"),
  async (req, res) => {
    const cliente = await pool.connect();

    try {
      const usuarioId = Number(req.params.id);

      const estadoNormalizado =
        normalizarEstado(req.body.estado);

      const motivoLimpio = String(
        req.body.motivoCambio ||
        req.body.motivo ||
        ""
      ).trim();

      if (
        !Number.isInteger(usuarioId) ||
        usuarioId <= 0
      ) {
        return res.status(400).json({
          error: "El ID del usuario no es válido"
        });
      }

      if (!ESTADOS_VALIDOS.includes(estadoNormalizado)) {
        return res.status(400).json({
          error: "El estado indicado no es válido"
        });
      }

      if (
        Number(req.usuario.id) === usuarioId &&
        estadoNormalizado === "INACTIVO"
      ) {
        return res.status(400).json({
          error:
            "No puede inactivar su propia cuenta"
        });
      }

      await cliente.query("BEGIN");
      await cliente.query("SELECT pg_advisory_xact_lock(220016)");

      const usuarioActual = await cliente.query(
        `
          SELECT
            id,
            cedula,
            nombre_completo,
            dependencia_id,
            rol,
            estado
          FROM usuarios
          WHERE id = $1
          FOR UPDATE
        `,
        [usuarioId]
      );

      if (usuarioActual.rowCount === 0) {
        await cliente.query("ROLLBACK");

        return res.status(404).json({
          error: "El usuario no existe"
        });
      }

      const objetivo = usuarioActual.rows[0];
      if (objetivo.rol === "ADMINISTRADOR" && objetivo.estado === "ACTIVO" && (estadoNormalizado === "INACTIVO" || (typeof rolNormalizado !== "undefined" && rolNormalizado !== "ADMINISTRADOR"))) {
        const admins = await cliente.query("SELECT count(*)::int n FROM usuarios WHERE rol='ADMINISTRADOR' AND estado='ACTIVO'");
        if (admins.rows[0].n <= 1) { await cliente.query("ROLLBACK"); return res.status(409).json({error:"Debe conservar al menos un administrador activo."}); }
      }




      const resultado = await cliente.query(
        `
          UPDATE usuarios
          SET estado = $1
          WHERE id = $2
          RETURNING
            id,
            cedula,
            nombre_completo,
            dependencia_id,
            rol,
            estado,
            updated_at
        `,
        [
          estadoNormalizado,
          usuarioId
        ]
      );

      const usuarioActualizado =
        resultado.rows[0];

      if (objetivo.estado !== estadoNormalizado) {
        await registrarHistorialUsuario(
          cliente,
          {
            usuarioId,
            usuarioCedula:
              usuarioActualizado.cedula,
            usuarioNombre:
              usuarioActualizado.nombre_completo,
            tipoCambio: "CAMBIO_ESTADO",
            campoModificado: "estado",
            valorAnterior: objetivo.estado,
            valorNuevo: estadoNormalizado,
            motivo:
              motivoLimpio ||
              (
                estadoNormalizado === "ACTIVO"
                  ? "Reactivación de la cuenta"
                  : "Inactivación de la cuenta"
              ),
            realizadoPor: req.usuario,
            detalles: {
              rol: objetivo.rol,
              dependenciaId:
                objetivo.dependencia_id
            }
          }
        );
      }

      if (estadoNormalizado === "INACTIVO") {
        await cliente.query("UPDATE recuperacion_password_tokens SET revoked_at=now() WHERE usuario_id=$1 AND used_at IS NULL AND revoked_at IS NULL",[usuarioId]);
        await cliente.query(
          `
            DELETE FROM sesiones
            WHERE sess->'usuario'->>'id' = $1::text
          `,
          [String(usuarioId)]
        );
      }

      await cliente.query("COMMIT");

      res.status(200).json({
        mensaje:
          estadoNormalizado === "ACTIVO"
            ? "Usuario reactivado correctamente"
            : "Usuario inactivado correctamente",
        usuario: usuarioActualizado
      });
    } catch (error) {
      await cliente.query("ROLLBACK");

      console.error(
        "Error al cambiar el estado del usuario:",
        error
      );

      res.status(500).json({
        error:
          "No fue posible cambiar el estado del usuario"
      });
    } finally {
      cliente.release();
    }
  }
);

/*
 * DELETE /api/usuarios/:id
 * Elimina la cuenta operativa y conserva nombre y
 * cédula en tickets, comentarios e historial.
 */
router.delete(
  "/:id",
  requerirRol("ADMINISTRADOR"),
  async (req, res) => {
    const cliente = await pool.connect();

    try {
      const usuarioId = Number(req.params.id);

      const motivoLimpio = String(
        req.body?.motivoCambio ||
        req.body?.motivo ||
        ""
      ).trim();

      if (
        !Number.isInteger(usuarioId) ||
        usuarioId <= 0
      ) {
        return res.status(400).json({
          error: "El ID del usuario no es válido"
        });
      }

      if (Number(req.usuario.id) === usuarioId) {
        return res.status(400).json({
          error:
            "No puede eliminar su propia cuenta"
        });
      }

      await cliente.query("BEGIN");
      await cliente.query("SELECT pg_advisory_xact_lock(220016)");

      const usuarioResultado = await cliente.query(
        `
          SELECT
            id,
            cedula,
            nombre_completo,
            dependencia_id,
            rol,
            estado
          FROM usuarios
          WHERE id = $1
          FOR UPDATE
        `,
        [usuarioId]
      );

      if (usuarioResultado.rowCount === 0) {
        await cliente.query("ROLLBACK");

        return res.status(404).json({
          error: "El usuario no existe"
        });
      }

      const usuario =
        usuarioResultado.rows[0];



      if (usuario.rol === "ADMINISTRADOR" && usuario.estado === "ACTIVO") {
        const admins=await cliente.query("SELECT count(*)::int n FROM usuarios WHERE rol='ADMINISTRADOR' AND estado='ACTIVO'");
        if(admins.rows[0].n<=1){await cliente.query("ROLLBACK");return res.status(409).json({error:"Debe conservar al menos un administrador activo."});}
      }
      const creados = await cliente.query(
        `
          UPDATE tickets
          SET
            usuario_creador_nombre_historico =
              COALESCE(
                usuario_creador_nombre_historico,
                $1
              ),
            usuario_creador_cedula_historica =
              COALESCE(
                usuario_creador_cedula_historica,
                $2
              )
          WHERE usuario_creador_id = $3
        `,
        [
          usuario.nombre_completo,
          usuario.cedula,
          usuarioId
        ]
      );

      const respondidos = await cliente.query(
        `
          UPDATE tickets
          SET
            soporte_responsable_nombre_historico =
              COALESCE(
                soporte_responsable_nombre_historico,
                $1
              ),
            soporte_responsable_cedula_historica =
              COALESCE(
                soporte_responsable_cedula_historica,
                $2
              )
          WHERE soporte_responsable_id = $3
        `,
        [
          usuario.nombre_completo,
          usuario.cedula,
          usuarioId
        ]
      );

      const conformados = await cliente.query(
        `
          UPDATE tickets
          SET
            usuario_conforme_nombre_historico =
              COALESCE(
                usuario_conforme_nombre_historico,
                $1
              ),
            usuario_conforme_cedula_historica =
              COALESCE(
                usuario_conforme_cedula_historica,
                $2
              )
          WHERE usuario_conforme_id = $3
        `,
        [
          usuario.nombre_completo,
          usuario.cedula,
          usuarioId
        ]
      );

      const comentarios = await cliente.query(
        `
          UPDATE ticket_comentarios
          SET
            usuario_nombre_historico =
              COALESCE(
                usuario_nombre_historico,
                $1
              ),
            usuario_cedula_historica =
              COALESCE(
                usuario_cedula_historica,
                $2
              )
          WHERE usuario_id = $3
        `,
        [
          usuario.nombre_completo,
          usuario.cedula,
          usuarioId
        ]
      );

      const movimientos = await cliente.query(
        `
          UPDATE ticket_historial
          SET
            usuario_nombre_historico =
              COALESCE(
                usuario_nombre_historico,
                $1
              ),
            usuario_cedula_historica =
              COALESCE(
                usuario_cedula_historica,
                $2
              )
          WHERE usuario_id = $3
        `,
        [
          usuario.nombre_completo,
          usuario.cedula,
          usuarioId
        ]
      );

      await registrarHistorialUsuario(
        cliente,
        {
          usuarioId,
          usuarioCedula: usuario.cedula,
          usuarioNombre:
            usuario.nombre_completo,
          tipoCambio: "ELIMINACION",
          campoModificado: "cuenta",
          valorAnterior:
            `${usuario.rol} | ${usuario.estado}`,
          valorNuevo: "CUENTA ELIMINADA",
          dependenciaAnteriorId:
            usuario.dependencia_id,
          motivo:
            motivoLimpio ||
            "Eliminación administrativa de la cuenta",
          realizadoPor: req.usuario,
          detalles: {
            rol: usuario.rol,
            estado: usuario.estado,
            dependenciaId:
              usuario.dependencia_id,
            registrosConservados: {
              ticketsCreados:
                creados.rowCount,
              ticketsRespondidos:
                respondidos.rowCount,
              ticketsFinalizados:
                conformados.rowCount,
              comentarios:
                comentarios.rowCount,
              movimientos:
                movimientos.rowCount
            },
            passwordAlmacenadaEnHistorial:
              false
          }
        }
      );

      await cliente.query(
        `
          DELETE FROM sesiones
          WHERE sess->'usuario'->>'id' = $1::text
        `,
        [String(usuarioId)]
      );

      await cliente.query(
        `
          DELETE FROM usuarios
          WHERE id = $1
        `,
        [usuarioId]
      );

      await cliente.query("COMMIT");

      res.status(200).json({
        mensaje:
          "Cuenta eliminada. El historial fue conservado.",
        usuarioEliminado: {
          id: usuario.id,
          cedula: usuario.cedula,
          nombreCompleto:
            usuario.nombre_completo
        },
        registrosConservados: {
          ticketsCreados: creados.rowCount,
          ticketsRespondidos:
            respondidos.rowCount,
          ticketsFinalizados:
            conformados.rowCount,
          comentarios: comentarios.rowCount,
          movimientos: movimientos.rowCount
        }
      });
    } catch (error) {
      await cliente.query("ROLLBACK");

      console.error(
        "Error al eliminar usuario:",
        error
      );

      res.status(500).json({
        error:
          "No fue posible eliminar el usuario"
      });
    } finally {
      cliente.release();
    }
  }
);


/*
 * GET /api/usuarios/historial
 *
 * Consulta el historial mediante:
 *   ?usuarioId=123
 *   ?cedula=1234567
 *
 * La búsqueda por cédula funciona incluso después
 * de eliminar la cuenta operativa.
 */
router.get(
  "/historial",
  requerirRol("ADMINISTRADOR"),
  async (req, res) => {
    try {
      const usuarioIdTexto =
        String(req.query.usuarioId || "").trim();

      const cedula =
        String(req.query.cedula || "").trim();

      let condicion;
      let parametro;

      if (usuarioIdTexto) {
        const usuarioId = Number(usuarioIdTexto);

        if (
          !Number.isInteger(usuarioId) ||
          usuarioId <= 0
        ) {
          return res.status(400).json({
            error:
              "El ID del usuario no es válido"
          });
        }

        condicion = "h.usuario_id = $1";
        parametro = usuarioId;
      } else if (cedula) {
        condicion =
          "h.usuario_cedula_historica = $1";
        parametro = cedula;
      } else {
        return res.status(400).json({
          error:
            "Debe indicar usuarioId o cédula"
        });
      }

      const resultado = await pool.query(
        `
          SELECT
            h.id,
            h.usuario_id,
            h.usuario_cedula_historica,
            h.usuario_nombre_historico,
            h.tipo_cambio,
            h.campo_modificado,
            h.valor_anterior,
            h.valor_nuevo,
            h.dependencia_anterior_id,
            da.nombre
              AS dependencia_anterior,
            h.dependencia_nueva_id,
            dn.nombre
              AS dependencia_nueva,
            h.motivo,
            h.realizado_por_id,
            h.realizado_por_nombre_historico,
            h.realizado_por_cedula_historica,
            h.detalles,
            h.created_at
          FROM usuario_historial_cambios h
          LEFT JOIN dependencias da
            ON da.id =
              h.dependencia_anterior_id
          LEFT JOIN dependencias dn
            ON dn.id =
              h.dependencia_nueva_id
          WHERE ${condicion}
          ORDER BY
            h.created_at DESC,
            h.id DESC
        `,
        [parametro]
      );

      res.status(200).json({
        total: resultado.rowCount,
        historial: resultado.rows
      });
    } catch (error) {
      console.error(
        "Error al consultar historial de usuario:",
        error
      );

      res.status(500).json({
        error:
          "No fue posible consultar el historial del usuario"
      });
    }
  }
);


export default router;
