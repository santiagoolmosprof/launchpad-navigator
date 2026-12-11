import {useRef,useState,type PointerEvent} from 'react'
import {regularMesh,resizeMesh,validMesh,type Mesh} from './engine/mesh'
import type {Corner} from './engine/perspective'
import type {CanvasTransformControls} from './TransformOverlay'

type Drag={id:number;index:number;point:Corner;initial:Mesh;latest:Mesh}
export function MeshOverlay({camera,controls}:{camera:DOMMatrix;controls:CanvasTransformControls}){
  const mesh=controls.settings.mesh!
  const [notice,setNotice]=useState('')
  const svg=useRef<SVGSVGElement>(null)
  const drag=useRef<Drag|null>(null)
  const side=mesh.size+1
  const screen=mesh.nodes.map(point=>camera.transformPoint(new DOMPoint(point.x,point.y)))
  const list=(points:DOMPoint[])=>points.map(point=>`${point.x},${point.y}`).join(' ')
  function locate(event:PointerEvent<SVGElement>){
    const bounds=svg.current!.getBoundingClientRect()
    return camera.inverse().transformPoint(new DOMPoint(event.clientX-bounds.x,event.clientY-bounds.y))
  }
  function down(event:PointerEvent<SVGElement>,index:number){
    if(event.button!==0||drag.current||controls.state==='applying')return
    event.preventDefault();event.stopPropagation()
    drag.current={id:event.pointerId,index,point:locate(event),initial:mesh,latest:mesh}
    svg.current!.setPointerCapture(event.pointerId)
  }
  function move(event:PointerEvent<SVGSVGElement>){
    const active=drag.current
    if(!active||active.id!==event.pointerId)return
    event.stopPropagation()
    const pointer=locate(event),point=active.initial.nodes[active.index]
    const x=point.x+pointer.x-active.point.x,y=point.y+pointer.y-active.point.y
    const next={...active.initial,nodes:active.initial.nodes.map((previous,index)=>index===active.index?{x,y}:previous)}
    if(!validMesh(next))return
    active.latest=next
    setNotice('');controls.onChange({...controls.settings,mesh:next})
  }
  function end(event:PointerEvent<SVGSVGElement>,cancel=false){
    const active=drag.current
    if(!active||active.id!==event.pointerId)return
    drag.current=null;event.stopPropagation()
    controls.onSettle({...controls.settings,mesh:cancel?active.initial:active.latest})
  }
  const reset=()=>{
    setNotice('')
    controls.onSettle({...controls.settings,mesh:regularMesh(mesh.bounds,mesh.size)})
  }
  function changeSize(size:Mesh['size']){
    const next=resizeMesh(mesh,size)
    if(!validMesh(next)){setNotice('This warp needs the current grid.');return}
    setNotice('')
    controls.onSettle({...controls.settings,mesh:next})
  }
  return <>
    <svg ref={svg} className="transform-overlay" aria-label="Warp mesh handles" onPointerMove={move}
      onPointerUp={event=>end(event)} onPointerCancel={event=>end(event,true)} onLostPointerCapture={event=>end(event,true)}>
      {Array.from({length:side},(_,i)=><g key={i}>
        <polyline className="mesh-grid" points={list(screen.slice(i*side,(i+1)*side))}/>
        <polyline className="mesh-grid" points={list(screen.filter((_,index)=>index%side===i))}/>
      </g>)}
      {screen.map((point,index)=><g key={index} data-testid={`mesh-node-${index}`} className="transform-handle mesh-node"
        onPointerDown={event=>down(event,index)}>
        <circle cx={point.x} cy={point.y} r="14" className="transform-hit"/>
        <circle cx={point.x} cy={point.y} r="4.5"/>
      </g>)}
    </svg>
    <div className="transform-overlay-toolbar mesh-toolbar" aria-label="Mesh warp actions">
      <span role="status">{notice||(controls.state==='preview'?'Rendering preview…':controls.state==='applying'?'Applying…':'Mesh warp')}</span>
      <select aria-label="Mesh size" value={mesh.size} disabled={controls.state==='applying'} onChange={event=>changeSize(Number(event.currentTarget.value) as Mesh['size'])}>
        <option value="2">2 × 2 cells</option><option value="3">3 × 3 cells</option><option value="4">4 × 4 cells</option>
      </select>
      <button type="button" disabled={controls.state==='applying'} onClick={()=>reset()}>Reset mesh</button>
      <button type="button" onClick={controls.onCancel}>Cancel</button>
      <button type="button" className="primary" disabled={controls.state==='applying'} onClick={controls.onApply}>Apply warp</button>
    </div>
  </>
}
