function mostrarMensaje(texto, color = "red") {
  const mensaje = document.getElementById("mensaje");
  if (mensaje) {
    mensaje.textContent = texto;
    mensaje.style.color = color;
  }
}

function obtenerUsuarios() {
  const datos = localStorage.getItem("usuarios");
  return datos ? JSON.parse(datos) : [];
}

function guardarUsuarios(usuarios) {
  localStorage.setItem("usuarios", JSON.stringify(usuarios));
}

function registrar() {
  const inputUsuario = document.getElementById("usuario");
  const inputPassword = document.getElementById("password");

  const usuario = inputUsuario.value.trim();
  const password = inputPassword.value.trim();

  if (usuario === "" || password === "") {
    mostrarMensaje("Completa usuario y contraseña.");
    return;
  }

  const usuarios = obtenerUsuarios();

  const existe = usuarios.some(
    u => u.usuario.toLowerCase() === usuario.toLowerCase()
  );

  if (existe) {
    mostrarMensaje("Ese usuario ya existe.");
    return;
  }

  usuarios.push({
    usuario: usuario,
    password: password
  });

  guardarUsuarios(usuarios);

  mostrarMensaje("Usuario creado correctamente. Ahora inicia sesión.", "green");

  inputUsuario.value = usuario;
  inputPassword.value = "";
}

function login() {
  const usuario = document.getElementById("usuario").value.trim();
  const password = document.getElementById("password").value.trim();

  if (usuario === "" || password === "") {
    mostrarMensaje("Ingresa usuario y contraseña.");
    return;
  }

  const usuarios = obtenerUsuarios();

  const usuarioValido = usuarios.find(
    u => u.usuario === usuario && u.password === password
  );

  if (!usuarioValido) {
    mostrarMensaje("Usuario o contraseña incorrectos.");
    return;
  }

  localStorage.setItem("usuarioActivo", usuarioValido.usuario);
  window.location.href = "tickets.html";
}

console.log("auth.js cargado correctamente");