import {isRegularMesh,meshMapping,type Mesh} from './mesh'
import {resampleTiles} from './resample'
import {perspectiveMatrix,project,type Quad} from './perspective'
import {selectionFromTiles,selectionTile,type Selection} from './selection'
import {TILE,context,coords,copy,tileKeys,type Layer,PaintDocument,type Tiles} from './document'

export type AffineSettings={
  x:number;y:number;scaleX:number;scaleY:number;rotation:number;flipX:boolean;flipY:boolean
  sampling:'nearest'|'bilinear';pivotX?:number;pivotY?:number;perspective?:Quad;mesh?:Mesh
}
export const defaultTransform:AffineSettings={x:0,y:0,scaleX:100,scaleY:100,rotation:0,flipX:false,flipY:false,sampling:'bilinear'}
export type TransformResult={source:Layer;pixels:Tiles;mask?:Tiles;revision:number;selectionBefore:Selection|null;selectionAfter:Selection|null;perspective:boolean;mesh:boolean}

export function affineMatrix(doc:PaintDocument,settings:AffineSettings){
  const selection=doc.selection
  const {x,y,scaleX,scaleY,rotation,flipX,flipY}=settings
  const pivotX=settings.pivotX??(selection?selection.x+selection.w/2:doc.width/2)
  const pivotY=settings.pivotY??(selection?selection.y+selection.h/2:doc.height/2)
  if(![x,y,scaleX,scaleY,rotation,pivotX,pivotY].every(Number.isFinite)||scaleX<1||scaleY<1||scaleX>1600||scaleY>1600)throw Error('Scale must be between 1% and 1600%.')
  return new DOMMatrix().translate(pivotX+x,pivotY+y).rotate(rotation)
    .scale(scaleX*(flipX?-1:1)/100,scaleY*(flipY?-1:1)/100)
    .translate(-pivotX,-pivotY)
}

export function perspectiveBounds(doc:PaintDocument){
  const rect=doc.selection??{x:0,y:0,w:doc.width,h:doc.height}
  const x=Math.max(0,rect.x),y=Math.max(0,rect.y)
  return {x,y,w:Math.max(0,Math.min(doc.width,rect.x+rect.w)-x),h:Math.max(0,Math.min(doc.height,rect.y+rect.h)-y)}
}

export async function transformLayer(doc:PaintDocument,settings:AffineSettings,signal?:AbortSignal):Promise<TransformResult>{
  const source=doc.layer
  if(!source||!doc.canEdit(source)||doc.maskTarget)throw Error('Select an unlocked raster layer to transform it.')
  const selection=doc.selection
  const sampling=settings.sampling,revision=doc.contentRevision,sourcePixels=new Map(source.pixels)
  const domain=settings.perspective?perspectiveBounds(doc):undefined
  const matrix=domain?perspectiveMatrix(domain,settings.perspective!):affineMatrix(doc,settings)
  const mesh=settings.mesh?meshMapping(settings.mesh,doc.width,doc.height):undefined
  const inv=mesh?.inverse??matrix.inverse()
  const identity=mesh?isRegularMesh(settings.mesh!):matrix.isIdentity
  async function render(tiles:Tiles,alphaOnly=false){
    const bounds=new Set<string>()
    for(const key of tiles.keys()){
      const [x,y]=coords(key).map(n=>n*TILE)
      if(mesh){
        for(const target of mesh.affected({x:x-1,y:y-1,w:TILE+2,h:TILE+2}))bounds.add(target)
        if(bounds.size>384)throw Error('This mesh spans too many output tiles. Transform a smaller area.')
        continue
      }
      const leftEdge=domain?Math.max(domain.x,x-1):x-1,topEdge=domain?Math.max(domain.y,y-1):y-1
      const right=Math.min(x+TILE+1,doc.width+(domain?0:1),domain?domain.x+domain.w:Infinity)
      const bottom=Math.min(y+TILE+1,doc.height+(domain?0:1),domain?domain.y+domain.h:Infinity)
      if(leftEdge>=right||topEdge>=bottom)continue
      const points=[[leftEdge,topEdge],[right,topEdge],[leftEdge,bottom],[right,bottom]].map(([x,y])=>project(matrix,x,y))
      const left=Math.floor(Math.min(...points.map(p=>p.x))),top=Math.floor(Math.min(...points.map(p=>p.y)))
      const rect={x:left,y:top,w:Math.ceil(Math.max(...points.map(p=>p.x)))-left,h:Math.ceil(Math.max(...points.map(p=>p.y)))-top}
      for(const key of tileKeys(rect,doc.width,doc.height))bounds.add(key)
      if(bounds.size>384)throw Error('The transformed layer spans too many tiles for a single operation. Reduce the scale or crop the layer.')
    }
    return resampleTiles(tiles,doc,doc,inv,bounds,sampling,alphaOnly,domain,signal)
  }

  let pixels:Tiles,mask=source.mask,selectionAfter=selection
  if(identity){pixels=sourcePixels}
  else if(selection){
    const coverage:Tiles=new Map(),moving:Tiles=new Map()
    const keys='mask' in selection&&!selection.inverted?selection.mask.keys():tileKeys(selection,doc.width,doc.height)
    pixels=new Map(sourcePixels)
    for(const key of keys){
      if(signal?.aborted)throw new DOMException('Transform cancelled.','AbortError')
      if(coverage.size>=384)throw Error('The selection spans too many tiles for a single transform.')
      const coverageTile=selectionTile(selection,key)
      if(!coverageTile)continue
      coverage.set(key,coverageTile)
      const input=sourcePixels.get(key)
      if(input){
        const selected=copy(input),rest=copy(input)
        const cut=context(selected),behind=context(rest)
        cut.globalCompositeOperation='destination-in';cut.drawImage(coverageTile,0,0)
        behind.globalCompositeOperation='destination-out';behind.drawImage(coverageTile,0,0)
        cut.globalCompositeOperation='source-over';behind.globalCompositeOperation='source-over'
        moving.set(key,selected);pixels.set(key,rest)
      }
      if(coverage.size%8===0)await new Promise<void>(resolve=>setTimeout(resolve,0))
    }
    const moved=await render(moving)
    for(const [key,tile] of moved){
      const beneath=pixels.get(key)
      if(!beneath){pixels.set(key,tile);continue}
      const merged=copy(beneath)
      context(merged).drawImage(tile,0,0)
      pixels.set(key,merged)
    }
    const transformed=selectionFromTiles(await render(coverage))
    selectionAfter=transformed.w&&transformed.h?transformed:null
  }else{
    pixels=await render(sourcePixels)
    mask=source.mask&&await render(new Map(source.mask),true)
  }

  if(signal?.aborted)throw new DOMException('Transform cancelled.','AbortError')
  if(doc.contentRevision!==revision||doc.layer!==source||doc.selection!==selection||doc.maskTarget||
    source.pixels.size!==sourcePixels.size||[...sourcePixels].some(([key,tile])=>source.pixels.get(key)!==tile))
    throw Error('The document changed during the transform. Generate the preview again.')
  return {source,pixels,mask,revision,selectionBefore:selection,selectionAfter,perspective:!!domain,mesh:!!mesh}
}

export function transformScene(doc:PaintDocument,result:TransformResult){
  const scene=new PaintDocument(doc.name,doc.width,doc.height,doc.dpi)
  scene.layers=doc.layers.map(layer=>layer===result.source?{...layer,pixels:result.pixels,mask:result.mask}:layer)
  return scene
}

export function previewTransform(doc:PaintDocument,result:TransformResult){
  return transformScene(doc,result).thumbnail(undefined,380,150)
}

export function applyTransform(doc:PaintDocument,result:TransformResult){
  if(doc.contentRevision!==result.revision||doc.layer!==result.source||doc.selection!==result.selectionBefore||doc.maskTarget)
    throw Error('The document changed. Generate the preview again.')
  const {source,pixels,mask,selectionBefore,selectionAfter}=result
  const previous={pixels:source.pixels,mask:source.mask}
  const apply=()=>{Object.assign(source,{pixels,mask});if(selectionBefore)doc.selection=selectionAfter}
  apply()
  doc.commit({name:result.mesh?'Mesh warp':result.perspective?'Perspective transform':selectionBefore?'Transform selected pixels':'Free transform',redo:apply,undo:()=>{
    Object.assign(source,previous);if(selectionBefore)doc.selection=selectionBefore
  }})
}
