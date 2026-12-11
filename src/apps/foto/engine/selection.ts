import {TILE,context,coords,surface,tileKeys,type PaintDocument,type Rect,type Tiles} from './document'

export type MaskSelection=Rect&{mask:Tiles; outline:string;inverted?:true;inverseOf?:Selection}
export type Selection=Rect|MaskSelection
export type SelectionMode='replace'|'add'|'subtract'|'intersect'
type Point={x:number;y:number}

export function selectionPath(selection:Selection){
  if('mask' in selection)return selection.outline
  const {x,y,w,h}=selection
  return `M${x} ${y}h${w}v${h}h${-w}Z`
}

function clipped(rect:Rect,doc:PaintDocument):Rect{
  const x=Math.max(0,rect.x),y=Math.max(0,rect.y)
  return {x,y,w:Math.max(0,Math.min(doc.width,rect.x+rect.w)-x),h:Math.max(0,Math.min(doc.height,rect.y+rect.h)-y)}
}

export function selectionTile(selection:Selection,key:string){
  if('mask' in selection){
    if(!selection.inverted)return selection.mask.get(key)
    const [x,y]=coords(key).map(n=>n*TILE)
    if(x>=selection.w||y>=selection.h)return
    const tile=surface(),ctx=context(tile)
    ctx.fillRect(0,0,Math.min(TILE,selection.w-x),Math.min(TILE,selection.h-y))
    const original=selection.inverseOf
    if(original){
      const exclude=selectionTile(original,key)
      if(exclude){ctx.globalCompositeOperation='destination-out';ctx.drawImage(exclude,0,0);ctx.globalCompositeOperation='source-over'}
    }
    return tile
  }
  const [x,y]=coords(key).map(n=>n*TILE)
  if(x>=selection.x+selection.w||y>=selection.y+selection.h||x+TILE<=selection.x||y+TILE<=selection.y)return
  const tile=surface(),ctx=context(tile)
  ctx.fillRect(selection.x-x,selection.y-y,selection.w,selection.h)
  return tile
}

export function invertSelection(doc:PaintDocument,selection:Selection):Selection{
  if('mask' in selection&&selection.inverted&&selection.inverseOf)return selection.inverseOf
  const bounds={x:0,y:0,w:doc.width,h:doc.height}
  const within=clipped(selection,doc)
  if(!within.w||!within.h)return bounds
  if(!('mask' in selection)&&within.w===doc.width&&within.h===doc.height)
    return {x:0,y:0,w:0,h:0,mask:new Map(),outline:''}
  return {...bounds,mask:new Map(),inverted:true,inverseOf:selection,
    outline:selectionPath(bounds)+selectionPath('mask' in selection?selection:within)}
}

export function shapeSelection(doc:PaintDocument,outline:Rect,kind:'ellipse'|'lasso',points:Point[]=[]):MaskSelection|null{
  const bounds=clipped(outline,doc)
  if(!bounds.w||!bounds.h||outline.w<1||outline.h<1)return null
  if(bounds.w*bounds.h>20_000_000)throw Error('The selection covers too many pixels. Start with a smaller area.')
  const mask:Tiles=new Map()
  for(const key of tileKeys(bounds,doc.width,doc.height)){
    const [x,y]=coords(key).map(n=>n*TILE)
    const tile=surface(),ctx=context(tile)
    ctx.beginPath();ctx.rect(-x,-y,doc.width,doc.height);ctx.clip()
    ctx.beginPath()
    if(kind==='ellipse')ctx.ellipse(outline.x+outline.w/2-x,outline.y+outline.h/2-y,outline.w/2,outline.h/2,0,0,Math.PI*2)
    else {
      ctx.moveTo(points[0].x-x,points[0].y-y)
      for(const point of points.slice(1))ctx.lineTo(point.x-x,point.y-y)
      ctx.closePath()
    }
    ctx.fill('evenodd')
    mask.set(key,tile)
  }
  const {x,y,w,h}=outline
  const path=kind==='ellipse'?`M${x} ${y+h/2}a${w/2} ${h/2} 0 1 0 ${w} 0a${w/2} ${h/2} 0 1 0 ${-w} 0Z`:
    'M'+points.map(point=>`${point.x.toFixed(2)} ${point.y.toFixed(2)}`).join('L')+'Z'
  return {...bounds,mask,outline:path}
}

export function selectionFromTiles(mask:Tiles):MaskSelection{
  const tiles=new Map<string,Uint8ClampedArray>()
  let minX=Infinity,minY=Infinity,maxX=-1,maxY=-1
  for(const [key,tile] of mask){
    const rgba=context(tile).getImageData(0,0,TILE,TILE).data
    const [x,y]=coords(key).map(n=>n*TILE)
    let filled=false
    for(let i=3;i<rgba.length;i+=4){
      if(!rgba[i])continue
      filled=true
      const offset=(i-3)/4,px=x+offset%TILE,py=y+Math.floor(offset/TILE)
      minX=Math.min(minX,px);minY=Math.min(minY,py);maxX=Math.max(maxX,px+1);maxY=Math.max(maxY,py+1)
    }
    if(filled)tiles.set(key,rgba)
    else mask.delete(key)
  }
  if(!tiles.size)return {x:0,y:0,w:0,h:0,mask,outline:''}
  const outline:string[]=[]
  for(const [key,rgba] of tiles){
    const [tx,ty]=coords(key),x=tx*TILE,y=ty*TILE
    const above=tiles.get(`${tx},${ty-1}`),below=tiles.get(`${tx},${ty+1}`)
    const left=tiles.get(`${tx-1},${ty}`),right=tiles.get(`${tx+1},${ty}`)
    const alpha=(data:Uint8ClampedArray|undefined,a:number,b:number)=>data?.[(b*TILE+a)*4+3]??0
    // Merge consecutive edges into line segments, including edges shared by tiles.
    for(let i=0;i<TILE;i++){
      let top=-1,bottom=-1,west=-1,east=-1
      for(let j=0;j<=TILE;j++){
        const horiz=j<TILE&&alpha(rgba,j,i)>0,vert=j<TILE&&alpha(rgba,i,j)>0
        const hasTop=horiz&&!alpha(i?rgba:above,j,i?i-1:TILE-1)
        const hasBottom=horiz&&!alpha(i<TILE-1?rgba:below,j,(i+1)%TILE)
        const hasWest=vert&&!alpha(i?rgba:left,i?i-1:TILE-1,j)
        const hasEast=vert&&!alpha(i<TILE-1?rgba:right,(i+1)%TILE,j)
        if(hasTop){if(top<0)top=j}else if(top>=0){outline.push(`M${x+top} ${y+i}h${j-top}`);top=-1}
        if(hasBottom){if(bottom<0)bottom=j}else if(bottom>=0){outline.push(`M${x+bottom} ${y+i+1}h${j-bottom}`);bottom=-1}
        if(hasWest){if(west<0)west=j}else if(west>=0){outline.push(`M${x+i} ${y+west}v${j-west}`);west=-1}
        if(hasEast){if(east<0)east=j}else if(east>=0){outline.push(`M${x+i+1} ${y+east}v${j-east}`);east=-1}
      }
      if(outline.length>100_000)throw Error('The selection boundary is too complex. Reduce the region or change the tolerance.')
    }
  }
  return {x:minX,y:minY,w:maxX-minX,h:maxY-minY,mask,outline:outline.join('')}
}

export function mergeSelection(doc:PaintDocument,next:Selection,mode:SelectionMode){
  const previous=doc.selection
  if(mode==='replace'||(!previous&&mode==='add')){doc.select(next);return}
  if(!previous)return
  const x=Math.min(previous.x,next.x),y=Math.min(previous.y,next.y)
  const bounds={x,y,w:Math.max(previous.x+previous.w,next.x+next.w)-x,h:Math.max(previous.y+previous.h,next.y+next.h)-y}
  if(bounds.w*bounds.h>20_000_000)throw Error('The combined selection is too large.')
  const mask:Tiles=new Map()
  for(const key of tileKeys(bounds,doc.width,doc.height)){
    const a=selectionTile(previous,key),b=selectionTile(next,key)
    if((!a&&mode!=='add')||(!a&&!b)||(!b&&mode==='intersect'))continue
    const tile=surface(),ctx=context(tile)
    if(a)ctx.drawImage(a,0,0)
    if(b){
      ctx.globalCompositeOperation=mode==='add'?'source-over':mode==='subtract'?'destination-out':'destination-in'
      ctx.drawImage(b,0,0)
    }
    mask.set(key,tile)
  }
  doc.select(selectionFromTiles(mask))
}

export async function contiguousSelection(doc:PaintDocument,start:Point,tolerance:number,signal?:AbortSignal):Promise<MaskSelection|null>{
  const {width,height}=doc
  const x=Math.floor(start.x),y=Math.floor(start.y)
  if(x<0||x>=width||y<0||y>=height)return null
  const keys=doc.keys(), cache=new Map<number,Uint8ClampedArray>(), selected=new Map<number,Uint8Array>()
  const stride=Math.ceil(width/TILE)
  const tileId=(x:number,y:number)=>Math.floor(y/TILE)*stride+Math.floor(x/TILE)
  const offset=(x:number,y:number)=>(y%TILE)*TILE+x%TILE
  const data=(id:number)=>{
    const existing=cache.get(id)
    if(existing)return existing
    const key=`${id%stride},${Math.floor(id/stride)}`
    if(!keys.has(key))return
    const pixels=context(doc.composite(key)).getImageData(0,0,TILE,TILE).data
    cache.set(id,pixels)
    if(cache.size>96)cache.delete(cache.keys().next().value!)
    return pixels
  }
  const seed=data(tileId(x,y))?.slice(offset(x,y)*4,offset(x,y)*4+4)??new Uint8Array(4)
  const limit=Math.max(0,Math.min(255,tolerance))
  function matches(x:number,y:number){
    const id=tileId(x,y),i=offset(x,y)
    if(selected.get(id)?.[i])return false
    const pixels=data(id),index=i*4,alpha=pixels?.[index+3]??0
    if(Math.abs(alpha-seed[3])>limit)return false
    if(alpha===0&&seed[3]===0)return true
    for(let c=0;c<3;c++)if(Math.abs((pixels?.[index+c]??0)-seed[c])>limit)return false
    return true
  }
  const stack=[y*width+x],revision=doc.revision
  let count=0,yieldAt=50_000
  while(stack.length){
    const index=stack.pop()!,row=Math.floor(index/width),column=index%width
    if(!matches(column,row))continue
    let l=column,r=column
    while(l>0&&matches(l-1,row))l--
    while(r+1<width&&matches(r+1,row))r++
    let above=false,below=false
    for(let i=l;i<=r;i++){
      const id=tileId(i,row)
      let tile=selected.get(id)
      if(!tile){tile=new Uint8Array(TILE*TILE);selected.set(id,tile)}
      tile[offset(i,row)]=255
      const up=row>0&&matches(i,row-1),down=row+1<height&&matches(i,row+1)
      if(up&&!above)stack.push((row-1)*width+i)
      if(down&&!below)stack.push((row+1)*width+i)
      above=up;below=down
    }
    count+=r-l+1
    if(count>8_388_608)throw Error('The contiguous region exceeds the wand’s 8.4 million pixel limit.')
    if(count>=yieldAt){
      yieldAt=count+50_000
      await new Promise<void>(resolve=>setTimeout(resolve,0))
      if(signal?.aborted||doc.revision!==revision)return null
    }
  }
  const mask:Tiles=new Map()
  for(const [id,values] of selected){
    const tile=surface(),ctx=context(tile),pixels=ctx.createImageData(TILE,TILE)
    for(let i=0;i<values.length;i++)pixels.data[i*4+3]=values[i]
    ctx.putImageData(pixels,0,0)
    mask.set(`${id%stride},${Math.floor(id/stride)}`,tile)
  }
  return selectionFromTiles(mask)
}
