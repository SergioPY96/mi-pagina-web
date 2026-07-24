import "dotenv/config";
import express from "express";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import pool from "./config/database.js";
import dependenciasRoutes from "./routes/dependencias.routes.js";
import usuariosRoutes from "./routes/usuarios.routes.js";
import authRoutes from "./routes/auth.routes.js";
import ticketsRoutes from "./routes/tickets.routes.js";
import equiposRespaldoRoutes from "./routes/equipos-respaldo.routes.js";
const PostgreSQLStore = connectPgSimple(session);
const app = express();

app.use(express.json());
app.set("trust proxy", 1);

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

app.listen(3000, "127.0.0.1", () => {
  console.log(
    "Backend escuchando en http://127.0.0.1:3000"
  );
});
