export function normalizarEmail(valor) {
  if (valor == null || valor === '') return null;
  if (typeof valor !== 'string' || /[\r\n]/.test(valor)) throw Object.assign(new Error('Correo electrónico inválido.'), { status: 400 });
  const email = valor.trim().toLowerCase();
  if (!email) return null;
  if (email.length > 254 || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email))
    throw Object.assign(new Error('Correo electrónico inválido.'), { status: 400 });
  return email;
}
