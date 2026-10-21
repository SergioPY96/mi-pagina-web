(() => {
  const usuarios=document.querySelector('.layout-usuarios');
  const logistica=document.getElementById('personalLogistica');
  const formulario=usuarios.querySelector('.panel-formulario');
  const modal=document.createElement('dialog');
  modal.id='modalFormularioUsuario';
  modal.setAttribute('aria-labelledby','tituloFormulario');
  const cerrar=document.createElement('button');
  cerrar.type='button';cerrar.className='cerrar-formulario-usuario';cerrar.textContent='Cerrar';
  cerrar.onclick=()=>modal.close();
  modal.append(cerrar,formulario);document.body.append(modal);
  const barra=document.createElement('div');barra.className='usuarios-navegacion';
  const pestañas=document.createElement('div');pestañas.className='usuarios-pestanas';
  const nuevo=document.createElement('button');nuevo.type='button';nuevo.className='btn-guardar';nuevo.textContent='+ Nuevo usuario';
  nuevo.onclick=()=>{cancelarEdicion();modal.showModal();};
  for(const [texto,panel] of [['Usuarios',usuarios],['Personal de logística',logistica]]){
    const boton=document.createElement('button');boton.type='button';boton.textContent=texto;
    boton.setAttribute('aria-pressed',String(panel===usuarios));
    boton.onclick=()=>{
      usuarios.hidden=panel!==usuarios;logistica.hidden=panel!==logistica;nuevo.hidden=panel!==usuarios;
      for(const otro of pestañas.querySelectorAll('[aria-pressed]'))otro.setAttribute('aria-pressed',String(otro===boton));
    };
    pestañas.append(boton);
  }
  const miFirma=document.querySelector('[data-mi-firma]');
  if(miFirma){
    miFirma.classList.remove('btn-salir-admin');
    pestañas.append(miFirma);
  }
  logistica.hidden=true;
  barra.append(pestañas,nuevo);usuarios.before(barra);
  const paginacion=document.createElement('nav');paginacion.className='usuarios-paginacion';paginacion.setAttribute('aria-label','Páginas de usuarios');
  const anterior=document.createElement('button'),siguiente=document.createElement('button'),info=document.createElement('span');
  anterior.type=siguiente.type='button';anterior.id='paginaUsuariosAnterior';siguiente.id='paginaUsuariosSiguiente';info.id='paginaUsuariosInfo';info.setAttribute('aria-live','polite');
  anterior.textContent='← Anterior';siguiente.textContent='Siguiente →';
  anterior.onclick=()=>{paginaUsuarios--;cargarUsuarios();};siguiente.onclick=()=>{paginaUsuarios++;cargarUsuarios();};
  paginacion.append(anterior,info,siguiente);usuarios.querySelector('.panel-listado-usuarios').append(paginacion);
  usuarios.addEventListener('click',e=>{
    if(e.target.closest('.menu-acciones-usuario button'))e.target.closest('details').open=false;
  });
  usuarios.addEventListener('toggle',e=>{
    if(e.target.matches('.menu-acciones-usuario[open]'))
      usuarios.querySelectorAll('.menu-acciones-usuario').forEach(d=>{if(d!==e.target)d.open=false;});
  },true);
})();
