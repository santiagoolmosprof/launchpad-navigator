import {useEffect,useId,useMemo,useRef,useState,type PointerEvent} from 'react'
import {applyLiquify,LiquifyField,liquifyModes,liquifyScene,prepareLiquify,type LiquifyMode,type LiquifyResult} from './engine/liquify'
import type {PaintDocument} from './engine/document'
import type {Corner} from './engine/perspective'

const referenceTypes=['image/png','image/jpeg','image/webp','image/avif']
type Reference={file:File;url:string;width:number;height:number}

type Gesture={id:number;last:Corner;field:LiquifyField;mode:LiquifyMode;radius:number;amount:number;force:number}
export function LiquifyOverlay({doc,camera,onPreview,onClose,onError}:{doc:PaintDocument;camera:DOMMatrix;onPreview:(preview:PaintDocument|undefined)=>void;onClose:()=>void;onError:(error:unknown)=>void}){
  const clip=useId()
  const [showFreeze,setShowFreeze]=useState(true)
  const referenceInput=useRef<HTMLInputElement>(null)
  const [referenceFile,setReferenceFile]=useState<File|null>(null)
  const [reference,setReference]=useState<Reference|null>(null)
  const [referenceOpacity,setReferenceOpacity]=useState(40)
  const [showReference,setShowReference]=useState(true)
  const svg=useRef<SVGSVGElement>(null)
  const [field,setField]=useState(()=>new LiquifyField(doc.width,doc.height))
  const previous=useRef<LiquifyField[]>([])
  const [mode,setMode]=useState<LiquifyMode>('push'),[radius,setRadius]=useState(75),[strength,setStrength]=useState(55)
  const [grid,setGrid]=useState(false),[cursor,setCursor]=useState<Corner|null>(null)
  const [phase,setPhase]=useState<'ready'|'preview'|'apply'>('ready')
  const baseline=useRef({revision:doc.contentRevision,layer:doc.layer,selection:doc.selection,maskTarget:doc.maskTarget})
  const active=useRef<Gesture|null>(null)
  const pending=useRef<AbortController|null>(null)
  const prepared=useRef<{field:LiquifyField;result:LiquifyResult}|null>(null)
  useEffect(()=>{
    if(!referenceFile)return
    const url=URL.createObjectURL(referenceFile)
    const image=new Image()
    let active=true
    image.src=url
    void image.decode().then(()=>{
      if(active)setReference({file:referenceFile,url,width:image.naturalWidth,height:image.naturalHeight})
    },()=>{
      if(active){
        setReferenceFile(null)
        onError(Error('Could not decode the reference image. Choose a PNG, JPEG, WebP or AVIF file.'))
      }
    })
    return ()=>{active=false;URL.revokeObjectURL(url)}
  },[referenceFile,onError])
  useEffect(()=>()=>{pending.current?.abort();onPreview(undefined)},[onPreview])
  useEffect(()=>{
    const initial=baseline.current
    if(doc.contentRevision!==initial.revision||doc.layer!==initial.layer||doc.selection!==initial.selection||doc.maskTarget!==initial.maskTarget){
      pending.current?.abort();onClose()
    }
  },[doc,doc.revision,onClose])

  function locate(event:PointerEvent<SVGSVGElement>|globalThis.PointerEvent){
    const bounds=svg.current!.getBoundingClientRect()
    return camera.inverse().transformPoint(new DOMPoint(event.clientX-bounds.x,event.clientY-bounds.y))
  }
  const pressure=(event:{pointerType:string;pressure:number})=>event.pointerType==='pen'&&event.pressure>0?event.pressure:1
  function deposit(gesture:Gesture,next:Corner,force:number,final=false){
    const step=Math.max(3,Math.min(22,gesture.radius*.25))
    const dx=next.x-gesture.last.x,dy=next.y-gesture.last.y,distance=Math.hypot(dx,dy)
    const count=Math.min(128,final?Math.ceil(distance/step):Math.floor(distance/step))
    if(!count)return
    const stride=final||distance/step>128?distance/count:step
    const sx=dx/distance*stride,sy=dy/distance*stride
    for(let i=0;i<count;i++){
      gesture.last={x:gesture.last.x+sx,y:gesture.last.y+sy}
      gesture.field.stamp(gesture.mode,gesture.last,gesture.radius,gesture.amount*force,{x:sx,y:sy})
    }
  }
  function down(event:PointerEvent<SVGSVGElement>){
    if(event.button!==0||phase==='apply'||active.current)return
    event.preventDefault();event.stopPropagation()
    const point=locate(event)
    if(point.x<0||point.y<0||point.x>=doc.width||point.y>=doc.height)return
    pending.current?.abort();setPhase('ready')
    const working=field.clone()
    const gesture={id:event.pointerId,last:point,field:working,mode,radius,amount:strength/100,force:pressure(event)}
    active.current=gesture
    event.currentTarget.setPointerCapture(event.pointerId)
    working.stamp(mode,point,radius,gesture.amount*pressure(event))
    setCursor(point)
  }
  function move(event:PointerEvent<SVGSVGElement>){
    event.stopPropagation()
    const point=locate(event),gesture=active.current
    setCursor(point)
    if(!gesture||gesture.id!==event.pointerId)return
    const samples=event.nativeEvent.getCoalescedEvents?.()??[]
    for(const sample of samples)deposit(gesture,locate(sample),pressure(sample))
    gesture.force=pressure(event)
    deposit(gesture,point,gesture.force)
  }
  async function render(next:LiquifyField,apply=false){
    pending.current?.abort()
    const controller=new AbortController()
    pending.current=controller
    if(!next.affected.size){onPreview(undefined);setPhase('ready');return}
    setPhase(apply?'apply':'preview')
    try{
      const cached=prepared.current
      const result=cached?.field===next?cached.result:await prepareLiquify(doc,next,controller.signal)
      if(controller.signal.aborted)return
      if(apply){applyLiquify(doc,result);onClose()}
      else{prepared.current={field:next,result};onPreview(liquifyScene(doc,result))}
    }catch(error){if(!controller.signal.aborted)onError(error)}
    finally{if(!controller.signal.aborted)setPhase('ready')}
  }
  function end(event:PointerEvent<SVGSVGElement>,cancel=false){
    const gesture=active.current
    if(!gesture||gesture.id!==event.pointerId)return
    event.stopPropagation()
    active.current=null
    if(cancel){void render(field);return}
    deposit(gesture,locate(event),gesture.force,true)
    if(gesture.field.changes===field.changes){void render(field);return}
    previous.current.push(field)
    if(previous.current.length>12)previous.current.shift()
    setField(gesture.field);void render(gesture.field)
  }
  function undoStroke(){
    const next=previous.current.pop()
    if(next){setField(next);void render(next)}
  }
  function reset(){
    previous.current=[];prepared.current=null
    const next=new LiquifyField(doc.width,doc.height)
    setField(next);void render(next)
  }
  const point=cursor&&camera.transformPoint(new DOMPoint(cursor.x,cursor.y))
  const scale=Math.hypot(camera.a,camera.b)
  const matrix=`matrix(${camera.a},${camera.b},${camera.c},${camera.d},${camera.e},${camera.f})`
  const displacement=active.current?.field??field
  const freezeVersion=displacement.freezeRevision
  const freezeImages=useMemo(()=>showFreeze?makeFreezeImages(displacement):[],[displacement,freezeVersion,showFreeze])
  function clearFreeze(){
    const next=field.clone()
    next.clearFreeze()
    previous.current=[...previous.current.slice(-11),field]
    setField(next);void render(next)
  }
  const currentReference=reference?.file===referenceFile?reference:null
  const referenceScale=currentReference?Math.min(doc.width/currentReference.width,doc.height/currentReference.height):0
  return <>
    <svg ref={svg} className="liquify-overlay" aria-label="Liquify brush canvas"
      onPointerDown={down} onPointerMove={move} onPointerUp={event=>end(event)}
      onPointerCancel={event=>end(event,true)} onLostPointerCapture={event=>end(event,true)} onPointerLeave={()=>setCursor(null)}>
      {currentReference&&showReference&&<image className="liquify-reference" aria-hidden="true" pointerEvents="none"
        transform={matrix} href={currentReference.url} opacity={referenceOpacity/100}
        x={(doc.width-currentReference.width*referenceScale)/2} y={(doc.height-currentReference.height*referenceScale)/2}
        width={currentReference.width*referenceScale} height={currentReference.height*referenceScale}/>}
      {freezeImages.length>0&&<g transform={matrix} className="liquify-freeze-preview" aria-hidden="true">
        <defs><clipPath id={clip}><rect width={doc.width} height={doc.height}/></clipPath></defs>
        <g clipPath={`url(#${clip})`}>{freezeImages.map(({x,y,span,edge,href})=>
          <svg key={`${x},${y}`} x={x+edge} y={y+edge} width={span-2*edge} height={span-2*edge} overflow="hidden">
            <image x={-edge} y={-edge} width={span} height={span} href={href}/>
          </svg>)}</g>
      </g>}
      {grid&&<path className="liquify-grid" transform={matrix} d={gridPath(displacement)}/>}
      {point&&<circle className="liquify-cursor" cx={point.x} cy={point.y} r={Math.max(3,radius*scale)}/>}
    </svg>
    <div className="transform-overlay-toolbar liquify-toolbar" aria-label="Liquify controls">
      <select aria-label="Liquify mode" value={mode} disabled={phase==='apply'} onChange={event=>setMode(event.target.value as LiquifyMode)}>
        {liquifyModes.map(([value,name])=><option key={value} value={value}>{name}</option>)}
      </select>
      <label>Radius <input aria-label="Liquify radius" type="number" min="8" max="480" key={radius} defaultValue={radius} disabled={phase==='apply'}
        onBlur={event=>{
          const value=event.currentTarget.valueAsNumber,next=Number.isFinite(value)?Math.max(8,Math.min(480,value)):radius
          event.currentTarget.value=String(next);setRadius(next)
        }}
        onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();event.currentTarget.blur()}}}/></label>
      <label>Pressure <input aria-label="Liquify pressure" type="number" min="1" max="100" key={strength} defaultValue={strength} disabled={phase==='apply'}
        onBlur={event=>{
          const value=event.currentTarget.valueAsNumber,next=Number.isFinite(value)?Math.max(1,Math.min(100,value)):strength
          event.currentTarget.value=String(next);setStrength(next)
        }}
        onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();event.currentTarget.blur()}}}/></label>
      <label><input type="checkbox" checked={grid} onChange={event=>setGrid(event.target.checked)}/>Grid</label>
      <label><input type="checkbox" checked={showFreeze} onChange={event=>setShowFreeze(event.target.checked)}/>Show freeze</label>
      <button type="button" disabled={!field.hasFreeze||phase==='apply'} onClick={clearFreeze}>Clear freeze</button>
      <button type="button" disabled={!previous.current.length||phase==='apply'} onClick={undoStroke}>Undo stroke</button>
      <button type="button" disabled={(!field.affected.size&&!field.hasFreeze)||phase==='apply'} onClick={reset}>Reset</button>
      <button type="button" onClick={onClose}>Cancel</button>
      <button type="button" className="primary" disabled={!field.affected.size||phase==='apply'} onClick={()=>void render(field,true)}>Apply liquify</button>
      <input ref={referenceInput} type="file" aria-label="Liquify reference image" accept={referenceTypes.join(',')} hidden
        onChange={event=>{
          const file=event.currentTarget.files?.[0]
          event.currentTarget.value=''
          if(!file)return
          if(!referenceTypes.includes(file.type)){
            onError(Error('Choose a PNG, JPEG, WebP or AVIF reference image.'))
            return
          }
          setReference(null);setReferenceFile(file);setShowReference(true)
        }}/>
      <button type="button" onClick={()=>referenceInput.current?.click()} disabled={phase==='apply'}>
        {referenceFile?'Replace reference':'Add reference'}
      </button>
      {referenceFile&&<div className="liquify-reference-controls">
        <label><input type="checkbox" checked={showReference}
          onChange={event=>setShowReference(event.target.checked)}/>Show reference</label>
        <label>Reference opacity <input type="range" min="0" max="100" value={referenceOpacity}
          onChange={event=>setReferenceOpacity(event.target.valueAsNumber)}/><output>{referenceOpacity}%</output></label>
        <button type="button" onClick={()=>{setReferenceFile(null);setReference(null)}}>Remove reference</button>
      </div>}
      {phase!=='ready'&&<span role="status">{phase==='apply'?'Applying…':'Rendering preview…'}</span>}
    </div>
  </>
}

function gridPath(field:LiquifyField){
  const count=18,d={x:0,y:0}
  let path=''
  for(let i=1;i<count;i++){
    for(let direction=0;direction<2;direction++)for(let j=0;j<=count*2;j++){
      const x=field.width*(direction?i/count:j/(count*2)),y=field.height*(direction?j/(count*2):i/count)
      field.displacement(x,y,d)
      path+=(j?'L':'M')+`${(x+d.x).toFixed(1)} ${(y+d.y).toFixed(1)}`
    }
  }
  return path
}

function makeFreezeImages(field:LiquifyField){
  const images:{x:number;y:number;span:number;edge:number;href:string}[]=[]
  const canvas=document.createElement('canvas')
  const ctx=canvas.getContext('2d')!
  for(const {x,y,step,size,samples} of field.freezeTiles()){
    canvas.width=size;canvas.height=size
    const rgba=ctx.createImageData(size,size)
    for(let i=0;i<samples.length;i++){
      const channel=i*4
      rgba.data[channel]=255;rgba.data[channel+1]=71;rgba.data[channel+2]=112
      rgba.data[channel+3]=samples[i]
    }
    ctx.putImageData(rgba,0,0)
    // Keep sample centres registered with the displacement lattice.
    images.push({x:x-step/2,y:y-step/2,span:size*step,edge:step/2,href:canvas.toDataURL()})
  }
  return images
}
