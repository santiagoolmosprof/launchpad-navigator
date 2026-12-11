import {LiquifyOverlay} from './LiquifyOverlay'
import {MeshOverlay} from './MeshOverlay'
import {paintGradient} from './engine/gradient'
import {PerspectiveGuide} from './PerspectiveGuide'
import {guideConstraint} from './engine/perspective-guide'
import {TransformOverlay,type CanvasTransformControls} from './TransformOverlay'
import {contiguousSelection,mergeSelection,selectionPath,shapeSelection,type SelectionMode} from './engine/selection'
import {paintRegion} from './engine/adjustments'
import {useCallback,useEffect,useLayoutEffect,useRef,useState,type PointerEvent as ReactPointerEvent} from 'react'
import {Hand,Minus,Plus,Scan,RotateCcw,FlipHorizontal2} from 'lucide-react'
import {Stroke,type Point as BrushPoint} from './engine/brush'
import {TILE,context,type PaintDocument,type Rect} from './engine/document'
import {cameraMatrix,createRenderer,fitCamera,type Camera} from './engine/renderer'
import {activeBrush,settings,useWorkspace} from './workspace'
export type ViewAction='fit'|'fit-selection'|'actual'|'in'|'out'|'left'|'right'|'reset'|'mirror'
type Point={x:number;y:number}
type Drag={id:number;start:Point;view:Point;camera:Camera;kind:'hand'|'select'|'ellipse'|'lasso'|'move'|'rotate'|'stroke'|'gradient';stroke?:Stroke; path?:Point[]; mode?:SelectionMode; constrain?:(point:BrushPoint,finished?:boolean)=>BrushPoint[]}
const bounded=(zoom:number)=>Math.max(.015,Math.min(32,zoom))
const selection=(a:Point,b:Point):Rect=>({x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(a.x-b.x),h:Math.abs(a.y-b.y)})
export function Viewport({doc,action,onView,onDiagnostics,onError,space,alt,transformControls,previewDocument,tablet,guideEditing,onCloseGuide,liquify,onCloseLiquify}:{doc:PaintDocument;action:{kind:ViewAction;nonce:number}|null;onView:(camera:Camera)=>void;onDiagnostics:(s:{backend:string;ms:number;tiles:number;inkMs:number|null})=>void;onError:(error:unknown)=>void;space:boolean;alt:boolean;transformControls?:CanvasTransformControls;previewDocument?:PaintDocument;tablet:boolean;guideEditing:boolean;onCloseGuide:()=>void;liquify:boolean;onCloseLiquify:()=>void}){
  const body=useRef<HTMLDivElement>(null),gpu=useRef<HTMLCanvasElement>(null),fallback=useRef<HTMLCanvasElement>(null)
  const renderer=useRef<ReturnType<typeof createRenderer>|null>(null), raf=useRef(0)
  const [liquifyPreview,setLiquifyPreview]=useState<PaintDocument|undefined>(undefined)
  const scene=liquify?liquifyPreview:previewDocument
  const previewRef=useRef(scene)
  previewRef.current=scene
  const brushCursor=useRef<HTMLSpanElement>(null)
  const [gradientLine,setGradientLine]=useState<{a:Point;b:Point}|null>(null)
  const gradientJob=useRef<AbortController|null>(null)
  const pendingPoints=useRef<BrushPoint[]>([])
  const lastInput=useRef<BrushPoint|null>(null)
  const lastDiagnostics=useRef(-Infinity)
  const queuedAt=useRef<number|null>(null),lastInk=useRef<number|null>(null)
  const [dimensions,setDimensions]=useState({w:1,h:1})
  const [camera,setCamera]=useState<Camera>({x:0,y:0,zoom:1,angle:0,mirror:false})
  const [draft,setDraft]=useState<Rect|null>(null)
  const [moving,setMoving]=useState(false)
  const cameraRef=useRef(camera),drag=useRef<Drag|null>(null),fitted=useRef(false),lastAction=useRef<number | undefined>(undefined)
  const touches=useRef(new Map<number,Point>())
  const tool=useWorkspace(s=>s.tool), brushSize=useWorkspace(s=>s.size)
  const [draftPath,setDraftPath]=useState<Point[]>([])
  const wand=useRef<AbortController|null>(null)
  const rect=doc.selection
  const {w,h}=dimensions
  const schedule=useCallback(()=>{
    if(raf.current)return
    raf.current=requestAnimationFrame(()=>{
      const points=pendingPoints.current
      pendingPoints.current=[]
      const start=performance.now()
      if(points.length)drag.current?.stroke?.add(points)
      raf.current=0
      if(!renderer.current||w<2||h<2)return
      renderer.current.draw(previewRef.current??doc,cameraRef.current,w,h)
      const now=performance.now()
      if(queuedAt.current!==null){lastInk.current=now-queuedAt.current;queuedAt.current=null}
      if(!drag.current?.stroke||now-lastDiagnostics.current>=300){
        lastDiagnostics.current=now
        onDiagnostics({backend:renderer.current.backend,ms:now-start,tiles:doc.composites.size,inkMs:lastInk.current})
      }
    })
  },[doc,w,h,onDiagnostics])
  useLayoutEffect(()=>schedule(),[scene,schedule])
  useLayoutEffect(()=>{
    renderer.current=createRenderer(gpu.current!,fallback.current!)
    const observer=new ResizeObserver(([entry])=>setDimensions({w:entry.contentRect.width,h:entry.contentRect.height}))
    observer.observe(body.current!)
    return ()=>{observer.disconnect();wand.current?.abort();gradientJob.current?.abort();drag.current?.stroke?.cancel();renderer.current?.dispose();cancelAnimationFrame(raf.current);raf.current=0}
  },[])
  useLayoutEffect(()=>{
    if(w<100||h<100)return
    const next=fitCamera(w,h,doc)
    if(!fitted.current){fitted.current=true;cameraRef.current=next;setCamera(next)}
    schedule()
  },[doc,w,h,schedule])
  useEffect(()=>{const listener=()=>schedule();doc.renderListeners.add(listener);return()=>{doc.renderListeners.delete(listener)}},[doc,schedule])
  const update=useCallback((next:Camera)=>{
    cameraRef.current=next;setCamera(next);onView(next);schedule()
  },[onView,schedule])
  useEffect(()=>{if(fitted.current)onView(camera)},[camera,onView])
  const zoomAt=useCallback((factor:number,p:Point)=>{
    const current=cameraRef.current, zoom=bounded(current.zoom*factor), scale=zoom/current.zoom
    update({...current,zoom,x:p.x+(current.x-p.x)*scale,y:p.y+(current.y-p.y)*scale})
  },[update])
  const command=useCallback((kind:ViewAction)=>{
    const current=cameraRef.current
    if(kind==='fit')update(fitCamera(w,h,doc))
    if(kind==='fit-selection'&&doc.selection){
      const selection=doc.selection
      // Fit the rotated selection bounds while preserving view rotation and mirroring.
      const unit=cameraMatrix({...current,x:0,y:0,zoom:1},doc)
      const width=Math.abs(unit.a)*selection.w+Math.abs(unit.c)*selection.h
      const height=Math.abs(unit.b)*selection.w+Math.abs(unit.d)*selection.h
      const zoom=bounded(Math.min(Math.max(1,w-94)/width,Math.max(1,h-82)/height))
      const centre=unit.transformPoint(new DOMPoint(selection.x+selection.w/2,selection.y+selection.h/2))
      update({...current,zoom,x:w/2-centre.x*zoom,y:h/2-centre.y*zoom})
    }
    if(kind==='actual')update({...current,x:w/2,y:h/2,zoom:1})
    if(kind==='in'||kind==='out')zoomAt(kind==='in'?1.25:.8,{x:w/2,y:h/2})
    if(kind==='left'||kind==='right')update({...current,angle:current.angle+(kind==='left'?-15:15)})
    if(kind==='reset')update({...current,angle:0,mirror:false})
    if(kind==='mirror')update({...current,mirror:!current.mirror})
  },[doc,w,h,update,zoomAt])
  useEffect(()=>{if(action && lastAction.current!==action.nonce){lastAction.current=action.nonce;command(action.kind)}},[action,command])
  useEffect(()=>{
    const node=body.current!
    const wheel=(event:WheelEvent)=>{
      if(event.target instanceof Element&&event.target.closest('.perspective-panel'))return
      event.preventDefault()
      const element=node.getBoundingClientRect(), delta=event.deltaY*(event.deltaMode===1?16:1)
      zoomAt(Math.exp(-delta*.0016),{x:event.clientX-element.x,y:event.clientY-element.y})
    }
    node.addEventListener('wheel',wheel,{passive:false})
    return()=>node.removeEventListener('wheel',wheel)
  },[zoomAt])
  function local(event:{clientX:number;clientY:number}){
    const bounds=body.current!.getBoundingClientRect()
    return {x:event.clientX-bounds.x,y:event.clientY-bounds.y}
  }
  function pixel(p:Point){return cameraMatrix(cameraRef.current,doc).inverse().transformPoint(new DOMPoint(p.x,p.y))}
  function sample(point:Point){
    const x=Math.floor(point.x),y=Math.floor(point.y)
    if(x<0||y<0||x>=doc.width||y>=doc.height)return
    const color=context(doc.composite(`${Math.floor(x/TILE)},${Math.floor(y/TILE)}`)).getImageData(x%TILE,y%TILE,1,1).data
    if(color[3])settings({foreground:'#'+Array.from(color.slice(0,3),v=>v.toString(16).padStart(2,'0')).join('')})
  }
  function points(event:PointerEvent){
    const inputs=event.getCoalescedEvents?.()??[]
    const tail=inputs.at(-1)
    const samples=tail&&tail.clientX===event.clientX&&tail.clientY===event.clientY&&tail.pressure===event.pressure?inputs:[...inputs,event]
    let lastPressure=lastInput.current?.pressure??.5
    const bounds=body.current!.getBoundingClientRect()
    const inv=cameraMatrix(cameraRef.current,doc).inverse()
    return samples.map(item=>{
      const x=item.clientX-bounds.x,y=item.clientY-bounds.y
      if(item.pressure>0)lastPressure=item.pressure
      return {x:inv.a*x+inv.c*y+inv.e,y:inv.b*x+inv.d*y+inv.f,
        pressure:item.pointerType==='pen'?lastPressure:1,
        angle:item.pointerType==='pen'?Math.atan2(item.tiltY,item.tiltX):0}
    })
  }
  function showCursor(point:Point|null){
    const cursor=brushCursor.current
    if(!cursor)return
    cursor.hidden=!point
    if(point)cursor.style.transform=`translate3d(${point.x}px,${point.y}px,0) translate(-50%,-50%)`
  }
  function down(event:ReactPointerEvent<HTMLDivElement>){
    if(transformControls||liquify||event.button!==0&&event.button!==1)return
    const p=local(event),start=pixel(p),current=cameraRef.current
    if(event.pointerType==='touch'){
      touches.current.set(event.pointerId,p)
      if(touches.current.size>1){drag.current?.stroke?.cancel();drag.current=null}
      event.currentTarget.setPointerCapture(event.pointerId);return
    }
    if(drag.current||guideEditing&&!space&&event.button!==1&&tool!=='hand'&&tool!=='zoom'&&tool!=='rotate')return
    wand.current?.abort();gradientJob.current?.abort()
    const config=useWorkspace.getState()
    let kind:Drag['kind']='stroke'
    if(space||event.button===1||tool==='hand')kind='hand'
    else if(alt||tool==='sample'){sample(start);return}
    else if(tool==='zoom'){zoomAt(event.shiftKey?.8:1.25,p);return}
    else if(tool==='rotate')kind='rotate'
    else if(tool==='wand'||tool==='bucket'){
      const controller=new AbortController()
      wand.current=controller
      void contiguousSelection(doc,start,config.tolerance,controller.signal).then(result=>{
        if(!result||controller.signal.aborted)return
        if(tool==='wand')mergeSelection(doc,result,event.shiftKey?'add':config.selectionMode)
        else paintRegion(doc,config.foreground,result)
      }).catch(error=>{if(!controller.signal.aborted)onError(error)})
      return
    }
    else if(tool==='select'||tool==='ellipse'||tool==='lasso'||tool==='gradient')kind=tool
    else if(tool==='move'){if(doc.selection){onError(Error('Deselect before moving the entire layer.'));return};kind='move'}
    else if(config.stylus&&event.pointerType!=='pen')return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current={id:event.pointerId,start,view:p,camera:current,kind}
    if(kind==='stroke'){
      if(start.x<0||start.y<0||start.x>=doc.width||start.y>=doc.height){drag.current=null;return}
      const stroke=new Stroke(doc,activeBrush(),config.size,config.opacity,config.foreground,tool==='eraser',config.symmetry,config.smoothing,config.flow,config.radialCopies)
      drag.current.stroke=stroke
      if(doc.guide?.visible&&doc.guide.assist)drag.current.constrain=guideConstraint<BrushPoint>(doc.guide,start,current.zoom)
      const samples=points(event.nativeEvent)
      lastInput.current=samples.at(-1)??null
      queuedAt.current=performance.now()
      stroke.add(samples)
    }
    if(kind==='select'||kind==='ellipse'||kind==='lasso'){
      drag.current.mode=event.shiftKey?'add':config.selectionMode
      if(kind==='lasso'){drag.current.path=[start];setDraftPath([start])}
      else setDraft(selection(start,start))
    }
    if(kind==='gradient')setGradientLine({a:start,b:start})
    if(kind==='hand'||kind==='rotate')setMoving(true)
  }
  function move(event:ReactPointerEvent<HTMLDivElement>){
    const p=local(event)
    if(touches.current.has(event.pointerId)){
      const before=[...touches.current.values()]
      touches.current.set(event.pointerId,p)
      const now=[...touches.current.values()],current=cameraRef.current
      if(now.length===1){update({...current,x:current.x+now[0].x-before[0].x,y:current.y+now[0].y-before[0].y});return}
      const pair=(items:Point[])=>({x:(items[0].x+items[1].x)/2,y:(items[0].y+items[1].y)/2,dx:items[1].x-items[0].x,dy:items[1].y-items[0].y})
      const a=pair(before),b=pair(now), distance=Math.hypot(a.dx,a.dy)
      if(distance<3)return
      const delta=Math.atan2(b.dy,b.dx)-Math.atan2(a.dy,a.dx), zoom=bounded(current.zoom*Math.hypot(b.dx,b.dy)/distance)
      const scale=zoom/current.zoom, c=Math.cos(delta)*scale,s=Math.sin(delta)*scale
      update({...current,zoom,angle:current.angle+delta*180/Math.PI,x:b.x+(current.x-a.x)*c-(current.y-a.y)*s,y:b.y+(current.x-a.x)*s+(current.y-a.y)*c})
      return
    }
    showCursor(p)
    const active=drag.current
    if(!active||active.id!==event.pointerId)return
    if(active.kind==='stroke'){
      const samples=points(event.nativeEvent)
      lastInput.current=samples.at(-1)??lastInput.current
      const ink=active.constrain?samples.flatMap(point=>active.constrain!(point)):samples
      if(ink.length){
        queuedAt.current??=performance.now()
        pendingPoints.current.push(...ink)
        schedule()
      }
    }
    if(active.kind==='gradient')setGradientLine({a:active.start,b:pixel(p)})
    if(active.kind==='select'||active.kind==='ellipse')setDraft(selection(active.start,pixel(p)))
    if(active.path){
      const current=pixel(p),last=active.path.at(-1)!
      if(Math.hypot(current.x-last.x,current.y-last.y)>=.7){
        active.path.push(current);setDraftPath([...active.path])
      }
    }
    if(active.kind==='hand')update({...active.camera,x:active.camera.x+p.x-active.view.x,y:active.camera.y+p.y-active.view.y})
    if(active.kind==='rotate')update({...active.camera,angle:active.camera.angle+(p.x-active.view.x)*.5})
  }
  function end(event:ReactPointerEvent<HTMLDivElement>,cancel=false){
    touches.current.delete(event.pointerId)
    const active=drag.current
    if(!active||active.id!==event.pointerId)return
    drag.current=null;setMoving(false);setDraft(null);setDraftPath([]);setGradientLine(null)
    const remaining=pendingPoints.current
    pendingPoints.current=[]
    const previousInput=lastInput.current
    lastInput.current=null
    if(cancel){queuedAt.current=null;active.stroke?.cancel();return}
    const p=pixel(local(event))
    if(active.kind==='stroke'&&active.stroke){
      active.stroke.add(remaining)
      if(previousInput){
        const ending={...previousInput,...p}
        const samples=active.constrain?active.constrain(ending,true):[ending]
        active.stroke.add(samples,true)
      }
      active.stroke.finish()
    }
    if(active.kind==='gradient'){
      const config=useWorkspace.getState(),job=new AbortController()
      gradientJob.current=job
      void paintGradient(doc,active.start,p,{style:config.gradientStyle,stops:config.gradientStops,
        foreground:config.foreground,background:config.background,opacity:config.opacity},job.signal)
        .catch(error=>{if(!job.signal.aborted)onError(error)})
    }
    if(active.mode){
      try{
        let box=selection(active.start,p)
        if(active.path&&active.path.length>=3){
          active.path.push(p)
          const ranges=active.path.reduce((r,point)=>({
            minX:Math.min(r.minX,point.x),minY:Math.min(r.minY,point.y),
            maxX:Math.max(r.maxX,point.x),maxY:Math.max(r.maxY,point.y)
          }),{minX:p.x,minY:p.y,maxX:p.x,maxY:p.y})
          box={x:Math.floor(ranges.minX),y:Math.floor(ranges.minY),w:Math.ceil(ranges.maxX)-Math.floor(ranges.minX),h:Math.ceil(ranges.maxY)-Math.floor(ranges.minY)}
        }
        const rounded={x:Math.round(box.x),y:Math.round(box.y),w:Math.round(box.w),h:Math.round(box.h)}
        const next=active.kind==='ellipse'?shapeSelection(doc,rounded,'ellipse'):
          active.kind==='lasso'?(active.path&&active.path.length>=4?shapeSelection(doc,box,'lasso',active.path):null):
          rounded.w&&rounded.h?rounded:null
        if(next)mergeSelection(doc,next,active.mode)
        else if(active.mode==='replace')doc.select(null)
      }catch(error){onError(error)}
    }
    if(active.kind==='move')doc.move(Math.round(p.x-active.start.x),Math.round(p.y-active.start.y))
  }
  const m=cameraMatrix(camera,doc), transform=`matrix(${m.a},${m.b},${m.c},${m.d},${m.e},${m.f})`
  const draftOutline=draftPath.length?'M'+draftPath.map(point=>`${point.x} ${point.y}`).join('L')+'Z':
    draft&&drag.current?.kind==='ellipse'?`M${draft.x} ${draft.y+draft.h/2}a${draft.w/2} ${draft.h/2} 0 1 0 ${draft.w} 0a${draft.w/2} ${draft.h/2} 0 1 0 ${-draft.w} 0Z`:
    draft?selectionPath(draft):''
  const marquee=draftOutline||(rect?selectionPath(rect):''), brush=['brush','pencil','eraser'].includes(tool)&&!space&&!alt
  return <section className="viewport" aria-label="Painting workspace">
    <div ref={body} className={`paint-surface tool-${space?'hand':alt?'sample':tool} ${moving?'moving':''}`} data-testid="painting-surface"
      onPointerDown={down} onPointerMove={move} onPointerUp={e=>end(e)} onPointerCancel={e=>end(e,true)} onLostPointerCapture={e=>end(e,true)} onPointerLeave={()=>showCursor(null)} onContextMenu={e=>e.preventDefault()}>
      <div className="artboard-shadow" style={{width:doc.width,height:doc.height,transform}} data-testid="artboard" />
      <canvas ref={fallback} className="viewport-canvas" /><canvas ref={gpu} className="viewport-canvas" aria-label="Raster artwork"/>
      {marquee&&!transformControls&&!liquify&&<svg className="marquee" aria-label="Selection outline"><g transform={transform}><path d={marquee}/><path className="ants" d={marquee}/></g></svg>}
      {gradientLine&&<svg className="gradient-gesture" aria-label="Gradient direction">
        <g transform={transform}>
          <line x1={gradientLine.a.x} y1={gradientLine.a.y} x2={gradientLine.b.x} y2={gradientLine.b.y}/>
          <circle cx={gradientLine.a.x} cy={gradientLine.a.y} r={4/camera.zoom}/>
          <circle cx={gradientLine.b.x} cy={gradientLine.b.y} r={4/camera.zoom}/>
        </g>
      </svg>}
      {brush&&!transformControls&&!liquify&&<span ref={brushCursor} hidden className="brush-cursor" style={{width:Math.max(4,brushSize*camera.zoom),height:Math.max(4,brushSize*camera.zoom)}}/>}
      {!transformControls&&!liquify&&doc.guide&&<PerspectiveGuide doc={doc} camera={m} width={w} height={h} tablet={tablet} editing={guideEditing} onClose={onCloseGuide}/>}
      {liquify&&<LiquifyOverlay doc={doc} camera={m} onPreview={setLiquifyPreview} onClose={onCloseLiquify} onError={onError}/>}
      {transformControls&&(transformControls.settings.mesh?<MeshOverlay camera={m} controls={transformControls}/>:<TransformOverlay doc={doc} camera={m} controls={transformControls}/>)}
    </div>
    <div className="canvas-caption"><span>{doc.name}</span><span>{doc.width} × {doc.height} px</span></div>
    <div className="view-float" aria-label="Canvas navigation">
      <button title="Hand tool" aria-label="Hand tool" onClick={()=>settings({tool:'hand'})}><Hand size={15}/></button><i/>
      <button title="Zoom out" aria-label="Zoom out" onClick={()=>command('out')}><Minus size={15}/></button>
      <button className="zoom-readout" title="Actual pixels" onClick={()=>command('actual')}>{Math.round(camera.zoom*100)}%</button>
      <button title="Zoom in" aria-label="Zoom in" onClick={()=>command('in')}><Plus size={15}/></button><i/>
      <button title="Fit canvas" aria-label="Fit canvas" onClick={()=>command('fit')}><Scan size={15}/></button>
      <button title="Reset rotation" aria-label="Reset rotation" onClick={()=>command('reset')}><RotateCcw size={14}/></button>
      <button title="Mirror view" aria-label="Mirror view" onClick={()=>command('mirror')}><FlipHorizontal2 size={15}/></button>
    </div>
  </section>
}
