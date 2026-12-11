import {PaintDocument,TILE,coords,tileKeys,type Layer,type Tiles} from './document'
import {perspectiveMatrix,project,type Quad} from './perspective'
import {resampleTiles} from './resample'

export function cropDimensions(quad:Quad){
  const length=(a:number,b:number)=>Math.hypot(quad[a].x-quad[b].x,quad[a].y-quad[b].y)
  return {width:Math.max(1,Math.round((length(0,1)+length(3,2))/2)),height:Math.max(1,Math.round((length(0,3)+length(1,2))/2))}
}

export async function preparePerspectiveCrop(doc:PaintDocument,quad:Quad,width:number,height:number,signal?:AbortSignal){
  if(quad.some(point=>point.x<0||point.y<0||point.x>doc.width||point.y>doc.height))throw Error('Place all four crop corners inside the document.')
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>16384||height>16384||
     Math.ceil(width/TILE)*Math.ceil(height/TILE)>384)throw Error('Choose a crop size within 384 output tiles.')
  const revision=doc.contentRevision,sourceLayers=doc.layers,selection=doc.selection
  const destination={width,height}
  const matrix=perspectiveMatrix({x:0,y:0,w:width,h:height},quad)
  const sourceKeys=new Map<string,string[]>()
  for(const key of tileKeys({x:0,y:0,w:width,h:height},width,height)){
    const [x,y]=coords(key).map(value=>value*TILE),right=Math.min(x+TILE,width),bottom=Math.min(y+TILE,height)
    const points=[[x,y],[right,y],[right,bottom],[x,bottom]].map(([x,y])=>project(matrix,x,y))
    const left=Math.floor(Math.min(...points.map(p=>p.x)))-1,top=Math.floor(Math.min(...points.map(p=>p.y)))-1
    const bounds={x:left,y:top,w:Math.ceil(Math.max(...points.map(p=>p.x)))+1-left,h:Math.ceil(Math.max(...points.map(p=>p.y)))+1-top}
    sourceKeys.set(key,[...tileKeys(bounds,doc.width,doc.height)])
  }
  async function transform(tiles:Tiles,alpha=false){
    const bounds=[]
    for(const [output,input] of sourceKeys)if(input.some(key=>tiles.has(key)))bounds.push(output)
    return resampleTiles(tiles,doc,destination,matrix,bounds,'bilinear',alpha,undefined,signal)
  }
  const layers:Layer[]=[]
  for(const layer of sourceLayers){
    if(signal?.aborted)throw new DOMException('Crop cancelled.','AbortError')
    layers.push({...layer,pixels:await transform(layer.pixels),mask:layer.mask&&await transform(layer.mask,true)})
  }
  if(doc.contentRevision!==revision||doc.layers!==sourceLayers||doc.selection!==selection)throw Error('The document changed. Prepare the crop again.')
  return {doc,revision,sourceLayers,selection,width,height,layers}
}

export type PerspectiveCrop=Awaited<ReturnType<typeof preparePerspectiveCrop>>

export function cropPreview(result:PerspectiveCrop){
  const preview=new PaintDocument(result.doc.name,result.width,result.height,result.doc.dpi)
  preview.layers=result.layers
  return preview.thumbnail(undefined,380,150)
}
