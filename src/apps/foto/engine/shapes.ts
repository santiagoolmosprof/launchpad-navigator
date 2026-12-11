import {TILE,context,coords,copy,surface,tileKeys,type PaintDocument,type Tiles} from './document'
import {selectionTile} from './selection'

type Point={x:number;y:number}
export type ShapeKind='rectangle'|'ellipse'|'line'|'triangle'|'polygon'|'star'
export const SHAPE_KINDS:ShapeKind[]=['rectangle','ellipse','line','triangle','polygon','star']
export type ShapeStyle='fill'|'stroke'
export type ShapeSpec={kind:ShapeKind;a:Point;b:Point;style:ShapeStyle;color:string;width:number;opacity:number}

/** Ajusta el segundo punto para lados iguales (cuadrado, círculo) o ángulos de 45° en líneas. */
export function constrainShape(kind:ShapeKind,a:Point,b:Point):Point{
  const dx=b.x-a.x,dy=b.y-a.y
  if(kind==='line'){
    const angle=Math.round(Math.atan2(dy,dx)/(Math.PI/4))*(Math.PI/4),length=Math.hypot(dx,dy)
    return {x:a.x+Math.cos(angle)*length,y:a.y+Math.sin(angle)*length}
  }
  const side=Math.max(Math.abs(dx),Math.abs(dy))
  return {x:a.x+Math.sign(dx||1)*side,y:a.y+Math.sign(dy||1)*side}
}

/** Contorno de la forma en coordenadas del documento (lo usan la vista previa SVG y el rasterizado). */
export function shapePath(kind:ShapeKind,a:Point,b:Point):string{
  const x=Math.min(a.x,b.x),y=Math.min(a.y,b.y),w=Math.abs(b.x-a.x),h=Math.abs(b.y-a.y),cx=x+w/2,cy=y+h/2
  const poly=(points:Point[])=>'M'+points.map(p=>`${p.x} ${p.y}`).join('L')+'Z'
  switch(kind){
    case 'rectangle':return poly([{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}])
    case 'ellipse':return `M${x} ${cy}a${w/2} ${h/2} 0 1 0 ${w} 0a${w/2} ${h/2} 0 1 0 ${-w} 0Z`
    case 'line':return `M${a.x} ${a.y}L${b.x} ${b.y}`
    case 'triangle':return poly([{x:cx,y},{x:x+w,y:y+h},{x,y:y+h}])
    case 'polygon':return poly(Array.from({length:6},(_,i)=>{const t=-Math.PI/2+i*Math.PI/3;return {x:cx+Math.cos(t)*w/2,y:cy+Math.sin(t)*h/2}}))
    case 'star':return poly(Array.from({length:10},(_,i)=>{const t=-Math.PI/2+i*Math.PI/5,r=i%2?.42:1;return {x:cx+Math.cos(t)*w/2*r,y:cy+Math.sin(t)*h/2*r}}))
  }
}

/** Pinta la forma en la capa activa, recortada a la selección, como un único paso deshacible. */
export function paintShape(doc:PaintDocument,spec:ShapeSpec){
  const layer=doc.layer,selection=doc.selection
  if(!layer||!doc.canEdit(layer))throw Error('Select an unlocked raster layer to draw a shape.')
  if(doc.maskTarget)throw Error('Shapes paint pixels. Leave the layer mask first.')
  if(layer.group||layer.adjustment)throw Error('Select a raster layer to draw a shape.')
  const stroke=spec.style==='stroke'||spec.kind==='line'
  const path=new Path2D(shapePath(spec.kind,spec.a,spec.b))
  const pad=stroke?spec.width/2+2:2
  const left=Math.min(spec.a.x,spec.b.x)-pad,top=Math.min(spec.a.y,spec.b.y)-pad
  const bounds={x:Math.floor(left),y:Math.floor(top),w:Math.ceil(Math.abs(spec.b.x-spec.a.x)+pad*2)+1,h:Math.ceil(Math.abs(spec.b.y-spec.a.y)+pad*2)+1}
  const tiles=layer.pixels,changed:Tiles=new Map(),original=new Map<string,HTMLCanvasElement|undefined>()
  const ink=surface(),inkContext=context(ink)
  for(const key of tileKeys(bounds,doc.width,doc.height)){
    const previous=tiles.get(key)
    if(layer.alphaLocked&&!previous)continue
    const selectionMask=selection?selectionTile(selection,key):undefined
    if(selection&&!selectionMask)continue
    const [x,y]=coords(key).map(value=>value*TILE)
    inkContext.setTransform(1,0,0,1,0,0);inkContext.clearRect(0,0,TILE,TILE)
    inkContext.setTransform(1,0,0,1,-x,-y)
    if(stroke){inkContext.strokeStyle=spec.color;inkContext.lineWidth=Math.max(1,spec.width);inkContext.lineJoin='round';inkContext.lineCap='round';inkContext.stroke(path)}
    else{inkContext.fillStyle=spec.color;inkContext.fill(path)}
    inkContext.setTransform(1,0,0,1,0,0)
    if(selectionMask){inkContext.globalCompositeOperation='destination-in';inkContext.drawImage(selectionMask,0,0);inkContext.globalCompositeOperation='source-over'}
    const width=Math.min(TILE,doc.width-x),height=Math.min(TILE,doc.height-y)
    inkContext.clearRect(width,0,TILE-width,TILE);inkContext.clearRect(0,height,TILE,TILE-height)
    const tile=previous?copy(previous):surface(),ctx=context(tile)
    ctx.globalAlpha=spec.opacity
    ctx.globalCompositeOperation=layer.alphaLocked?'source-atop':'source-over'
    ctx.drawImage(ink,0,0)
    ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over'
    original.set(key,previous);changed.set(key,tile)
  }
  if(!changed.size)return
  const apply=(source:Map<string,HTMLCanvasElement|undefined>)=>{for(const [key,tile] of source)if(tile)tiles.set(key,tile);else tiles.delete(key)}
  apply(changed)
  doc.commit({name:'Shape',redo:()=>apply(changed),undo:()=>apply(original)},changed.keys())
}
