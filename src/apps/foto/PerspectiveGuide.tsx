import {useEffect,useId,useMemo,useRef,useState,type PointerEvent} from 'react'
import {ChevronDown,ChevronUp,Plus,X} from 'lucide-react'
import type {PaintDocument} from './engine/document'
import {FISHEYE_CENTRE,fisheyeHandles,fisheyeLabels,fisheyeOutline,ellipseHandles,GUIDE_LIMIT,guideColours,guidePaths,guidePreset,isDrawingGrid,moveGuidePoint,type GuideMode,type GuidePoint,type PerspectiveGuide as Guide} from './engine/perspective-guide'

const presets:[GuideMode,string][]=[['one','1 point'],['two','2 points'],['three','3 points'],['custom','Custom points'],['fisheye','Fisheye'],['grid','2D grid'],['isometric','Isometric grid'],['parallel','Parallel ruler'],['ellipse','Ellipse ruler']]
function NumberOption({label,value,min,max,onChange}:{label:string;value:number;min:number;max:number;onChange:(value:number)=>void}){
  const shown=Math.round(value*10)/10
  return <label>{label}<input aria-label={label} type="number" min={min} max={max} step="any"
    key={shown} defaultValue={shown} onBlur={event=>{
      const next=event.currentTarget.valueAsNumber
      const value=Number.isFinite(next)?Math.max(min,Math.min(max,next)):shown
      event.currentTarget.value=String(value)
      if(value!==shown)onChange(value)
    }} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();event.currentTarget.blur()}}}/></label>
}

export function PerspectiveGuide({doc,camera,width,height,tablet,editing,onClose}:{doc:PaintDocument;camera:DOMMatrix;width:number;height:number;tablet:boolean;editing:boolean;onClose:()=>void}){
  const id=useId()
  const [selected,setSelected]=useState(0),[draft,setDraft]=useState<Guide|null>(null)
  const [placing,setPlacing]=useState(false),[compact,setCompact]=useState(tablet)
  const svg=useRef<SVGSVGElement>(null)
  const moving=useRef<{id:number;index:number;guide:Guide;start:GuidePoint;point:GuidePoint;latest:Guide|null}|null>(null)
  useEffect(()=>{
    moving.current=null;setDraft(null);setPlacing(false);setCompact(tablet)
  },[editing,tablet])
  const guide=editing&&draft?draft:doc.guide
  const placingPoint=editing&&placing&&guide?.mode==='custom'
  const paths=useMemo(()=>guide?.visible?guidePaths(guide,doc.width,doc.height):[],[guide,doc.width,doc.height])
  if(!guide)return null
  const fisheye=guide.mode==='fisheye'
  const grid=isDrawingGrid(guide.mode)
  const parallel=guide.mode==='parallel',ellipse=guide.mode==='ellipse'
  const handleDistance=96/Math.max(.001,Math.hypot(camera.a,camera.b))
  const angle=guide.roll*Math.PI/180
  const rulerEnd={x:guide.centre.x+Math.cos(angle)*handleDistance,y:guide.centre.y+Math.sin(angle)*handleDistance}
  const points=ellipse?ellipseHandles(guide):parallel?[{point:guide.centre,index:0},{point:rulerEnd,index:1}]:fisheye?fisheyeHandles(guide):grid?[{point:guide.centre,index:0}]:guide.points.map((point,index)=>({point,index}))
  const picked=points.some(({index})=>index===selected)?selected:fisheye?FISHEYE_CENTRE:0
  const centreOrPoint=fisheye||grid||ellipse?guide.centre:guide.points[picked]
  const project=(point:GuidePoint)=>camera.transformPoint(new DOMPoint(point.x,point.y))
  const matrix=`matrix(${camera.a},${camera.b},${camera.c},${camera.d},${camera.e},${camera.f})`
  const adjust=(patch:Partial<Guide>)=>doc.setGuide({...guide,...patch})
  function assign(index:number,point:GuidePoint){
    if(guide)doc.setGuide(moveGuidePoint(guide,index,point))
  }
  function position(event:PointerEvent<SVGElement>){
    const bounds=svg.current!.getBoundingClientRect()
    return camera.inverse().transformPoint(new DOMPoint(event.clientX-bounds.x,event.clientY-bounds.y))
  }
  const handleRadius=tablet?24:16
  const projectedPoints=points.map(({point,index})=>{
    // En tableta, la barra lateral flotante ocupa ~80 px en un borde: los puntos fuera de vista no se esconden debajo.
    const p=project(point), inset=handleRadius+2, side=tablet?inset+80:inset
    const x=Math.max(side,Math.min(width-side,p.x)),y=Math.max(inset,Math.min(height-inset,p.y))
    return {x,y,index,offscreen:p.x<0||p.x>width||p.y<0||p.y>height}
  })
  function down(event:PointerEvent<SVGElement>){
    if(event.button!==0||moving.current)return
    event.preventDefault();event.stopPropagation()
    const bounds=svg.current!.getBoundingClientRect()
    const x=event.clientX-bounds.x,y=event.clientY-bounds.y
    let index=picked
    let distance=Infinity
    projectedPoints.forEach(point=>{
      const i=point.index
      const next=Math.hypot(point.x-x,point.y-y)
      if(next<distance-.5||Math.abs(next-distance)<=.5&&i===picked){index=i;distance=next}
    })
    setSelected(index)
    const handle=points.find(point=>point.index===index)
    if(!handle)return
    moving.current={id:event.pointerId,index,guide:guide!,start:position(event),point:handle.point,latest:null}
    svg.current!.setPointerCapture(event.pointerId)
  }
  function move(event:PointerEvent<SVGSVGElement>){
    const active=moving.current
    if(!active||active.id!==event.pointerId)return
    event.stopPropagation()
    const p=position(event),current=active.point
    active.latest=moveGuidePoint(active.guide,active.index,{x:Math.max(-1e6,Math.min(1e6,current.x+p.x-active.start.x)),y:Math.max(-1e6,Math.min(1e6,current.y+p.y-active.start.y))})
    setDraft(active.latest)
  }
  function end(event:PointerEvent<SVGSVGElement>,cancel=false){
    const active=moving.current
    if(!active||active.id!==event.pointerId)return
    moving.current=null;setDraft(null)
    event.stopPropagation()
    if(!cancel&&active.latest)doc.setGuide(active.latest)
  }
  function place(event:PointerEvent<SVGRectElement>){
    if(event.button!==0||!guide||guide.points.length>=GUIDE_LIMIT)return
    event.preventDefault();event.stopPropagation()
    const point=position(event)
    if(Math.abs(point.x)>1e6||Math.abs(point.y)>1e6)return
    doc.setGuide({...guide,points:[...guide.points,{x:point.x,y:point.y}]})
    setSelected(guide.points.length);setPlacing(false)
  }
  function close(){
    setPlacing(false);moving.current=null;setDraft(null);onClose()
  }
  return <>
    {(guide.visible||placingPoint)&&<svg ref={svg} className="perspective-guide" aria-label="Perspective guide overlay"
      onPointerMove={move} onPointerUp={event=>end(event)} onPointerCancel={event=>end(event,true)} onLostPointerCapture={event=>end(event,true)}>
      <defs><clipPath id={id}><rect width={doc.width} height={doc.height}/></clipPath></defs>
      <g visibility={guide.visible?undefined:'hidden'} transform={matrix} clipPath={`url(#${id})`} opacity={guide.opacity}>
        {paths.map(({colour,path},index)=><path key={index} data-testid="perspective-family" d={path} stroke={colour}/>)}
        {fisheye?<path d={fisheyeOutline(guide)} className="perspective-lens"/>:
          !grid&&!ellipse&&<path d={`M0 ${guide.horizon}h${doc.width}`} className="perspective-horizon"/>}
      </g>
      {editing&&parallel&&<line className="parallel-ruler-arm" x1={projectedPoints[0].x} y1={projectedPoints[0].y}
        x2={projectedPoints[1].x} y2={projectedPoints[1].y}/>}
      {points.map(({point,index},i)=>{
        if((parallel||ellipse)&&!editing)return null
        const handle=editing
        const p=handle?projectedPoints[i]:project(point)
        const color=guideColours[index%guideColours.length],active=handle&&index===picked
        return <g key={index} data-testid={handle?`guide-point-${index}`:'guide-marker'}
          className={handle?`perspective-handle ${active?'selected':''}`:''} onPointerDown={handle?down:undefined}
          style={{'--point-color':color} as React.CSSProperties}>
          {handle&&<circle cx={p.x} cy={p.y} r={handleRadius} className="perspective-hit"/>}
          {handle?<g className={`perspective-knob${projectedPoints[i].offscreen?' offscreen':''}`} transform={`translate(${p.x} ${p.y})`}>
            {active&&<circle r={22} className="perspective-halo"/>}
            <circle r={active?13:10} className="perspective-ring"/>
            <circle r={active?13:10} className="perspective-point"/>
            <circle r={active?4.5:3.5} className="perspective-core"/>
          </g>:<circle cx={p.x} cy={p.y} r={3} className="perspective-marker" fill={color}/>}
          {editing&&<text className="perspective-label" x={p.x+(p.x>width-90?-20:20)} y={p.y+4}
            textAnchor={p.x>width-90?'end':'start'}>{fisheye?fisheyeLabels[index]:parallel?(index===0?'Ruler origin':'Angle'):ellipse?['Ellipse centre','Width and angle','Height'][index]:grid?'Grid origin':`VP ${index+1}`}</text>}
        </g>
      })}
      {placingPoint&&<rect className="perspective-placement" width={width} height={height} onPointerDown={place}/>}
    </svg>}
    {editing&&<section className="perspective-panel" aria-label="Perspective guide settings" onPointerDown={event=>event.stopPropagation()}
      onPointerMove={event=>event.stopPropagation()} onPointerUp={event=>event.stopPropagation()} onWheel={event=>event.stopPropagation()}>
      <header><strong>Perspective guide</strong><div>
        <button type="button" aria-label="Guide settings" aria-expanded={!compact} onClick={()=>setCompact(!compact)}
          title="Toggle guide settings">{compact?<ChevronDown size={16}/>:<ChevronUp size={16}/>}</button>
        <button type="button" aria-label="Close guide settings" onClick={close}><X size={16}/></button>
      </div></header>
      {!fisheye&&!grid&&!ellipse&&<div className="perspective-point-list" role="group" aria-label="Vanishing points">
        {guide.points.map((_,index)=><button type="button" key={index} aria-label={`Select point ${index+1}`}
          aria-pressed={index===picked} onClick={()=>{setSelected(index);setPlacing(false)}}
          style={{'--point-color':guideColours[index%guideColours.length]} as React.CSSProperties}>
          <span aria-hidden="true"/>{index+1}
        </button>)}
      </div>}
      {fisheye&&<div className="perspective-point-list" role="group" aria-label="Fisheye handles">
        {points.map(({index})=><button type="button" key={index} aria-pressed={index===picked}
          onClick={()=>setSelected(index)}>{fisheyeLabels[index]}</button>)}
      </div>}
      {guide.mode==='custom'&&<div className="perspective-actions">
        <button type="button" aria-pressed={placing} onClick={()=>setPlacing(!placing)} disabled={guide.points.length>=GUIDE_LIMIT}>
          {!placing&&<Plus size={14}/>} {placing?'Cancel placement':'Add point'}
        </button>
        <button type="button" disabled={guide.points.length<=1} onClick={()=>{
          adjust({points:guide.points.filter((_,index)=>index!==picked)});setSelected(Math.max(0,picked-1));setPlacing(false)
        }}>Remove point</button>
      </div>}
      {placingPoint&&<span role="status">Tap the canvas to place the point</span>}
      <label>Projection<select aria-label="Guide projection" value={guide.mode} onChange={event=>{
        doc.setGuide(guidePreset(event.target.value as GuideMode,doc.width,doc.height,guide));setSelected(event.target.value==='fisheye'?FISHEYE_CENTRE:0);setPlacing(false)
      }}>{presets.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      <div className="perspective-settings" hidden={compact}>
        <div className="perspective-fields">
          {grid?<NumberOption label="Grid spacing (px)" value={guide.spacing??48} min={4} max={8192} onChange={spacing=>adjust({spacing})}/>:
            <NumberOption label="Density" value={guide.density} min={3} max={24} onChange={density=>adjust({density:Math.round(density)})}/>}
          <NumberOption label="Opacity (%)" value={guide.opacity*100} min={10} max={100} onChange={opacity=>adjust({opacity:opacity/100})}/>
        </div>
        {grid&&<NumberOption label={parallel?"Ruler angle (°)":"Grid rotation (°)"} value={guide.roll} min={-180} max={180} onChange={roll=>adjust({roll})}/>}
        {ellipse&&<div className="perspective-fields">
          <NumberOption label="Width radius (px)" value={guide.ellipseRadii![0]} min={4} max={32768}
            onChange={radius=>adjust({ellipseRadii:[radius,guide.ellipseRadii![1]]})}/>
          <NumberOption label="Height radius (px)" value={guide.ellipseRadii![1]} min={4} max={32768}
            onChange={radius=>adjust({ellipseRadii:[guide.ellipseRadii![0],radius]})}/>
          <NumberOption label="Ellipse rotation (°)" value={guide.roll} min={-180} max={180} onChange={roll=>adjust({roll})}/>
        </div>}
        {fisheye?<div className="perspective-fields">
          <NumberOption label="Field of view (°)" value={guide.fov} min={90} max={240} onChange={fov=>adjust({fov})}/>
          <NumberOption label="Radius (px)" value={guide.radius} min={1} max={1e6} onChange={radius=>adjust({radius})}/>
          <NumberOption label="Lens roll (°)" value={guide.roll} min={-180} max={180} onChange={roll=>adjust({roll})}/>
        </div>:null}
        {fisheye&&picked!==FISHEYE_CENTRE&&<div className="perspective-actions">
          <NumberOption label="Directional scale (%)" value={(guide.stretch?.[picked]??1)*100} min={25} max={400}
            onChange={value=>{
              const stretch:NonNullable<Guide['stretch']>=[...(guide.stretch??[1,1,1,1])]
              stretch[picked]=value/100
              adjust({stretch})
            }}/>
          <button type="button" disabled={!guide.stretch} onClick={()=>adjust({stretch:undefined})}>Reset expansion</button>
        </div>}
        <div className="perspective-fields">
          <NumberOption label={grid?'Origin X (px)':fisheye||ellipse?'Centre X (px)':'Point X (px)'} value={centreOrPoint.x} min={-1e6} max={1e6} onChange={x=>assign(fisheye?FISHEYE_CENTRE:ellipse?0:picked,{...centreOrPoint,x})}/>
          <NumberOption label={grid?'Origin Y (px)':fisheye||ellipse?'Centre Y (px)':'Point Y (px)'} value={centreOrPoint.y} min={-1e6} max={1e6} onChange={y=>assign(fisheye?FISHEYE_CENTRE:ellipse?0:picked,{...centreOrPoint,y})}/>
        </div>
        {!fisheye&&!grid&&!ellipse&&<NumberOption label="Horizon Y (px)" value={guide.horizon} min={-1e6} max={1e6} onChange={horizon=>adjust({
          horizon,points:guide.mode==='custom'?guide.points:guide.points.map((point,index)=>index<2?{...point,y:horizon}:point)
        })}/>}
        <label className="perspective-check"><input type="checkbox" checked={guide.visible} onChange={event=>adjust({visible:event.target.checked})}/>Show guide</label>
      </div>
      <label className="perspective-check"><input type="checkbox" checked={guide.assist} onChange={event=>adjust({assist:event.target.checked})}/>Drawing assist</label>
    </section>}
  </>
}
