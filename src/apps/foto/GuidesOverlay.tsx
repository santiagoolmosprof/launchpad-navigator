import {useRef,useState,type PointerEvent} from 'react'
import type {PaintDocument} from './engine/document'
import {moveGuide,removeGuide,useDocGuides,useGuides,type Guide} from './guides'

/** Guías de alineación sobre el lienzo: se arrastran para moverlas y se quitan sacándolas del lienzo o con doble toque. */
export function GuidesOverlay({doc,camera,width,height}:{doc:PaintDocument;camera:DOMMatrix;width:number;height:number}){
  const guides=useDocGuides(doc.id),visible=useGuides(state=>state.visible)
  const svg=useRef<SVGSVGElement>(null)
  const [dragging,setDragging]=useState<{id:string;at:number;x:number;y:number}|null>(null)
  if(!visible||!guides.length)return null
  const screen=(x:number,y:number)=>camera.transformPoint(new DOMPoint(x,y))
  const line=(guide:Guide)=>{
    const far=Math.max(doc.width,doc.height)*40
    const a=guide.axis==='x'?screen(guide.at,-far):screen(-far,guide.at),b=guide.axis==='x'?screen(guide.at,far):screen(far,guide.at)
    return {x1:a.x,y1:a.y,x2:b.x,y2:b.y}
  }
  function position(event:PointerEvent<SVGElement>,guide:Guide){
    const bounds=svg.current!.getBoundingClientRect(),x=event.clientX-bounds.x,y=event.clientY-bounds.y
    const point=camera.inverse().transformPoint(new DOMPoint(x,y))
    return {at:Math.round(guide.axis==='x'?point.x:point.y),x,y}
  }
  function down(event:PointerEvent<SVGLineElement>,guide:Guide){
    event.stopPropagation();event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    setDragging({id:guide.id,...position(event,guide)})
  }
  function move(event:PointerEvent<SVGLineElement>,guide:Guide){
    if(dragging?.id!==guide.id)return
    event.stopPropagation()
    const next=position(event,guide)
    moveGuide(doc.id,guide.id,next.at);setDragging({id:guide.id,...next})
  }
  function up(event:PointerEvent<SVGLineElement>,guide:Guide){
    if(dragging?.id!==guide.id)return
    event.stopPropagation()
    const limit=guide.axis==='x'?doc.width:doc.height,{at}=position(event,guide)
    if(at<0||at>limit)removeGuide(doc.id,guide.id)
    setDragging(null)
  }
  const outside=dragging&&(()=>{const guide=guides.find(item=>item.id===dragging.id);return guide&&(dragging.at<0||dragging.at>(guide.axis==='x'?doc.width:doc.height))})()
  return <svg ref={svg} className="guides-overlay" width={width} height={height} aria-label="Alignment guides">
    {guides.map(guide=>{const coords=line(guide);return <g key={guide.id} className={`alignment-guide ${dragging?.id===guide.id?'is-dragging':''} ${dragging?.id===guide.id&&outside?'is-removing':''}`}>
      <line {...coords} className="alignment-guide-line"/>
      <line {...coords} className="alignment-guide-hit" aria-label={guide.axis==='x'?'Vertical guide':'Horizontal guide'}
        onPointerDown={event=>down(event,guide)} onPointerMove={event=>move(event,guide)} onPointerUp={event=>up(event,guide)}
        onPointerCancel={()=>setDragging(null)} onDoubleClick={event=>{event.stopPropagation();removeGuide(doc.id,guide.id)}}/>
    </g>})}
    {dragging&&<g className="guide-badge" transform={`translate(${dragging.x+14},${dragging.y-30})`}>
      <rect width={outside?96:64} height="24" rx="12"/><text x={outside?48:32} y="16">{outside?'Remove':`${dragging.at} px`}</text>
    </g>}
  </svg>
}
