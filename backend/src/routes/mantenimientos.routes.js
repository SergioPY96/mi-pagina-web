import { Router } from "express";
import pool from "../config/database.js";
import {
  requerirAutenticacion,
  requerirPasswordActualizada,
  requerirRol
} from "../middleware/auth.middleware.js";

const router = Router();
const TIPOS_EQUIPO = ["CPU", "Impresora", "Notebook"];
const TIPOS_MANTENIMIENTO = ["Preventivo", "Correctivo"];
const ESTADOS_EQUIPO = [
  "Operativo",
  "Operativo con observaciones",
  "Fuera de servicio"
];

router.use(
  requerirAutenticacion,
  requerirPasswordActualizada,
  requerirRol("SOPORTE_IT", "ADMINISTRADOR")
);

function texto(valor) {
  return String(valor ?? "").trim();
}

function idValido(valor) {
  const id = Number(valor);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function validar(body) {
  const datos = {
    bienUsoId: idValido(body.bienUsoId),
    tipoMantenimiento: texto(body.tipoMantenimiento),
    fechaMantenimiento: texto(body.fechaMantenimiento),
    tareasRealizadas: texto(body.tareasRealizadas),
    resultado: texto(body.resultado),
    estadoEquipo: texto(body.estadoEquipo),
    proximoMantenimiento: texto(body.proximoMantenimiento) || null,
    observaciones: texto(body.observaciones) || null
  };

  if (
    !datos.bienUsoId ||
    !datos.fechaMantenimiento ||
    !datos.tareasRealizadas ||
    !datos.resultado
  ) {
    return { error: "Complete todos los campos obligatorios" };
  }
  if (!TIPOS_MANTENIMIENTO.includes(datos.tipoMantenimiento)) {
    return { error: "El tipo de mantenimiento no es válido" };
  }
  if (!ESTADOS_EQUIPO.includes(datos.estadoEquipo)) {
    return { error: "El estado del equipo no es válido" };
  }
  if (
    datos.proximoMantenimiento &&
    datos.proximoMantenimiento < datos.fechaMantenimiento
  ) {
    return {
      error: "El próximo mantenimiento no puede ser anterior al actual"
    };
  }
  return { datos };
}

const CONSULTA_BASE = `
  SELECT
    m.id,
    m.bien_uso_id,
    bu.codigo,
    bu.tipo_equipo,
    bu.descripcion,
    bu.dependencia_id,
    d.nombre AS dependencia,
    m.tipo_mantenimiento,
    m.fecha_mantenimiento,
    m.tareas_realizadas,
    m.resultado,
    m.estado_equipo,
    m.proximo_mantenimiento,
    m.observaciones,
    m.tecnico_responsable_id,
    COALESCE(u.nombre_completo, m.tecnico_nombre_historico) AS tecnico,
    m.created_at,
    m.updated_at
  FROM mantenimientos_equipos m
  INNER JOIN bienes_uso bu ON bu.id = m.bien_uso_id
  INNER JOIN dependencias d ON d.id = bu.dependencia_id
  LEFT JOIN usuarios u ON u.id = m.tecnico_responsable_id
`;

router.get("/", async (req, res) => {
  try {
    const resultado = await pool.query(
      `${CONSULTA_BASE} ORDER BY m.fecha_mantenimiento DESC, m.id DESC`
    );
    res.json({ total: resultado.rowCount, mantenimientos: resultado.rows });
  } catch (error) {
    console.error("Error al consultar mantenimientos:", error);
    res.status(500).json({ error: "No fue posible consultar los mantenimientos" });
  }
});

router.post("/", async (req, res) => {
  const validacion = validar(req.body);
  if (validacion.error) return res.status(400).json(validacion);

  const d = validacion.datos;
  try {
    const bien = await pool.query(
      `SELECT id, tipo_equipo FROM bienes_uso WHERE id = $1 AND activo = TRUE`,
      [d.bienUsoId]
    );
    if (!bien.rowCount) {
      return res.status(404).json({ error: "El equipo seleccionado no existe" });
    }
    if (!TIPOS_EQUIPO.includes(bien.rows[0].tipo_equipo)) {
      return res.status(400).json({
        error: "Solo se admiten CPU, impresoras y notebooks"
      });
    }

    const insertado = await pool.query(
      `
        INSERT INTO mantenimientos_equipos (
          bien_uso_id, tipo_mantenimiento, fecha_mantenimiento,
          tareas_realizadas, resultado, estado_equipo,
          proximo_mantenimiento, observaciones,
          tecnico_responsable_id, tecnico_nombre_historico
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
        RETURNING id
      `,
      [
        d.bienUsoId, d.tipoMantenimiento, d.fechaMantenimiento,
        d.tareasRealizadas, d.resultado, d.estadoEquipo,
        d.proximoMantenimiento, d.observaciones,
        req.usuario.id, req.usuario.nombreCompleto
      ]
    );
    const resultado = await pool.query(
      `${CONSULTA_BASE} WHERE m.id = $1`,
      [insertado.rows[0].id]
    );
    res.status(201).json({
      mensaje: "Mantenimiento registrado correctamente",
      mantenimiento: resultado.rows[0]
    });
  } catch (error) {
    console.error("Error al registrar mantenimiento:", error);
    res.status(500).json({ error: "No fue posible registrar el mantenimiento" });
  }
});

router.patch("/:id", async (req, res) => {
  const mantenimientoId = idValido(req.params.id);
  const validacion = validar(req.body);
  if (!mantenimientoId) return res.status(400).json({ error: "ID no válido" });
  if (validacion.error) return res.status(400).json(validacion);

  const d = validacion.datos;
  try {
    const bien = await pool.query(
      `SELECT tipo_equipo FROM bienes_uso WHERE id = $1 AND activo = TRUE`,
      [d.bienUsoId]
    );
    if (!bien.rowCount || !TIPOS_EQUIPO.includes(bien.rows[0].tipo_equipo)) {
      return res.status(400).json({ error: "El equipo seleccionado no es válido" });
    }
    const actualizado = await pool.query(
      `
        UPDATE mantenimientos_equipos SET
          bien_uso_id=$1, tipo_mantenimiento=$2, fecha_mantenimiento=$3,
          tareas_realizadas=$4, resultado=$5, estado_equipo=$6,
          proximo_mantenimiento=$7, observaciones=$8
        WHERE id=$9 RETURNING id
      `,
      [
        d.bienUsoId, d.tipoMantenimiento, d.fechaMantenimiento,
        d.tareasRealizadas, d.resultado, d.estadoEquipo,
        d.proximoMantenimiento, d.observaciones, mantenimientoId
      ]
    );
    if (!actualizado.rowCount) {
      return res.status(404).json({ error: "El mantenimiento no existe" });
    }
    const resultado = await pool.query(
      `${CONSULTA_BASE} WHERE m.id = $1`, [mantenimientoId]
    );
    res.json({
      mensaje: "Mantenimiento actualizado correctamente",
      mantenimiento: resultado.rows[0]
    });
  } catch (error) {
    console.error("Error al actualizar mantenimiento:", error);
    res.status(500).json({ error: "No fue posible actualizar el mantenimiento" });
  }
});

router.delete("/:id", async (req, res) => {
  const mantenimientoId = idValido(req.params.id);
  if (!mantenimientoId) return res.status(400).json({ error: "ID no válido" });
  try {
    const resultado = await pool.query(
      `DELETE FROM mantenimientos_equipos WHERE id = $1 RETURNING id`,
      [mantenimientoId]
    );
    if (!resultado.rowCount) {
      return res.status(404).json({ error: "El mantenimiento no existe" });
    }
    res.json({ mensaje: "Mantenimiento eliminado correctamente" });
  } catch (error) {
    console.error("Error al eliminar mantenimiento:", error);
    res.status(500).json({ error: "No fue posible eliminar el mantenimiento" });
  }
});

export default router;
