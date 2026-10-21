// Las pantallas sin detalle propio delegan la apertura al panel de tickets.
window.abrirTicketNotificacion ||= ticket => {
  window.location.href='panel_soporte.html?ticket='+encodeURIComponent(ticket.id);
};
