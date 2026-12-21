// Shared pipe geometry: 50-unit centreline and 28-unit outside diameter.
export function pipePath(mask){
  const elbow={3:'M50 -1V26Q50 50 74 50H101',6:'M101 50H74Q50 50 50 74V101',9:'M-1 50H26Q50 50 50 26V-1',12:'M50 101V74Q50 50 26 50H-1'};
  if(elbow[mask])return elbow[mask];if(mask===5)return 'M50 -1V101';if(mask===10)return 'M-1 50H101';
  return [[50,-1],[101,50],[50,101],[-1,50]].map(([x,y],d)=>mask&(1<<d)?`M50 50L${x} ${y}`:'').join('');
}
const colors={1:['#196b8c','#75dbea'],2:['#397b48','#a6e397'],3:['#82466f','#df9bd0']};
function metal(path,supply=0){
  const water=colors[supply];
  return `<g fill="none" stroke-linejoin="round"><path d="${path}" stroke="#765335" stroke-width="28"/><path d="${path}" stroke="#ba874a" stroke-width="23"/><path d="${path}" stroke="#e4bc78" stroke-width="16"/><path d="${path}" stroke="#ffdc97" stroke-width="5"/>${water?`<path d="${path}" stroke="${water[0]}" stroke-width="12"/><path d="${path}" stroke="${water[1]}" stroke-width="7"/>`:''}</g>`;
}
function collars(mask,supply){return [0,1,2,3].map(d=>mask&(1<<d)?`<g transform="rotate(${d*90} 50 50)"><path d="M34 0H66V8H34Z" fill="#d8ab67" stroke="#765335" stroke-width="2"/><path d="M39 1V7M61 1V7" stroke="#f5d396" stroke-width="2"/>${supply?`<path d="M50 0V9" stroke="${colors[supply][1]}" stroke-width="7"/>`:''}</g>`:'').join('');}
function badge(family,x=81,y=17){return `<g transform="translate(${x} ${y})"><circle r="12" fill="${family===1?'#438752':'#247fa3'}" stroke="#fff6db" stroke-width="2"/>${family===1?'<path d="M-6 6Q-11-6 7-7Q10 7-6 6ZM-6 6L4-4" fill="#dcf4ca" stroke="#dcf4ca" stroke-width="1"/>':'<path d="M0-8Q-10 3-4 7Q1 11 6 5Q9 1 0-8Z" fill="#e5faff"/>'}</g>`;}
function house(mask,supply,family){
  // Draw the service pipe under the building: the inlet can turn without
  // rotating the house or drawing a pipe through its roof or window.
  return `<ellipse cx="51" cy="87" rx="36" ry="5" fill="#655f3d" opacity=".15"/>${metal(pipePath(mask),supply)}${collars(mask,supply)}
    <path d="M25 38H77V82H25Z" fill="#f3e7be" stroke="#765335" stroke-width="3"/>
    <path d="M19 39L51 13L83 39Z" fill="#b56e47" stroke="#765335" stroke-width="3" stroke-linejoin="round"/>
    <path d="M27 32L51 20L75 32M39 23L42 36M61 24L59 36" fill="none" stroke="#d79a66" stroke-width="2"/>
    <path d="M44 82V60H59V82" fill="#8f6843" stroke="#765335" stroke-width="2"/>
    <path d="M31 45H43V56H31ZM60 45H72V56H60Z" fill="${supply===(1<<family)?'#a5e1ce':'#c9d3bc'}" stroke="#977c4f" stroke-width="2"/>${badge(family)}`;
}
function faucet(supply,family){return `<rect x="6" y="29" width="23" height="43" rx="5" fill="#b6b3a0" stroke="#6f7560" stroke-width="3"/><circle cx="13" cy="36" r="2" fill="#6f7560"/><circle cx="13" cy="64" r="2" fill="#6f7560"/>
  ${metal('M24 50H101',supply)}${collars(2,supply)}<path d="M47 37V23H57V37" fill="#d8ab67" stroke="#765335" stroke-width="3"/><rect x="33" y="15" width="38" height="9" rx="4" fill="#b86741" stroke="#765335" stroke-width="3"/><path d="M40 18H64" stroke="#e9ac72" stroke-width="2"/><path d="M22 36H31V64H22Z" fill="#d8ab67" stroke="#765335" stroke-width="2"/>${badge(family,51,81)}`;}
export function cellArt(symbol,mask,{supply=0,family=0,leaks=[]}={}){
  let drawing=symbol==='S'?faucet(supply,family):symbol==='H'?house(mask,supply,family):mask?metal(pipePath(mask),supply)+collars(mask,supply):'<path d="M24 74l3-5m2 5l2-4M74 27l3-4" fill="none" stroke="#9ba980" stroke-width="2" opacity=".5"/>';
  for(const direction of leaks){const [x,y]=[[50,23],[77,50],[50,77],[23,50]][direction];drawing+=`<circle cx="${x}" cy="${y}" r="8" fill="#fff4dc" stroke="#b45e3c" stroke-width="2"/><path d="M${x} ${y-4}V${y}M${x} ${y+3}V${y+4}" stroke="#a5472c" stroke-width="2"/>`;}
  return `<svg class="ww-art" viewBox="0 0 100 100" aria-hidden="true">${drawing}</svg>`;
}
