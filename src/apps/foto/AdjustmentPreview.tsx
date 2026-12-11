import {useEffect,useRef,useState} from 'react'
import {PaintDocument,TILE,context,coords,type Layer} from './engine/document'
import {validAdjustment,type AdjustmentConfig} from './engine/point-adjustments'

const WIDTH=372,HEIGHT=138
export function AdjustmentPreview({doc,target,config}:{doc:PaintDocument;target?:Layer;config:AdjustmentConfig}){
  const before=useRef<HTMLCanvasElement>(null),after=useRef<HTMLCanvasElement>(null)
  const [mode,setMode]=useState<'before'|'after'>('after')
  const [pending,setPending]=useState(true),[failed,setFailed]=useState(false)
  const revision=doc.contentRevision
  useEffect(()=>{
    const cancel=new AbortController()
    void drawPreview(doc,before.current!,cancel.signal).catch(()=>{})
    return()=>cancel.abort()
  },[doc,revision])
  useEffect(()=>{
    if(!validAdjustment(config))return
    const cancel=new AbortController()
    setPending(true);setFailed(false)
    const timeout=setTimeout(()=>{
      const scene=new PaintDocument(doc.name,doc.width,doc.height,doc.dpi)
      scene.active=doc.active
      scene.layers=target?doc.layers.map(layer=>layer===target?{...layer,adjustment:config}:layer):[...doc.layers]
      if(!target)scene.addAdjustment(config)
      void drawPreview(scene,after.current!,cancel.signal).then(()=>{
        if(!cancel.signal.aborted)setPending(false)
      }).catch(()=>{
        if(!cancel.signal.aborted){setPending(false);setFailed(true)}
      })
    },75)
    return()=>{clearTimeout(timeout);cancel.abort()}
  },[doc,revision,target,config])
  return <section className="adjustment-preview">
    <div className="adjustment-preview-toolbar">
      <button type="button" aria-pressed={mode==='before'} onClick={()=>setMode('before')}>Before</button>
      <button type="button" aria-pressed={mode==='after'} onClick={()=>setMode('after')}>After</button>
      <span role="status">{failed?'Preview unavailable':pending?'Updating preview…':'Live preview'}</span>
    </div>
    <canvas ref={before} width={WIDTH} height={HEIGHT} hidden={mode!=='before'} aria-label="Before adjustment preview"/>
    <canvas ref={after} width={WIDTH} height={HEIGHT} hidden={mode!=='after'} aria-label="After adjustment preview"/>
  </section>
}

async function drawPreview(doc:PaintDocument,output:HTMLCanvasElement,signal:AbortSignal){
  const canvas=document.createElement('canvas')
  canvas.width=WIDTH;canvas.height=HEIGHT
  const ctx=context(canvas),scale=Math.min(WIDTH/doc.width,HEIGHT/doc.height)
  const width=doc.width*scale,height=doc.height*scale,left=(WIDTH-width)/2,top=(HEIGHT-height)/2
  ctx.beginPath();ctx.rect(left,top,width,height);ctx.clip()
  let draws=0
  for(const key of doc.keys()){
    if(signal.aborted)return
    const [x,y]=coords(key)
    ctx.drawImage(doc.composite(key),left+x*TILE*scale,top+y*TILE*scale,TILE*scale,TILE*scale)
    if(++draws%4===0)await new Promise<void>(resolve=>setTimeout(resolve,0))
  }
  if(signal.aborted)return
  const destination=context(output)
  destination.clearRect(0,0,WIDTH,HEIGHT)
  destination.drawImage(canvas,0,0)
}
