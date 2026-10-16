(() => {
  let token=location.hash.slice(1);
  if(location.hash)history.replaceState(null,'',location.pathname);
  const form=document.getElementById('recuperacion')||document.getElementById('restablecimiento');
  const reset=form.id==='restablecimiento', mensaje=document.getElementById('mensaje'), boton=form.querySelector('button');
  if(reset && !/^[a-f0-9]{64}$/.test(token)){mensaje.textContent='El enlace no es válido. Solicite uno nuevo.';boton.disabled=true;}
  form.addEventListener('submit',async event=>{
    event.preventDefault();if(boton.disabled)return;boton.disabled=true;
    const body=reset?{token,nuevaPassword:document.getElementById('nuevaPassword').value,confirmacionPassword:document.getElementById('confirmacionPassword').value}:{identificador:document.getElementById('identificador').value};
    try{
      const r=await fetch('/api/auth/'+(reset?'restablecer-password':'recuperar-password'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      const datos=await r.json();mensaje.textContent=datos.mensaje||datos.error||'No fue posible completar la solicitud.';
      if(reset&&r.ok){token='';form.reset();return;}
    }catch{mensaje.textContent='No fue posible conectar. Intente nuevamente.';}
    boton.disabled=false;
  });
})();
