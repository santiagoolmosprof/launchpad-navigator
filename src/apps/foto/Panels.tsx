import {nm} from './engine/names'
import {useEffect,useRef,useState,type PointerEvent} from 'react'
import {Circle,Grid2X2,Network,Square,Blend,ChevronDown,ChevronUp,Copy,Eye,EyeOff,Folder,FolderOpen,FolderPlus,Grip,Layers2,Lock,MoreHorizontal,Plus,RectangleEllipsis,SlidersHorizontal,Trash2,Unlock,X,CheckCheck} from 'lucide-react'
import {BRUSHES,stamp,type Brush} from './engine/brush'
import {BLENDS,TILE,context,coords,surface,type Layer,type PaintDocument} from './engine/document'
import {ColourDisc} from './ColourDisc'
import {ClassicColour,HarmonyColour,HSVChannels,RGBChannels} from './ColourViews'
import {coloursFromImage} from './palette-image'
import {generatePalette,hex,hsv,type PaletteSlot} from './palette'
import {settings,useWorkspace} from './workspace'
export function IconButton({label,onClick,children,disabled=false}:{label:string;onClick:()=>void;children:React.ReactNode;disabled?:boolean}){
  return <button type="button" className="icon-button" title={label} aria-label={label} onClick={onClick} disabled={disabled}>{children}</button>
}
export const blendName=(name:string)=>name==='source-over'?'Normal':name==='lighter'?'Add':name.replace(/(^|-)([a-z])/g,(_,p:string,c:string)=>(p?' ':'')+c.toUpperCase())
const DEFAULT_SWATCHES=['#e6e1d3','#a9cebc','#70a996','#4b827b','#2d554e','#25453f','#d6ae81','#c58159','#a95841','#73483b','#6c889a','#4c6376','#839994','#434e59','#202627','#111516']
const colourTabs=[['Disc',Circle],['Classic',Square],['Harmony',Network],['Value',SlidersHorizontal],['Palettes',Grid2X2]] as const
const validColour=(value:unknown):value is string=>typeof value==='string'&&/^#[a-f0-9]{6}$/i.test(value)
function localColours(key:string){
  try{
    const data=JSON.parse(localStorage.getItem(key)??'null')
    return Array.isArray(data)?data.filter(validColour):null
  }catch{return null}
}
function saveColourData(key:string,data:unknown){
  try{localStorage.setItem(key,JSON.stringify(data))}catch{/* Keep the in-session change. */}
}
type SavedPalette={id:string;name:string;colours:string[]}
function readPalettes():SavedPalette[]{
  try{
    const data=JSON.parse(localStorage.getItem('gremio-colour-sets')??'null')
    if(Array.isArray(data))return data.filter(item=>item&&typeof item.id==='string'&&typeof item.name==='string'&&
      Array.isArray(item.colours)&&item.colours.every(validColour))
  }catch{/* Start with an empty library. */}
  return []
}
export function ColorPanel(){
  const color=useWorkspace(s=>s.foreground),secondary=useWorkspace(s=>s.background), [typed,setTyped]=useState(color)
  const [tab,setTabState]=useState<typeof colourTabs[number][0]>(()=>{
    try{const saved=localStorage.getItem('gremio-colour-tab');if(colourTabs.some(([name])=>name===saved))return saved as typeof colourTabs[number][0]}catch{/* Use the default view. */}
    return 'Disc'
  })
  const setTab=(next:typeof colourTabs[number][0])=>{setTabState(next);try{localStorage.setItem('gremio-colour-tab',next)}catch{/* Keep the in-session view. */}}
  const [swatches,setSwatches]=useState(()=>localColours('gremio-swatches')??DEFAULT_SWATCHES)
  const [history,setHistory]=useState(()=>localColours('gremio-colour-history')??[])
  const [library,setLibrary]=useState(readPalettes)
  const [paletteDisplay,setPaletteDisplayState]=useState<'compact'|'cards'>(()=>{try{return localStorage.getItem('gremio-palette-display')==='cards'?'cards':'compact'}catch{return 'compact'}})
  const setPaletteDisplay=(next:'compact'|'cards')=>{setPaletteDisplayState(next);try{localStorage.setItem('gremio-palette-display',next)}catch{/* Keep the in-session layout. */}}
  const [importing,setImporting]=useState(false),[paletteError,setPaletteError]=useState('')
  const [palette,setPalette]=useState<PaletteSlot[]>(()=>{
    try{
      const data=JSON.parse(localStorage.getItem('gremio-palette-generator')??'null')
      if(Array.isArray(data)&&data.length===5&&data.every(slot=>slot&&/^#[a-f0-9]{6}$/i.test(slot.colour)&&typeof slot.locked==='boolean'))return data
    }catch{/* Start with a new palette. */}
    return generatePalette(Array.from({length:5},(_,i)=>({colour:color,locked:i===0})),color)
  })
  const {h,s,v}=hsv(color)
  const [huePreference,setHuePreference]=useState(h)
  useEffect(()=>{if(s>0.02)setHuePreference(h)},[h,s])
  const hue=s>0.02?h:huePreference
  useEffect(()=>setTyped(color),[color])
  useEffect(()=>{
    // Record a settled choice rather than every intermediate colour while dragging.
    const timer=window.setTimeout(()=>setHistory(current=>[color,...current.filter(item=>item!==color)].slice(0,10)),350)
    return ()=>window.clearTimeout(timer)
  },[color])
  useEffect(()=>saveColourData('gremio-colour-history',history),[history])
  const pick=(h:number,s:number,v:number)=>{
    setHuePreference(h)
    settings({foreground:hex(h,s,v)})
  }
  const select=(colour:string)=>settings({foreground:colour})
  useEffect(()=>saveColourData('gremio-colour-sets',library),[library])
  function addPalette(colours:string[],name:string){
    const entry={id:crypto.randomUUID(),name,colours}
    setLibrary(current=>[entry,...current])
  }
  async function importPalette(file:File|undefined){
    if(!file||importing)return
    setImporting(true);setPaletteError('')
    try{addPalette(await coloursFromImage(file),file.name.replace(/\.[^.]+$/,'')||'Image palette')}
    catch{setPaletteError('Could not read colours from this image.')}
    finally{setImporting(false)}
  }
  const pickHue=(event:PointerEvent<HTMLDivElement>)=>{
    const b=event.currentTarget.getBoundingClientRect()
    const dx=event.clientX-b.x-b.width/2,dy=event.clientY-b.y-b.height/2
    if(event.type==='pointerdown'&&Math.hypot(dx,dy)<b.width*.37)return
    if(event.type==='pointerdown')event.currentTarget.setPointerCapture(event.pointerId)
    else if(!event.currentTarget.hasPointerCapture(event.pointerId))return
    const next=(Math.atan2(dx,-dy)*180/Math.PI+360)%360
    pick(next,s,v)
  }
  const saveSwatches=(colours:string[])=>{
    const next=[...new Set([...colours,...swatches])].slice(0,32)
    setSwatches(next)
    try{localStorage.setItem('gremio-swatches',JSON.stringify(next))}catch{/* Keep the in-session swatches. */}
  }
  const updatePalette=(next:PaletteSlot[])=>{
    setPalette(next)
    try{localStorage.setItem('gremio-palette-generator',JSON.stringify(next))}catch{/* Keep the in-session palette. */}
  }
  return <section className="dock-section color-panel" aria-label="Colour panel">
    <header className="colour-panel-header">
      <strong>Colours</strong>
      <div className="colour-pair">
        <button type="button" className="colour-pair-secondary" aria-label="Swap foreground and background" title={secondary}
          style={{background:secondary}} onClick={()=>settings({foreground:secondary,background:color})}/>
        <span className="colour-pair-primary" style={{background:color}} title={color}/>
      </div>
    </header>
    <div className="colour-panel-content" data-view={tab}>
    {tab!=='Palettes'?<>
      {tab==='Disc'&&
      <div className="wheel-wrap">
        <div className="color-wheel" aria-label="Hue wheel" onPointerDown={pickHue} onPointerMove={pickHue}>
          <div className="wheel-cutout"/>
          <span className="hue-indicator" style={{transform:`rotate(${hue}deg)`}}><i style={{background:hex(hue,1,1)}}/></span>
          <ColourDisc h={hue} s={s} v={v} colour={color} onPick={(saturation,value)=>settings({foreground:hex(hue,saturation,value)})}/>
        </div>
      </div>}
      {tab==='Classic'&&<ClassicColour h={hue} s={s} v={v} onPick={(saturation,value)=>pick(hue,saturation,value)}/>}
      {(tab==='Classic'||tab==='Value')&&<HSVChannels h={hue} s={s} v={v} onPick={pick}/>}
      {tab==='Value'&&<RGBChannels colour={color} onPick={select}/>}
      {tab==='Harmony'&&<HarmonyColour h={hue} s={s} v={v} onPick={pick} onSelect={select}/>}
      <div className="color-fields"><label className="color-chip" style={{background:color}}><input type="color" aria-label="Native colour picker" value={color} onChange={event=>settings({foreground:event.target.value})}/></label>
        <label className="hex-field"><span>HEX</span><input aria-label="Hex colour" maxLength={7} value={typed.toUpperCase()} onChange={event=>{
          const next=event.target.value;setTyped(next)
          if(/^#?[0-9a-f]{6}$/i.test(next))settings({foreground:'#'+next.replace('#','').toLowerCase()})
        }} onBlur={()=>setTyped(color)}/></label>
      </div>
      <div className="colour-history">
        <header><span>History</span><button type="button" aria-label="Clear history" disabled={!history.length} onClick={()=>setHistory([])}>Clear</button></header>
        <div className="history-colour-strip">{history.map(item=><button key={item} aria-label={`Recent colour ${item}`}
          title={item} style={{background:item}} onClick={()=>select(item)}/>)}</div>
      </div>
      <div className="colour-swatch-heading"><span>{library[0]?.name??'Swatches'}</span><IconButton label="Add foreground to swatches" onClick={()=>saveSwatches([color])}><Plus size={15}/></IconButton></div>
      <div className="swatch-strip">{(library[0]?.colours??swatches).slice(0,30).map((item,i)=><button key={i} aria-label={`Swatch ${item}`} title={item} style={{background:item}} onClick={()=>select(item)}/>)}</div>
    </>:<div className="palette-workspace">
      <div className="palette-strip" aria-label="Generated palette">
        {palette.map((slot,i)=><div className="palette-slot" key={i}>
          <button type="button" className="palette-colour" aria-label={`Use colour ${i+1} ${slot.colour}`} title={slot.colour}
            style={{background:slot.colour}} onClick={()=>settings({foreground:slot.colour})}><span>{slot.colour.toUpperCase()}</span></button>
          <input type="color" aria-label={`Edit palette colour ${i+1}`} value={slot.colour}
            onChange={event=>updatePalette(palette.map((item,index)=>index===i?{...item,colour:event.target.value}:item))}/>
          <button type="button" className="palette-lock" aria-label={`Lock colour ${i+1}`} aria-pressed={slot.locked}
            onClick={()=>updatePalette(palette.map((item,index)=>index===i?{...item,locked:!item.locked}:item))}>
            {slot.locked?<Lock size={16}/>:<Unlock size={16}/>}
          </button>
        </div>)}
      </div>
      <div className="palette-actions">
        <button type="button" className="primary" disabled={palette.every(slot=>slot.locked)}
          onClick={()=>updatePalette(generatePalette(palette,color))}>Generate</button>
        <button type="button" disabled={palette.every(slot=>slot.locked)} onClick={()=>{
          const index=palette.findIndex(slot=>!slot.locked)
          updatePalette(palette.map((slot,i)=>i===index?{colour:color,locked:true}:slot))
        }}>Pin current colour</button>
        <button type="button" onClick={()=>saveSwatches(palette.map(slot=>slot.colour))}>Save to swatches</button>
      </div>
      <div className="palette-library">
        <div className="palette-actions">
          <button type="button" onClick={()=>addPalette(palette.map(slot=>slot.colour),`Palette ${library.length+1}`)}>Save as palette</button>
          <label className="palette-import">Import image<input type="file" accept="image/*" aria-label="Import palette from image"
            disabled={importing} onChange={event=>{void importPalette(event.target.files?.[0]);event.target.value=''}}/></label>
          <label className="palette-import palette-camera">Camera<input type="file" accept="image/*" capture="environment" aria-label="Camera palette"
            disabled={importing} onChange={event=>{void importPalette(event.target.files?.[0]);event.target.value=''}}/></label>
        </div>
        {importing&&<span role="status">Reading image…</span>}
        {paletteError&&<span role="alert">{paletteError}</span>}
        <div className="palette-layout-toggle" role="group" aria-label="Palette layout">
          {(['compact','cards'] as const).map(mode=><button type="button" key={mode} aria-pressed={paletteDisplay===mode}
            onClick={()=>setPaletteDisplay(mode)}>{mode==='compact'?'Compact':'Cards'}</button>)}
        </div>
        {library.map(item=><section className="saved-palette" key={item.id}>
          <div className="saved-palette-heading">
            <input aria-label="Palette name" value={item.name} onChange={event=>{
              const name=event.target.value
              setLibrary(current=>current.map(entry=>entry.id===item.id?{...entry,name}:entry))
            }}/>
            <IconButton label={`Remove palette ${item.name}`} onClick={()=>setLibrary(current=>current.filter(entry=>entry.id!==item.id))}><Trash2 size={15}/></IconButton>
          </div>
          <div className={`swatch-grid palette-${paletteDisplay}`} aria-label={item.name}>{item.colours.map((colour,i)=><button key={i}
            type="button" title={colour} aria-label={`Pick ${colour}`} style={{background:colour}} onClick={()=>select(colour)}>
            {paletteDisplay==='cards'&&<span>{colour.toUpperCase()}</span>}
          </button>)}</div>
        </section>)}
        <div className="swatch-grid" aria-label="Saved swatches">{swatches.map(item=><button key={item} title={item}
          aria-label={`Swatch ${item}`} style={{background:item}} onClick={()=>select(item)}/>)}</div>
      </div>
    </div>}
    </div>
    <nav className="colour-view-switch" aria-label="Colour views">
      {colourTabs.map(([name,Icon])=><button type="button" key={name} onClick={()=>setTab(name)} aria-pressed={tab===name}>
        <Icon size={16}/><span>{name}</span>
      </button>)}
    </nav>
  </section>
}
function Thumb({doc,layer,revision}:{doc:PaintDocument;layer?:Layer;revision:number}){
  const ref=useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    const canvas=ref.current!,ctx=context(canvas)
    ctx.clearRect(0,0,canvas.width,canvas.height)
    ctx.drawImage(doc.thumbnail(layer),0,0,canvas.width,canvas.height)
  },[doc,layer,revision])
  return <canvas className="thumb" ref={ref} width={48} height={36} aria-label={layer?`${layer.name} thumbnail`:'Document navigator'}/>
}
function MaskThumb({doc,layer,revision}:{doc:PaintDocument;layer:Layer;revision:number}){
  const ref=useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    const canvas=ref.current!,ctx=context(canvas),black=surface(TILE,TILE),blackCtx=context(black)
    ctx.clearRect(0,0,canvas.width,canvas.height)
    const scale=Math.min(canvas.width/doc.width,canvas.height/doc.height)
    const left=(canvas.width-doc.width*scale)/2,top=(canvas.height-doc.height*scale)/2
    ctx.save();ctx.beginPath();ctx.rect(left,top,doc.width*scale,doc.height*scale);ctx.clip()
    ctx.fillStyle='#fff';ctx.fillRect(left,top,doc.width*scale,doc.height*scale)
    for(const [key,tile] of layer.mask??[]){
      const [x,y]=coords(key)
      blackCtx.globalCompositeOperation='source-over'
      blackCtx.fillStyle='#000';blackCtx.fillRect(0,0,TILE,TILE)
      blackCtx.globalCompositeOperation='destination-out'
      blackCtx.drawImage(tile,0,0)
      ctx.drawImage(black,left+x*TILE*scale,top+y*TILE*scale,TILE*scale,TILE*scale)
    }
    ctx.restore()
  },[doc,layer,revision])
  return <canvas ref={ref} width={30} height={26}/>
}
const SWIPE_PICK=44,SWIPE_ACTIONS=192
export function LayerPanel({doc,revision,onEditAdjustment}:{doc:PaintDocument;revision:number;onEditAdjustment:(layer:Layer)=>void}){
  const [tab,setTab]=useState('Layers'),[renaming,setRenaming]=useState(''),[name,setName]=useState(''),[collapsed,setCollapsed]=useState(false)
  const [dragging,setDragging]=useState(''),[target,setTarget]=useState<{id:string;placement:'above'|'below'|'inside'}|null>(null)
  const [closed,setClosed]=useState(new Set<string>())
  // Selección múltiple como en Procreate: desliza una capa hacia la derecha para añadirla o quitarla.
  const [picked,setPicked]=useState(new Set<string>())
  const press=useRef<{id:string;pointer:number;x:number;y:number;mode:'pending'|'drag'|'swipe'|'done';timer:number;offset:number}|null>(null)
  const [revealed,setRevealed]=useState('')
  const [ghost,setGhost]=useState<{name:string;x:number;y:number}|null>(null)
  const list=useRef<HTMLDivElement>(null)
  const dropRef=useRef(target);dropRef.current=target
  const togglePick=(id:string)=>setPicked(previous=>{const next=new Set(previous);if(next.has(id))next.delete(id);else next.add(id);return next})
  const selection=picked.size?[...new Set([...picked,doc.active])].filter(id=>doc.findLayer(id)):[]
  useEffect(()=>{
    const node=list.current
    if(!node)return
    const block=(event:TouchEvent)=>{if(press.current?.mode==='drag')event.preventDefault()}
    node.addEventListener('touchmove',block,{passive:false})
    return()=>node.removeEventListener('touchmove',block)
  },[collapsed,tab])
  useEffect(()=>{setPicked(previous=>{const next=new Set([...previous].filter(id=>doc.findLayer(id)));return next.size===previous.size?previous:next})},[doc,revision])
  function placement(row:Element,y:number):'above'|'below'|'inside'{
    const box=row.getBoundingClientRect(),fraction=(y-box.top)/box.height
    return fraction>.28&&fraction<.72?'inside':fraction<.5?'above':'below'
  }
  /** Soltar una capa en el centro de otra crea una carpeta con las dos (en un grupo, la mete dentro). */
  function drop(dragged:string,over:{id:string;placement:'above'|'below'|'inside'}){
    const into=doc.findLayer(over.id)
    if(!into||dragged===over.id)return
    if(over.placement==='inside'&&!into.group)doc.groupLayers([over.id,dragged],over.id)
    else{
      doc.placeLayer(dragged,over.id,over.placement)
      if(over.placement==='inside'&&closed.has(over.id))toggleGroup(over.id)
    }
  }
  function rowDown(event:PointerEvent<HTMLDivElement>,layer:Layer){
    if(event.pointerType==='mouse'||renaming||press.current)return
    const pointer=event.pointerId,x=event.clientX,y=event.clientY,row=event.currentTarget
    if(revealed&&revealed!==layer.id)setRevealed('')
    press.current={id:layer.id,pointer,x,y,mode:'pending',offset:revealed===layer.id?-SWIPE_ACTIONS:0,timer:window.setTimeout(()=>{
      const current=press.current
      if(!current||current.mode!=='pending')return
      current.mode='drag';row.setPointerCapture(pointer)
      navigator.vibrate?.(8)
      setDragging(layer.id);setGhost({name:layer.name,x,y})
    },380)}
  }
  function rowMove(event:PointerEvent<HTMLDivElement>,layer:Layer){
    const current=press.current
    if(!current||current.pointer!==event.pointerId)return
    const dx=event.clientX-current.x,dy=event.clientY-current.y
    if(current.mode==='pending'){
      if(Math.abs(dx)>8&&Math.abs(dx)>Math.abs(dy)*1.4){
        clearTimeout(current.timer);current.mode='swipe'
        try{event.currentTarget.setPointerCapture(event.pointerId)}catch{/* Keep following without capture. */}
        event.currentTarget.classList.add('is-swiping')
      }
      else if(Math.abs(dy)>10){clearTimeout(current.timer);press.current=null;return}
      else return
    }
    if(current.mode==='swipe'){
      // La fila sigue al dedo con resistencia en los extremos, como en Procreate.
      const raw=current.offset+dx
      const limit=raw>0?SWIPE_PICK*1.6:SWIPE_ACTIONS*1.15
      const shift=Math.abs(raw)<=limit?raw:Math.sign(raw)*(limit+(Math.abs(raw)-limit)*.25)
      const row=event.currentTarget
      row.style.transform=`translate3d(${shift}px,0,0)`
      row.classList.toggle('swipe-pick',shift>SWIPE_PICK)
      row.parentElement?.classList.toggle('swipe-open',shift<-12)
      return
    }
    if(current.mode!=='drag')return
    setGhost(previous=>previous&&{...previous,x:event.clientX,y:event.clientY})
    const row=document.elementFromPoint(event.clientX,event.clientY)?.closest('.layer-row')
    const id=row instanceof HTMLElement?row.dataset.layerId:undefined
    setTarget(row&&id&&id!==current.id?{id,placement:placement(row,event.clientY)}:null)
  }
  function rowUp(event:PointerEvent<HTMLDivElement>,cancel=false){
    const current=press.current
    if(!current||current.pointer!==event.pointerId)return
    clearTimeout(current.timer);press.current=null
    if(current.mode==='pending'&&revealed===current.id){setRevealed('');return}
    if(current.mode==='swipe'){
      const row=event.currentTarget,dx=cancel?0:event.clientX-current.x,shift=current.offset+dx
      row.classList.remove('is-swiping','swipe-pick')
      row.style.transform=''
      if(shift>SWIPE_PICK){togglePick(current.id);navigator.vibrate?.(5)}
      const open=shift<-SWIPE_ACTIONS/2
      setRevealed(open?current.id:'')
      if(!open)row.parentElement?.classList.remove('swipe-open')
      return
    }
    if(current.mode==='drag'){
      if(!cancel&&dropRef.current)drop(current.id,dropRef.current)
      setDragging('');setTarget(null);setGhost(null)
    }
  }
  const toggleGroup=(id:string)=>setClosed(previous=>{const next=new Set(previous);if(next.has(id))next.delete(id);else next.add(id);return next})
  const layer=doc.layer
  const changeOpacity=(value:number)=>{if(layer&&layer.opacity!==value)doc.props(layer,{opacity:value},'Layer opacity')}
  function rename(layer:Layer){
    if(renaming!==layer.id)return
    setRenaming('')
    if(name.trim()&&name.trim()!==layer.name)doc.props(layer,{name:name.trim()},'Rename layer')
  }
  return <section className={`dock-section layers-panel ${collapsed?'collapsed':''}`}>
    <div className="panel-tabs">{['Layers','History','Navigator'].map(item=><button key={item} className={tab===item?'current':''} onClick={()=>{setTab(item);setCollapsed(false)}}>{item}</button>)}<div className="grow"/><IconButton label={collapsed?'Expand lower panel':'Collapse lower panel'} onClick={()=>setCollapsed(!collapsed)}>{collapsed?<ChevronUp size={14}/>:<MoreHorizontal size={15}/>}</IconButton></div>
    {!collapsed&&tab==='Layers'&&<>
      <div className="layer-controls">
        <label className="blend-select"><select aria-label="Layer blend mode" disabled={!layer||!!layer.adjustment} value={layer?.blend??'source-over'} onChange={e=>layer&&doc.props(layer,{blend:e.target.value as Layer['blend']},'Blending mode')}>{BLENDS.map(b=><option key={b} value={b}>{blendName(b)}</option>)}</select><ChevronDown size={12}/></label>
        <label className="layer-opacity">Opacity <input key={`${layer?.id}:${layer?.opacity}`} aria-label="Layer opacity" type="number" min={0} max={100} disabled={!layer} defaultValue={Math.round((layer?.opacity??1)*100)} onBlur={e=>{const value=Math.max(0,Math.min(100,Number(e.target.value)));e.target.value=String(value);changeOpacity(value/100)}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}/><span>%</span></label>
      </div>
      <div className="layer-list" ref={list}>
        {doc.rows(closed).map(({layer:l,depth})=><div key={l.id} className={`layer-slot ${revealed===l.id?'swipe-open':''}`}>
          <div className="layer-swipe-actions" aria-hidden={revealed!==l.id}>
            <button type="button" tabIndex={revealed===l.id?0:-1} className="swipe-lock" onClick={()=>{doc.props(l,{locked:!l.locked},'Lock layer');setRevealed('')}}>{l.locked?<Unlock size={15}/>:<Lock size={15}/>}<span>{l.locked?'Unlock':'Lock'}</span></button>
            <button type="button" tabIndex={revealed===l.id?0:-1} className="swipe-duplicate" onClick={()=>{doc.focus(l.id);doc.duplicate();setRevealed('')}}><Copy size={15}/><span>Duplicate</span></button>
            <button type="button" tabIndex={revealed===l.id?0:-1} className="swipe-delete" onClick={()=>{doc.focus(l.id);doc.removeLayer();setRevealed('')}}><Trash2 size={15}/><span>Delete</span></button>
          </div>
          <div data-layer-id={l.id} data-depth={depth} style={{paddingInlineStart:Math.min(depth,5)*11+7}} className={`layer-row ${l.id===doc.active?'active':''} ${picked.has(l.id)?'picked':''} ${dragging===l.id?'is-dragging':''} ${target?.id===l.id?'drop-'+target.placement+(target.placement==='inside'&&!l.group?' drop-folder':''):''}`} draggable={!renaming}
          onPointerDown={e=>rowDown(e,l)} onPointerMove={e=>rowMove(e,l)} onPointerUp={e=>rowUp(e)} onPointerCancel={e=>rowUp(e,true)}
          onClickCapture={e=>{if(e.metaKey||e.ctrlKey){e.preventDefault();e.stopPropagation();togglePick(l.id)}}} onDragStart={e=>{
          setDragging(l.id);e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',l.id)
        }} onDragOver={e=>{if(dragging&&dragging!==l.id){
            e.preventDefault()
            setTarget({id:l.id,placement:placement(e.currentTarget,e.clientY)})
          }
        }} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setTarget(null)}} onDragEnd={()=>{setDragging('');setTarget(null)}} onDrop={e=>{
          e.preventDefault()
          if(target?.id===l.id)drop(dragging,target)
          setDragging('');setTarget(null)
        }}>
          <IconButton label={`${l.visible?'Hide':'Show'} ${l.name}`} onClick={()=>doc.props(l,{visible:!l.visible},'Layer visibility')}>{l.visible?<Eye size={14}/>:<EyeOff size={14}/>}</IconButton>
          {l.group?<button className="layer-swatch group-toggle" aria-label={`${closed.has(l.id)?'Expand':'Collapse'} ${l.name}`} aria-expanded={!closed.has(l.id)} onClick={()=>toggleGroup(l.id)}>{closed.has(l.id)?<Folder size={17}/>:<FolderOpen size={17}/>}</button>:
          <button className={`layer-swatch ${l.adjustment?'group-toggle':''}`} aria-label={`Select ${l.name}`} onClick={()=>doc.focus(l.id)}>{l.adjustment?<SlidersHorizontal size={16}/>:<Thumb doc={doc} layer={l} revision={revision}/>}</button>}
          {l.mask&&<button className={`mask-thumb ${l.id===doc.active&&doc.maskTarget?'mask-active':''}`} aria-label={`Edit mask for ${l.name}`} onClick={()=>doc.focus(l.id,true)}><MaskThumb doc={doc} layer={l} revision={revision}/></button>}
          {renaming===l.id?<input className="rename" autoFocus aria-label="Layer name" value={name} onChange={e=>setName(e.target.value)} onBlur={()=>rename(l)} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape'){setName(l.name);setRenaming('')}}}/>:
          <button className="layer-name" title="Double-click to rename" onClick={()=>doc.focus(l.id)} onDoubleClick={()=>{setName(l.name);setRenaming(l.id)}}>{l.clip?'↳ ':''}{l.name}<small>{l.group?'Layer group':l.adjustment?nm('Adjustment layer'):l.alphaLocked?'Alpha locked':'Raster layer'}</small></button>}
          <span className="layer-lock"><IconButton label={`${l.locked?'Unlock':'Lock'} ${l.name}`} onClick={()=>doc.props(l,{locked:!l.locked},'Lock layer')}>{l.locked?<Lock size={12}/>:<Unlock size={12}/>}</IconButton></span>
        </div></div>)}
        {!doc.layers.length&&<p className="empty-panel">Add a layer to start painting.</p>}
      </div>
      {ghost&&<div className="layer-drag-ghost" style={{left:ghost.x,top:ghost.y}} aria-hidden="true"><Layers2 size={14}/>{ghost.name}</div>}
      {selection.length>0&&<div className="layer-selection-bar" role="toolbar" aria-label="Selected layers">
        <CheckCheck size={15} aria-hidden/><span>{`${selection.length} selected`}</span><div className="grow"/>
        <button type="button" aria-label="Group selected layers" onClick={()=>{doc.groupLayers(selection);setPicked(new Set())}}><FolderPlus size={15}/><span>Group</span></button>
        <button type="button" aria-label="Delete selected layers" onClick={()=>{doc.removeLayers(selection);setPicked(new Set())}}><Trash2 size={14}/></button>
        <IconButton label="Clear layer selection" onClick={()=>setPicked(new Set())}><X size={14}/></IconButton>
      </div>}
      <div className="panel-footer">
        <IconButton label="Add raster layer" onClick={()=>doc.addLayer()}><Plus size={16}/></IconButton>
        <IconButton label="New group" onClick={()=>doc.addGroup()}><FolderPlus size={16}/></IconButton>
        <IconButton disabled={!layer} label="Duplicate layer" onClick={()=>doc.duplicate()}><Copy size={14}/></IconButton>
        <IconButton disabled={!layer} label="Add layer mask" onClick={()=>{if(layer){if(!layer.mask)doc.props(layer,{mask:new Map()},'Add layer mask');doc.focus(layer.id,true)}}}><RectangleEllipsis size={16}/></IconButton>
        <IconButton disabled={!layer} label="Toggle clipping mask" onClick={()=>{if(layer)doc.props(layer,{clip:!layer.clip},'Clipping mask')}}><Blend size={15}/></IconButton>
        {layer?.adjustment&&<IconButton disabled={layer.locked} label="Edit adjustment" onClick={()=>onEditAdjustment(layer)}><SlidersHorizontal size={15}/></IconButton>}
        <div className="grow"/>
        <IconButton disabled={!layer} label="Delete layer" onClick={()=>doc.removeLayer()}><Trash2 size={14}/></IconButton>
      </div>
    </>}
    {!collapsed&&tab==='History'&&<div className="history-list"><button className={doc.cursor===0?'selected':''} onClick={()=>doc.jump(0)}>Earliest retained state</button>{doc.history.map((action,i)=><button key={i} className={doc.cursor===i+1?'selected':''} onClick={()=>doc.jump(i+1)}>{action.name}</button>)}</div>}
    {!collapsed&&tab==='Navigator'&&<div className="navigator"><Thumb doc={doc} revision={revision}/><span>{doc.width} × {doc.height} px</span></div>}
  </section>
}
function Preview({brush}:{brush:Brush}){
  const ref=useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    const ctx=context(ref.current!)
    ctx.clearRect(0,0,148,34)
    for(let x=10;x<139;x+=2.2){
      const t=(x-10)/129
      ctx.globalAlpha=brush.flow
      stamp(ctx,{x,y:17+5*Math.sin(t*7),pressure:1,angle:-.15},3+13*Math.sin(t*Math.PI),brush,'#c7ddd5')
    }
    ctx.globalAlpha=1
  },[brush])
  return <canvas ref={ref} width={148} height={34}/>
}
export function BrushesPanel({onClose,onTest}:{onClose:()=>void;onTest:()=>void}){
  const current=useWorkspace(s=>s.brush), flow=useWorkspace(s=>s.flow), smoothing=useWorkspace(s=>s.smoothing)
  const [query,setQuery]=useState(''),[onlyFavorites,setOnlyFavorites]=useState(false)
  const [favorites,setFavorites]=useState<string[]>(()=>{
    try{return JSON.parse(localStorage.getItem('gremio-favorite-brushes')??'[]')}catch{return []}
  })
  const toggleFavorite=(name:string)=>{
    const next=favorites.includes(name)?favorites.filter(item=>item!==name):[...favorites,name]
    setFavorites(next)
    try{localStorage.setItem('gremio-favorite-brushes',JSON.stringify(next))}catch{ /* Keep the selection for this session. */ }
  }
  const visible=BRUSHES.map((brush,index)=>({brush,index})).filter(({brush})=>
    (!onlyFavorites||favorites.includes(brush.name))&&`${brush.name} ${brush.category}`.toLowerCase().includes(query.trim().toLowerCase()))
  return <section className="dock-section brush-panel">
    <div className="panel-tabs"><span className="panel-title">Brushes</span><div className="grow"/><button type="button" className="brush-test-button" onClick={onTest}>Test brush</button><IconButton label="Close brushes" onClick={onClose}><ChevronUp size={14}/></IconButton></div>
    <div className="brush-library-options">
      <input type="search" aria-label="Search brushes" placeholder="Search brushes" value={query} onChange={event=>setQuery(event.target.value)}/>
      <button type="button" className={onlyFavorites?'selected':''} aria-label="Show favourite brushes" aria-pressed={onlyFavorites} onClick={()=>setOnlyFavorites(!onlyFavorites)}>★</button>
    </div>
    <div className="brush-dynamics">
      <label>Flow<input aria-label="Brush flow" type="range" min={0} max={100} value={Math.round(flow*100)} onChange={e=>settings({flow:Number(e.target.value)/100})}/><span>{Math.round(flow*100)}%</span></label>
      <label>StreamLine<input aria-label="Stroke smoothing" type="range" min={0} max={100} value={Math.round(smoothing*100)} onChange={e=>settings({smoothing:Number(e.target.value)/100})}/><span>{Math.round(smoothing*100)}%</span></label>
    </div>
    <div className="brush-list">{visible.length?visible.map(({brush,index})=><div className="brush-list-row" key={brush.name}>
      <button className={index===current?'selected':''} onClick={()=>settings({brush:index,tool:'brush'})}><Preview brush={brush}/><span>{brush.name}<small>{brush.category}</small></span></button>
      <button type="button" aria-label={`Favourite ${brush.name}`} aria-pressed={favorites.includes(brush.name)} onClick={()=>toggleFavorite(brush.name)}>{favorites.includes(brush.name)?'★':'☆'}</button>
    </div>):<p className="empty-panel">No matching brushes</p>}</div>
  </section>
}
export {Layers2,Grip}
