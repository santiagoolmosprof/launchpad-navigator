import {useRef,type PointerEvent} from 'react'
import {affineMatrix,type AffineSettings} from './engine/transform'
import {validQuad,type Quad} from './engine/perspective'
import type {PaintDocument} from './engine/document'
import {snapLines,snapOffset} from './guides'

type Handle='move'|'rotate'|'scale'|'pivot'|'corner'
type Gesture={id:number;handle:Handle;start:DOMPoint;settings:AffineSettings;corner?:number}
export type CanvasTransformControls={
  crop?:boolean;settings:AffineSettings;onChange:(settings:AffineSettings)=>void;onSettle:(settings:AffineSettings)=>void
  onNumeric:()=>void;onApply:()=>void;onCancel:()=>void;state:'idle'|'draft'|'preview'|'applying'
}
export function TransformOverlay({doc,camera,controls}:{doc:PaintDocument;camera:DOMMatrix;controls:CanvasTransformControls}){
  const gesture=useRef<Gesture|null>(null)
  const latest=useRef(controls.settings)
  const svg=useRef<SVGSVGElement>(null)
  const {settings,state}=controls
  const bounds=doc.selection??{x:0,y:0,w:doc.width,h:doc.height}
  const matrix=affineMatrix(doc,settings),view=camera.multiply(matrix)
  const map=(x:number,y:number)=>view.transformPoint(new DOMPoint(x,y))
  const frame=settings.perspective?settings.perspective.map(point=>camera.transformPoint(new DOMPoint(point.x,point.y))):
    [map(bounds.x,bounds.y),map(bounds.x+bounds.w,bounds.y),map(bounds.x+bounds.w,bounds.y+bounds.h),map(bounds.x,bounds.y+bounds.h)]
  const middle=map(bounds.x+bounds.w/2,bounds.y)
  const centre=map(bounds.x+bounds.w/2,bounds.y+bounds.h/2)
  const axis=Math.hypot(middle.x-centre.x,middle.y-centre.y)||1
  const rotation={x:middle.x+(middle.x-centre.x)*28/axis,y:middle.y+(middle.y-centre.y)*28/axis}
  const pivot=map(settings.pivotX!,settings.pivotY!)
  function location(event:PointerEvent<SVGElement>){
    const bounds=svg.current!.getBoundingClientRect()
    return camera.inverse().transformPoint(new DOMPoint(event.clientX-bounds.x,event.clientY-bounds.y))
  }
  function down(event:PointerEvent<SVGElement>,handle:Handle,corner?:number){
    if(event.button!==0||gesture.current||state==='applying')return
    event.preventDefault();event.stopPropagation()
    svg.current!.setPointerCapture(event.pointerId)
    gesture.current={id:event.pointerId,handle,start:location(event),settings,corner}
    latest.current=settings
  }
  function move(event:PointerEvent<SVGSVGElement>){
    const active=gesture.current
    if(!active||active.id!==event.pointerId)return
    event.stopPropagation()
    const {settings:start,start:initial,handle}=active,current=location(event)
    const dx=current.x-initial.x,dy=current.y-initial.y
    const px=start.pivotX!+start.x,py=start.pivotY!+start.y
    const next={...start}
    if(start.perspective){
      const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value))
      const points=start.perspective
      const x=controls.crop&&handle==='move'?clamp(dx,-Math.min(...points.map(p=>p.x)),doc.width-Math.max(...points.map(p=>p.x))):dx
      const y=controls.crop&&handle==='move'?clamp(dy,-Math.min(...points.map(p=>p.y)),doc.height-Math.max(...points.map(p=>p.y))):dy
      const quad=points.map((point,index)=>handle==='move'||index===active.corner?
        {x:controls.crop?clamp(point.x+x,0,doc.width):point.x+x,y:controls.crop?clamp(point.y+y,0,doc.height):point.y+y}:point) as Quad
      if(!validQuad(quad))return
      next.perspective=quad
    }else if(handle==='move'){
      next.x+=dx;next.y+=dy
      const lines=snapLines(doc.id,doc.width,doc.height)
      if(lines&&!event.altKey){
        const box=affineMatrix(doc,next),corners=[[bounds.x,bounds.y],[bounds.x+bounds.w,bounds.y],[bounds.x+bounds.w,bounds.y+bounds.h],[bounds.x,bounds.y+bounds.h]].map(([x,y])=>box.transformPoint(new DOMPoint(x,y)))
        const xs=corners.map(p=>p.x),ys=corners.map(p=>p.y),tolerance=8/(Math.hypot(camera.a,camera.b)||1)
        const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys)
        next.x+=snapOffset([minX,(minX+maxX)/2,maxX],lines.x,tolerance)
        next.y+=snapOffset([minY,(minY+maxY)/2,maxY],lines.y,tolerance)
      }
    }else if(handle==='rotate'){
      const delta=(Math.atan2(current.y-py,current.x-px)-Math.atan2(initial.y-py,initial.x-px))*180/Math.PI
      next.rotation+=delta
      if(event.shiftKey)next.rotation=Math.round(next.rotation/15)*15
    }else if(handle==='scale'){
      const angle=-start.rotation*Math.PI/180
      const basis=(p:DOMPoint)=>({x:(p.x-px)*Math.cos(angle)-(p.y-py)*Math.sin(angle),y:(p.x-px)*Math.sin(angle)+(p.y-py)*Math.cos(angle)})
      const a=basis(initial),b=basis(current)
      const scale=(value:number)=>Math.min(1600,Math.max(1,value))
      if(event.shiftKey){
        if(Math.abs(a.x)>.01)next.scaleX=scale(start.scaleX*b.x/a.x)
        if(Math.abs(a.y)>.01)next.scaleY=scale(start.scaleY*b.y/a.y)
      }else{
        const factor=(a.x*b.x+a.y*b.y)/Math.max(.01,a.x*a.x+a.y*a.y)
        next.scaleX=scale(start.scaleX*factor);next.scaleY=scale(start.scaleY*factor)
      }
    }else{
      const inv=affineMatrix(doc,start).inverse()
      const origin=inv.transformPoint(new DOMPoint(0,0))
      const shift=inv.transformPoint(new DOMPoint(dx,dy))
      const x=shift.x-origin.x,y=shift.y-origin.y
      next.pivotX=start.pivotX!+x;next.pivotY=start.pivotY!+y
      next.x+=dx-x;next.y+=dy-y
    }
    latest.current=next
    controls.onChange(next)
  }
  function end(event:PointerEvent<SVGSVGElement>,cancel=false){
    const active=gesture.current
    if(!active||active.id!==event.pointerId)return
    gesture.current=null
    event.stopPropagation()
    controls.onSettle(cancel?active.settings:latest.current)
  }
  return <>
    <svg ref={svg} className="transform-overlay" aria-label="Transform handles" onPointerMove={move}
      onPointerUp={event=>end(event)} onPointerCancel={event=>end(event,true)} onLostPointerCapture={event=>end(event,true)}>
      <polygon className="transform-frame" points={frame.map(point=>`${point.x},${point.y}`).join(' ')}
        data-testid="transform-move" onPointerDown={event=>down(event,'move')}/>
      {!settings.perspective&&<line x1={middle.x} y1={middle.y} x2={rotation.x} y2={rotation.y}/>}
      {frame.map((point,index)=><g key={index} data-testid={`transform-scale-${index}`} onPointerDown={event=>down(event,settings.perspective?'corner':'scale',index)} className="transform-handle scale">
        <circle cx={point.x} cy={point.y} r="14" className="transform-hit"/>
        <rect x={point.x-4} y={point.y-4} width="8" height="8" rx="1"/>
      </g>)}
      {!settings.perspective&&<g className="transform-handle rotate" data-testid="transform-rotate" onPointerDown={event=>down(event,'rotate')}>
        <circle cx={rotation.x} cy={rotation.y} r="14" className="transform-hit"/>
        <circle cx={rotation.x} cy={rotation.y} r="5"/>
      </g>}
      {!settings.perspective&&<g className="transform-handle pivot" data-testid="transform-pivot" onPointerDown={event=>down(event,'pivot')}>
        <circle cx={pivot.x} cy={pivot.y} r="13" className="transform-hit"/>
        <circle cx={pivot.x} cy={pivot.y} r="5"/>
        <path d={`M${pivot.x-8} ${pivot.y}h16M${pivot.x} ${pivot.y-8}v16`}/>
      </g>}
    </svg>
    <div className="transform-overlay-toolbar" aria-label="Canvas transform actions">
      <span>{state==='idle'&&controls.crop?'Perspective crop':state==='idle'&&settings.perspective?'Perspective':state==='draft'?'Drag to transform':state==='preview'?'Rendering preview…':state==='applying'?'Applying…':'Transform'}</span>
      <button type="button" disabled={state==='applying'} onClick={controls.onNumeric}>{controls.crop?'Preview and size…':'Numeric…'}</button>
      <button type="button" onClick={controls.onCancel}>Cancel transform</button>
      <button type="button" className="primary" disabled={state==='applying'} onClick={controls.onApply}>{controls.crop?'Crop document':'Apply transform'}</button>
    </div>
  </>
}
