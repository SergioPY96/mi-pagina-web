import { cargarUsuarioVigente } from '../middleware/usuario-sucursal.middleware.js';
import { Router } from "express";
import bcrypt from "bcrypt";
import pool from "../config/database.js";
import {
  requerirAutenticacion
} from "../middleware/auth.middleware.js";

const router = Router();

/*
 * POST /api/auth/login
 * Valida las credenciales del usuario.
 */
router.post("/login", async (req, res) => {
  try {
    const {
      cedula,
      password
    } = req.body;

    const cedulaLimpia =
      String(cedula || "").trim();

    const passwordLimpia =
      String(password || "");

    if (!cedulaLimpia || !passwordLimpia) {
      return res.status(400).json({
        error:
          "La cédula y la contraseña son obligatorias"
      });
    }

    const resultado = await pool.query(
      `
        SELECT
          u.id,
          u.cedula,
          u.nombre_completo,
          u.dependencia_id,
          u.rol,
          u.estado,
          u.password_hash,
          u.debe_cambiar_password,
          d.tipo AS tipo_dependencia,
          d.codigo AS codigo_dependencia,
          d.nombre AS dependencia
        FROM usuarios u
        LEFT JOIN dependencias d
          ON d.id = u.dependencia_id
        WHERE u.cedula = $1
        LIMIT 1
      `,
      [cedulaLimpia]
    );

    if (resultado.rowCount === 0) {
      return res.status(401).json({
        error:
          "Usuario o contraseña incorrectos"
      });
    }

    const usuario = resultado.rows[0];

    if (usuario.estado !== "ACTIVO") {
      return res.status(403).json({
        error:
          "El usuario se encuentra inactivo"
      });
    }

    if (!usuario.password_hash) {
      return res.status(401).json({
        error:
          "Usuario o contraseña incorrectos"
      });
    }

    const passwordCorrecta =
      await bcrypt.compare(
        passwordLimpia,
        usuario.password_hash
      );

    if (!passwordCorrecta) {
      return res.status(401).json({
        error:
          "Usuario o contraseña incorrectos"
      });
    }

            const usuarioSesion = {
      id: usuario.id,
      cedula: usuario.cedula,
      nombreCompleto:
        usuario.nombre_completo,
      dependenciaId:
        usuario.dependencia_id,
      tipoDependencia:
        usuario.tipo_dependencia,
      codigoDependencia:
        usuario.codigo_dependencia,
      dependencia:
        usuario.dependencia,
      rol: usuario.rol,
      estado: usuario.estado,
      debeCambiarPassword:
        usuario.debe_cambiar_password
    };

    req.session.usuario = usuarioSesion;

    await new Promise((resolve, reject) => {
      req.session.save(error => {
        if (error) {
          reject(error);
          return;
        }

        resolve();
      });
    });

    res.status(200).json({
      mensaje: "Credenciales válidas",
      usuario: usuarioSesion
    });
  } catch (error) {
    console.error(
      "Error durante el inicio de sesión:",
      error
    );

    res.status(500).json({
      error: "No fue posible iniciar sesión"
    });
  }
});
router.get("/me", cargarUsuarioVigente, async (req, res, next) => {
  try {
    await new Promise((resolve, reject) => req.session.save(error => error ? reject(error) : resolve()));
    res.set('Cache-Control', 'no-store');
    res.status(200).json({ autenticado: true, usuario: req.usuario });
  } catch (error) { next(error); }
});

router.post("/logout", (req, res) => {
  if (!req.session) {
    return res.status(200).json({
      mensaje: "Sesión cerrada correctamente"
    });
  }

  req.session.destroy(error => {
    if (error) {
      console.error(
        "Error al cerrar la sesión:",
        error
      );

      return res.status(500).json({
        error: "No fue posible cerrar la sesión"
      });
    }

    res.clearCookie("lpsoporte.sid", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax"
    });

    res.status(200).json({
      mensaje: "Sesión cerrada correctamente"
    });
  });
});

/*
 * PATCH /api/auth/cambiar-password
 * Permite al usuario autenticado cambiar su contraseña.
 */
router.patch(
  "/cambiar-password",
  requerirAutenticacion,
  async (req, res) => {
    try {
      const passwordActual = String(
        req.body.passwordActual ?? ""
      );

      const passwordNueva = String(
        req.body.passwordNueva ?? ""
      );

      if (!passwordActual || !passwordNueva) {
        return res.status(400).json({
          error:
            "La contraseña actual y la nueva son obligatorias"
        });
      }

      if (passwordNueva.length < 10) {
        return res.status(400).json({
          error:
            "La nueva contraseña debe tener al menos 10 caracteres"
        });
      }

      if (passwordActual === passwordNueva) {
        return res.status(400).json({
          error:
            "La nueva contraseña debe ser diferente a la actual"
        });
      }

      const resultadoUsuario = await pool.query(
        `
          SELECT
            id,
            password_hash
          FROM usuarios
          WHERE id = $1
            AND estado = 'ACTIVO'
        `,
        [req.usuario.id]
      );

      if (resultadoUsuario.rowCount === 0) {
        return res.status(404).json({
          error: "Usuario no encontrado"
        });
      }

      const passwordValida = await bcrypt.compare(
        passwordActual,
        resultadoUsuario.rows[0].password_hash
      );

      if (!passwordValida) {
        return res.status(401).json({
          error: "La contraseña actual es incorrecta"
        });
      }

      const nuevoHash = await bcrypt.hash(
        passwordNueva,
        12
      );

      await pool.query(
        `
          WITH cambio AS (
            UPDATE usuarios SET password_hash=$1,debe_cambiar_password=false
            WHERE id=$2 RETURNING id
          )
          UPDATE recuperacion_password_tokens SET revoked_at=now()
          WHERE usuario_id IN (SELECT id FROM cambio) AND used_at IS NULL AND revoked_at IS NULL
        `,
        [
          nuevoHash,
          req.usuario.id
        ]
      );

      req.session.usuario.debeCambiarPassword = false;
      req.usuario.debeCambiarPassword = false;

      await new Promise((resolve, reject) => {
        req.session.save(error => {
          if (error) {
            reject(error);
            return;
          }

          resolve();
        });
      });

      res.status(200).json({
        mensaje: "Contraseña actualizada correctamente",
        debeCambiarPassword: false
      });
    } catch (error) {
      console.error(
        "Error al cambiar la contraseña:",
        error
      );

      res.status(500).json({
        error:
          "No fue posible actualizar la contraseña"
      });
    }
  }
);

export default router;
