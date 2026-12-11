import {useState,type PointerEvent} from 'react'
import {hex,rgbHex} from './palette'

const hueGradient='linear-gradient(to right,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)'
const clamp=(n:number)=>Math.max(0,Math.min(1,n))

function Channel({label,value,max,suffix='',gradient,onChange}:{label:string;value:number;max:number;suffix?:string;gradient:string;onChange:(value:number)=>void}){
  return <label className="colour-channel"><span>{label}</span>
    <input type="range" min={0} max={max} value={Math.round(value)} style={{'--channel':gradient} as React.CSSProperties}
      aria-label={label} onChange={event=>onChange(event.currentTarget.valueAsNumber)}/>
    <output>{Math.round(value)}{suffix}</output>
  </label>
}

export function HSVChannels({h,s,v,onPick}:{h:number;s:number;v:number;onPick:(h:number,s:number,v:number)=>void}){
  return <div className="colour-channels">
    <Channel label="Hue" value={h} max={360} suffix="°" gradient={hueGradient} onChange={n=>onPick(n,s,v)}/>
    <Channel label="Saturation" value={s*100} max={100} suffix="%" gradient={`linear-gradient(to right,${hex(h,0,v)},${hex(h,1,v)})`} onChange={n=>onPick(h,n/100,v)}/>
    <Channel label="Brightness" value={v*100} max={100} suffix="%" gradient={`linear-gradient(to right,#000,${hex(h,s,1)})`} onChange={n=>onPick(h,s,n/100)}/>
  </div>
}

export function RGBChannels({colour,onPick}:{colour:string;onPick:(colour:string)=>void}){
  const rgb=colour.slice(1).match(/../g)!.map(value=>parseInt(value,16))
  const withChannel=(index:number,value:number)=>rgbHex(rgb.map((current,i)=>i===index?value:current))
  return <div className="colour-channels">
    {['Red','Green','Blue'].map((label,index)=><Channel key={label} label={label} value={rgb[index]} max={255}
      gradient={`linear-gradient(to right,${withChannel(index,0)},${withChannel(index,255)})`}
      onChange={value=>onPick(withChannel(index,value))}/>)}
  </div>
}

export function ClassicColour({h,s,v,onPick}:{h:number;s:number;v:number;onPick:(s:number,v:number)=>void}){
  function pick(event:PointerEvent<HTMLDivElement>){
    const target=event.currentTarget
    if(event.type==='pointerdown')target.setPointerCapture(event.pointerId)
    else if(!target.hasPointerCapture(event.pointerId))return
    const box=target.getBoundingClientRect()
    onPick(clamp((event.clientX-box.left)/box.width),1-clamp((event.clientY-box.top)/box.height))
  }
  return <div className="colour-classic" aria-label="Classic saturation and value" style={{backgroundColor:hex(h,1,1)}}
    onPointerDown={pick} onPointerMove={pick}>
    <i style={{left:`${s*100}%`,top:`${(1-v)*100}%`,background:hex(h,s,v)}}/>
  </div>
}

const harmonyModes={Complementary:[0,180],Analogous:[0,-30,30],'Split complementary':[0,150,210],Triadic:[0,120,240],Tetradic:[0,60,180,240]}

export function HarmonyColour({h,s,v,onPick,onSelect}:{h:number;s:number;v:number;onPick:(h:number,s:number,v:number)=>void;onSelect:(colour:string)=>void}){
  const [mode,setMode]=useState<keyof typeof harmonyModes>('Complementary')
  const colours=harmonyModes[mode].map(offset=>({angle:(h+offset)*Math.PI/180,colour:hex(h+offset,s,v)}))
  function pick(event:PointerEvent<HTMLDivElement>){
    const target=event.currentTarget
    if(event.type==='pointerdown')target.setPointerCapture(event.pointerId)
    else if(!target.hasPointerCapture(event.pointerId))return
    const bounds=target.getBoundingClientRect()
    const x=(event.clientX-bounds.left)/bounds.width*2-1,y=(event.clientY-bounds.top)/bounds.height*2-1
    onPick((Math.atan2(x,-y)*180/Math.PI+360)%360,clamp(Math.hypot(x,y)),v)
  }
  return <div className="colour-harmony">
    <label>Harmony <select aria-label="Harmony scheme" value={mode} onChange={event=>setMode(event.target.value as typeof mode)}>
      {Object.keys(harmonyModes).map(name=><option key={name}>{name}</option>)}
    </select></label>
    <div className="harmony-disc" aria-label="Harmony wheel" onPointerDown={pick} onPointerMove={pick}>
      <div className="harmony-spectrum" style={{filter:`brightness(${v})`}}/>
      {colours.map(({angle,colour},index)=><i key={index} style={{left:`${50+Math.sin(angle)*s*49}%`,top:`${50-Math.cos(angle)*s*49}%`,background:colour}}/>)}
    </div>
    <Channel label="Harmony brightness" value={v*100} max={100} suffix="%" gradient={`linear-gradient(to right,#000,${hex(h,s,1)})`} onChange={value=>onPick(h,s,value/100)}/>
    <div className="harmony-swatches">{colours.map(({colour},i)=><button type="button" key={i} style={{background:colour}}
      aria-label={`Use harmony colour ${i+1} ${colour}`} title={colour} onClick={()=>onSelect(colour)}/>)}</div>
  </div>
}
