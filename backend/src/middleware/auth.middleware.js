/*
 * Verifica que exista una sesión autenticada.
 */
export function requerirAutenticacion(req, res, next) {
  const usuario = req.session?.usuario;

  if (!usuario) {
    return res.status(401).json({
      autenticado: false,
      error: "Debe iniciar sesión para acceder"
    });
  }

  if (usuario.estado !== "ACTIVO" || !["USUARIO","ADMINISTRADOR"].includes(usuario.rol)) {
    return res.status(403).json({
      autenticado: false,
      error: "El usuario se encuentra inactivo"
    });
  }

  req.usuario = usuario;

  next();
}

/*
 * Verifica que el usuario tenga uno de los roles permitidos.
 *
 * Ejemplo:
 * requerirRol("ADMINISTRADOR")
 */
export function requerirRol(...rolesPermitidos) {
  return (req, res, next) => {
    const usuario = req.session?.usuario;

    if (!usuario) {
      return res.status(401).json({
        autenticado: false,
        error: "Debe iniciar sesión para acceder"
      });
    }

    if (usuario.estado !== "ACTIVO" || !["USUARIO","ADMINISTRADOR"].includes(usuario.rol)) {
      return res.status(403).json({
        autenticado: false,
        error: "El usuario se encuentra inactivo"
      });
    }

    if (!rolesPermitidos.includes(usuario.rol)) {
      return res.status(403).json({
        error: "No tiene permisos para realizar esta acción"
      });
    }

    req.usuario = usuario;

    next();
  };
}
/*
 * Impide acceder al sistema mientras el usuario
 * tenga una contraseña temporal.
 */
export function requerirPasswordActualizada(
  req,
  res,
  next
) {
  const usuario = req.session?.usuario;

  if (!usuario) {
    return res.status(401).json({
      autenticado: false,
      error: "Debe iniciar sesión para acceder"
    });
  }

  if (usuario.debeCambiarPassword) {
    return res.status(403).json({
      error:
        "Debe cambiar su contraseña temporal antes de continuar",
      codigo: "CAMBIO_PASSWORD_REQUERIDO"
    });
  }

  next();
}
