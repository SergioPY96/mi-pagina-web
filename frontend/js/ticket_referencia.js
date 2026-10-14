// Solo presentación: no modifica el ticket ni su referencia histórica.
function obtenerReferenciaVisibleTicket(ticket) {
  const texto = valor => typeof valor === 'string' ? valor.trim() : '';
  const asistencia = texto(ticket.asistenciaEn || ticket.asistencia_en);
  const tipo = texto(ticket.tipoAsistencia || ticket.tipo_asistencia);
  const referencia = texto(ticket.tipoCodigoReferencia || ticket.tipo_codigo_referencia);
  const equipos = ['Equipo bien de uso', 'Equipo a la venta', 'Equipo empeñado o retirado'];
  // Estas asistencias no solicitan referencias en el catálogo actual.
  if (['Perfil de usuario', 'Soporte técnico'].includes(asistencia)) return '';
  const esEquipo = equipos.includes(tipo) && (!asistencia || asistencia === 'Reparación de equipo informático');
  const referenciaExplicita = referencia && !['código', 'no aplica'].includes(referencia.toLowerCase());
  if (!esEquipo && !referenciaExplicita) return '';
  return [ticket.codigoReferencia, ticket.codigo_referencia, ticket.bienUso]
    .map(texto).find(valor => valor && !['no aplica', 'n/a', '-'].includes(valor.toLowerCase())) || '';
}
