import {useEffect,useMemo,useRef,useState,type PointerEvent} from 'react'
import {hex} from './palette'
function fromDisc(x:number,y:number){
  const scale=Math.max(1,Math.hypot(x,y))
  x/=scale;y/=scale
  const toSquare=(a:number,b:number)=>{
    const base=2+a*a-b*b,term=2*Math.SQRT2*a
    return (Math.sqrt(Math.max(0,base+term))-Math.sqrt(Math.max(0,base-term)))/2
  }
  return {s:(1+toSquare(x,y))/2,v:(1-toSquare(y,x))/2}
}
export function ColourDisc({h,s,v,colour,onPick}:{h:number;s:number;v:number;colour:string;onPick:(s:number,v:number)=>void}){
  const canvas=useRef<HTMLCanvasElement>(null)
  const [diameter,setDiameter]=useState(256)
  useEffect(()=>{
    const node=canvas.current!
    const resize=()=>setDiameter(Math.max(1,Math.min(1536,Math.ceil((node.offsetWidth||node.getBoundingClientRect().width)*(window.devicePixelRatio||1)))))
    const observer=new ResizeObserver(resize)
    observer.observe(node);window.addEventListener('resize',resize);resize()
    return ()=>{observer.disconnect();window.removeEventListener('resize',resize)}
  },[])
  const samples=useMemo(()=>{
    const white=new Float32Array(diameter*diameter),chroma=new Float32Array(white.length)
    for(let i=0;i<white.length;i++){
      const x=i%diameter,y=Math.floor(i/diameter)
      const {s,v}=fromDisc((2*x+1)/diameter-1,(2*y+1)/diameter-1)
      white[i]=v*255;chroma[i]=v*s
    }
    return {white,chroma}
  },[diameter])
  useEffect(()=>{
    const ctx=canvas.current?.getContext('2d')
    if(!ctx)return
    const image=ctx.createImageData(diameter,diameter)
    const rgb=hex(h,1,1).slice(1).match(/../g)!.map(value=>parseInt(value,16)-255)
    for(let i=0;i<samples.white.length;i++){
      const pixel=i*4,white=samples.white[i],chroma=samples.chroma[i]
      image.data[pixel]=white+rgb[0]*chroma
      image.data[pixel+1]=white+rgb[1]*chroma
      image.data[pixel+2]=white+rgb[2]*chroma
      image.data[pixel+3]=255
    }
    ctx.putImageData(image,0,0)
  },[h,diameter,samples])
  const pick=(event:PointerEvent<HTMLDivElement>)=>{
    const b=event.currentTarget.getBoundingClientRect()
    const x=(event.clientX-b.left)/b.width*2-1,y=(event.clientY-b.top)/b.height*2-1
    if(event.type==='pointerdown'){
      if(x*x+y*y>1)return
      event.currentTarget.setPointerCapture(event.pointerId)
    }else if(!event.currentTarget.hasPointerCapture(event.pointerId))return
    event.stopPropagation()
    const {s,v}=fromDisc(x,y)
    onPick(s,v)
  }
  const x=s*2-1,y=1-v*2
  const dx=x*Math.sqrt(1-y*y/2),dy=y*Math.sqrt(1-x*x/2)
  return <div className="colour-disc" aria-label="Saturation and value" onPointerDown={pick} onPointerMove={pick}>
    <canvas ref={canvas} width={diameter} height={diameter} aria-hidden="true"/>
    <span style={{left:`${(1+dx)*50}%`,top:`${(1+dy)*50}%`,background:colour}}/>
  </div>
}
