// Catálogo acotado a cada operación; no conserva opciones entre aperturas.
async function cargarSelectorLogistica(id, usuarioSucursal = false) {
  const selector = document.getElementById(id);
  const carga = (selector.cargaLogistica || 0) + 1;
  selector.cargaLogistica = carga;
  selector.disabled = true;
  selector.replaceChildren(new Option('Cargando Personal de Logística...', ''));
  try {
    const respuesta = await fetch(usuarioSucursal ? '/api/traslados-respaldo/personal-logistica-activo' : '/api/personal-logistica?estado=activos', { credentials: 'same-origin' });
    const datos = await respuesta.json();
    if (!respuesta.ok) throw new Error(datos.error || 'No se pudo cargar Personal de Logística.');
    if (selector.cargaLogistica !== carga) return;
    selector.replaceChildren(new Option(datos.length ? 'Seleccione Personal de Logística' : 'No hay personal activo', ''));
    datos.forEach(persona => selector.add(new Option(persona.nombre, persona.id)));
    selector.disabled = !datos.length;
  } catch (error) {
    if (selector.cargaLogistica !== carga) return;
    selector.replaceChildren(new Option(error.message + ' Cierre y vuelva a abrir para reintentar.', ''));
  }
}
