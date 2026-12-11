import {TILE,context,coords,copy,surface,tileKeys,type PaintDocument,type Tiles} from './document'
import {selectionTile} from './selection'

type Point={x:number;y:number}
export type GradientStyle='linear'|'radial'
export type GradientStops='background'|'transparent'
export type GradientSettings={style:GradientStyle;stops:GradientStops;foreground:string;background:string;opacity:number}

export async function paintGradient(doc:PaintDocument,a:Point,b:Point,settings:GradientSettings,signal?:AbortSignal){
  const layer=doc.layer,selection=doc.selection,mask=doc.maskTarget,revision=doc.contentRevision
  if(!layer||!doc.canEdit(layer,mask)||settings.opacity<=0)return
  const tiles=mask?layer.mask:layer.pixels
  const radius=Math.hypot(b.x-a.x,b.y-a.y)
  if(!tiles||radius<.1)return
  const bounds=selection??{x:0,y:0,w:doc.width,h:doc.height}
  const keys='mask' in bounds&&!bounds.inverted?[...bounds.mask.keys()]:[...tileKeys(bounds,doc.width,doc.height)]
  if(keys.length>384)throw Error('Select an area within 384 tiles to apply the gradient.')
  const changed:Tiles=new Map(),original=new Map<string,HTMLCanvasElement|undefined>()
  const mark=surface(),coverage=mask?surface():undefined
  const gradient=(ctx:CanvasRenderingContext2D,x:number,y:number,from:string,to:string)=>{
    const fill=settings.style==='radial'?ctx.createRadialGradient(a.x-x,a.y-y,0,a.x-x,a.y-y,radius):
      ctx.createLinearGradient(a.x-x,a.y-y,b.x-x,b.y-y)
    fill.addColorStop(0,from);fill.addColorStop(1,to)
    ctx.fillStyle=fill;ctx.fillRect(0,0,TILE,TILE)
  }
  const grey=(hex:string)=>{
    const rgb=hex.slice(1).match(/[0-9a-f]{2}/gi)?.map(channel=>parseInt(channel,16))??[0,0,0]
    return `rgba(255,255,255,${(rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722)/255})`
  }
  const constrain=(ctx:CanvasRenderingContext2D,selectionMask:HTMLCanvasElement|undefined,width:number,height:number)=>{
    if(selectionMask){
      ctx.globalCompositeOperation='destination-in';ctx.drawImage(selectionMask,0,0)
      ctx.globalCompositeOperation='source-over'
    }
    ctx.clearRect(width,0,TILE-width,TILE);ctx.clearRect(0,height,TILE,TILE-height)
  }
  for(const key of keys){
    if(signal?.aborted)return
    const previous=tiles.get(key)
    if(!mask&&layer.alphaLocked&&!previous)continue
    const selectionMask=selection?selectionTile(selection,key):undefined
    if(selection&&!selectionMask)continue
    const [x,y]=coords(key).map(value=>value*TILE)
    const width=Math.min(TILE,doc.width-x),height=Math.min(TILE,doc.height-y)
    const tile=previous?copy(previous):surface(),ctx=context(tile),ink=context(mark)
    if(mask&&!previous){ctx.fillStyle='#fff';ctx.fillRect(0,0,TILE,TILE)}
    ink.clearRect(0,0,TILE,TILE)
    const from=mask?grey(settings.foreground):settings.foreground
    const to=settings.stops==='transparent'?mask?'#ffffff00':settings.foreground+'00':
      mask?grey(settings.background):settings.background
    gradient(ink,x,y,from,to);constrain(ink,selectionMask,width,height)
    ctx.globalAlpha=settings.opacity
    if(coverage){
      const cover=context(coverage)
      cover.clearRect(0,0,TILE,TILE)
      gradient(cover,x,y,'#fff',settings.stops==='transparent'?'#ffffff00':'#fff')
      constrain(cover,selectionMask,width,height)
      ctx.globalCompositeOperation='destination-out';ctx.drawImage(coverage,0,0)
      ctx.globalCompositeOperation='lighter'
    }else if(layer.alphaLocked)ctx.globalCompositeOperation='source-atop'
    ctx.drawImage(mark,0,0)
    ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1
    original.set(key,previous);changed.set(key,tile)
    if(changed.size%8===0)await new Promise<void>(resolve=>setTimeout(resolve,0))
  }
  if(signal?.aborted||!changed.size)return
  if(doc.layer!==layer||doc.maskTarget!==mask||doc.selection!==selection||doc.contentRevision!==revision||
    [...original].some(([key,tile])=>tiles.get(key)!==tile))throw Error('The active layer changed. Apply the gradient again.')
  const apply=(source:Map<string,HTMLCanvasElement|undefined>)=>{
    for(const [key,tile] of source)if(tile)tiles.set(key,tile);else tiles.delete(key)
  }
  apply(changed)
  doc.commit({name:mask?'Gradient mask':'Gradient',redo:()=>apply(changed),undo:()=>apply(original)},changed.keys())
}
