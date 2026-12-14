// Every pipe and endpoint uses the same 100-unit grid, 50-unit centreline,
// 28-unit outside diameter and 32-unit coupling. Ports reach the cell boundary.
const ends=[[50,-1],[101,50],[50,101],[-1,50]];
export function pipePath(mask) {
  const elbows={3:'M50 -1V26Q50 50 74 50H101',6:'M101 50H74Q50 50 50 74V101',9:'M-1 50H26Q50 50 50 26V-1',12:'M50 101V74Q50 50 26 50H-1'};
  if(elbows[mask])return elbows[mask];
  if(mask===5)return 'M50 -1V101';
  if(mask===10)return 'M-1 50H101';
  return ends.map(([x,y],d)=>mask&(1<<d)?`M50 50L${x} ${y}`:'').join('');
}
function metal(path,wet=false) {
  return `<g fill="none" stroke-linejoin="round"><path d="${path}" stroke="#765335" stroke-width="28"/><path d="${path}" stroke="#ba874a" stroke-width="23"/><path d="${path}" stroke="#e4bc78" stroke-width="16"/><path d="${path}" stroke="#ffdc97" stroke-width="5"/>${wet?`<path d="${path}" stroke="#196b8c" stroke-width="12"/><path d="${path}" stroke="#75dbea" stroke-width="7"/>`:''}</g>`;
}
function collars(mask,wet) {
  return ends.map((_,d)=>mask&(1<<d)?`<g transform="rotate(${d*90} 50 50)"><path d="M34 0H66V8H34Z" fill="#d8ab67" stroke="#765335" stroke-width="2"/><path d="M39 1V7M61 1V7" stroke="#f5d396" stroke-width="2"/>${wet?'<path d="M50 0V9" stroke="#75dbea" stroke-width="7"/>':''}</g>`:'').join('');
}
function house(mask,wet) {
  // Side entrances go through the wall; the south entrance ends at the door sill.
  const pipe=mask===8?'M-1 50H30':mask===2?'M101 50H70':mask===4?'M50 101V77':'M50 -1V32';
  return `<ellipse cx="51" cy="87" rx="36" ry="5" fill="#655f3d" opacity=".15"/>
    <path d="M25 38H77V82H25Z" fill="#f3e7be" stroke="#765335" stroke-width="3"/>
    <path d="M19 39L51 13L83 39Z" fill="#b56e47" stroke="#765335" stroke-width="3" stroke-linejoin="round"/>
    <path d="M27 32L51 20L75 32M39 23L42 36M61 24L59 36" fill="none" stroke="#d79a66" stroke-width="2"/>
    <path d="M44 82V60H59V82" fill="#8f6843" stroke="#765335" stroke-width="2"/>
    <path d="M31 45H43V56H31ZM60 45H72V56H60Z" fill="${wet?'#9ee5e9':'#bbd3c6'}" stroke="#977c4f" stroke-width="2"/>
    ${metal(pipe,wet)}${collars(mask,wet)}
    ${wet?'<path d="M77 14L82 19L92 7" fill="none" stroke="#247760" stroke-width="4" stroke-linecap="round"/>':''}`;
}
function faucet(wet) {
  return `<rect x="6" y="29" width="23" height="43" rx="5" fill="#b6b3a0" stroke="#6f7560" stroke-width="3"/>
    <circle cx="13" cy="36" r="2" fill="#6f7560"/><circle cx="13" cy="64" r="2" fill="#6f7560"/>
    ${metal('M24 50H101',wet)}${collars(2,wet)}
    <path d="M47 37V23H57V37" fill="#d8ab67" stroke="#765335" stroke-width="3"/>
    <rect x="33" y="15" width="38" height="9" rx="4" fill="#b86741" stroke="#765335" stroke-width="3"/>
    <path d="M40 18H64" stroke="#e9ac72" stroke-width="2"/>
    <path d="M22 36H31V64H22Z" fill="#d8ab67" stroke="#765335" stroke-width="2"/>
    <path d="M44 67H61" stroke="#765335" stroke-width="3" stroke-linecap="round"/>`;
}
export function cellArt(symbol,mask,{wet=false,leaks=[],course='forest'}={}) {
  let drawing='';
  if(symbol==='S')drawing=faucet(wet);
  else if(symbol==='H')drawing=house(mask,wet);
  else if(mask)drawing=metal(pipePath(mask),wet)+collars(mask,wet);
  else if(symbol==='#')drawing=course==='forest'?'<path d="M47 59H55V88H47Z" fill="#8c6946"/><path d="M50 14L25 52H35L20 69H80L65 52H75Z" fill="#688953" stroke="#4a6a46" stroke-width="3"/>':'<path d="M18 70L27 40L50 23L77 41L85 73L61 84L31 80Z" fill="#a6ac9b" stroke="#707d6c" stroke-width="3"/><path d="M27 40L53 47L77 41M53 47L61 84" fill="none" stroke="#838f7c" stroke-width="3"/>';
  else drawing='<path d="M24 74l3-5m2 5l2-4M74 27l3-4" fill="none" stroke="#9ba980" stroke-width="2" opacity=".5"/>';
  for(const direction of leaks){
    const [x,y]=[[50,27],[73,50],[50,73],[27,50]][direction];
    drawing+=`<path transform="rotate(${direction*90} 50 50)" d="M42 11L38 17M50 10V20M58 11L62 17" fill="none" stroke="#19799b" stroke-width="4" stroke-linecap="round"/><circle cx="${x}" cy="${y}" r="8" fill="#fff4dc" stroke="#b45e3c" stroke-width="2"/><path d="M${x} ${y-4}V${y}M${x} ${y+3}V${y+4}" stroke="#a5472c" stroke-width="2"/>`;
  }
  return `<svg class="ww-art" viewBox="0 0 100 100" aria-hidden="true">${drawing}</svg>`;
}
