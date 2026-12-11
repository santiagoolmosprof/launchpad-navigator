import {exportOpenRaster,importOpenRaster} from './engine/openraster'
import {MENU_CATEGORY_ICONS,MENU_ICONS,Monitor} from './menuIcons'
import {Wordmark} from '@/suite/brand/AppGlyph'
import {nm} from './engine/names'
import {regularMesh} from './engine/mesh'
import {cropDimensions,cropPreview,preparePerspectiveCrop,type PerspectiveCrop} from './engine/perspective-crop'
import {guidePreset} from './engine/perspective-guide'
import {rectCorners,type Quad} from './engine/perspective'
import {useCallback,useEffect,useRef,useState,useSyncExternalStore,type FormEvent,type PointerEvent} from 'react'
import {Activity,ArrowDownToLine,ArrowLeftRight,Brush as BrushIcon,ChevronDown,ChevronRight,CircleHelp,CloudCheck,Focus,FolderOpen,Grid2X2,Hand,Image,Layers2,Maximize,Menu,MousePointer2,Pencil,Pipette,Plus,Redo2,RotateCcw,Scan,SlidersHorizontal,SquareDashed,Undo2,X,ZoomIn,Eraser,Lasso,WandSparkles,PaintBucket,CircleDashed as Ellipse,Blend,CircleDot,Droplet,Check,Shapes,Square,Circle,Slash,Triangle,Hexagon,Star,PaintbrushVertical,Save} from 'lucide-react'
import {clearGuides,useDocGuides,useGuides} from './guides'
import {SHAPE_KINDS,type ShapeKind} from './engine/shapes'
import {applyTransform,defaultTransform,previewTransform,transformLayer,transformScene,perspectiveBounds,type AffineSettings,type TransformResult} from './engine/transform'
import {featherSelection} from './engine/refine-selection'
import {invertSelection,type SelectionMode} from './engine/selection'
import {PaintDocument,makeLayer,copy,type Layer} from './engine/document'
import {pointAdjustments,rangeFor,validAdjustment,type AdjustmentConfig,type PointAdjustment} from './engine/point-adjustments'
import {adjustments,adjustLayer,paintRegion,type Adjustment} from './engine/adjustments'
import {download,encodeImage,importImage,nativeBlob,openNative,paperLayer,recent,restore,saveLocal} from './engine/files'
import {BRUSHES,type Symmetry} from './engine/brush'
import {BrushesPanel,ColorPanel,IconButton,LayerPanel} from './Panels'
import {AdjustmentPreview} from './AdjustmentPreview'
import {CurveEditor} from './CurveEditor'
import {identityCurve} from './engine/curves'
import {BrushPad} from './BrushPad'
import type {CanvasTransformControls} from './TransformOverlay'
import {Viewport,type ViewAction} from './Viewport'
import {settings,useWorkspace,blank,changeInterfaceLayout,interfaceLayouts,type InterfaceLayout,type Tool} from './workspace'
import './goya.css'

const tools=[
  ['move','Move layer','V',MousePointer2],['select','Rectangular marquee','M',SquareDashed],
  ['ellipse','Elliptical marquee','O',Ellipse],['lasso','Freehand lasso','L',Lasso],['wand','Magic wand','W',WandSparkles],['bucket','Paint bucket','G',PaintBucket],
  ['gradient','Gradient','K',Blend],['shape','Shapes','U',Shapes],
  ['brush','Brush','B',BrushIcon],['pencil','Pencil','N',Pencil],['eraser','Eraser','E',Eraser],
  ['sample','Eyedropper','I',Pipette],['hand','Hand','H',Hand],['zoom','Zoom','Z',ZoomIn],['rotate','Rotate view','R',RotateCcw]
] as const
/** En el iPad, estas herramientas se ven siempre en la barra superior (pincel y borrador van a la derecha; mover, zoom y girar el lienzo se hacen con gestos). */
const stripTools=tools.filter(([key])=>!['brush','eraser','hand','zoom','rotate'].includes(key))
const shapeIcons:Record<ShapeKind,typeof Square>={rectangle:Square,ellipse:Circle,line:Slash,triangle:Triangle,polygon:Hexagon,star:Star}
const shapeNames:Record<ShapeKind,string>={rectangle:'Rectangle',ellipse:'Ellipse',line:'Line',triangle:'Triangle',polygon:'Hexagon',star:'Star'}
const toolName=(tool:Tool)=>tools.find(item=>item[0]===tool)![1]
type Modal='new'|'export'|'recent'|'transform'|'help'|'diagnostics'|'adjustment'|'brushTest'|'adjustmentLayer'|'moveIntoGroup'|'feather'|'perspectiveCrop'|null
type Item={label:string;key?:string;run:()=>void;disabled?:boolean}
type Saved=Awaited<ReturnType<typeof recent>>[number]
let initial:Promise<PaintDocument>|undefined
function loadSample(){
  return fetch('/goya/alpine-study.jpg').then(response=>{
    if(!response.ok)throw Error('Sample image unavailable.')
    return response.blob()
  }).then(blob=>importImage(blob,nm('Alpine Reverie'))).then(doc=>{
    doc.layers[0].name=nm('Alpine study');doc.layers[0].locked=true
    doc.addLayer();doc.layer!.name=nm('Paint layer');doc.history=[];doc.cursor=0;doc.dirty=false
    return doc
  })
}
function RangeField({label,value,min=1,max,suffix,onChange,icon}:{label:string;value:number;min?:number;max:number;suffix:string;onChange:(n:number)=>void;icon?:React.ReactNode}){
  const fill=`${Math.round((value-min)/Math.max(1,max-min)*100)}%`
  return <label className="range-field">{icon&&<i className="range-icon" aria-hidden="true">{icon}</i>}<span>{label}</span><input aria-label={label} type="range" min={min} max={max} value={value} style={{'--fill':fill} as React.CSSProperties} onChange={event=>onChange(Number(event.target.value))}/><b>{value}{suffix}</b></label>
}
const tabletQuery=window.matchMedia('(pointer: coarse), (max-width: 630px)')
function subscribeTabletMedia(listener:()=>void){
  tabletQuery.addEventListener('change',listener)
  return ()=>tabletQuery.removeEventListener('change',listener)
}

type TabletTray='documents'|'brushes'|'layers'|'colour'|'tools'|'options'
const tabletPanels={brushes:'Brushes',layers:'Layers',colour:'Colour'} as const

export type GoyaIntent={doc?:string;create?:()=>PaintDocument;sample?:boolean}
function App({intent,onHome,onGremio}:{intent?:GoyaIntent;onHome?:()=>void;onGremio?:()=>void}){
  const {docs,id,tool,foreground,background,size,opacity,brush,symmetry,radialCopies,tolerance,selectionMode,gradientStyle,gradientStops,zen,theme,stylus,layout,open,close}=useWorkspace()
  const autoTablet=useSyncExternalStore(subscribeTabletMedia,()=>tabletQuery.matches)
  const tablet=layout==='tablet'||(layout==='auto'&&autoTablet)
  const [tabletMenus,setTabletMenus]=useState(false)
  const [tabletTray,setTabletTray]=useState<TabletTray|null>(null)
  const [leftHanded,setLeftHanded]=useState(()=>{
    try{return localStorage.getItem('gremio-tablet-controls')==='right'}catch{return false}
  })
  const doc=docs.find(item=>item.id===id)
  const revision=useSyncExternalStore(
    callback=>{for(const document of docs)document.listeners.add(callback);return()=>{for(const document of docs)document.listeners.delete(callback)}},
    ()=>docs.reduce((sum,document)=>sum+document.revision,0)
  )
  const [modal,setModal]=useState<Modal>(null),[menu,setMenu]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false)
  const [layerAdjustment,setLayerAdjustment]=useState<AdjustmentConfig>({kind:'brightness',value:20})
  const [adjustmentTarget,setAdjustmentTarget]=useState<string|null>(null)
  const [adjustment,setAdjustment]=useState<Adjustment>('brightness'),[amount,setAmount]=useState(20)
  const [draftName,setDraftName]=useState(nm('Untitled')),[width,setWidth]=useState(1600),[height,setHeight]=useState(1100),[dpi,setDpi]=useState(300)
  const [exportError,setExportError]=useState('')
  const [paper,setPaper]=useState('transparent'),[format,setFormat]=useState('image/png'),[quality,setQuality]=useState(92)
  const [files,setFiles]=useState<Saved[]>([])
  const [featherRadius,setFeatherRadius]=useState(12)
  const featherJob=useRef<AbortController|null>(null)
  const [guideEditor,setGuideEditor]=useState<string|null>(null)
  const [liquifyId,setLiquifyId]=useState<string|null>(null)
  const [resizeId,setResizeId]=useState<string|null>(null)
  const closeResize=useCallback(()=>setResizeId(null),[])
  const {shapeKind,shapeStyle}=useWorkspace()
  const guidesVisible=useGuides(state=>state.visible),guidesSnap=useGuides(state=>state.snap)
  const docGuides=useDocGuides(id)
  const suppressColourClick=useRef(false)
  const colourDrag=useRef<{id:number;x:number;y:number;dragging:boolean;still:number;point?:{x:number;y:number};base:number;value:number;suppress?:boolean}|null>(null)
  const [dropBall,setDropBall]=useState<{x:number;y:number;threshold?:number}|null>(null)
  const closeLiquify=useCallback(()=>setLiquifyId(null),[])
  const [canvasEdit,setCanvasEdit]=useState<{doc:PaintDocument;active:string;revision:number;selection:PaintDocument['selection'];crop?:boolean;settings:AffineSettings;state:CanvasTransformControls['state']}|null>(null)
  const [cropDraft,setCropDraft]=useState<{doc:PaintDocument;corners:Quad;width:number;height:number}|null>(null)
  const [cropImage,setCropImage]=useState<{result:PerspectiveCrop;url:string}|null>(null)
  const [canvasPreview,setCanvasPreview]=useState<{result:TransformResult;scene:PaintDocument;settings:AffineSettings}|null>(null)
  const canvasJob=useRef<AbortController|null>(null)
  const [transform,setTransform]=useState<AffineSettings>(defaultTransform)
  const [transformPreview,setTransformPreview]=useState<{result:TransformResult;url:string}|null>(null)
  const transformJob=useRef<AbortController|null>(null)
  const [space,setSpace]=useState(false),[alt,setAlt]=useState(false),[brushes,setBrushes]=useState(false),[dock,setDock]=useState(292)
  const [view,setView]=useState({zoom:1,angle:0}),[diag,setDiag]=useState({backend:'—',ms:0,tiles:0,inkMs:null as number|null})
  const [mobileDock,setMobileDock]=useState(false)
  const [action,setAction]=useState<{id:string;kind:ViewAction;nonce:number}|null>(null)
  const fileInput=useRef<HTMLInputElement>(null), menuBar=useRef<HTMLDivElement>(null)
  const draggedTab=useRef('')
  const closeInFlight=useRef(new Set<string>())
  const report=useCallback((error:unknown)=>setStatus(error instanceof Error?error.message:String(error)),[])
  useEffect(()=>{
    let live=true
    if(intent?.doc||intent?.create||intent?.sample){
      const job=intent.create?Promise.resolve(intent.create()):intent.sample?loadSample():recent().then(files=>{const hit=files.find(file=>file.id===intent.doc);if(!hit)throw Error('Document not found.');return restore(hit)})
      job.then(document=>{if(live){open(document);if(intent.create){document.dirty=true;document.notify()}}}).catch(report)
      return()=>{live=false}
    }
    initial??=recent().then(async files=>files.length?restore(files[0]):loadSample()).catch(()=>loadSample()).catch(()=>blank())
    initial.then(document=>{if(live&&!useWorkspace.getState().docs.length)open(document)})
    return()=>{live=false}
  },[open,intent,report])
  useEffect(()=>{
    if(!docs.some(document=>document.dirty))return
    const timeout=setTimeout(()=>{for(const document of docs)if(document.dirty)saveLocal(document).catch(report)},1700)
    return()=>clearTimeout(timeout)
  },[docs,revision,report])
  useEffect(()=>{
    function beforeUnload(event:BeforeUnloadEvent){
      if(useWorkspace.getState().docs.some(document=>document.dirty)){event.preventDefault();event.returnValue=true}
    }
    window.addEventListener('beforeunload',beforeUnload)
    return()=>window.removeEventListener('beforeunload',beforeUnload)
  },[])
  useEffect(()=>{
    const outside=(event:globalThis.PointerEvent)=>{
      if(!menuBar.current?.contains(event.target as Node)){setMenu('');setTabletMenus(false)}
      if(event.target instanceof Element&&!event.target.closest('[data-tablet-tray]'))setTabletTray(null)
    }
    document.addEventListener('pointerdown',outside)
    return()=>document.removeEventListener('pointerdown',outside)
  },[])
  const changeView=(kind:ViewAction)=>setAction(old=>({id,kind,nonce:(old?.nonce??0)+1}))
  const localSave=()=>doc&&saveLocal(doc).then(()=>setStatus('Saved on this device')).catch(report)
  const closeDocument=async (document:PaintDocument)=>{
    if(closeInFlight.current.has(document.id))return
    closeInFlight.current.add(document.id)
    try{
      if(document.dirty)await saveLocal(document)
      if(!document.dirty)close(document.id)
      else setStatus('The document changed during saving. Close it again to save the latest edits.')
    }catch(error){report(error)}
    finally{closeInFlight.current.delete(document.id)}
  }
  async function saveNative(){
    if(!doc||busy)return
    setBusy(true);setStatus('Encoding layered document…')
    try{
      download(await nativeBlob(doc),doc.name+'.goya')
      await saveLocal(doc);setStatus('Layered document downloaded')
    }catch(error){report(error)}finally{setBusy(false)}
  }
  async function saveOpenRaster(){
    if(!doc||busy)return
    setBusy(true);setStatus('Encoding OpenRaster file…')
    try{
      const {blob,skipped}=await exportOpenRaster(doc)
      download(blob,doc.name+'.ora')
      setStatus(skipped?`OpenRaster file downloaded. ${skipped} adjustment layer(s) omitted.`:'OpenRaster file downloaded')
    }catch(error){report(error)}finally{setBusy(false)}
  }
  async function exportImage(event:FormEvent){
    event.preventDefault()
    if(!doc||busy)return
    setBusy(true);setExportError('');setStatus('Encoding image…')
    try{
      const flat=doc.flatten()
      if(format==='image/jpeg'){
        const ctx=flat.getContext('2d')!;ctx.globalCompositeOperation='destination-over';ctx.fillStyle='#fff';ctx.fillRect(0,0,doc.width,doc.height)
      }
      const blob=await encodeImage(flat,format,quality/100)
      download(blob,doc.name+(format==='image/jpeg'?'.jpg':format==='image/webp'?'.webp':'.png'))
      setModal(null);setStatus('Image exported')
    }catch(error){setExportError(error instanceof Error?error.message:String(error));report(error)}finally{setBusy(false)}
  }
  async function openFiles(items:FileList|null){
    if(!items?.length)return
    for(const file of Array.from(items)){
      try{
        const document=/\.(goya|gremio)$/i.test(file.name)?await openNative(file):/\.ora$/i.test(file.name)?await importOpenRaster(file,file.name.replace(/\.[^.]+$/,'')):await importImage(file,file.name.replace(/\.[^.]+$/,''))
        if(useWorkspace.getState().docs.some(item=>item.id===document.id))document.id=crypto.randomUUID()
        open(document);document.dirty=true;document.notify();setStatus(/\.(gif|webp|avif)$/i.test(file.name)?'Imported as a still image. Animation and source metadata are excluded.':`Opened ${file.name}`)
      }catch(error){report(error)}
    }
  }
  function newDocument(event:FormEvent){
    event.preventDefault()
    try{
      const document=blank(draftName.trim()||nm('Untitled'),width,height,dpi)
      if(paper!=='transparent')document.layers.unshift(paperLayer(width,height,paper))
      open(document);document.dirty=true;document.notify();setModal(null);setStatus('')
    }catch(error){report(error)}
  }
  function duplicate(){
    if(!doc)return
    const document=new PaintDocument(doc.name+nm(' copy'),doc.width,doc.height,doc.dpi)
    document.guide=doc.guide
    document.layers=doc.layers.map(layer=>({...layer,pixels:new Map(layer.pixels),mask:layer.mask&&new Map(layer.mask)}))
    document.active=doc.active;open(document);document.dirty=true;document.notify()
  }
  function showRecent(){
    setModal('recent')
    recent().then(setFiles).catch(report)
  }
  const addMask=()=>{
    const layer=doc?.layer
    if(!doc||!layer)return
    if(!layer.mask)doc.props(layer,{mask:new Map()},'Add layer mask')
    doc.focus(layer.id,true)
  }
  const clip=()=>{const layer=doc?.layer;if(layer)doc?.props(layer,{clip:!layer.clip},'Clipping mask')}
  const fullscreen=()=>{const promise=document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();promise?.catch(report)}
  const editable=Boolean(doc?.canEdit()&&!doc.maskTarget)
  const controls=adjustments[adjustment] as {name:string;range?:number[]}
  const runAdjustment=async(kind:Adjustment,value?:number)=>{
    if(!doc||busy)return
    setBusy(true);setStatus('')
    try {
      await adjustLayer(doc,kind,value)
      setModal(null)
    }catch(error){report(error)}finally{setBusy(false)}
  }
  const adjustmentMenu=(Object.keys(adjustments) as Adjustment[]).map(kind=>{
    const item=adjustments[kind]
    const range='range' in item?item.range:null
    return {label:item.name+(range?'…':''),disabled:!editable||busy,run:()=>{
      if(range){setAdjustment(kind);setAmount(range[2]);setModal('adjustment')}
      else void runAdjustment(kind)
    }}
  })
  const paint=(color:string|null)=>{
    if(!doc)return
    try{paintRegion(doc,color)}catch(error){report(error)}
  }
  const flattenCopy=()=>{
    if(!doc)return
    const result=new PaintDocument(doc.name+nm(' flattened'),doc.width,doc.height,doc.dpi)
    const layer=makeLayer(nm('Flattened artwork'))
    for(const key of doc.keys())layer.pixels.set(key,copy(doc.composite(key)))
    result.layers=[layer];result.active=layer.id
    open(result);result.touch()
  }
  const canTransform=editable
  const cancelCanvasTransform=()=>{
    canvasJob.current?.abort()
    setCanvasEdit(null);setCanvasPreview(null);closeLiquify()
  }
  useEffect(()=>{
    if(canvasEdit&&(canvasEdit.doc!==doc||doc?.active!==canvasEdit.active||doc.contentRevision!==canvasEdit.revision||doc.selection!==canvasEdit.selection)){
      canvasJob.current?.abort();setCanvasEdit(null);setCanvasPreview(null)
    }
  },[doc,revision,canvasEdit])
  const openCanvasTransform=(perspective=false)=>{
    if(!doc||!canTransform)return
    const box=doc.selection
    cancelCanvasTransform();setStatus('')
    setCanvasEdit({doc,active:doc.active,revision:doc.contentRevision,selection:box,state:'idle',settings:{
      ...defaultTransform,pivotX:box?box.x+box.w/2:doc.width/2,pivotY:box?box.y+box.h/2:doc.height/2,
      perspective:perspective?rectCorners(perspectiveBounds(doc)):undefined
    }})
  }
  const openLiquify=()=>{
    if(!doc||!doc.canEdit(doc.layer,doc.maskTarget))return
    cancelCanvasTransform();setStatus('');setLiquifyId(doc.id)
  }
  const openMeshWarp=()=>{
    if(!doc||!canTransform)return
    const bounds=perspectiveBounds(doc)
    if(!bounds.w||!bounds.h){setStatus('Select a nonempty area for mesh warp.');return}
    cancelCanvasTransform();setStatus('')
    setCanvasEdit({doc,active:doc.active,revision:doc.contentRevision,selection:doc.selection,state:'idle',settings:{
      ...defaultTransform,mesh:regularMesh(bounds)
    }})
  }
  const openPerspectiveCrop=()=>{
    if(!doc)return
    cancelCanvasTransform();setStatus('')
    const selection=doc.selection&&perspectiveBounds(doc)
    const inset=doc.width>4&&doc.height>4?.08:0
    const box=selection?.w&&selection.h?selection:{
      x:doc.width*inset,y:doc.height*inset,w:doc.width*(1-inset*2),h:doc.height*(1-inset*2)
    }
    setCanvasEdit({doc,active:doc.active,revision:doc.contentRevision,selection:doc.selection,crop:true,state:'idle',settings:{
      ...defaultTransform,pivotX:box.x+box.w/2,pivotY:box.y+box.h/2,perspective:rectCorners(box)
    }})
  }
  function closeCrop(){
    canvasJob.current?.abort();setCropDraft(null);setCropImage(null);setModal(null)
  }
  async function renderCrop(apply:boolean){
    if(!cropDraft||busy)return
    const {doc:source,corners,width,height}=cropDraft
    const job=new AbortController()
    canvasJob.current=job
    setBusy(true);setStatus('')
    try{
      const result=cropImage?.result??await preparePerspectiveCrop(source,corners,width,height,job.signal)
      if(job.signal.aborted)return
      if(apply){source.applyPerspectiveCrop(result);closeCrop();changeView('fit')}
      else setCropImage({result,url:cropPreview(result).toDataURL()})
    }catch(error){if(!job.signal.aborted)report(error)}
    finally{setBusy(false)}
  }
  function changeCanvasTransform(settings:AffineSettings){
    canvasJob.current?.abort()
    setCanvasEdit(current=>current?{...current,state:'draft',settings}:null)
  }
  async function renderCanvasTransform(settings:AffineSettings,apply=false){
    if(!canvasEdit)return
    const source=canvasEdit.doc
    if(canvasEdit.crop&&!apply){
      setCanvasEdit(current=>current?{...current,state:'idle',settings}:null)
      return
    }
    canvasJob.current?.abort()
    const job=new AbortController()
    canvasJob.current=job
    setCanvasEdit(current=>current?{...current,settings,state:apply?'applying':'preview'}:null)
    try{
      if(canvasEdit.crop){
        const {width,height}=cropDimensions(settings.perspective!)
        const result=await preparePerspectiveCrop(source,settings.perspective!,width,height,job.signal)
        if(!job.signal.aborted){source.applyPerspectiveCrop(result);cancelCanvasTransform();changeView('fit')}
        return
      }
      const cached=canvasPreview?.settings===settings?canvasPreview.result:null
      const result=cached??await transformLayer(source,settings,job.signal)
      if(job.signal.aborted)return
      if(apply){applyTransform(source,result);cancelCanvasTransform()}
      else{
        setCanvasPreview({result,scene:transformScene(source,result),settings})
        setCanvasEdit(current=>current?{...current,state:'idle'}:null)
      }
    }catch(error){
      if(!job.signal.aborted){report(error);setCanvasEdit(current=>current?{...current,state:'idle'}:null)}
    }
  }
  const canvasControls:CanvasTransformControls|undefined=canvasEdit?{
    settings:canvasEdit.settings,state:canvasEdit.state,crop:canvasEdit.crop,
    onChange:changeCanvasTransform,onSettle:settings=>void renderCanvasTransform(settings),
    onApply:()=>void renderCanvasTransform(canvasEdit.settings,true),onCancel:cancelCanvasTransform,
    onNumeric:()=>{
      if(canvasEdit.crop&&canvasEdit.settings.perspective){
        const corners=canvasEdit.settings.perspective
        setCropDraft({doc:canvasEdit.doc,corners,...cropDimensions(corners)});setCropImage(null)
        cancelCanvasTransform();setModal('perspectiveCrop')
      }else{
        setTransform(canvasEdit.settings);setTransformPreview(null);cancelCanvasTransform();setModal('transform')
      }
    }
  }:undefined
  const openTransform=()=>{
    if(!canTransform)return
    cancelCanvasTransform();setTransform(defaultTransform);setTransformPreview(null);setStatus('');setModal('transform')
  }
  const closeTransform=()=>{
    transformJob.current?.abort()
    setTransformPreview(null);setModal(null)
  }
  function transformField<K extends keyof AffineSettings>(key:K,value:AffineSettings[K]){
    setTransformPreview(null)
    setTransform(current=>({...current,[key]:value}))
  }
  async function runTransform(apply:boolean){
    if(!doc||busy)return
    const controller=new AbortController()
    transformJob.current=controller
    setBusy(true);setStatus('')
    try{
      const result=transformPreview?.result??await transformLayer(doc,transform,controller.signal)
      if(controller.signal.aborted)return
      if(apply){applyTransform(doc,result);closeTransform()}
      else setTransformPreview({result,url:previewTransform(doc,result).toDataURL()})
    }catch(error){if(!controller.signal.aborted)report(error)}
    finally{setBusy(false)}
  }
  const openAdjustmentLayer=(layer?:Layer)=>{
    if(!doc||(!layer&&doc.selection))return
    if(layer&&(!layer.adjustment||layer.locked))return
    setAdjustmentTarget(layer?.id??null)
    setLayerAdjustment(layer?.adjustment??{kind:'brightness',value:20})
    setModal('adjustmentLayer');setStatus('')
  }
  const commitAdjustmentLayer=(event:FormEvent)=>{
    event.preventDefault()
    if(!doc||!validAdjustment(layerAdjustment))return
    const layer=adjustmentTarget?doc.findLayer(adjustmentTarget):undefined
    if(layer)doc.editAdjustment(layer,layerAdjustment)
    else if(!adjustmentTarget)doc.addAdjustment(layerAdjustment)
    setModal(null)
  }
  const closeFeather=()=>{featherJob.current?.abort();setModal(null)}
  async function refineEdges(event:FormEvent){
    event.preventDefault()
    const source=doc,selection=doc?.selection
    if(!source||!selection||busy)return
    const job=new AbortController(),revision=source.contentRevision
    featherJob.current=job
    setBusy(true);setStatus('')
    try{
      const feathered=await featherSelection(source,selection,featherRadius,job.signal)
      if(job.signal.aborted)return
      if(source.selection!==selection||source.contentRevision!==revision)throw Error('The selection changed. Apply feather again.')
      source.selection=feathered
      source.commit({name:'Feather selection',redo:()=>{source.selection=feathered},undo:()=>{source.selection=selection}})
      setModal(null)
    }catch(error){if(!job.signal.aborted)report(error)}
    finally{setBusy(false)}
  }
  const invertActiveSelection=()=>{
    if(!doc?.selection)return
    const previous=doc.selection,next=invertSelection(doc,previous)
    doc.selection=next
    doc.commit({name:'Invert selection',redo:()=>{doc.selection=next},undo:()=>{doc.selection=previous}})
  }
  const groupDestinations=modal==='moveIntoGroup'&&doc?doc.rows().filter(({layer})=>layer.group&&doc.canPlaceInside(doc.active,layer.id)):[]
  const openGuideEditor=()=>{
    if(!doc)return
    cancelCanvasTransform()
    if(!doc.guide)doc.setGuide(guidePreset('two',doc.width,doc.height))
    else if(!doc.guide.visible)doc.setGuide({...doc.guide,visible:true})
    setGuideEditor(doc.id)
  }
  const menuItems:Record<string,Item[]>={
    File:[...(onHome?[{label:'My paintings',run:onHome}]:[]),{label:'New document…',key:'Ctrl N',run:()=>setModal('new')},{label:'Open file…',key:'Ctrl O',run:()=>fileInput.current?.click()},{label:'Recent local documents…',run:showRecent},{label:'Open Alpine sample',run:()=>{loadSample().then(open).catch(report)}},{label:'Duplicate document',run:duplicate,disabled:!doc},{label:'Save on this device',key:'Ctrl S',run:localSave,disabled:!doc},{label:'Save as GOYA file…',key:'Ctrl Shift S',run:saveNative,disabled:!doc||busy},{label:'Export OpenRaster (.ora)…',run:saveOpenRaster,disabled:!doc||busy},{label:'Export image…',run:()=>{setExportError('');setModal('export')},disabled:!doc},{label:'Close document',run:()=>{if(doc)void closeDocument(doc)},disabled:!doc}],
    Edit:[{label:'Undo',key:'Ctrl Z',run:()=>doc?.undo(),disabled:!doc?.cursor},{label:'Redo',key:'Ctrl Shift Z',run:()=>doc?.redo(),disabled:!doc||doc.cursor===doc.history.length},{label:'Free transform…',key:'Ctrl T',run:openTransform,disabled:!canTransform},{label:'Transform on canvas',run:()=>openCanvasTransform(),disabled:!canTransform},{label:'Perspective on canvas',run:()=>openCanvasTransform(true),disabled:!canTransform},{label:'Mesh warp on canvas',run:openMeshWarp,disabled:!canTransform},{label:'Liquify on canvas',run:openLiquify,disabled:!doc?.canEdit(doc.layer,doc.maskTarget)},{label:'Fill with foreground',run:()=>paint(foreground),disabled:!editable||busy},{label:'Clear pixels',key:'Delete',run:()=>paint(null),disabled:!editable||busy||doc?.layer?.alphaLocked}],
    Image:[{label:'Canvas size…',run:()=>{if(doc){setTabletTray(null);setResizeId(doc.id)}},disabled:!doc},{label:'Perspective crop on canvas',run:openPerspectiveCrop,disabled:!doc},{label:'Crop to rectangular selection',run:()=>{if(doc?.cropToSelection())changeView('fit')},disabled:!doc?.selection||'mask' in doc.selection},{label:'Duplicate document',run:duplicate,disabled:!doc},{label:'Flatten visible to new document',run:flattenCopy,disabled:!doc},{label:'Export image…',run:()=>{setExportError('');setModal('export')},disabled:!doc}],
    Layer:[{label:'Add raster layer',run:()=>doc?.addLayer(),disabled:!doc},{label:'Add layer group',run:()=>doc?.addGroup(),disabled:!doc},{label:'Group selected layer',run:()=>doc?.groupLayer(),disabled:!doc?.layer},{label:'Move layer out of group',run:()=>doc?.moveOutOfGroup(),disabled:!doc?.layer?.parentId},{label:'Move into group…',run:()=>setModal('moveIntoGroup'),disabled:!doc?.layer||!doc.layers.some(layer=>layer.group&&doc.canPlaceInside(doc.active,layer.id))},{label:'Edit adjustment layer…',run:()=>openAdjustmentLayer(doc?.layer),disabled:!doc?.layer?.adjustment||doc.layer.locked},{label:'Duplicate layer',key:'Ctrl J',run:()=>doc?.duplicate(),disabled:!doc?.layer},{label:'Add layer mask',run:addMask,disabled:!doc?.layer},{label:doc?.layer?.alphaLocked?'Unlock alpha':'Lock alpha',run:()=>{const layer=doc?.layer;if(layer)doc.props(layer,{alphaLocked:layer.alphaLocked?undefined:true},'Alpha lock')},disabled:!doc?.layer||doc.layer.group||!!doc.layer.adjustment},{label:'Toggle clipping mask',run:clip,disabled:!doc?.layer},{label:'Move layer up',run:()=>stepLayer(1),disabled:!doc?.layer},{label:'Move layer down',run:()=>stepLayer(-1),disabled:!doc?.layer},{label:'Delete layer',run:()=>doc?.removeLayer(),disabled:!doc?.layer}],
    Type:[{label:'Editable text · planned',run:()=>{},disabled:true}],
    Select:[{label:'Select all',key:'Ctrl A',run:()=>{if(doc)doc.select({x:0,y:0,w:doc.width,h:doc.height})},disabled:!doc},{label:'Feather selection…',run:()=>{setStatus('');setModal('feather')},disabled:!doc?.selection},{label:'Invert selection',key:'Ctrl Shift I',run:invertActiveSelection,disabled:!doc?.selection},{label:'Deselect',key:'Ctrl D',run:()=>doc?.select(null),disabled:!doc?.selection},{label:'Reselect',key:'Ctrl Shift D',run:()=>doc?.reselect(),disabled:!doc?.canReselect}],
    Filter:[{label:'Add adjustment layer…',run:()=>openAdjustmentLayer(),disabled:!doc||!!doc.selection},...adjustmentMenu],
    View:[{label:'Add vertical guide',run:()=>window.dispatchEvent(new CustomEvent('goya:add-guide',{detail:'x'})),disabled:!doc},{label:'Add horizontal guide',run:()=>window.dispatchEvent(new CustomEvent('goya:add-guide',{detail:'y'})),disabled:!doc},{label:guidesVisible?'Hide guides':'Show guides',run:()=>useGuides.setState({visible:!guidesVisible}),disabled:!doc||!docGuides.length},{label:guidesSnap?'Turn off snapping':'Turn on snapping',run:()=>useGuides.setState({snap:!guidesSnap})},{label:'Clear guides',run:()=>{if(doc)clearGuides(doc.id)},disabled:!doc||!docGuides.length},{label:'Perspective guide…',run:openGuideEditor,disabled:!doc},{label:doc?.guide?.visible?'Hide drawing guide':'Show drawing guide',run:()=>{if(doc?.guide)doc.setGuide({...doc.guide,visible:!doc.guide.visible})},disabled:!doc?.guide},{label:'Fit canvas',run:()=>changeView('fit')},{label:'Zoom to selection',run:()=>changeView('fit-selection'),disabled:!doc?.selection},{label:'Actual pixels',run:()=>changeView('actual')},{label:'Rotate left',run:()=>changeView('left')},{label:'Rotate right',run:()=>changeView('right')},{label:'Reset view rotation',run:()=>changeView('reset')},{label:'Mirror view',run:()=>changeView('mirror')},{label:'Full screen',run:fullscreen},{label:zen?'Show workspace panels':'Hide workspace panels',key:'Tab',run:()=>settings({zen:!zen})}],
    Window:[...(tablet?[{label:leftHanded?'Move controls to the left':'Move controls to the right',run:flipTabletControls}]:[]),{label:!tablet&&brushes?'Show colour and layers':'Show brush library',run:()=>tablet?setTabletTray('brushes'):setBrushes(!brushes)},{label:theme==='dark'?'Light theme':'Dark theme',run:()=>settings({theme:theme==='dark'?'light':'dark'})},{label:stylus?'Allow mouse painting':'Stylus-only painting',run:()=>settings({stylus:!stylus})},{label:'Rendering diagnostics',run:()=>setModal('diagnostics')}],
    Help:[{label:'Tools and shortcuts',run:()=>setModal('help')},{label:'Rendering diagnostics',run:()=>setModal('diagnostics')}]
  }
  function stepLayer(step:number){
    const siblings=doc?.siblings(doc.layer?.parentId)??[]
    const from=siblings.findIndex(layer=>layer.id===doc?.active)
    const to=siblings[from+step]
    if(doc&&from>=0&&to)doc.reorder(doc.active,to.id)
  }
  useEffect(()=>{
    const keyDown=(event:KeyboardEvent)=>{
      if(liquifyId===doc?.id&&event.key==='Escape'&&!modal){event.preventDefault();closeLiquify();return}
      if(canvasControls&&event.key==='Escape'){event.preventDefault();canvasControls.onCancel();return}
      if(canvasControls&&event.key==='Enter'&&canvasControls.state!=='applying'){event.preventDefault();canvasControls.onApply();return}
      if(guideEditor===doc?.id&&event.key==='Escape'&&!modal){setGuideEditor(null);return}
      if(event.key==='Escape'){if(modal==='transform'){closeTransform();return}if(modal==='feather'){closeFeather();return}if(modal==='perspectiveCrop'){closeCrop();return}if(busy)return;setModal(null);setMenu('');setTabletMenus(false);setTabletTray(null);return}
      if(event.target instanceof HTMLInputElement||event.target instanceof HTMLSelectElement||event.target instanceof HTMLTextAreaElement||modal)return
      if(event.code==='Space'){event.preventDefault();setSpace(true);return}
      if(event.key==='Alt'){setAlt(true);return}
      const key=event.key.toLowerCase(), mod=event.metaKey||event.ctrlKey
      if(mod){
        const actions:Record<string,()=>void>={
          s:event.shiftKey?saveNative:localSave,n:()=>setModal('new'),o:()=>fileInput.current?.click(),
          z:()=>event.shiftKey?doc?.redo():doc?.undo(),y:()=>doc?.redo(),j:()=>doc?.duplicate(),g:()=>doc?.groupLayer(),
          a:()=>menuItems.Select[0].run(),...(event.shiftKey?{i:invertActiveSelection}:{}),d:()=>event.shiftKey?doc?.reselect():doc?.select(null),t:()=>menuItems.Edit[2].disabled||menuItems.Edit[2].run()
        }
        if(actions[key]){event.preventDefault();actions[key]()}
        return
      }
      if(event.altKey)return
      const next=tools.find(item=>item[2].toLowerCase()===key)
      if(next)settings({tool:next[0]})
      if(key==='delete'&&editable&&!busy){event.preventDefault();paint(null)}
      if(key==='x')settings({foreground:background,background:foreground})
      if(key==='d')settings({foreground:'#000000',background:'#ffffff'})
      if(key==='['||key===']')settings({size:Math.max(1,Math.min(256,size+(key==='['?-4:4)))})
      if(key==='tab'){event.preventDefault();settings({zen:!zen})}
    }
    const keyUp=(event:KeyboardEvent)=>{if(event.code==='Space')setSpace(false);if(event.key==='Alt')setAlt(false)}
    const reset=()=>{setSpace(false);setAlt(false)}
    window.addEventListener('keydown',keyDown);window.addEventListener('keyup',keyUp);window.addEventListener('blur',reset)
    return()=>{window.removeEventListener('keydown',keyDown);window.removeEventListener('keyup',keyUp);window.removeEventListener('blur',reset)}
  })
  // El zoom de la barra se actualiza como mucho cada 120 ms: pellizcar no debe redibujar todo el editor en cada fotograma.
  const viewTimer=useRef(0),pendingView=useRef({zoom:1,angle:0})
  const onView=useCallback((camera:{zoom:number;angle:number})=>{
    pendingView.current={zoom:camera.zoom,angle:camera.angle}
    if(viewTimer.current)return
    viewTimer.current=window.setTimeout(()=>{
      viewTimer.current=0
      const next=pendingView.current
      setView(current=>Math.round(current.zoom*1000)===Math.round(next.zoom*1000)&&Math.round(current.angle*10)===Math.round(next.angle*10)?current:next)
    },120)
  },[])
  const onDiagnostics=useCallback((data:typeof diag)=>setDiag(data),[])
  const brushTool=tool==='brush'||tool==='pencil'||tool==='eraser'
  const overlayDock=tablet||window.matchMedia('(max-width: 630px)').matches
  const toggleWorkspace=()=>{if(overlayDock)setMobileDock(!mobileDock);else setBrushes(!brushes)}
  function flipTabletControls(){
    const next=!leftHanded
    setLeftHanded(next)
    try{localStorage.setItem('gremio-tablet-controls',next?'right':'left')}catch{/* Keep the in-session setting. */}
  }
  function toggleTray(next:TabletTray){
    setTabletTray(current=>current===next?null:next)
    setMenu('');setTabletMenus(false)
  }
  // ColorDrop (como en Procreate): arrastra el color hasta el lienzo y suéltalo para rellenar; si lo mantienes quieto, desliza para ajustar el umbral.
  const sendDrop=(phase:'preview'|'end',x:number,y:number,value:number)=>window.dispatchEvent(new CustomEvent('goya:colordrop',{detail:{clientX:x,clientY:y,phase,tolerance:value}}))
  const overCanvas=(x:number,y:number)=>!!document.elementFromPoint(x,y)?.closest('.paint-surface')
  function colourDown(event:PointerEvent<HTMLButtonElement>){
    if(!doc||event.button!==0)return
    colourDrag.current={id:event.pointerId,x:event.clientX,y:event.clientY,dragging:false,still:0,base:tolerance,value:tolerance}
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function colourMove(event:PointerEvent<HTMLButtonElement>){
    const drag=colourDrag.current
    if(!drag||drag.id!==event.pointerId)return
    const x=event.clientX,y=event.clientY
    if(!drag.dragging&&Math.hypot(x-drag.x,y-drag.y)>10){drag.dragging=true;setTabletTray(null)}
    if(!drag.dragging)return
    if(drag.point){
      drag.value=Math.round(Math.max(0,Math.min(255,drag.base+(x-drag.x)*.65)))
      setDropBall({x:drag.point.x,y:drag.point.y,threshold:drag.value})
      sendDrop('preview',drag.point.x,drag.point.y,drag.value)
      return
    }
    setDropBall({x,y})
    clearTimeout(drag.still)
    drag.still=window.setTimeout(()=>{
      if(colourDrag.current!==drag||!overCanvas(x,y))return
      drag.point={x,y};drag.x=x;drag.base=drag.value
      setDropBall({x,y,threshold:drag.value})
      sendDrop('preview',x,y,drag.value)
      navigator.vibrate?.(8)
    },420)
  }
  function colourUp(event:PointerEvent<HTMLButtonElement>,cancel=false){
    const drag=colourDrag.current
    if(!drag||drag.id!==event.pointerId)return
    clearTimeout(drag.still);colourDrag.current=null;setDropBall(null)
    if(!drag.dragging)return
    drag.suppress=true;suppressColourClick.current=true
    const x=drag.point?.x??event.clientX,y=drag.point?.y??event.clientY
    if(cancel||!drag.point&&!overCanvas(x,y)){if(drag.point)sendDrop('end',-1e6,-1e6,drag.value);return}
    sendDrop('end',x,y,drag.value)
    if(drag.point)settings({tolerance:drag.value})
  }
  const activeTabletPanel=tabletTray==='layers'||tabletTray==='brushes'||tabletTray==='colour'?tabletTray:null
  const dockOpen=tablet?!!activeTabletPanel:mobileDock
  function setLayout(next:InterfaceLayout){
    changeInterfaceLayout(next)
    setMenu('');setTabletMenus(false);setMobileDock(false);setTabletTray(null)
  }
  function resizeDock(event:PointerEvent<HTMLDivElement>){
    if(event.type==='pointerdown')event.currentTarget.setPointerCapture(event.pointerId)
    else if(event.currentTarget.hasPointerCapture(event.pointerId))setDock(Math.max(238,Math.min(450,window.innerWidth-event.clientX)))
  }
  return <main className={`app theme-${theme} ${tablet?`layout-tablet ${leftHanded?'tablet-controls-right':''}`:'layout-desktop'} ${zen?'zen':''}`} style={{'--dock':`${dock}px`} as React.CSSProperties}>
    <input type="file" ref={fileInput} hidden multiple accept=".goya,.gremio,.ora,image/png,image/jpeg,image/webp,image/avif,image/bmp,image/gif" onChange={e=>{void openFiles(e.currentTarget.files);e.currentTarget.value=''}}/>
    <header className="app-header">
      {!tablet&&onGremio&&<><button type="button" className="st-home goya-gremio" onClick={onGremio} title="Portada de Gremio" aria-label="Volver a la portada de Gremio">
        <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" className="st-home-grid">{[[0,0],[7,0],[0,7],[7,7]].map(([x,y])=><rect key={`${x}${y}`} x={x} y={y} width="5" height="5" rx="1" fill="currentColor"/>)}</svg><Wordmark text="gremio"/></button>
        <span className="st-home-sep" aria-hidden="true"/></>}
      <button type="button" className="brand" onClick={onHome} title="Mis cuadros" aria-label="Mis cuadros"><span className="brand-mark" aria-hidden="true"><svg width="15" height="15" viewBox="0 0 24 24" fill="#fff"><path fillRule="evenodd" d="M2 4h20v16H2zm14.5 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM4 18h16l-5-6-3.5 4-2.5-2.5z"/></svg></span><span>Goya</span></button>
      <div className="goya-header-main">
      {!tablet&&<div className="goya-title-row"><span className="st-app-name">Goya</span>{doc&&<><span className="goya-title-sep">/</span><span className="goya-doc-title">{doc.name}</span>
        <span className={`goya-save ${doc.dirty?'is-dirty':''}`}>{doc.dirty?<i aria-hidden="true"/>:<Check size={12} aria-hidden/>}<span>{doc.dirty?'Unsaved changes':'Saved'}</span></span></>}</div>}
      <div className={`menu-bar ${tabletMenus?'expanded':''}`} ref={menuBar}>
        {tablet&&<button className="tablet-menu-button" aria-label="Application menus" aria-expanded={tabletMenus}
          onClick={()=>{setTabletMenus(!tabletMenus);setMenu('');setTabletTray(null)}}><Menu size={20}/></button>}
        <div className="menu-categories" aria-hidden={tablet&&!tabletMenus} inert={tablet&&!tabletMenus}>
        {tablet&&<div className="tablet-menu-quick">
          <button type="button" className="quick-export" aria-label="Export" disabled={!doc} onClick={()=>{setTabletMenus(false);setExportError('');setModal('export')}}><ArrowDownToLine size={18}/><span>Export</span></button>
          <button type="button" disabled={!doc} onClick={()=>{setTabletMenus(false);localSave()}}><Save size={18}/><span>Save</span></button>
          <button type="button" disabled={!doc} onClick={()=>{setTabletMenus(false);if(doc)setResizeId(doc.id)}}><Scan size={18}/><span>Canvas size</span></button>
          {onHome&&<button type="button" onClick={()=>{setTabletMenus(false);onHome()}}><Image size={18}/><span>My paintings</span></button>}
        </div>}
        {Object.entries(menuItems).map(([name,items])=><div className="menu-item" key={name}>
          <button className={menu===name?'menu-open':''} aria-expanded={menu===name} onClick={()=>setMenu(menu===name?'':name)}>{(()=>{const Icon=MENU_CATEGORY_ICONS[name];return Icon&&<Icon className="menu-category-icon" size={17} strokeWidth={1.8} aria-hidden/>})()}{name}{tablet&&<ChevronRight className="menu-category-chevron" size={15} aria-hidden/>}</button>
          {menu===name&&<div className="dropdown">{items.map(item=>{const Icon=MENU_ICONS[item.label];return <button key={item.label} disabled={item.disabled} onClick={()=>{item.run();setMenu('');setTabletMenus(false)}}><i className="menu-icon" aria-hidden="true">{Icon&&<Icon size={15} strokeWidth={1.8}/>}</i><span className="menu-label">{item.label}</span><kbd>{item.key}</kbd></button>})}</div>}
        </div>)}
        </div>
      </div>
      </div>
      {tablet&&<button type="button" className="tablet-documents-button" data-tablet-tray
        aria-label="Documents" aria-expanded={tabletTray==='documents'} onClick={()=>toggleTray('documents')}>
        <FolderOpen size={19}/><span>{doc?.name??'Documents'}</span><ChevronDown size={12}/>
      </button>}
      <div className="grow"/>
      <label className="layout-picker" title="Interface layout"><Monitor size={tablet?19:15} aria-hidden/><select className="interface-layout" aria-label="Interface layout" value={layout}
        onChange={event=>setLayout(event.target.value as InterfaceLayout)}>
        {interfaceLayouts.map(([value,label])=><option key={value} value={value}>{label}</option>)}
      </select></label>
      {tablet&&<nav className="tablet-toolstrip" aria-label="Painting tools">
        {stripTools.map(([key,label,shortcut,Icon],index)=><button key={key} type="button" className={index===4||index===7?'strip-group-start':''} aria-label={label} title={`${label} (${shortcut})`} aria-pressed={tool===key}
          onClick={()=>{if(tool===key)toggleTray('options');else{settings({tool:key});setTabletTray(null)}}}><Icon size={20} strokeWidth={1.75}/></button>)}
      </nav>}
      {tablet?<nav className="tablet-actions" aria-label="Tablet tools" data-tablet-tray>
        <button type="button" title="Tool options" aria-label="Tool options" aria-expanded={tabletTray==='options'} onClick={()=>toggleTray('options')}><SlidersHorizontal size={19}/></button>
        <i className="tablet-divider" aria-hidden="true"/>
        <button type="button" title="Brush library" aria-label="Brush library" data-active={tool==='brush'||undefined} aria-expanded={tabletTray==='brushes'} onClick={()=>{settings({tool:'brush'});toggleTray('brushes')}}><BrushIcon size={20}/><span>Brushes</span></button>
        <button type="button" title="Eraser" aria-label="Eraser" aria-pressed={tool==='eraser'} onClick={()=>{settings({tool:'eraser'});setTabletTray(null)}}><Eraser size={20}/><span>Eraser</span></button>
        <button type="button" title="Layers" aria-label="Layers" aria-expanded={tabletTray==='layers'} disabled={!doc} onClick={()=>toggleTray('layers')}><Layers2 size={20}/><span>Layers</span></button>
        <button type="button" title="Colour — drag onto the canvas to fill" aria-label="Colour" aria-expanded={tabletTray==='colour'} className="colour-drop-source"
          onPointerDown={colourDown} onPointerMove={colourMove} onPointerUp={event=>colourUp(event)} onPointerCancel={event=>colourUp(event,true)}
          onClick={()=>{if(suppressColourClick.current){suppressColourClick.current=false;return}toggleTray('colour')}}>
          <span className="tablet-colour-chip" style={{background:foreground}}/><span>Colour</span>
        </button>
      </nav>:<>
        <button className="workspace-switch" title="Toggle workspace panels" aria-label="Toggle workspace panels" aria-expanded={overlayDock?mobileDock:undefined} onClick={toggleWorkspace}><Grid2X2 size={14}/><span>{brushes?'Painting':'Essentials'}</span><ChevronDown size={12}/></button>
        <IconButton label="Help and shortcuts" onClick={()=>setModal('help')}><CircleHelp size={17}/></IconButton>
      </>}
      {!tablet&&<button className="export-button" aria-label="Export" title="Export" disabled={!doc} onClick={()=>{setExportError('');setModal('export')}}><ArrowDownToLine size={15}/><span>Export</span></button>}
    </header>
    {dropBall?.threshold!==undefined&&<div className="colordrop-bar" role="status" aria-label="ColorDrop threshold">
      <span className="colordrop-bar-label">ColorDrop threshold</span>
      <span className="colordrop-bar-track"><i style={{width:`${dropBall.threshold/255*100}%`}}/></span>
      <span className="colordrop-bar-value">{`${Math.round(dropBall.threshold/255*100)} %`}</span>
    </div>}
    {dropBall&&<div className={`colour-drop-ball ${dropBall.threshold!==undefined?'is-threshold':''}`} style={{left:dropBall.x,top:dropBall.y,'--drop':foreground} as React.CSSProperties} aria-hidden="true">

    </div>}
    <div className="document-bar" data-tablet-tray hidden={tablet&&tabletTray!=='documents'}>
      <div className="doc-tabs">{docs.map(document=><div key={document.id} className={`doc-tab ${document===doc?'active':''}`} draggable onDragStart={event=>{draggedTab.current=document.id;event.dataTransfer.setData('text/plain',document.id)}} onDragOver={event=>{if(draggedTab.current)event.preventDefault()}} onDragEnd={()=>{draggedTab.current=''}} onDrop={event=>{
        event.preventDefault();const next=[...docs],from=next.findIndex(item=>item.id===draggedTab.current),to=next.indexOf(document)
        if(from>=0&&from!==to){const [moved]=next.splice(from,1);next.splice(to,0,moved);settings({docs:next})}draggedTab.current=''
      }}>
        <button className="tab-title" onClick={()=>{settings({id:document.id});setTabletTray(null)}}><Image size={14}/><span>{document.name}</span>{document.dirty&&<i title="Unsaved changes"/>}</button>
        <IconButton label={`Close ${document.name}`} onClick={()=>void closeDocument(document)}><X size={13}/></IconButton>
      </div>)}</div>
      <IconButton label="New document" onClick={()=>{setModal('new');setTabletTray(null)}}><Plus size={16}/></IconButton><div className="grow"/>
      <button className="save-status" title="Save on this device" disabled={!doc} onClick={localSave}><CloudCheck size={15}/><span>{doc?.dirty?'Saving locally…':'Local workspace'}</span></button>
    </div>
    <div className="options-bar" data-tablet-tray hidden={tablet&&tabletTray!=='options'}>
      <div className="tool-label">{(()=>{const Icon=tools.find(item=>item[0]===tool)![3];return <Icon size={16}/>})()}<span>{toolName(tool)}</span></div>
      {brushTool?<><label className="brush-select"><select aria-label="Brush preset" disabled={tool!=='brush'} value={tool==='pencil'?2:tool==='eraser'?0:brush} onChange={e=>settings({brush:Number(e.target.value)})}>{BRUSHES.map((preset,i)=><option key={preset.name} value={i}>{preset.name}</option>)}</select><ChevronDown size={12}/></label>
        {!tablet&&<>
        <RangeField label="Size" value={size} max={256} suffix=" px" onChange={n=>settings({size:n})}/>
        <RangeField label="Opacity" value={Math.round(opacity*100)} min={0} max={100} suffix="%" onChange={n=>settings({opacity:n/100})}/>
        </>}
        <label className="brush-select"><select aria-label="Drawing symmetry" value={symmetry} onChange={e=>settings({symmetry:e.target.value as Symmetry})}><option value="none">Symmetry off</option><option value="vertical">Vertical symmetry</option><option value="horizontal">Horizontal symmetry</option><option value="both">Quadrant symmetry</option><option value="radial">Radial symmetry</option></select><ChevronDown size={12}/></label>
        {symmetry==='radial'&&<label className="brush-select"><select aria-label="Radial divisions" value={radialCopies}
          onChange={event=>settings({radialCopies:Number(event.target.value)})}>{Array.from({length:11},(_,index)=>index+2)
            .map(count=><option key={count} value={count}>{count} divisions</option>)}</select><ChevronDown size={12}/></label>}
        <button className={`pressure ${stylus?'stylus-only':''}`} title="Toggle stylus-only painting" onClick={()=>settings({stylus:!stylus})}><Activity size={14}/><span>{stylus?'Stylus only':'Pen pressure'}</span></button></>:
        tool==='gradient'?<>
          <label className="brush-select"><select aria-label="Gradient shape" value={gradientStyle} onChange={event=>settings({gradientStyle:event.target.value==='radial'?'radial':'linear'})}>
            <option value="linear">Linear</option><option value="radial">Radial</option>
          </select><ChevronDown size={12}/></label>
          <label className="brush-select"><select aria-label="Gradient colours" value={gradientStops} onChange={event=>settings({gradientStops:event.target.value==='transparent'?'transparent':'background'})}>
            <option value="background">Foreground to background</option><option value="transparent">Foreground to transparent</option>
          </select><ChevronDown size={12}/></label>
          <RangeField label="Opacity" value={Math.round(opacity*100)} min={0} max={100} suffix="%" onChange={n=>settings({opacity:n/100})}/>
        </>:
        tool==='shape'?<>
          <div className="shape-kinds" role="group" aria-label="Shape">{SHAPE_KINDS.map(kind=>{const Icon=shapeIcons[kind];return <button key={kind} type="button" aria-label={shapeNames[kind]} title={shapeNames[kind]} aria-pressed={shapeKind===kind} onClick={()=>settings({shapeKind:kind})}><Icon size={16}/></button>})}</div>
          <div className="shape-kinds" role="group" aria-label="Shape style">
            <button type="button" aria-pressed={shapeStyle==='fill'} disabled={shapeKind==='line'} onClick={()=>settings({shapeStyle:'fill'})}><PaintBucket size={15}/><span>Fill</span></button>
            <button type="button" aria-pressed={shapeStyle==='stroke'||shapeKind==='line'} onClick={()=>settings({shapeStyle:'stroke'})}><PaintbrushVertical size={15}/><span>Outline</span></button>
          </div>
          {(shapeStyle==='stroke'||shapeKind==='line')&&<RangeField label="Line width" value={size} max={256} suffix=" px" onChange={n=>settings({size:n})}/>}
          <RangeField label="Opacity" value={Math.round(opacity*100)} min={0} max={100} suffix="%" onChange={n=>settings({opacity:n/100})}/>
        </>:
        tool==='move'?<button className="option-action" disabled={!canTransform} onClick={openTransform}>Free transform…</button>:
        ['select','ellipse','lasso','wand','bucket'].includes(tool)?<>
          {tool!=='bucket'&&<label className="brush-select"><select aria-label="Selection mode" value={selectionMode} onChange={e=>settings({selectionMode:e.target.value as SelectionMode})}><option value="replace">Replace</option><option value="add">Add</option><option value="subtract">Subtract</option><option value="intersect">Intersect</option></select><ChevronDown size={12}/></label>}
          {(tool==='wand'||tool==='bucket')&&<RangeField label="Tolerance" value={tolerance} min={0} max={255} suffix="" onChange={n=>settings({tolerance:n})}/>}<button className="option-action" onClick={menuItems.Select[0].run}>Select all</button><button className="option-action" onClick={()=>doc?.select(null)}>Deselect</button></>:
        <button className="option-action" onClick={()=>changeView(tool==='rotate'?'reset':'fit')}>{tool==='rotate'?'Reset rotation':'Fit canvas'}</button>}
      {!tablet&&<><div className="grow"/><div className="history-buttons"><IconButton label="Undo" disabled={!doc?.cursor} onClick={()=>doc?.undo()}><Undo2 size={16}/></IconButton><IconButton label="Redo" disabled={!doc||doc.cursor===doc.history.length} onClick={()=>doc?.redo()}><Redo2 size={16}/></IconButton></div></>}
    </div>
    <div className="work-area">
      {tablet&&doc&&<aside className="tablet-thumb-controls" aria-label="Tablet brush and history controls">
        {(brushTool||tool==='shape')&&<div className="tablet-sliders">
          <RangeField label="Size" icon={<CircleDot size={15}/>} value={size} max={256} suffix=" px" onChange={n=>settings({size:n})}/>
          <RangeField label="Opacity" icon={<Droplet size={15}/>} value={Math.round(opacity*100)} min={0} max={100} suffix="%" onChange={n=>settings({opacity:n/100})}/>
        </div>}
        <div className="tablet-history">
          <IconButton label="Undo" disabled={!doc.cursor} onClick={()=>doc.undo()}><Undo2 size={20}/></IconButton>
          <IconButton label="Redo" disabled={doc.cursor===doc.history.length} onClick={()=>doc.redo()}><Redo2 size={20}/></IconButton>
          <IconButton label="Distraction-free mode" onClick={()=>settings({zen:!zen})}><Focus size={18}/></IconButton>
        </div>
      </aside>}
      {!tablet&&<nav className="tool-rail" aria-label="Painting tools">
        {tools.map(([key,label,shortcut,Icon],index)=><div className={index===2||index===6?'tool-group-start':''} key={key}>
          <button aria-label={label} aria-pressed={tool===key} title={`${label} (${shortcut})`} onClick={()=>{settings({tool:key});setTabletTray(null)}}>
            <Icon size={18} strokeWidth={1.7}/>{tablet&&<span>{label}</span>}
          </button>
        </div>)}
        <div className="rail-colors"><button className="background-color" style={{background}} title="Swap foreground and background" aria-label="Swap foreground and background" onClick={()=>settings({foreground:background,background:foreground})}/><label className="foreground-color" style={{background:foreground}}><input type="color" aria-label="Foreground colour" value={foreground} onChange={event=>settings({foreground:event.target.value})}/></label><IconButton label="Default colours" onClick={()=>settings({foreground:'#000000',background:'#ffffff'})}><ArrowLeftRight size={12}/></IconButton></div>
        <div className="grow"/><IconButton label="Distraction-free mode" onClick={()=>settings({zen:!zen})}><Focus size={17}/></IconButton>
      </nav>}
      {doc?<Viewport key={doc.id} doc={doc} action={action?.id===doc.id?action:null} onView={onView} onDiagnostics={onDiagnostics} onError={report} space={space} alt={alt} transformControls={canvasControls} previewDocument={canvasPreview?.scene} tablet={tablet} guideEditing={guideEditor===doc.id} onCloseGuide={()=>setGuideEditor(null)} liquify={liquifyId===doc.id} onCloseLiquify={closeLiquify} resizing={resizeId===doc.id} onCloseResize={closeResize}/>:
        <section className="empty-workspace"><Layers2 size={33}/><h1>Start a new canvas</h1><button className="primary" onClick={()=>setModal('new')}><Plus size={16}/>New document</button><button onClick={()=>fileInput.current?.click()}>Open file</button></section>}
      <aside className={`dock ${dockOpen?'mobile-open':''}`} aria-label="Workspace panels" data-tablet-tray inert={overlayDock&&!dockOpen}>
        {overlayDock&&<header className="overlay-dock-header"><span>{tablet&&activeTabletPanel?tabletPanels[activeTabletPanel]:'Workspace panels'}</span>
          <IconButton label="Close workspace panels" onClick={()=>{setMobileDock(false);setTabletTray(null)}}><X size={18}/></IconButton></header>}
        {!tablet&&<div aria-label="Resize panel dock" className="dock-resize" onPointerDown={resizeDock} onPointerMove={resizeDock}/>}
        {tablet?<>
          {activeTabletPanel==='brushes'&&<BrushesPanel onClose={()=>setTabletTray(null)} onTest={()=>setModal('brushTest')}/>}
          {activeTabletPanel==='colour'&&<ColorPanel/>}
          {activeTabletPanel==='layers'&&doc&&<LayerPanel key={doc.id} doc={doc} revision={doc.contentRevision} onEditAdjustment={openAdjustmentLayer}/>}
        </>:<>
          {brushes?<BrushesPanel onClose={()=>setBrushes(false)} onTest={()=>setModal('brushTest')}/>:<ColorPanel/>}
          {doc&&<LayerPanel key={doc.id} doc={doc} revision={doc.contentRevision} onEditAdjustment={openAdjustmentLayer}/>}
          <button className="brush-dock-link" onClick={()=>setBrushes(!brushes)}><BrushIcon size={15}/>{brushes?'Colour panel':'Brush library'}<ChevronRight size={14}/></button>
        </>}
      </aside>
    </div>
    <footer className="status-bar">
      <span className="ready"><i/>{status||'Ready'}</span><span className="status-separator"/><span>{doc?`${doc.width} × ${doc.height} px`:'No document'}</span>
      {doc&&<><span className="short-status">RGB / 8</span><span className="short-status">{doc.dpi} PPI</span></>}
      <div className="grow"/>
      {doc?.maskTarget&&<span className="accent">Editing layer mask</span>}
      <button className="short-status" onClick={()=>setModal('diagnostics')}><Activity size={13}/>{diag.backend}</button>
      {doc&&<span className="short-status">{(doc.bytes/1048576).toFixed(1)} MB tiles</span>}
      <button title="Fit canvas" aria-label="Fit canvas from status bar" onClick={()=>changeView('fit')}><Scan size={13}/>{Math.round(view.zoom*100)}%</button>
      <IconButton label="Full screen" onClick={fullscreen}><Maximize size={13}/></IconButton>
    </footer>
    {modal&&<div className="modal-backdrop" onPointerDown={event=>{if(event.target===event.currentTarget&&!busy)setModal(null)}}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <header><h2 id="modal-title">{{new:'New document',export:'Export image',recent:'Recent local documents',transform:transform.perspective?'Perspective transform':'Free transform',help:'Tools and shortcuts',diagnostics:'Rendering diagnostics',adjustment:controls.name,brushTest:'Brush test pad',adjustmentLayer:adjustmentTarget?'Edit adjustment layer':'Add adjustment layer',moveIntoGroup:'Move into group',feather:'Feather selection',perspectiveCrop:'Perspective crop'}[modal]}</h2><IconButton label="Close dialog" disabled={busy} onClick={()=>setModal(null)}><X size={18}/></IconButton></header>
        {modal==='new'&&<form onSubmit={newDocument}>
          <label>Name <input autoFocus value={draftName} onChange={e=>setDraftName(e.target.value)} required/></label>
          <div className="presets">{[['Illustration',1600,1100],['Square',1080,1080],['4K canvas',4096,4096]].map(([label,w,h])=><button key={label} type="button" className={width===w&&height===h?'selected':''} onClick={()=>{setWidth(Number(w));setHeight(Number(h))}}>{label}</button>)}</div>
          <div className="form-grid"><label>Width (px)<input type="number" min="1" max="16384" required value={width||''} onChange={e=>setWidth(Number(e.target.value))}/></label><label>Height (px)<input type="number" min="1" max="16384" required value={height||''} onChange={e=>setHeight(Number(e.target.value))}/></label></div>
          <div className="form-grid"><label>Resolution (PPI)<input type="number" min="1" max="9600" required value={dpi||''} onChange={e=>setDpi(Number(e.target.value))}/></label><label>Background<select value={paper} onChange={e=>setPaper(e.target.value)}><option value="transparent">Transparent</option><option value="#ffffff">White</option><option value="#222526">Charcoal</option></select></label></div>
          <p>One fully populated RGBA layer uses about {Math.ceil(width/256)*Math.ceil(height/256)/4} MiB in tiles.</p>
          <div className="modal-actions"><button type="button" onClick={()=>setModal(null)}>Cancel</button><button className="primary" type="submit">Create document</button></div>
        </form>}
        {modal==='export'&&<form onSubmit={exportImage}>
          {exportError&&<p role="alert">{exportError}</p>}
          <p>{doc?.name} · {doc?.width} × {doc?.height} px</p>
          <label>Format<select value={format} onChange={e=>setFormat(e.target.value)}><option value="image/png">PNG · preserves transparency</option><option value="image/jpeg">JPEG · white matte</option><option value="image/webp">WebP · preserves transparency</option></select></label>
          {format!=='image/png'&&<RangeField label="Quality" value={quality} max={100} suffix="%" onChange={setQuality}/>}
          <div className="modal-actions"><button type="button" onClick={saveNative} disabled={busy}>Download layered file</button><button className="primary" type="submit" disabled={busy}><ArrowDownToLine size={15}/>{busy?'Encoding…':'Export image'}</button></div>
        </form>}
        {modal==='recent'&&<div className="modal-body recent-list">{files.length===0?<p>Documents saved on this device will appear here.</p>:files.map(file=><button key={file.id} onClick={()=>restore(file).then(document=>{open(document);setModal(null)}).catch(report)}><Image size={16}/>{file.name}<span>{file.width} × {file.height}</span></button>)}</div>}
        {modal==='transform'&&<form onSubmit={event=>{event.preventDefault();void runTransform(true)}}>
          <p>{doc?.selection?'Transform selected pixels and their selection outline. The layer mask stays in place.':'Transform the active layer and its mask.'}</p>
          {transform.perspective?<div className="form-grid">
            {transform.perspective.map((point,index)=><div className="form-grid" key={index}>
              {(['x','y'] as const).map(axis=><label key={axis}>{`Corner ${index+1} ${axis.toUpperCase()}`}<input type="number" step="any"
                value={Number.isFinite(point[axis])?Math.round(point[axis]*10)/10:''} disabled={busy}
                onChange={event=>transformField('perspective',transform.perspective!.map((corner,i)=>
                  i===index?{...corner,[axis]:event.target.valueAsNumber}:corner) as Quad)}/></label>)}
            </div>)}
            <label>Interpolation<select value={transform.sampling} disabled={busy} onChange={event=>transformField('sampling',event.target.value as AffineSettings['sampling'])}><option value="bilinear">Bilinear</option><option value="nearest">Nearest neighbour</option></select></label>
          </div>:<>
          <div className="form-grid">
            <label>Horizontal offset<input autoFocus type="number" step="any" value={transform.x} disabled={busy} onChange={e=>transformField('x',e.target.valueAsNumber)}/></label>
            <label>Vertical offset<input type="number" step="any" value={transform.y} disabled={busy} onChange={e=>transformField('y',e.target.valueAsNumber)}/></label>
            <label>Scale X (%)<input type="number" min="1" max="1600" step="any" value={transform.scaleX} disabled={busy} onChange={e=>transformField('scaleX',e.target.valueAsNumber)}/></label>
            <label>Scale Y (%)<input type="number" min="1" max="1600" step="any" value={transform.scaleY} disabled={busy} onChange={e=>transformField('scaleY',e.target.valueAsNumber)}/></label>
            <label>Pivot X (px)<input type="number" step="any" value={transform.pivotX??''} placeholder={String(doc?.selection?doc.selection.x+doc.selection.w/2:(doc?.width??0)/2)} disabled={busy} onChange={e=>transformField('pivotX',e.target.value===''?undefined:e.target.valueAsNumber)}/></label>
            <label>Pivot Y (px)<input type="number" step="any" value={transform.pivotY??''} placeholder={String(doc?.selection?doc.selection.y+doc.selection.h/2:(doc?.height??0)/2)} disabled={busy} onChange={e=>transformField('pivotY',e.target.value===''?undefined:e.target.valueAsNumber)}/></label>
            <label>Rotation (°)<input type="number" step="any" value={transform.rotation} disabled={busy} onChange={e=>transformField('rotation',e.target.valueAsNumber)}/></label>
            <label>Interpolation<select value={transform.sampling} disabled={busy} onChange={e=>transformField('sampling',e.target.value as AffineSettings['sampling'])}><option value="bilinear">Bilinear</option><option value="nearest">Nearest neighbour</option></select></label>
          </div>
          <div className="transform-flips">
            <button type="button" className={transform.flipX?'selected':''} aria-pressed={transform.flipX} disabled={busy} onClick={()=>transformField('flipX',!transform.flipX)}>Flip horizontally</button>
            <button type="button" className={transform.flipY?'selected':''} aria-pressed={transform.flipY} disabled={busy} onClick={()=>transformField('flipY',!transform.flipY)}>Flip vertically</button>
          </div>
          </>}
          {transformPreview&&<img className="transform-preview" alt="Transformed document preview" src={transformPreview.url}/>}
          <div className="modal-actions"><button type="button" onClick={closeTransform}>Cancel</button><button type="button" disabled={busy} onClick={()=>void runTransform(false)}>Preview</button><button className="primary" type="submit" disabled={busy}>{busy?'Processing…':'Apply transform'}</button></div>
        </form>}
        {modal==='adjustment'&&controls.range&&<form onSubmit={event=>{event.preventDefault();void runAdjustment(adjustment,amount)}}>
          <p>Apply to the active raster layer{doc?.selection?' inside the selection':''}. Undo restores the previous pixels.</p>
          <label>{adjustment==='blur'?'Radius (px)':'Amount'}<input autoFocus type="number" min={controls.range[0]} max={controls.range[1]} value={amount} required onChange={event=>setAmount(event.currentTarget.valueAsNumber)}/></label>
          <div className="modal-actions"><button type="button" disabled={busy} onClick={()=>setModal(null)}>Cancel</button><button className="primary" type="submit" disabled={busy}>{busy?'Applying…':'Apply adjustment'}</button></div>
        </form>}
        {modal==='adjustmentLayer'&&<form onSubmit={commitAdjustmentLayer}>
          <p>Adjusts the layers below in the same group. Paint on the adjustment’s layer mask to control where it applies.</p>
          <label>Adjustment type<select value={layerAdjustment.kind} onChange={event=>{
            const kind=event.target.value as PointAdjustment
            setLayerAdjustment(kind==='levels'?{kind,value:1,black:0,white:255}:kind==='curves'?{kind,value:0,curve:identityCurve(),channel:'rgb'}:{kind,value:rangeFor(kind)?.[2]??0})
          }}>{(Object.keys(pointAdjustments) as PointAdjustment[]).map(kind=><option key={kind} value={kind}>{pointAdjustments[kind].name}</option>)}</select></label>
          {doc&&layerAdjustment.kind==='curves'&&layerAdjustment.curve&&layerAdjustment.channel&&<CurveEditor
            doc={doc} target={adjustmentTarget?doc.findLayer(adjustmentTarget):undefined}
            points={layerAdjustment.curve} channel={layerAdjustment.channel}
            onChange={curve=>setLayerAdjustment(current=>({...current,curve}))}
            onChannel={channel=>setLayerAdjustment(current=>({...current,channel}))}/>}
          {layerAdjustment.kind==='levels'&&<div className="form-grid">
            <label>Black input<input type="number" min="0" max={(layerAdjustment.white??255)-1} value={Number.isNaN(layerAdjustment.black)?'':layerAdjustment.black} required onChange={event=>setLayerAdjustment({...layerAdjustment,black:event.target.valueAsNumber})}/></label>
            <label>White input<input type="number" min={(layerAdjustment.black??0)+1} max="255" value={Number.isNaN(layerAdjustment.white)?'':layerAdjustment.white} required onChange={event=>setLayerAdjustment({...layerAdjustment,white:event.target.valueAsNumber})}/></label>
          </div>}
          {rangeFor(layerAdjustment.kind)&&<label>{layerAdjustment.kind==='levels'?'Midtone gamma':'Adjustment amount'}<input type="number" min={rangeFor(layerAdjustment.kind)![0]} max={rangeFor(layerAdjustment.kind)![1]} step={layerAdjustment.kind==='levels'?'.01':1} value={Number.isNaN(layerAdjustment.value)?'':layerAdjustment.value} required onChange={event=>setLayerAdjustment({...layerAdjustment,value:event.target.valueAsNumber})}/></label>}
          {doc&&<AdjustmentPreview doc={doc} target={adjustmentTarget?doc.findLayer(adjustmentTarget):undefined} config={layerAdjustment}/>}
          <div className="modal-actions"><button type="button" onClick={()=>setModal(null)}>Cancel</button><button className="primary" type="submit">{adjustmentTarget?'Save adjustment':'Create adjustment layer'}</button></div>
        </form>}
        {modal==='moveIntoGroup'&&<div className="modal-body recent-list">{groupDestinations.map(({layer,depth})=><button key={layer.id} style={{paddingInlineStart:6+Math.min(depth,5)*11}} onClick={()=>{if(doc)doc.placeLayer(doc.active,layer.id,'inside');setModal(null)}}>{layer.name}</button>)}</div>}
        {modal==='feather'&&<form onSubmit={refineEdges}>
          <label>Feather radius (px)<input autoFocus type="number" min="1" max="64" required disabled={busy} value={Number.isNaN(featherRadius)?'':featherRadius} onChange={event=>setFeatherRadius(event.target.valueAsNumber)}/></label>
          <div className="modal-actions"><button type="button" onClick={closeFeather}>Cancel</button><button className="primary" type="submit" disabled={busy}>{busy?'Softening…':'Apply feather'}</button></div>
        </form>}
        {modal==='perspectiveCrop'&&cropDraft&&<form onSubmit={event=>{event.preventDefault();void renderCrop(true)}}>
          <p>Rectifies the selected quadrilateral into a rectangle across all layers.</p>
          <div className="form-grid">{(['width','height'] as const).map(axis=><label key={axis}>{axis==='width'?'Output width (px)':'Output height (px)'}
            <input type="number" min="1" max="16384" required disabled={busy} value={Number.isFinite(cropDraft[axis])?cropDraft[axis]:''}
              onChange={event=>{setCropImage(null);setCropDraft({...cropDraft,[axis]:event.target.valueAsNumber})}}/></label>)}</div>
          {cropImage&&<img className="transform-preview" alt="Perspective crop preview" src={cropImage.url}/>}
          <div className="modal-actions"><button type="button" onClick={closeCrop}>Cancel</button><button type="button" disabled={busy} onClick={()=>void renderCrop(false)}>Preview</button><button type="submit" className="primary" disabled={busy}>{busy?'Processing…':'Crop document'}</button></div>
        </form>}
        {modal==='brushTest'&&<BrushPad/>}
        {modal==='help'&&<div className="modal-body"><div className="shortcut-grid">{[...tools.map(([,label,key])=>[label,key]),['Temporary pan','Space'],['Temporary eyedropper','Alt'],['Brush size','[ / ]'],['Undo','Ctrl / Cmd Z'],['Redo','Ctrl / Cmd Shift Z'],['Save locally','Ctrl / Cmd S'],['Toggle panels','Tab']].map(([label,key])=><div key={label}>{label}<kbd>{key}</kbd></div>)}</div><p>Use the scroll wheel or pinch to zoom. Paint a layer mask with black to conceal and white to reveal.</p></div>}
        {modal==='diagnostics'&&<div className="modal-body diagnostics"><span>Viewport backend <b>{diag.backend}</b></span><span>Last frame preparation <b>{diag.ms.toFixed(2)} ms</b></span><span>Input to render submission <b>{diag.inkMs===null?'—':diag.inkMs.toFixed(1)+' ms'}</b></span><span>Cached composite tiles <b>{diag.tiles}</b></span><span>Estimated live tile storage <b>{((doc?.bytes??0)/1048576).toFixed(1)} MiB</b></span><span>Layers <b>{doc?.layers.length??0}</b></span><span>Zoom / rotation <b>{Math.round(view.zoom*100)}% / {Math.round(view.angle)}°</b></span><span>WebGPU API <b>{'gpu' in navigator?'Available':'Unavailable'}</b></span><span>Offline shell <b>{navigator.serviceWorker?.controller?'Active':'Initializing or unavailable'}</b></span></div>}
        {status&&<div className="dialog-status" role="status">{status}</div>}
      </section>
    </div>}
  </main>
}
export function GoyaEditor(props:{intent?:GoyaIntent;onHome?:()=>void;onGremio?:()=>void}){return <div className="goya-root"><App {...props}/></div>}
