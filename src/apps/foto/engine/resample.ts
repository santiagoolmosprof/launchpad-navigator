import type {TileInverse} from './mesh'
import {TILE,context,coords,surface,type Rect,type Tiles} from './document'

type Size={width:number;height:number}
export async function resampleTiles(tiles:Tiles,source:Size,destination:Size,inv:DOMMatrix|TileInverse,bounds:Iterable<string>,sampling:'nearest'|'bilinear',alphaOnly=false,domain?:Rect,signal?:AbortSignal){
  const output:Tiles=new Map(),samples=new Map<string,Uint8ClampedArray>()
  let processed=0
  function sample(x:number,y:number){
    if(x<0||y<0||x>=source.width||y>=source.height)return
    const key=`${Math.floor(x/TILE)},${Math.floor(y/TILE)}`
    const tile=tiles.get(key)
    if(!tile)return
    let rgba=samples.get(key)
    if(!rgba){
      rgba=context(tile).getImageData(0,0,TILE,TILE).data
      samples.set(key,rgba)
      if(samples.size>48)samples.delete(samples.keys().next().value!)
    }
    return rgba
  }
  for(const key of bounds){
    if(signal?.aborted)throw new DOMException('Transform cancelled.','AbortError')
    const [left,top]=coords(key).map(n=>n*TILE)
    const tile=surface(),ctx=context(tile),pixels=ctx.createImageData(TILE,TILE)
    let changed=false
    const map=typeof inv==='function'?inv(key):null
    const matrix=typeof inv==='function'?null:inv
    const mapped={x:0,y:0}
    for(let py=0;py<Math.min(TILE,destination.height-top);py++){
      for(let px=0;px<Math.min(TILE,destination.width-left);px++){
        const dx=left+px+.5,dy=top+py+.5
        const out=(py*TILE+px)*4
        if(map&&!map(dx,dy,mapped)){
          if(alphaOnly)pixels.data[out+3]=255
          continue
        }
        if(matrix){
          const w=matrix.m14*dx+matrix.m24*dy+matrix.m44
          mapped.x=(matrix.a*dx+matrix.c*dy+matrix.e)/w
          mapped.y=(matrix.b*dx+matrix.d*dy+matrix.f)/w
        }
        const {x:sx,y:sy}=mapped
        if(domain&&(sx<domain.x||sy<domain.y||sx>=domain.x+domain.w||sy>=domain.y+domain.h||!Number.isFinite(sx)||!Number.isFinite(sy))){
          if(alphaOnly)pixels.data[out+3]=255
          continue
        }
        let r=0,g=0,b=0,a=0
        const x=Math.floor(sx-(sampling==='bilinear'?.5:0)),y=Math.floor(sy-(sampling==='bilinear'?.5:0))
        const fx=sx-.5-x,fy=sy-.5-y
        const taps=sampling==='nearest'?1:4
        for(let tap=0;tap<taps;tap++){
          const i=tap%2,j=tap>>1,weight=taps===1?1:(i?fx:1-fx)*(j?fy:1-fy)
          if(weight<=0)continue
          const tx=x+i,ty=y+j,data=sample(tx,ty),idx=((ty%TILE)*TILE+tx%TILE)*4
          const alpha=(data?.[idx+3]??(alphaOnly?255:0))*weight
          a+=alpha
          if(!alphaOnly&&data){r+=data[idx]*alpha;g+=data[idx+1]*alpha;b+=data[idx+2]*alpha}
        }
        if(alphaOnly){
          pixels.data[out]=255;pixels.data[out+1]=255;pixels.data[out+2]=255
          if(a<254.5)changed=true
        }else if(a>=.5){
          pixels.data[out]=r/a;pixels.data[out+1]=g/a;pixels.data[out+2]=b/a
          changed=true
        }
        pixels.data[out+3]=a
      }
    }
    if(changed){ctx.putImageData(pixels,0,0);output.set(key,tile)}
    if(++processed%6===0)await new Promise<void>(resolve=>setTimeout(resolve,0))
  }
  return output
}
