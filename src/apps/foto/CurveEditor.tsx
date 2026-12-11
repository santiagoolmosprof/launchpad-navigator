import {useEffect,useRef,useState,type PointerEvent} from 'react'
import {colourHistogram,curveLookup,identityCurve,type CurveChannel,type CurvePoint} from './engine/curves'
import type {Layer,PaintDocument} from './engine/document'

const MAX_POINTS=16
const clamp=(value:number,min:number,max:number)=>Math.round(Math.max(min,Math.min(max,value)))
type Histogram=ReturnType<typeof colourHistogram>
export function CurveEditor({doc,target,points,channel,onChange,onChannel}:{doc:PaintDocument;target?:Layer;points:CurvePoint[];channel:CurveChannel;onChange:(points:CurvePoint[])=>void;onChannel:(channel:CurveChannel)=>void}){
  const [histogram,setHistogram]=useState<Histogram|null>(null)
  const [selected,setSelected]=useState(0)
  const drag=useRef<{id:number;index:number}|null>(null)
  const current=Math.min(selected,points.length-1)
  useEffect(()=>{
    const frame=requestAnimationFrame(()=>setHistogram(colourHistogram(doc.adjustmentInput(target))))
    return()=>cancelAnimationFrame(frame)
  },[doc,target,doc.contentRevision])
  const curve=curveLookup(points)
  const path=Array.from(curve,(y,x)=>`${x} ${255-y}`).join('L')
  const bins=histogram?.[channel]
  const max=bins?Math.max(1,...bins):1
  const distribution=bins?'M0 255L'+Array.from(bins,(value,x)=>`${x} ${255-245*Math.sqrt(value/max)}`).join('L')+'L255 255Z':''
  function location(event:PointerEvent<SVGSVGElement>){
    const bounds=event.currentTarget.getBoundingClientRect()
    return {x:clamp((event.clientX-bounds.left)/bounds.width*255,0,255),
      y:clamp((1-(event.clientY-bounds.top)/bounds.height)*255,0,255)}
  }
  function update(index:number,point:CurvePoint){
    const min=index===0?0:points[index-1].x+1
    const max=index===points.length-1?255:points[index+1].x-1
    const x=index===0?0:index===points.length-1?255:clamp(point.x,min,max)
    onChange(points.map((previous,i)=>i===index?{x,y:clamp(point.y,0,255)}:previous))
  }
  function down(event:PointerEvent<SVGSVGElement>){
    if(event.button!==0||drag.current)return
    const p=location(event)
    let index=points.findIndex(point=>Math.hypot(point.x-p.x,point.y-p.y)<=13)
    if(index<0){
      if(points.length>=MAX_POINTS||p.x===0||p.x===255||points.some(point=>point.x===p.x))return
      index=points.findIndex(point=>point.x>p.x)
      onChange([...points.slice(0,index),p,...points.slice(index)])
    }
    setSelected(index)
    drag.current={id:event.pointerId,index}
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const end=(event:PointerEvent<SVGSVGElement>)=>{if(drag.current?.id===event.pointerId)drag.current=null}
  return <div className="curve-editor">
    <label>Channel<select aria-label="Channel" value={channel} onChange={event=>onChannel(event.target.value as CurveChannel)}>
      <option value="rgb">RGB – all channels</option><option value="red">Red</option><option value="green">Green</option><option value="blue">Blue</option>
    </select></label>
    <svg className={`curve-graph channel-${channel}`} viewBox="0 0 255 255" role="img" aria-label="Input histogram and tone curve"
      onPointerDown={down} onPointerMove={event=>{const active=drag.current;if(active?.id===event.pointerId)update(active.index,location(event))}}
      onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
      <path d="M64 0V255M128 0V255M192 0V255M0 64H255M0 128H255M0 192H255" className="curve-grid"/>
      {distribution&&<path d={distribution} className="curve-histogram" data-testid="curve-histogram"/>}
      <path d="M0 255L255 0" className="curve-reference"/>
      <path d={`M${path}`} className="curve-line"/>
      {points.map((point,index)=><circle key={index} cx={point.x} cy={255-point.y} r={index===current?5.5:4.5} className={index===current?'selected':''}/>)}
    </svg>
    <div className="curve-controls">
      <label>Point<select aria-label="Point" value={current} onChange={event=>setSelected(Number(event.target.value))}>{points.map((point,index)=><option key={index} value={index}>{point.x} → {point.y}</option>)}</select></label>
      <label>Input<input type="number" min={0} max={255} disabled={current===0||current===points.length-1} value={points[current].x} onChange={event=>{if(Number.isFinite(event.target.valueAsNumber))update(current,{...points[current],x:event.target.valueAsNumber})}}/></label>
      <label>Output<input type="number" min={0} max={255} value={points[current].y} onChange={event=>{if(Number.isFinite(event.target.valueAsNumber))update(current,{...points[current],y:event.target.valueAsNumber})}}/></label>
    </div>
    <div className="curve-actions">
      <button type="button" disabled={points.length>=MAX_POINTS} onClick={()=>{
        const largest=points.slice(1).reduce((best,point,i)=>point.x-points[i].x>points[best+1].x-points[best].x?i:best,0)
        const x=Math.round((points[largest].x+points[largest+1].x)/2)
        onChange([...points.slice(0,largest+1),{x,y:curve[x]},...points.slice(largest+1)])
        setSelected(largest+1)
      }}>Add point</button>
      <button type="button" disabled={current===0||current===points.length-1} onClick={()=>{onChange(points.filter((_,index)=>index!==current));setSelected(current-1)}}>Delete point</button>
      <button type="button" onClick={()=>{onChange(identityCurve());setSelected(0)}}>Reset curve</button>
    </div>
  </div>
}
