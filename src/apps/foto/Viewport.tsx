import {LiquifyOverlay} from './LiquifyOverlay'
import {MeshOverlay} from './MeshOverlay'
import {paintGradient} from './engine/gradient'
import {PerspectiveGuide} from './PerspectiveGuide'
import {guideConstraint} from './engine/perspective-guide'
import {TransformOverlay,type CanvasTransformControls} from './TransformOverlay'
import {contiguousSelection,mergeSelection,selectionPath,shapeSelection,type SelectionMode} from './engine/selection'
import {FillSampler,paintFill} from './engine/fill'
import {constrainShape,paintShape,shapePath} from './engine/shapes'
import {GuidesOverlay} from './GuidesOverlay'
import {CanvasResize} from './CanvasResize'
import {addGuide,snapPoint} from './guides'
import {useCallback,useEffect,useLayoutEffect,useRef,useState,type PointerEvent as ReactPointerEvent} from 'react'
import {Hand,Minus,Plus,Scan,RotateCcw,FlipHorizontal2} from 'lucide-react'
import {Stroke,type Point as BrushPoint} from './engine/brush'
import {TILE,context,type PaintDocument,type Rect} from './engine/document'
import {cameraMatrix,createRenderer,fitCamera,type Camera} from './engine/renderer'
import {activeBrush,settings,useWorkspace} from './workspace'
export type ViewAction='fit'|'fit-selection'|'actual'|'in'|'out'|'left'|'right'|'reset'|'mirror'
type Point={x:number;y:number}
type Drag={id:number;start:Point;view:Point;camera:Camera;kind:'hand'|'select'|'ellipse'|'lasso'|'move'|'rotate'|'stroke'|'gradient'|'shape';shapeEnd?:Point;stroke?:Stroke; path?:Point[]; mode?:SelectionMode; constrain?:(point:BrushPoint,finished?:boolean)=>BrushPoint[]}
/** Si alguna vez llega un Apple Pencil, el dedo deja de pintar (como en Procreate) y pasa a mover el lienzo. */
let penSeen=false
type TouchGesture={start:number;max:number;moved:number;camera:Camera;origin:Map<number,Point>;sampled?:boolean;tap?:Point}
type ColorDrop={clientX:number;clientY:number;phase:'preview'|'end';tolerance:number}
const instantTools=new Set(['sample','zoom','wand','bucket'])
const bounded=(zoom:number)=>Math.max(.015,Math.min(32,zoom))
const selection=(a:Point,b:Point):Rect=>({x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(a.x-b.x),h:Math.abs(a.y-b.y)})
export function Viewport({doc,action,onView,onDiagnostics,onError,space,alt,transformControls,previewDocument,tablet,guideEditing,onCloseGuide,liquify,onCloseLiquify,resizing,onCloseResize}:{doc:PaintDocument;action:{kind:ViewAction;nonce:number}|null;onView:(camera:Camera)=>void;onDiagnostics:(s:{backend:string;ms:number;tiles:number;inkMs:number|null})=>void;onError:(error:unknown)=>void;space:boolean;alt:boolean;transformControls?:CanvasTransformControls;previewDocument?:PaintDocument;tablet:boolean;guideEditing:boolean;onCloseGuide:()=>void;liquify:boolean;onCloseLiquify:()=>void;resizing?:boolean;onCloseResize?:()=>void}){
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
  const gesture=useRef<TouchGesture|null>(null),holdTimer=useRef(0)
  const tool=useWorkspace(s=>s.tool), brushSize=useWorkspace(s=>s.size), brushOpacity=useWorkspace(s=>s.opacity), foreground=useWorkspace(s=>s.foreground)
  const shapeKind=useWorkspace(s=>s.shapeKind), shapeStyle=useWorkspace(s=>s.shapeStyle)
  const [shapeDraft,setShapeDraft]=useState<{a:Point;b:Point}|null>(null)
  const [toast,setToast]=useState<{text:string;color?:string;key:number}|null>(null)
  const [brushPreview,setBrushPreview]=useState(false)
  const previewReady=useRef(false)
  const flash=useCallback((text:string,color?:string)=>setToast({text,color,key:performance.now()}),[])
  useEffect(()=>{if(!toast)return;const timer=setTimeout(()=>setToast(null),1000);return()=>clearTimeout(timer)},[toast])
  useEffect(()=>{
    if(!previewReady.current){previewReady.current=true;return}
    setBrushPreview(true)
    const timer=setTimeout(()=>setBrushPreview(false),900)
    return()=>clearTimeout(timer)
  },[brushSize,brushOpacity])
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
      if(!drag.current&&now-lastDiagnostics.current>=1000){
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
    // iPadOS: sin esto, Scribble y la lupa de selección cancelan el Apple Pencil a mitad de trazo.
    const touch=(event:TouchEvent)=>{
      const target=event.target as Element|null
      if(target===node||target instanceof HTMLCanvasElement||target?.classList.contains('artboard-shadow'))event.preventDefault()
    }
    node.addEventListener('wheel',wheel,{passive:false})
    node.addEventListener('touchstart',touch,{passive:false})
    node.addEventListener('touchmove',touch,{passive:false})
    return()=>{node.removeEventListener('wheel',wheel);node.removeEventListener('touchstart',touch);node.removeEventListener('touchmove',touch)}
  },[zoomAt])
  // ColorDrop: arrastrar el color desde la barra y soltarlo rellena la zona; mantener y deslizar ajusta el umbral.
  useEffect(()=>{
    let running=false,next:ColorDrop|null=null,previewed:ColorDrop|null=null,sampler:FillSampler|null=null
    const run=async(drop:ColorDrop)=>{
      running=true
      try{
        const bounds=body.current?.getBoundingClientRect()
        if(!bounds)return
        const point=cameraMatrix(cameraRef.current,doc).inverse().transformPoint(new DOMPoint(drop.clientX-bounds.x,drop.clientY-bounds.y))
        const inside=point.x>=0&&point.y>=0&&point.x<doc.width&&point.y<doc.height
        // Al soltar con el mismo umbral que la vista previa, el relleno ya está hecho.
        if(drop.phase==='end'&&previewed&&inside&&previewed.tolerance===drop.tolerance&&previewed.clientX===drop.clientX&&previewed.clientY===drop.clientY){previewed=null;sampler=null;return}
        if(previewed){doc.undo();previewed=null}
        if(!inside)return
        if(!doc.canEdit(doc.layer)){onError(Error('Select an unlocked raster layer to fill.'));return}
        sampler??=new FillSampler(doc)
        const region=await sampler.region(point,drop.tolerance)
        if(region&&paintFill(doc,useWorkspace.getState().foreground,region)&&drop.phase==='preview')previewed=drop
      }catch(error){onError(error)}
      finally{
        if(drop.phase==='end')sampler=null
        running=false
        if(next){const queued=next;next=null;void run(queued)}
      }
    }
    const drop=(event:Event)=>{
      const detail=(event as CustomEvent<ColorDrop>).detail
      if(running){if(next?.phase!=='end'||detail.phase==='end')next=detail}
      else void run(detail)
    }
    const guide=(event:Event)=>{
      const axis=(event as CustomEvent<'x'|'y'>).detail,bounds=body.current?.getBoundingClientRect()
      if(!bounds)return
      const centre=cameraMatrix(cameraRef.current,doc).inverse().transformPoint(new DOMPoint(bounds.width/2,bounds.height/2))
      const inside=(value:number,max:number)=>value>=0&&value<=max?value:max/2
      addGuide(doc.id,axis,axis==='x'?inside(centre.x,doc.width):inside(centre.y,doc.height))
    }
    window.addEventListener('goya:colordrop',drop)
    window.addEventListener('goya:add-guide',guide)
    return()=>{window.removeEventListener('goya:colordrop',drop);window.removeEventListener('goya:add-guide',guide)}
  },[doc,onError])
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
      return {x:inv.a*x+inv.c*y+inv.e,y:inv.b*x+inv.d*y+inv.f,t:item.timeStamp,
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
  function clearHold(){if(holdTimer.current){clearTimeout(holdTimer.current);holdTimer.current=0}}
  function abandonDrag(){
    const active=drag.current
    if(!active)return
    active.stroke?.cancel();drag.current=null
    pendingPoints.current=[];lastInput.current=null;queuedAt.current=null
    setDraft(null);setDraftPath([]);setGradientLine(null);setShapeDraft(null);setMoving(false)
  }
  const fingerPaints=()=>!useWorkspace.getState().stylus&&!penSeen
  const snap=(point:Point)=>snapPoint(doc.id,doc.width,doc.height,point,8/cameraRef.current.zoom)
  /** Herramientas de un solo toque: cuentagotas, zoom, varita y bote de pintura. */
  function instant(start:Point,view:Point,shift:boolean){
    const config=useWorkspace.getState()
    if(alt||tool==='sample'){sample(start);return}
    if(tool==='zoom'){zoomAt(shift?.8:1.25,view);return}
    wand.current?.abort()
    const controller=new AbortController()
    wand.current=controller
    if(tool==='wand'){
      void contiguousSelection(doc,start,config.tolerance,controller.signal).then(result=>{
        if(result&&!controller.signal.aborted)mergeSelection(doc,result,shift?'add':config.selectionMode)
      }).catch(error=>{if(!controller.signal.aborted)onError(error)})
      return
    }
    if(start.x<0||start.y<0||start.x>=doc.width||start.y>=doc.height)return
    if(!doc.canEdit(doc.layer)){onError(Error('Select an unlocked raster layer to fill.'));return}
    void new FillSampler(doc).region(start,config.tolerance,controller.signal).then(region=>{
      if(region&&!controller.signal.aborted)paintFill(doc,config.foreground,region)
    }).catch(error=>{if(!controller.signal.aborted)onError(error)})
  }
  function down(event:ReactPointerEvent<HTMLDivElement>){
    if(transformControls||liquify||resizing||event.button!==0&&event.button!==1)return
    const p=local(event),start=pixel(p),current=cameraRef.current
    if(event.pointerType==='pen')penSeen=true
    if(event.pointerType==='touch'){
      touches.current.set(event.pointerId,p)
      event.currentTarget.setPointerCapture(event.pointerId)
      clearHold()
      const active=gesture.current
      if(touches.current.size===1||!active)gesture.current={start:performance.now(),max:1,moved:0,camera:current,origin:new Map([[event.pointerId,p]]),tap:p}
      else{active.max=Math.max(active.max,touches.current.size);active.origin.set(event.pointerId,p)}
      if(touches.current.size>1){abandonDrag();return}
      const paints=fingerPaints()&&!guideEditing
      if(!paints||space||tool==='hand'||alt||instantTools.has(tool)){
        // Un dedo mueve el lienzo; si se mantiene quieto, toma el color (cuentagotas), como en Procreate.
        if(!paints&&!guideEditing)holdTimer.current=window.setTimeout(()=>{
          holdTimer.current=0
          const g=gesture.current
          if(!g||touches.current.size!==1||g.moved>10)return
          g.sampled=true;sample(pixel(p));flash('Colour',useWorkspace.getState().foreground)
        },450)
        return
      }
    }
    if(drag.current||guideEditing&&!space&&event.button!==1&&tool!=='hand'&&tool!=='zoom'&&tool!=='rotate')return
    wand.current?.abort();gradientJob.current?.abort()
    const config=useWorkspace.getState()
    let kind:Drag['kind']='stroke'
    if(space||event.button===1||tool==='hand')kind='hand'
    else if(alt||instantTools.has(tool)){instant(start,p,event.shiftKey);return}
    else if(tool==='rotate')kind='rotate'
    else if(tool==='select'||tool==='ellipse'||tool==='lasso'||tool==='gradient'||tool==='shape')kind=tool
    else if(tool==='move'){if(doc.selection){onError(Error('Deselect before moving the entire layer.'));return};kind='move'}
    else if(config.stylus&&event.pointerType!=='pen')return
    event.currentTarget.setPointerCapture(event.pointerId)
    const origin=kind==='select'||kind==='ellipse'||kind==='gradient'||kind==='shape'?snap(start):start
    drag.current={id:event.pointerId,start:origin,view:p,camera:current,kind}
    if(kind==='stroke'){
      // Como en Procreate, el trazo puede empezar fuera del lienzo y pinta al entrar en él.
      const stroke=new Stroke(doc,activeBrush(),config.size,config.opacity,config.foreground,tool==='eraser',config.symmetry,doc.guide?.visible&&doc.guide.assist?0:config.smoothing,config.flow,config.radialCopies,{taper:!(doc.guide?.visible&&doc.guide.assist),paperGrain:true})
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
      else setDraft(selection(origin,origin))
    }
    if(kind==='gradient')setGradientLine({a:origin,b:origin})
    if(kind==='shape'){drag.current.shapeEnd=origin;setShapeDraft({a:origin,b:origin})}
    if(kind==='hand'||kind==='rotate')setMoving(true)
  }
  function move(event:ReactPointerEvent<HTMLDivElement>){
    const p=local(event)
    const g=gesture.current,origin=g?.origin.get(event.pointerId)
    if(g&&origin&&touches.current.has(event.pointerId)){
      g.moved=Math.max(g.moved,Math.hypot(p.x-origin.x,p.y-origin.y))
      if(g.moved>10)clearHold()
    }
    if(touches.current.has(event.pointerId)&&drag.current?.id===event.pointerId)touches.current.set(event.pointerId,p)
    else if(touches.current.has(event.pointerId)){
      if(g?.sampled){touches.current.set(event.pointerId,p);sample(pixel(p));return}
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
    if(active.kind==='gradient')setGradientLine({a:active.start,b:snap(pixel(p))})
    if(active.kind==='select'||active.kind==='ellipse')setDraft(selection(active.start,snap(pixel(p))))
    if(active.kind==='shape'){
      const kindNow=useWorkspace.getState().shapeKind,raw=snap(pixel(p))
      const b=event.shiftKey?constrainShape(kindNow,active.start,raw):raw
      active.shapeEnd=b;setShapeDraft({a:active.start,b})
    }
    if(active.path){
      const current=pixel(p),last=active.path.at(-1)!
      if(Math.hypot(current.x-last.x,current.y-last.y)>=.7){
        active.path.push(current);setDraftPath([...active.path])
      }
    }
    if(active.kind==='hand')update({...active.camera,x:active.camera.x+p.x-active.view.x,y:active.camera.y+p.y-active.view.y})
    if(active.kind==='rotate')update({...active.camera,angle:active.camera.angle+(p.x-active.view.x)*.5})
  }
  /** Si el navegador suelta la captura con el lápiz aún apoyado, se recupera en vez de cortar el trazo. */
  function lostCapture(event:ReactPointerEvent<HTMLDivElement>){
    const active=drag.current
    if(active?.id===event.pointerId&&active.kind==='stroke'&&event.buttons){
      try{event.currentTarget.setPointerCapture(event.pointerId);return}catch{/* The pointer is gone: finish the stroke. */}
    }
    end(event,true)
  }
  function end(event:ReactPointerEvent<HTMLDivElement>,cancel=false){
    if(touches.current.delete(event.pointerId)&&!touches.current.size){
      clearHold()
      const g=gesture.current
      gesture.current=null
      // Toques rápidos: dos dedos deshacen, tres rehacen y cuatro ocultan la interfaz.
      if(g&&!cancel&&!g.sampled&&performance.now()-g.start<350&&g.moved<12){
        if(g.max===2){update(g.camera);if(doc.cursor){doc.undo();flash('Undo')}}
        else if(g.max===3){if(doc.cursor<doc.history.length){doc.redo();flash('Redo')}}
        else if(g.max>=4)settings({zen:!useWorkspace.getState().zen})
        else if(g.tap&&fingerPaints()&&!guideEditing&&!space&&(alt||instantTools.has(tool)))instant(pixel(g.tap),g.tap,false)
      }
    }
    const active=drag.current
    if(!active||active.id!==event.pointerId)return
    drag.current=null;setMoving(false);setDraft(null);setDraftPath([]);setGradientLine(null);setShapeDraft(null)
    const remaining=pendingPoints.current
    pendingPoints.current=[]
    const previousInput=lastInput.current
    lastInput.current=null
    // Safari puede cancelar el puntero (Scribble, gestos del sistema): el trazo hecho se conserva.
    if(cancel&&active.kind!=='stroke'){queuedAt.current=null;active.stroke?.cancel();return}
    const exact=pixel(local(event)),p=active.kind==='select'||active.kind==='ellipse'||active.kind==='gradient'?snap(exact):exact
    if(active.kind==='shape'&&active.shapeEnd){
      const a=active.start,b=active.shapeEnd,config=useWorkspace.getState()
      if(Math.hypot(b.x-a.x,b.y-a.y)>=2)try{
        paintShape(doc,{kind:config.shapeKind,a,b,style:config.shapeStyle,color:config.foreground,width:config.size,opacity:config.opacity})
      }catch(error){onError(error)}
    }
    if(active.kind==='stroke'&&active.stroke){
      active.stroke.add(remaining)
      if(previousInput&&!cancel){
        const ending={...previousInput,...exact,t:performance.now()}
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
      onPointerDown={down} onPointerMove={move} onPointerUp={e=>end(e)} onPointerCancel={e=>end(e,true)} onLostPointerCapture={lostCapture} onPointerLeave={()=>showCursor(null)} onContextMenu={e=>e.preventDefault()}>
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
      {shapeDraft&&<svg className={`shape-draft ${shapeStyle==='stroke'||shapeKind==='line'?'is-stroke':''}`} aria-label="Shape preview"><g transform={transform}>
        <path d={shapePath(shapeKind,shapeDraft.a,shapeDraft.b)} style={{'--shape':foreground,'--shape-width':`${brushSize}px`,opacity:brushOpacity} as React.CSSProperties}/>
      </g></svg>}
      {!transformControls&&!liquify&&!resizing&&<GuidesOverlay doc={doc} camera={m} width={w} height={h}/>}
      {resizing&&onCloseResize&&<CanvasResize doc={doc} camera={m} onClose={onCloseResize} onFit={()=>command('fit')} onError={onError}/>}
      {brush&&!transformControls&&!liquify&&<span ref={brushCursor} hidden className="brush-cursor" style={{width:Math.max(4,brushSize*camera.zoom),height:Math.max(4,brushSize*camera.zoom)}}/>}
      {!transformControls&&!liquify&&doc.guide&&<PerspectiveGuide doc={doc} camera={m} width={w} height={h} tablet={tablet} editing={guideEditing} onClose={onCloseGuide}/>}
      {liquify&&<LiquifyOverlay doc={doc} camera={m} onPreview={setLiquifyPreview} onClose={onCloseLiquify} onError={onError}/>}
      {transformControls&&(transformControls.settings.mesh?<MeshOverlay camera={m} controls={transformControls}/>:<TransformOverlay doc={doc} camera={m} controls={transformControls}/>)}
    </div>
    {brushPreview&&brush&&(()=>{
      const diameter=Math.max(3,Math.min(brushSize*camera.zoom,Math.min(w,h)*.8)),hard=activeBrush().hardness
      const fill=tool==='eraser'?'transparent':hard>=.9?foreground:`radial-gradient(circle,${foreground} ${Math.round(hard*70)}%,color-mix(in srgb,${foreground} 0%,transparent) 71%)`
      return <div className="brush-preview" aria-hidden="true">
        <span className={`brush-preview-dot ${tool==='eraser'?'is-eraser':''}`} style={{width:diameter,height:diameter,background:fill,opacity:tool==='eraser'?1:Math.max(.06,brushOpacity)}}/>
        <span className="brush-preview-label">{brushSize} px · {Math.round(brushOpacity*100)} %</span>
      </div>
    })()}
    {toast&&<div key={toast.key} className="gesture-toast" role="status">{toast.color&&<i style={{background:toast.color}}/>}{toast.text}</div>}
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
