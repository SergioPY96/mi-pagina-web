import trasladosRespaldoRoutes from "./routes/traslados-respaldo.routes.js";
import "dotenv/config";
import express from "express";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pool from "./config/database.js";
import dependenciasRoutes from "./routes/dependencias.routes.js";
import usuariosRoutes from "./routes/usuarios.routes.js";
import authRoutes from "./routes/auth.routes.js";
import ticketsRoutes from "./routes/tickets.routes.js";
import equiposRespaldoRoutes from "./routes/equipos-respaldo.routes.js";
import bienesUsoRoutes from "./routes/bienes-uso.routes.js";
import mantenimientosRoutes from "./routes/mantenimientos.routes.js";
const PostgreSQLStore = connectPgSimple(session);
const app = express();
const directorioActual = path.dirname(
  fileURLToPath(import.meta.url)
);
const directorioFrontend = path.resolve(
  directorioActual,
  "../../frontend"
);
const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT) || 3000;
const dominioUsuarios = (
  process.env.USER_HOST || "ticket.laplata.com.py"
).trim().toLowerCase();
const dominioSoporte = (
  process.env.SUPPORT_HOST || "soporteit.laplata.com.py"
).trim().toLowerCase();

app.use(express.json());
app.set("trust proxy", 1);

app.get("/", (req, res) => {
  const dominioSolicitado = req.hostname.toLowerCase();

  if (dominioSolicitado === dominioSoporte) {
    return res.redirect("/login_admin.html");
  }

  if (dominioSolicitado === dominioUsuarios) {
    return res.redirect("/login.html");
  }

  res.redirect("/login.html");
});

app.use(express.static(directorioFrontend));

app.use(
  session({
    store: new PostgreSQLStore({
      pool,
      tableName: "sesiones",
      createTableIfMissing: true
    }),

    name: "lpsoporte.sid",

    secret: process.env.SESSION_SECRET,

    resave: false,
    saveUninitialized: false,

    cookie: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 8 * 60 * 60 * 1000
    }
  })
);
app.use("/api/dependencias", dependenciasRoutes);
app.use("/api/usuarios", usuariosRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/tickets", ticketsRoutes);
app.use("/api/equipos-respaldo", equiposRespaldoRoutes);
app.use("/api/traslados-respaldo", trasladosRespaldoRoutes);
app.use("/api/bienes-uso", bienesUsoRoutes);
app.use("/api/mantenimientos", mantenimientosRoutes);
app.get("/api/health", async (req, res) => {
  try {
    const resultado = await pool.query(
      "SELECT current_database(), current_user, NOW()"
    );

    res.json({
      status: "ok",
      database: resultado.rows[0]
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      status: "error",
      message: "No fue posible conectar con PostgreSQL"
    });
  }
});

app.listen(port, host, () => {
  console.log(
    `Aplicación disponible en http://${host}:${port}`
  );
});
