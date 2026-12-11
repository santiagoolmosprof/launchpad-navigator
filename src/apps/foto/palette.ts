export type PaletteSlot={colour:string;locked:boolean}
export function hsv(hex:string){
  const [r,g,b]=(hex.slice(1).match(/../g)??['00','00','00']).map(v=>parseInt(v,16)/255)
  const max=Math.max(r,g,b),min=Math.min(r,g,b),range=max-min
  const hue=!range?0:max===r?((g-b)/range+6)%6:max===g?(b-r)/range+2:(r-g)/range+4
  return {h:hue*60,s:max?range/max:0,v:max}
}
export function hex(h:number,s:number,v:number){
  const c=v*s,i=((h%360+360)%360)/60,x=c*(1-Math.abs(i%2-1)),m=v-c
  const rgb=i<1?[c,x,0]:i<2?[x,c,0]:i<3?[0,c,x]:i<4?[0,x,c]:i<5?[x,0,c]:[c,0,x]
  return '#'+rgb.map(value=>Math.round((value+m)*255).toString(16).padStart(2,'0')).join('')
}
const harmonies=[[0,21,-24,168,190],[0,30,150,180,210],[0,120,240,136,260],[0,-17,16,34,-38]]
const tones=[[.73,.66],[.53,.92],[.67,.43],[.37,.78],[.13,.97]]
export function generatePalette(slots:PaletteSlot[],foreground:string){
  const locked=slots.filter(slot=>slot.locked)
  const anchor=hsv(locked.find(slot=>hsv(slot.colour).s>.13)?.colour??foreground)
  const base=anchor.s>.13?anchor.h:Math.random()*360
  const pattern=harmonies[Math.floor(Math.random()*harmonies.length)]
  const shift=Math.floor(Math.random()*tones.length)
  return slots.map((slot,i)=>{
    if(slot.locked)return slot
    const [s,v]=tones[(i+shift)%tones.length]
    return {locked:false,colour:hex(base+pattern[i]+Math.random()*18-9,s+Math.random()*.12,v-Math.random()*.12)}
  })
}

export const rgbHex=(rgb:number[])=>'#'+rgb.map(value=>Math.round(value).toString(16).padStart(2,'0')).join('')
