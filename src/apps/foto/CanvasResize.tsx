import {useRef,useState,type PointerEvent} from 'react'
import {Check,Link2,Link2Off,RotateCcw,Scaling,X} from 'lucide-react'
import type {PaintDocument} from './engine/document'
import {guidesOf,moveGuide} from './guides'

type Frame={x:number;y:number;w:number;h:number}
type Handle='n'|'s'|'e'|'w'|'ne'|'nw'|'se'|'sw'|'move'
const HANDLES:Exclude<Handle,'move'>[]=['nw','n','ne','e','se','s','sw','w']
const LIMIT=16384

/** Tamaño del lienzo en directo, como en Procreate: se arrastran los bordes del recuadro sobre la obra. */
export function CanvasResize({doc,camera,onClose,onFit,onError}:{doc:PaintDocument;camera:DOMMatrix;onClose:()=>void;onFit:()=>void;onError:(error:unknown)=>void}){
  const initial={x:0,y:0,w:doc.width,h:doc.height}
  const [frame,setFrame]=useState<Frame>(initial)
  const [resample,setResample]=useState(false)
  const [locked,setLocked]=useState(false)
  const svg=useRef<SVGSVGElement>(null)
  const gesture=useRef<{id:number;handle:Handle;start:DOMPoint;frame:Frame}|null>(null)
  const point=(event:PointerEvent<SVGElement>)=>{
    const bounds=svg.current!.getBoundingClientRect()
    return camera.inverse().transformPoint(new DOMPoint(event.clientX-bounds.x,event.clientY-bounds.y))
  }
  const ratio=doc.width/doc.height
  function clampFrame(next:Frame):Frame{
    const w=Math.max(1,Math.min(LIMIT,Math.round(next.w))),h=Math.max(1,Math.min(LIMIT,Math.round(next.h)))
    return {x:Math.round(next.x),y:Math.round(next.y),w,h}
  }
  function down(event:PointerEvent<SVGElement>,handle:Handle){
    event.stopPropagation();event.preventDefault()
    svg.current!.setPointerCapture(event.pointerId)
    gesture.current={id:event.pointerId,handle,start:point(event),frame}
  }
  function move(event:PointerEvent<SVGSVGElement>){
    const active=gesture.current
    if(!active||active.id!==event.pointerId)return
    event.stopPropagation()
    const now=point(event),dx=now.x-active.start.x,dy=now.y-active.start.y,start=active.frame,handle=active.handle
    if(handle==='move'){if(!resample)setFrame(clampFrame({...start,x:start.x+dx,y:start.y+dy}));return}
    let {x,y,w,h}=start
    if(handle.includes('e'))w=start.w+dx
    if(handle.includes('s'))h=start.h+dy
    if(handle.includes('w')){x=start.x+dx;w=start.w-dx}
    if(handle.includes('n')){y=start.y+dy;h=start.h-dy}
    if(locked){
      const proportion=start.w/start.h
      if(handle==='n'||handle==='s')w=h*proportion
      else if(handle==='e'||handle==='w')h=w/proportion
      else if(Math.abs(w/start.w)>Math.abs(h/start.h))h=w/proportion
      else w=h*proportion
      if(handle.includes('w'))x=start.x+start.w-w
      if(handle.includes('n'))y=start.y+start.h-h
    }
    if(resample){x=0;y=0}
    setFrame(clampFrame({x,y,w:Math.max(1,w),h:Math.max(1,h)}))
  }
  function end(event:PointerEvent<SVGSVGElement>){
    if(gesture.current?.id===event.pointerId){gesture.current=null;event.stopPropagation()}
  }
  function field(key:'w'|'h'|'x'|'y',value:number){
    if(!Number.isFinite(value))return
    const next={...frame,[key]:value}
    if(locked&&key==='w')next.h=value/(frame.w/frame.h)
    if(locked&&key==='h')next.w=value*(frame.w/frame.h)
    setFrame(clampFrame(next))
  }
  function apply(){
    try{
      const changed=resample?doc.resampleCanvas(frame.w,frame.h):doc.resizeCanvas(frame.w,frame.h,-frame.x,-frame.y)
      if(changed){
        for(const guide of guidesOf(doc.id)){
          const at=resample?guide.at*(guide.axis==='x'?frame.w/initial.w:frame.h/initial.h):guide.at-(guide.axis==='x'?frame.x:frame.y)
          moveGuide(doc.id,guide.id,at)
        }
        onFit()
      }
      onClose()
    }catch(error){onError(error)}
  }
  const corner=(x:number,y:number)=>camera.transformPoint(new DOMPoint(x,y))
  const view=frame
  const quad=[corner(view.x,view.y),corner(view.x+view.w,view.y),corner(view.x+view.w,view.y+view.h),corner(view.x,view.y+view.h)]
  const handlePoint=(handle:Exclude<Handle,'move'>)=>{
    const hx=handle.includes('w')?view.x:handle.includes('e')?view.x+view.w:view.x+view.w/2
    const hy=handle.includes('n')?view.y:handle.includes('s')?view.y+view.h:view.y+view.h/2
    return corner(hx,hy)
  }
  const polygon=quad.map(p=>`${p.x},${p.y}`).join(' ')
  const cm=(px:number)=>(px/doc.dpi*2.54).toLocaleString(undefined,{maximumFractionDigits:1})
  return <>
    <svg ref={svg} className="canvas-resize-overlay" aria-label="Canvas size handles" onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      <path className="canvas-resize-shade" fillRule="evenodd" d={`M-99999 -99999H99999V99999H-99999Z M${quad.map(p=>`${p.x} ${p.y}`).join('L')}Z`}/>
      <polygon className="canvas-resize-frame" points={polygon} onPointerDown={event=>down(event,'move')}/>
      {resample&&<text className="canvas-resize-scale" x={(quad[0].x+quad[2].x)/2} y={(quad[0].y+quad[2].y)/2}>{Math.round(frame.w/doc.width*100)} %</text>}
      {HANDLES.map(handle=>{const p=handlePoint(handle);return <g key={handle} className={`canvas-resize-handle handle-${handle}`} onPointerDown={event=>down(event,handle)}>
        <circle cx={p.x} cy={p.y} r="22" className="canvas-resize-hit"/><circle cx={p.x} cy={p.y} r={handle.length===2?8:6.5}/>
      </g>})}
    </svg>
    <div className="canvas-resize-panel" role="dialog" aria-label="Canvas size">
      <header><Scaling size={17} aria-hidden/><strong>Canvas size</strong><span>{frame.w} × {frame.h} px · {cm(frame.w)} × {cm(frame.h)} cm</span></header>
      <div className="canvas-resize-fields">
        <label><span>Width</span><input type="number" inputMode="numeric" aria-label="Canvas width" min={1} max={LIMIT} value={frame.w} onChange={event=>field('w',event.target.valueAsNumber)}/></label>
        <button type="button" className={`canvas-resize-lock ${locked?'is-on':''}`} aria-pressed={locked} title="Keep proportions" aria-label="Keep proportions" onClick={()=>setLocked(!locked)}>{locked?<Link2 size={16}/>:<Link2Off size={16}/>}</button>
        <label><span>Height</span><input type="number" inputMode="numeric" aria-label="Canvas height" min={1} max={LIMIT} value={frame.h} onChange={event=>field('h',event.target.valueAsNumber)}/></label>
        {!resample&&<><label><span>X</span><input type="number" aria-label="Horizontal offset" value={frame.x} onChange={event=>field('x',event.target.valueAsNumber)}/></label>
        <label><span>Y</span><input type="number" aria-label="Vertical offset" value={frame.y} onChange={event=>field('y',event.target.valueAsNumber)}/></label></>}
      </div>
      <label className="canvas-resize-toggle"><input type="checkbox" checked={resample} onChange={event=>{const on=event.target.checked;setResample(on);if(on){setLocked(true);setFrame(clampFrame({x:0,y:0,w:frame.w,h:frame.w/ratio}))}}}/><span className="switch" aria-hidden="true"/><span>Resample canvas<small>{resample?'Scales the artwork with the canvas':'Crops or adds space; the artwork keeps its size'}</small></span></label>
      <footer>
        <button type="button" onClick={()=>{setFrame(initial)}}><RotateCcw size={15}/>Reset</button>
        <div className="grow"/>
        <button type="button" onClick={onClose}><X size={15}/>Cancel</button>
        <button type="button" className="primary" onClick={apply}><Check size={15}/>Apply</button>
      </footer>
    </div>
  </>
}
