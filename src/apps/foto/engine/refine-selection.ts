import {TILE,context,coords,surface,tileKeys,type PaintDocument,type Tiles} from './document'
import {selectionFromTiles,selectionTile,type Selection} from './selection'

function boxPass(source:Float32Array,result:Float32Array,side:number,radius:number,vertical:boolean){
  const strip=vertical?1:side,step=vertical?side:1,width=radius*2+1
  for(let row=0;row<side;row++){
    const start=row*strip
    let sum=0
    for(let i=0;i<radius;i++)sum+=source[start+i*step]
    for(let i=0;i<side;i++){
      if(i+radius<side)sum+=source[start+(i+radius)*step]
      if(i-radius>0)sum-=source[start+(i-radius-1)*step]
      result[start+i*step]=sum/width
    }
  }
}

export async function featherSelection(doc:PaintDocument,selection:Selection,radius:number,signal?:AbortSignal){
  if(!Number.isInteger(radius)||radius<1||radius>64)throw Error('Feather radius must be between 1 and 64 pixels.')
  const passes=radius<3?1:3,step=Math.max(1,Math.round(radius/passes)),halo=passes*step
  const side=TILE+2*halo
  const source=new Float32Array(side*side),scratch=new Float32Array(side*side)
  const samples=new Map<string,Uint8ClampedArray|undefined>(),mask:Tiles=new Map()
  const bounds={x:selection.x-halo,y:selection.y-halo,w:selection.w+halo*2,h:selection.h+halo*2}
  const keys=[...tileKeys(bounds,doc.width,doc.height)]
  if(keys.length>384)throw Error('This selection spans too many tiles to feather in one operation.')
  for(let index=0;index<keys.length;index++){
    if(signal?.aborted)throw new DOMException('Feather cancelled.','AbortError')
    const key=keys[index],[x,y]=coords(key).map(value=>value*TILE)
    const left=x-halo,top=y-halo
    source.fill(0)
    for(const input of tileKeys({x:left,y:top,w:side,h:side},doc.width,doc.height)){
      if(!samples.has(input)){
        const tile=selectionTile(selection,input)
        samples.set(input,tile?context(tile).getImageData(0,0,TILE,TILE).data:undefined)
        if(samples.size>28)samples.delete(samples.keys().next().value!)
      }
      const rgba=samples.get(input)
      if(!rgba)continue
      const [tx,ty]=coords(input).map(value=>value*TILE)
      const right=Math.min(tx+TILE,left+side,doc.width),bottom=Math.min(ty+TILE,top+side,doc.height)
      for(let py=Math.max(ty,top);py<bottom;py++)for(let px=Math.max(tx,left);px<right;px++)
        source[(py-top)*side+px-left]=rgba[((py-ty)*TILE+px-tx)*4+3]
    }
    for(let pass=0;pass<passes;pass++){
      boxPass(source,scratch,side,step,false)
      boxPass(scratch,source,side,step,true)
    }
    const tile=surface(),ctx=context(tile),pixels=ctx.createImageData(TILE,TILE)
    for(let py=0;py<Math.min(TILE,doc.height-y);py++)
      for(let px=0;px<Math.min(TILE,doc.width-x);px++)pixels.data[(py*TILE+px)*4+3]=source[(py+halo)*side+px+halo]
    ctx.putImageData(pixels,0,0);mask.set(key,tile)
    if(index%3===2)await new Promise<void>(resolve=>setTimeout(resolve,0))
  }
  if(signal?.aborted)throw new DOMException('Feather cancelled.','AbortError')
  return selectionFromTiles(mask)
}
