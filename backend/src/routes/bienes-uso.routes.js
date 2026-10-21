import { Router } from "express";
import { cargarUsuarioVigente, exigirPasswordVigente, exigirUsuarioSucursal } from '../middleware/usuario-sucursal.middleware.js';
import pool from "../config/database.js";
import gestionBienes from './bienes-uso-gestion.routes.js';

const router = Router();

const TIPOS_EQUIPO_PERMITIDOS = [
  "CPU",
  "Computadora de escritorio",
  "Cámaras de circuito cerrado",
  "Notebook",
  "Impresora",
  "Monitor",
  "Router",
  "Teléfono IP",
  "Otro"
];

router.use(cargarUsuarioVigente, exigirPasswordVigente);
router.use((req,res,next) => {
  res.set('Cache-Control','private, no-store');
  return req.usuario.rol === 'ADMINISTRADOR' ? next() : exigirUsuarioSucursal(req,res,next);
});
router.use(gestionBienes);

function limpiarTexto(valor) {
  return String(valor ?? "").trim();
}

/*
 * GET /api/bienes-uso
 * Los usuarios consultan solamente los bienes de su dependencia.
 * Soporte y administradores pueden consultar el inventario completo.
 */
router.get("/", async (req, res) => {
  try {
    const esSoporte = [
      "ADMINISTRADOR"
    ].includes(req.usuario.rol);

    const parametros = [];
    let filtro = "WHERE bu.activo = TRUE";
    if (esSoporte) {
      const estado = req.query.estado || 'activos';
      if (!['activos','bajas','todos'].includes(estado)) return res.status(400).json({error:'Estado inválido.'});
      filtro = estado === 'todos' ? 'WHERE TRUE' : 'WHERE bu.activo = ' + (estado === 'activos' ? 'TRUE' : 'FALSE');
      if (req.query.dependenciaId) {
        if (!/^[1-9]\d{0,17}$/.test(req.query.dependenciaId)) return res.status(400).json({error:'Sucursal inválida.'});
        parametros.push(req.query.dependenciaId);
        filtro += ' AND bu.dependencia_id = $1';
      }
    }

    if (!esSoporte) {
      parametros.push(req.usuario.dependenciaId);
      filtro += ` AND bu.dependencia_id = $1`;
    }

    const resultado = await pool.query(
      `
        SELECT
          bu.id,
          bu.dependencia_id,
          d.tipo AS tipo_dependencia,
          d.codigo AS codigo_dependencia,
          d.nombre AS dependencia,
          bu.codigo,
          bu.tipo_equipo,
          bu.descripcion,
          bu.observacion,
          bu.registrado_por_id,
          u.cedula AS registrado_por_cedula,
          u.nombre_completo AS registrado_por,
          bu.activo,
          bu.created_at,
          bu.updated_at
        FROM bienes_uso bu
        INNER JOIN dependencias d
          ON d.id = bu.dependencia_id
        LEFT JOIN usuarios u
          ON u.id = bu.registrado_por_id
        ${filtro}
        ORDER BY
          bu.tipo_equipo ASC,
          bu.codigo ASC
      `,
      parametros
    );

    res.status(200).json({
      total: resultado.rowCount,
      bienes: resultado.rows
    });
  } catch (error) {
    console.error(
      "Error al consultar bienes de uso:",
      error
    );

    res.status(500).json({
      error: "No fue posible consultar los bienes de uso"
    });
  }
});

/*
 * POST /api/bienes-uso
 * Registra el equipo en la dependencia del usuario autenticado.
 */
router.post(
  "/",
  exigirUsuarioSucursal,
  async (req, res) => {
    try {
      const codigo = limpiarTexto(req.body.codigo);
      const tipoEquipo = limpiarTexto(
        req.body.tipoEquipo
      );
      const descripcion = limpiarTexto(
        req.body.descripcion
      );
      const observacion = limpiarTexto(
        req.body.observacion
      );

      if (!req.usuario.dependenciaId) {
        return res.status(400).json({
          error:
            "El usuario no tiene una dependencia asignada"
        });
      }

      if (!codigo || !tipoEquipo || !descripcion) {
        return res.status(400).json({
          error:
            "Código, tipo de equipo y descripción son obligatorios"
        });
      }

      if (codigo.length > 80) {
        return res.status(400).json({
          error:
            "El código no puede superar 80 caracteres"
        });
      }

      if (descripcion.length > 200) {
        return res.status(400).json({
          error:
            "La descripción no puede superar 200 caracteres"
        });
      }

      if (!TIPOS_EQUIPO_PERMITIDOS.includes(tipoEquipo)) {
        return res.status(400).json({
          error: "El tipo de equipo no es válido"
        });
      }

      const resultado = await pool.query(
        `
          INSERT INTO bienes_uso (
            dependencia_id,
            codigo,
            tipo_equipo,
            descripcion,
            observacion,
            registrado_por_id
          )
          VALUES ($1, $2, $3, $4, $5, $6)
          RETURNING
            id,
            dependencia_id,
            codigo,
            tipo_equipo,
            descripcion,
            observacion,
            registrado_por_id,
            activo,
            created_at,
            updated_at
        `,
        [
          req.usuario.dependenciaId,
          codigo,
          tipoEquipo,
          descripcion,
          observacion || null,
          req.usuario.id
        ]
      );

      res.status(201).json({
        mensaje: "Bien de uso registrado correctamente",
        bien: resultado.rows[0]
      });
    } catch (error) {
      console.error(
        "Error al registrar bien de uso:",
        error
      );

      if (error.code === "23505") {
        return res.status(409).json({
          error:
            "Este código de bien de uso ya está registrado"
        });
      }

      res.status(500).json({
        error: "No fue posible registrar el bien de uso"
      });
    }
  }
);

export default router;
