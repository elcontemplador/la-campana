// El visor vive fuera del árbol de la partida. Se monta solo al pedirlo.
export function videoLink(guide=false){
  if(document.getElementById('local-data'))return '';
  return `<a class="ver-tutorial${guide?' en-guia':''}" data-video href="./tutorial/index.html" aria-haspopup="dialog">
    <svg aria-hidden="true" viewBox="0 0 32 32" width="30" height="30"><circle cx="16" cy="16" r="15" fill="currentColor"/><path d="M13 9.5 23 16 13 22.5Z" fill="#fff4dc"/></svg>
    <span>Ver cómo se juega</span><small>3:08</small>
  </a>`;
}

export function portada(){
  return new URLSearchParams(location.search).has('navidad')
    ? `<p class="dedicatoria"><svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 8h20v4H2zM4 12v9h16v-9M12 8v13M12 8C1 9 4 0 8 3c2 1 4 5 4 5Zm0 0c11 1 8-8 4-5-2 1-4 5-4 5Z"/></svg><span>Un regalo de Navidad de <b>estrateg<strong>IA</strong></b></span></p>`
    : '<p class="cartel-kicker"><span></span> España en juego</p>';
}

export function enableTutorial(){
  const modal=document.getElementById('visor-tutorial');
  if(!modal)return;
  let from;
  document.addEventListener('click',event=>{
    const link=event.target.closest('a[data-video]');
    if(!link||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    if(!modal.showModal||modal.open)return;
    event.preventDefault();
    from=link;
    const frame=document.createElement('iframe');
    frame.title='Cómo jugar a La campaña';
    frame.allow='fullscreen';
    frame.allowFullscreen=true;
    frame.addEventListener('load',()=>{
      frame.contentDocument?.addEventListener('keydown',event=>{
        if(event.key!=='Escape'||event.defaultPrevented||document.fullscreenElement)return;
        event.preventDefault();
        modal.close();
      });
    });
    frame.src=link.href;
    modal.append(frame);
    modal.showModal();
  });
  modal.addEventListener('click',e=>{if(e.target===modal)modal.close()});
  modal.addEventListener('close',()=>{
    modal.querySelector('iframe')?.remove();
    if(from?.isConnected)from.focus({preventScroll:true});
  });
}
