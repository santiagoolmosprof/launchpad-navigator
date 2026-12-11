import {useEffect,useRef,useState,type PointerEvent as ReactPointerEvent} from 'react'
import {BRUSHES,Stroke} from './engine/brush'
import {TILE,context,coords} from './engine/document'
import {blank,useWorkspace} from './workspace'

export function BrushPad(){
  const [doc]=useState(()=>blank('Brush test',380,150))
  const canvas=useRef<HTMLCanvasElement>(null)
  const stroke=useRef<{id:number;engine:Stroke}|null>(null)
  const brush=useWorkspace(state=>BRUSHES[state.brush])
  useEffect(()=>{
    let frame=0
    const draw=()=>{
      if(frame)return
      frame=requestAnimationFrame(()=>{
        frame=0
        if(!canvas.current)return
        const ctx=context(canvas.current)
        ctx.clearRect(0,0,doc.width,doc.height)
        for(const key of doc.keys()){
          const [x,y]=coords(key).map(value=>value*TILE)
          ctx.drawImage(doc.composite(key),x,y)
        }
      })
    }
    doc.renderListeners.add(draw)
    draw()
    return()=>{doc.renderListeners.delete(draw);cancelAnimationFrame(frame)}
  },[doc])
  function samples(event:PointerEvent){
    const bounds=canvas.current!.getBoundingClientRect()
    const inputs=event.getCoalescedEvents?.()??[]
    return (inputs.length?inputs:[event]).map(item=>({
      x:(item.clientX-bounds.left)*doc.width/bounds.width,
      y:(item.clientY-bounds.top)*doc.height/bounds.height,
      pressure:item.pointerType==='pen'?item.pressure:1,
      angle:item.pointerType==='pen'?Math.atan2(item.tiltY,item.tiltX):0
    }))
  }
  function down(event:ReactPointerEvent<HTMLCanvasElement>){
    if(event.button!==0||stroke.current)return
    const {size,opacity,foreground,smoothing,flow,stylus}=useWorkspace.getState()
    if(stylus&&event.pointerType!=='pen')return
    const engine=new Stroke(doc,brush,size,opacity,foreground,false,'none',smoothing,flow)
    stroke.current={id:event.pointerId,engine}
    event.currentTarget.setPointerCapture(event.pointerId)
    engine.add(samples(event.nativeEvent))
  }
  function end(event:ReactPointerEvent<HTMLCanvasElement>,cancel=false){
    const current=stroke.current
    if(!current||current.id!==event.pointerId)return
    stroke.current=null
    if(cancel)current.engine.cancel()
    else current.engine.finish()
  }
  function clear(){
    stroke.current?.engine.cancel()
    stroke.current=null
    doc.layer?.pixels.clear()
    doc.history=[];doc.cursor=0;doc.touch()
  }
  return <div className="modal-body">
    <p>{brush.name} · Uses the current colour, size, opacity, flow and smoothing.</p>
    <canvas className="brush-test-pad" aria-label="Brush test canvas" ref={canvas} width={doc.width} height={doc.height}
      onPointerDown={down} onPointerMove={event=>{if(stroke.current?.id===event.pointerId)stroke.current.engine.add(samples(event.nativeEvent))}}
      onPointerUp={end} onPointerCancel={event=>end(event,true)} onLostPointerCapture={event=>end(event,true)}/>
    <div className="modal-actions"><button type="button" onClick={clear}>Clear test canvas</button></div>
  </div>
}
