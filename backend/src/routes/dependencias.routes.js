import { Router } from "express";
import {
  requerirAutenticacion,
  requerirRol,
  requerirPasswordActualizada
} from "../middleware/auth.middleware.js";
import pool from "../config/database.js";

const router = Router();

router.use(
  requerirAutenticacion,
  requerirPasswordActualizada
);

/*
 * GET /api/dependencias
 * Lista todas las dependencias registradas.
 */
router.get("/", requerirAutenticacion, async (req, res) => {
  try {
    const resultado = await pool.query(`
      SELECT
        id,
        tipo,
        codigo,
        nombre,
        activa,
        created_at,
        updated_at
      FROM dependencias
      ORDER BY
        tipo ASC,
        nombre ASC
    `);

    res.status(200).json({
      total: resultado.rowCount,
      dependencias: resultado.rows
    });
  } catch (error) {
    console.error(
      "Error al consultar dependencias:",
      error
    );

    res.status(500).json({
      error: "No fue posible consultar las dependencias"
    });
  }
});

/*
 * POST /api/dependencias
 * Crea una nueva dependencia.
 */
router.post("/", requerirRol("ADMINISTRADOR"), async (req, res) => {
  try {
    const {
      tipo,
      codigo,
      nombre
    } = req.body;

    if (!tipo || !nombre) {
      return res.status(400).json({
        error: "El tipo y el nombre son obligatorios"
      });
    }

    if (
      !["Sucursal", "Oficina Central"].includes(tipo)
    ) {
      return res.status(400).json({
        error: "El tipo de dependencia no es válido"
      });
    }

    const resultado = await pool.query(
      `
        INSERT INTO dependencias (
          tipo,
          codigo,
          nombre
        )
        VALUES ($1, $2, $3)
        RETURNING
          id,
          tipo,
          codigo,
          nombre,
          activa,
          created_at,
          updated_at
      `,
      [
        tipo,
        codigo?.trim() || null,
        nombre.trim()
      ]
    );

    res.status(201).json({
      mensaje: "Dependencia creada correctamente",
      dependencia: resultado.rows[0]
    });
  } catch (error) {
    console.error(
      "Error al crear dependencia:",
      error
    );

    if (error.code === "23505") {
      return res.status(409).json({
        error: "La dependencia ya existe"
      });
    }

    res.status(500).json({
      error: "No fue posible crear la dependencia"
    });
  }
});

export default router;
