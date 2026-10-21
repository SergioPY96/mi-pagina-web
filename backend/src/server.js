import notificacionesTicketsRoutes from './routes/notificaciones-tickets.routes.js';
import recuperacionRoutes from './routes/recuperacion-password.routes.js';
import { cargarUsuarioVigente } from './middleware/usuario-sucursal.middleware.js';
import constanciasRoutes from './routes/constancias-respaldo.routes.js';
import { pcRouter as firmaMovilPC, movilRouter as firmaMovil, logisticaPCRouter } from './routes/firma-movil.routes.js';
import firmasRoutes, { firmasLogisticaRouter } from "./routes/firmas.routes.js";
import trasladosRespaldoRoutes from "./routes/traslados-respaldo.routes.js";
import personalLogisticaRoutes from "./routes/personal-logistica.routes.js";
import "dotenv/config";
import express from "express";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pool from "./config/database.js";
import { obtenerTrustProxyHops } from './config/proxy.js';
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

// Ampliación acotada a los endpoints que reciben una firma PNG en base64.
app.use(['/api/firma-movil/firma', '/api/firmas/mi-firma', /^\/api\/personal-logistica\/\d+\/firma$/, /^\/api\/traslados-respaldo\/\d+\/recepcionar$/], express.json({ limit: '360kb' }));
app.use(express.json());
app.set("trust proxy", obtenerTrustProxyHops());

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

app.use('/firma_movil.html', (req, res, next) => {
  res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'" });
  next();
});
app.use(['/recuperar_password.html','/restablecer_password.html'], (req,res,next)=>{res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"});next();});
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
app.use('/api/auth', recuperacionRoutes);
app.use('/api', (req,res,next)=>req.path.startsWith('/auth/') || req.path === '/firma-movil' || req.path.startsWith('/firma-movil/') ? next() : cargarUsuarioVigente(req,res,next));
app.use("/api/dependencias", dependenciasRoutes);
app.use("/api/usuarios", usuariosRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/notificaciones-tickets", notificacionesTicketsRoutes);
app.use("/api/tickets", ticketsRoutes);
app.use("/api/equipos-respaldo", equiposRespaldoRoutes);
app.use("/api/traslados-respaldo/:id/constancias", constanciasRoutes);
app.use("/api/traslados-respaldo", trasladosRespaldoRoutes);
app.use('/api/firma-movil', firmaMovil);
app.use('/api/firmas/mi-firma/token-movil', firmaMovilPC);
app.use('/api/personal-logistica/:id/firma/token-movil', logisticaPCRouter);
app.use("/api/firmas", firmasRoutes);
app.use("/api/personal-logistica/:id/firma", firmasLogisticaRouter);
app.use("/api/personal-logistica", personalLogisticaRoutes);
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
