import {TILE,context,coords,copy,surface,type PaintDocument,type Tiles} from './document'
import {selectionTile} from './selection'

/** Zona que cubre un relleno: píxeles dentro del umbral y el anillo de 1 px que queda bajo los bordes suavizados. */
export type FillRegion={inside:Map<string,Uint8Array>;ring:Map<string,Uint8Array>;pixels:number}
type Point={x:number;y:number}

/**
 * Lee el lienzo compuesto una sola vez y permite repetir el relleno con distintos umbrales.
 * ColorDrop lo usa para que la vista previa responda mientras se desliza el dedo.
 */
export class FillSampler{
  private tiles=new Map<number,Uint8ClampedArray|null>()
  private keys:Set<string>
  private stride:number
  constructor(private doc:PaintDocument){
    this.keys=new Set(doc.keys())
    this.stride=Math.ceil(doc.width/TILE)
  }
  private data(id:number){
    let pixels=this.tiles.get(id)
    if(pixels!==undefined)return pixels
    const key=`${id%this.stride},${Math.floor(id/this.stride)}`
    pixels=this.keys.has(key)?context(this.doc.composite(key)).getImageData(0,0,TILE,TILE).data:null
    this.tiles.set(id,pixels)
    return pixels
  }
  private match?:Uint8Array
  private state?:Uint8Array
  /** Relleno por líneas de barrido sobre matrices planas; `tolerance` va de 0 a 255 y se compara por canal, alfa incluido. */
  async region(start:Point,tolerance:number,signal?:AbortSignal):Promise<FillRegion|null>{
    const {width:W,height:H}=this.doc,stride=this.stride,rows=Math.ceil(H/TILE)
    const sx=Math.floor(start.x),sy=Math.floor(start.y)
    if(sx<0||sy<0||sx>=W||sy>=H)return null
    const match=this.match??=new Uint8Array(W*H),state=this.state??=new Uint8Array(W*H)
    match.fill(0);state.fill(0)
    const ready=new Uint8Array(stride*rows)
    const seedTile=this.data(Math.floor(sy/TILE)*stride+Math.floor(sx/TILE)),seedAt=((sy%TILE)*TILE+sx%TILE)*4
    const sr=seedTile?.[seedAt]??0,sg=seedTile?.[seedAt+1]??0,sb=seedTile?.[seedAt+2]??0,sa=seedTile?.[seedAt+3]??0
    const limit=Math.max(0,Math.min(255,tolerance))
    const clearMatches=sa<=limit
    // Calcula de una vez qué píxeles de una tesela entran en el umbral.
    const prepare=(tile:number)=>{
      ready[tile]=1
      const tx=(tile%stride)*TILE,ty=Math.floor(tile/stride)*TILE,w=Math.min(TILE,W-tx),h=Math.min(TILE,H-ty)
      const pixels=this.data(tile)
      for(let y=0;y<h;y++){
        const row=(ty+y)*W+tx
        if(!pixels){if(clearMatches)match.fill(1,row,row+w);continue}
        for(let x=0,i=y*TILE*4;x<w;x++,i+=4){
          const a=pixels[i+3]
          if(Math.abs(a-sa)>limit)continue
          if(a===0&&sa===0||Math.abs(pixels[i]-sr)<=limit&&Math.abs(pixels[i+1]-sg)<=limit&&Math.abs(pixels[i+2]-sb)<=limit)match[row+x]=1
        }
      }
    }
    // 0: ya visitado, 1: entra, 2: borde (forma el anillo bajo las líneas).
    const test=(x:number,y:number)=>{
      const i=y*W+x
      if(state[i]===1)return 0
      const tile=Math.floor(y/TILE)*stride+Math.floor(x/TILE)
      if(!ready[tile])prepare(tile)
      if(match[i])return 1
      state[i]=2
      return 2
    }
    const stack:number[]=[sx,sy]
    let count=0,yieldAt=4_000_000
    while(stack.length){
      const y=stack.pop()!,x=stack.pop()!
      if(test(x,y)!==1)continue
      let l=x,r=x
      while(l>0&&test(l-1,y)===1)l--
      while(r+1<W&&test(r+1,y)===1)r++
      state.fill(1,y*W+l,y*W+r+1)
      let above=false,below=false
      for(let i=l;i<=r;i++){
        if(y>0){const up=test(i,y-1)===1;if(up&&!above)stack.push(i,y-1);above=up}
        if(y+1<H){const down=test(i,y+1)===1;if(down&&!below)stack.push(i,y+1);below=down}
      }
      count+=r-l+1
      if(count>=yieldAt){
        yieldAt=count+4_000_000
        await new Promise<void>(resolve=>setTimeout(resolve,0))
        if(signal?.aborted)return null
      }
    }
    if(signal?.aborted)return null
    const inside=new Map<string,Uint8Array>(),ring=new Map<string,Uint8Array>()
    for(let tile=0;tile<ready.length;tile++){
      if(!ready[tile])continue
      const tx=(tile%stride)*TILE,ty=Math.floor(tile/stride)*TILE,w=Math.min(TILE,W-tx),h=Math.min(TILE,H-ty)
      let fill:Uint8Array|undefined,edge:Uint8Array|undefined
      for(let y=0;y<h;y++){
        const row=(ty+y)*W+tx
        for(let x=0;x<w;x++){
          const value=state[row+x]
          if(value===1)(fill??=new Uint8Array(TILE*TILE))[y*TILE+x]=255
          else if(value===2)(edge??=new Uint8Array(TILE*TILE))[y*TILE+x]=255
        }
      }
      const key=`${tile%stride},${Math.floor(tile/stride)}`
      if(fill)inside.set(key,fill)
      if(edge)ring.set(key,edge)
    }
    return {inside,ring,pixels:count}
  }
}

const scratch:{mask?:HTMLCanvasElement;mark?:HTMLCanvasElement}={}
function maskCanvas(values:Uint8Array,target?:HTMLCanvasElement){
  const canvas=target??surface(),ctx=context(canvas),image=ctx.createImageData(TILE,TILE)
  for(let i=0;i<values.length;i++)image.data[i*4+3]=values[i]
  ctx.putImageData(image,0,0)
  return canvas
}

/** Convierte la zona en una máscara de selección (varita mágica). */
export function regionMask(region:FillRegion):Tiles{
  return new Map([...region.inside].map(([key,values])=>[key,maskCanvas(values)]))
}

/**
 * Pinta la zona con el color. El interior se cubre por encima y el anillo se pinta por detrás de lo que ya hay,
 * así el relleno llega bajo el borde suavizado de las líneas y no deja halo claro.
 */
export function paintFill(doc:PaintDocument,color:string,region:FillRegion){
  const layer=doc.layer
  if(!layer||!doc.canEdit(layer)||doc.maskTarget)return false
  const pixels=new Map(layer.pixels),selection=doc.selection
  const keys=new Set([...region.inside.keys(),...region.ring.keys()])
  const mask=scratch.mask??=surface(),mark=scratch.mark??=surface(),markContext=context(mark)
  const stamp=(values:Uint8Array,coverage:HTMLCanvasElement|undefined)=>{
    maskCanvas(values,mask)
    markContext.globalCompositeOperation='source-over'
    markContext.clearRect(0,0,TILE,TILE)
    markContext.fillStyle=color;markContext.fillRect(0,0,TILE,TILE)
    markContext.globalCompositeOperation='destination-in'
    markContext.drawImage(mask,0,0)
    if(coverage)markContext.drawImage(coverage,0,0)
    markContext.globalCompositeOperation='source-over'
    return mark
  }
  let changed=false
  for(const key of keys){
    const [tx,ty]=coords(key)
    if(tx*TILE>=doc.width||ty*TILE>=doc.height)continue
    const coverage=selection?selectionTile(selection,key):undefined
    if(selection&&!coverage)continue
    const old=pixels.get(key)
    if(layer.alphaLocked&&!old)continue
    const tile=old?copy(old):surface(),ctx=context(tile)
    const inner=region.inside.get(key),edge=region.ring.get(key)
    if(inner){
      ctx.globalCompositeOperation=layer.alphaLocked?'source-atop':'source-over'
      ctx.drawImage(stamp(inner,coverage),0,0)
    }
    if(edge&&!layer.alphaLocked){
      ctx.globalCompositeOperation='destination-over'
      ctx.drawImage(stamp(edge,coverage),0,0)
    }
    ctx.globalCompositeOperation='source-over'
    pixels.set(key,tile)
    changed=true
  }
  if(!changed)return false
  doc.props(layer,{pixels},'Fill with foreground')
  return true
}
