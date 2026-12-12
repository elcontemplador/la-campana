// Tiny synthesized cues. No file downloads, no automatic sound on first visit.
const key='la-campana-audio';
let enabled=false, context;
try{enabled=localStorage.getItem(key)==='on';}catch{}
export function soundControl(){
 if (!window.AudioContext) return '';
 return `<button type="button" class="sonido" data-act="sound" aria-label="Sonido" aria-pressed="${enabled}" title="${enabled?'Silenciar':'Activar sonido'}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3z"/>${enabled?'<path d="M16 8q4 4 0 8m3-11q7 7 0 14"/>':'<path d="m16 9 6 6m-6 0 6-6"/>'}</svg></button>`;
}
export function toggleSound(button){
 enabled=!enabled;
 try{localStorage.setItem(key,enabled?'on':'off');}catch{}
 button.outerHTML=soundControl();
 document.querySelector('[data-act=sound]')?.focus({preventScroll:true});
 cue('begin');
 return enabled;
}
const signals={begin:[294,440,587],tick:[493],submit:[330,440],advance:[392,523],round:[294,392,494],debate:[220,330,440,440],win:[294,370,440,587],close:[392,294,330],ending:[262,330,392,523,659]};
export function cue(type){
 if(!enabled||!window.AudioContext)return;
 try{
  context??=new AudioContext();
  if(context.state==='suspended')void context.resume().catch(()=>{});
  const notes=signals[type]||signals.tick;
  notes.forEach((f,i)=>{
    const note=context.createOscillator(),gain=context.createGain();
    const t=context.currentTime+i*.088, length=notes.length===1?.085:i===notes.length-1?.44:.16;
    note.type='triangle';note.frequency.value=f;
    gain.gain.setValueAtTime(.0001,t);
    gain.gain.exponentialRampToValueAtTime(notes.length===1?.038:.088,t+.008);
    gain.gain.exponentialRampToValueAtTime(.0001,t+length);
    note.connect(gain);gain.connect(context.destination);note.start(t);note.stop(t+length+.01);
  });
 }catch{/* A blocked sound device never blocks play. */}
}