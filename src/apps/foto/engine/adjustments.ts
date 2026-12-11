import {selectionTile,type MaskSelection} from './selection'
import {TILE,context,coords,copy,surface,tileKeys,type PaintDocument,type Tiles,type Rect} from './document'

import {applyPointAdjustment,pointAdjustments} from './point-adjustments'
const {levels:_,curves:__,...rasterAdjustments}=pointAdjustments
export const adjustments={...rasterAdjustments,blur:{name:'Gaussian blur',range:[1,32,4]}}
export type Adjustment=keyof typeof adjustments

function area(doc:PaintDocument):Rect{
  const {width,height,selection}=doc
  if(!selection)return {x:0,y:0,w:width,h:height}
  const x=Math.max(0,selection.x),y=Math.max(0,selection.y)
  return {x,y,w:Math.max(0,Math.min(width,selection.x+selection.w)-x),h:Math.max(0,Math.min(height,selection.y+selection.h)-y)}
}

export async function adjustLayer(doc:PaintDocument,kind:Adjustment,value=0){
  const layer=doc.layer
  if(!layer||!doc.canEdit(layer)||doc.maskTarget)return
  const {range}=adjustments[kind] as {range?:number[]}
  if(range&&(!Number.isFinite(value)||value<range[0]||value>range[1]||(kind==='posterize'&&!Number.isInteger(value))))throw Error('Adjustment value is outside its supported range.')
  const source=new Map(layer.pixels), result:Tiles=new Map(source)
  if(!source.size)return
  const region=area(doc),padding=kind==='blur'?Math.ceil(value*3):0
  if(!region.w||!region.h)return
  const keys=new Set<string>()
  for(const key of source.keys()){
    const [x,y]=coords(key).map(n=>n*TILE)
    for(const affected of tileKeys({x:x-padding,y:y-padding,w:TILE+padding*2,h:TILE+padding*2},doc.width,doc.height))keys.add(affected)
  }
  const input=kind==='blur'?surface(TILE+padding*2,TILE+padding*2):undefined
  const output=input&&surface(input.width,input.height)
  if(output&&!('filter' in context(output)))throw Error('Gaussian blur is unavailable in this browser.')
  const revision=doc.contentRevision, selection=doc.selection
  let processed=0
  for(const key of keys){
    const [x,y]=coords(key).map(n=>n*TILE)
    const left=Math.max(x,region.x),top=Math.max(y,region.y)
    const right=Math.min(x+TILE,region.x+region.w),bottom=Math.min(y+TILE,region.y+region.h)
    if(right<=left||bottom<=top)continue
    const selectionMask=selection&&'mask' in selection?selectionTile(selection,key):undefined
    if(selection&&'mask' in selection&&!selectionMask)continue
    if(layer.alphaLocked&&kind==='blur'&&!source.has(key))continue
    const previous=source.get(key), next=previous?copy(previous):surface(),ctx=context(next)
    const w=right-left,h=bottom-top
    if(kind==='blur'&&input&&output){
      const inCtx=context(input),outCtx=context(output)
      inCtx.clearRect(0,0,input.width,input.height)
      const sample={x:x-padding,y:y-padding,w:input.width,h:input.height}
      for(const neighbor of tileKeys(sample,doc.width,doc.height)){
        const tile=source.get(neighbor)
        if(!tile)continue
        const [tx,ty]=coords(neighbor).map(n=>n*TILE)
        inCtx.drawImage(tile,tx-sample.x,ty-sample.y)
      }
      outCtx.clearRect(0,0,output.width,output.height)
      outCtx.filter=`blur(${value}px)`
      outCtx.drawImage(input,0,0)
      ctx.clearRect(left-x,top-y,w,h)
      ctx.drawImage(output,left-x+padding,top-y+padding,w,h,left-x,top-y,w,h)
    }else if(kind!=='blur'){
      const data=ctx.getImageData(left-x,top-y,w,h)
      applyPointAdjustment(kind,data.data,value)
      ctx.putImageData(data,left-x,top-y)
    }
    if(selectionMask){
      ctx.globalCompositeOperation='destination-in'
      ctx.drawImage(selectionMask,0,0)
      ctx.globalCompositeOperation='source-over'
      if(previous){
        const remaining=copy(previous),remain=context(remaining)
        remain.globalCompositeOperation='destination-out'
        remain.drawImage(selectionMask,0,0)
        ctx.globalCompositeOperation='lighter'
        ctx.drawImage(remaining,0,0)
        ctx.globalCompositeOperation='source-over'
      }
    }
    if(layer.alphaLocked&&kind==='blur'&&previous){
      const adjusted=ctx.getImageData(0,0,TILE,TILE),original=context(previous).getImageData(0,0,TILE,TILE)
      for(let i=3;i<adjusted.data.length;i+=4)adjusted.data[i]=original.data[i]
      ctx.putImageData(adjusted,0,0)
    }
    result.set(key,next)
    if(++processed%12===0)await new Promise<void>(resolve=>setTimeout(resolve,0))
  }
  if(!processed)return
  if(doc.contentRevision!==revision||doc.layer!==layer||doc.maskTarget||doc.selection!==selection||
    layer.pixels.size!==source.size||[...source].some(([key,tile])=>layer.pixels.get(key)!==tile))
    throw Error('The active layer changed while the adjustment was running. Apply it again to the current layer.')
  doc.props(layer,{pixels:result},adjustments[kind].name)
}

export function paintRegion(doc:PaintDocument,color:string|null,contiguous?:MaskSelection){
  const layer=doc.layer
  if(!layer||!doc.canEdit(layer)||doc.maskTarget||(!color&&layer.alphaLocked))return
  const region=area(doc)
  if(!region.w||!region.h)return
  if(color&&!contiguous&&region.w*region.h>16_777_216)throw Error('Select a smaller area to fill. The current limit is 16.8 million pixels.')
  const pixels=new Map(layer.pixels)
  const keys=contiguous?.mask.keys()??tileKeys(region,doc.width,doc.height)
  for(const key of keys){
    const [x,y]=coords(key).map(n=>n*TILE)
    const old=pixels.get(key)
    const spatial=contiguous?.mask.get(key)
    const selection=doc.selection
    const complex=selection&&'mask' in selection
    const coverage=selection&&(complex||contiguous)?selectionTile(selection,key):undefined
    if(selection&&(complex||contiguous)&&!coverage)continue
    if((!color||layer.alphaLocked)&&!old)continue
    if(!color&&!complex&&!contiguous&&region.x<=x&&region.y<=y&&region.x+region.w>=Math.min(x+TILE,doc.width)&&region.y+region.h>=Math.min(y+TILE,doc.height)){
      pixels.delete(key);continue
    }
    const tile=old?copy(old):surface(),ctx=context(tile)
    if(coverage||spatial){
      const mark=surface(),markContext=context(mark)
      markContext.fillStyle=color??'#000'
      markContext.fillRect(0,0,TILE,TILE)
      markContext.globalCompositeOperation='destination-in'
      if(coverage)markContext.drawImage(coverage,0,0)
      if(spatial)markContext.drawImage(spatial,0,0)
      ctx.globalCompositeOperation=color?(layer.alphaLocked?'source-atop':'source-over'):'destination-out'
      ctx.drawImage(mark,0,0)
      ctx.globalCompositeOperation='source-over'
    }else if(color){
      ctx.globalCompositeOperation=layer.alphaLocked?'source-atop':'source-over'
      ctx.fillStyle=color;ctx.fillRect(region.x-x,region.y-y,region.w,region.h)
      ctx.globalCompositeOperation='source-over'
    }
    else ctx.clearRect(region.x-x,region.y-y,region.w,region.h)
    pixels.set(key,tile)
  }
  doc.props(layer,{pixels},color?'Fill with foreground':'Clear pixels')
}
