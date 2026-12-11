import {nm} from './names'
import type {PerspectiveCrop} from './perspective-crop'
import {offsetGuide,type PerspectiveGuide} from './perspective-guide'
import {applyPointAdjustment,pointAdjustments,validAdjustment,type AdjustmentConfig} from './point-adjustments'
import type {Selection} from './selection'
export const TILE = 256
export const BLENDS = ['source-over','multiply','screen','overlay','darken','lighten','color-dodge','color-burn','hard-light','soft-light','difference','exclusion','hue','saturation','color','luminosity','lighter'] as const
export type Blend = typeof BLENDS[number]
export type Surface = HTMLCanvasElement
export type Tiles = Map<string, Surface>
export type Rect = {x:number;y:number;w:number;h:number}
export type Layer = {
  id:string; name:string; pixels:Tiles; mask?:Tiles; visible:boolean; locked:boolean
  opacity:number; blend:Blend; clip:boolean; alphaLocked?:boolean; group?:true; parentId?:string; adjustment?:AdjustmentConfig
}
export const MAX_GROUP_DEPTH=12
export type LayerRow={layer:Layer;depth:number}
export type Action = {name:string; undo:()=>void; redo:()=>void}
export const makeLayer = (name:string):Layer => ({id:crypto.randomUUID(),name,pixels:new Map(),visible:true,locked:false,opacity:1,blend:'source-over',clip:false})
export function surface(w=TILE,h=TILE):Surface {
  const canvas=document.createElement('canvas')
  canvas.width=w; canvas.height=h
  return canvas
}
export const context = (canvas:Surface) => canvas.getContext('2d')!
export function copy(canvas:Surface) {
  const clone=surface(canvas.width,canvas.height)
  context(clone).drawImage(canvas,0,0)
  return clone
}
export const coords = (key:string) => key.split(',').map(Number)
export function* tileKeys(rect:Rect,width:number,height:number) {
  const right=Math.min(width,rect.x+rect.w), bottom=Math.min(height,rect.y+rect.h)
  if(right<=Math.max(0,rect.x)||bottom<=Math.max(0,rect.y)) return
  for(let y=Math.max(0,Math.floor(rect.y/TILE));y*TILE<bottom;y++)
    for(let x=Math.max(0,Math.floor(rect.x/TILE));x*TILE<right;x++) yield `${x},${y}`
}
export class PaintDocument {
  id:string=crypto.randomUUID()
  layers:Layer[]=[]
  active=''
  guide?:PerspectiveGuide
  selection:Selection|null=null
  private lastSelection:Selection|null=null
  maskTarget=false
  history:Action[]=[]
  cursor=0
  revision=0
  contentRevision=0
  dirty=false
  listeners=new Set<()=>void>()
  renderListeners=new Set<()=>void>()
  private renderSequence=0
  private renderEpoch=0
  private tileRevisions=new Map<string,number>()
  invalid=new Set<string>()
  composites:Tiles=new Map()
  private renderBuffers:{scratch:Surface;base:Surface;group:Surface}[]=[]
  private hierarchySource:Layer[]|undefined
  private children=new Map<string|undefined,Layer[]>()
  private layerIndex=new Map<string,Layer>()
  constructor(public name:string,public width:number,public height:number,public dpi=300) {
    if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>16384||height>16384) throw Error('Dimensions must be whole pixels between 1 and 16,384.')
  }
  private indexLayers(){
    if(this.hierarchySource===this.layers)return
    this.hierarchySource=this.layers
    this.children.clear();this.layerIndex.clear()
    for(const layer of this.layers){
      const siblings=this.children.get(layer.parentId)??[]
      siblings.push(layer)
      this.children.set(layer.parentId,siblings)
      this.layerIndex.set(layer.id,layer)
    }
  }
  get layer(){return this.findLayer(this.active)}
  findLayer(id:string){this.indexLayers();return this.layerIndex.get(id)}
  siblings(parentId?:string){this.indexLayers();return this.children.get(parentId)??[]}
  rows(closed:ReadonlySet<string>=new Set()):LayerRow[]{
    const rows:LayerRow[]=[]
    const visit=(parent:string|undefined,depth:number)=>{
      for(const layer of [...this.siblings(parent)].reverse()){
        rows.push({layer,depth})
        if(layer.group&&!closed.has(layer.id))visit(layer.id,depth+1)
      }
    }
    visit(undefined,0)
    return rows
  }
  canEdit(layer=this.layer,mask=false){
    if(!layer||((layer.group||layer.adjustment)&&(!mask||!layer.mask)))return false
    for(let node:Layer|undefined=layer;node;node=node.parentId?this.findLayer(node.parentId):undefined)
      if(!node.visible||node.locked)return false
    return true
  }
  private lineageHeight(layer:Layer):number{
    let height=0
    for(let node=layer.parentId;node;node=this.findLayer(node)?.parentId)height++
    return height
  }
  private subtree(layer:Layer):Layer[]{
    return [layer,...this.siblings(layer.id).flatMap(child=>this.subtree(child))]
  }
  private subtreeDepth(layer:Layer):number{
    return Math.max(0,...this.siblings(layer.id).map(child=>1+this.subtreeDepth(child)))
  }
  notify(){this.revision++; for(const listener of this.listeners)listener();this.signalRender()}
  private signalRender(){for(const listener of this.renderListeners)listener()}
  paintUpdate(keys:Iterable<string>){this.invalidate(keys);this.signalRender()}
  tileRevision(key:string){return this.tileRevisions.get(key)??this.renderEpoch}
  invalidate(keys?:Iterable<string>){
    const revision=++this.renderSequence
    if(keys)for(const key of keys){this.tileRevisions.set(key,revision);this.invalid.add(key)}
    else {
      this.renderEpoch=revision;this.tileRevisions.clear()
      this.composites.clear();this.invalid.clear()
    }
  }
  touch(keys?:Iterable<string>){this.invalidate(keys);this.dirty=true;this.contentRevision++;this.notify()}
  commit(action:Action,keys?:Iterable<string>){
    this.history.splice(this.cursor)
    this.history.push(action)
    if(this.history.length>32)this.history.shift()
    this.cursor=this.history.length
    this.touch(keys)
  }
  jump(index:number){
    const target=Math.max(0,Math.min(index,this.history.length))
    if(target===this.cursor)return
    while(this.cursor>target)this.history[--this.cursor].undo()
    while(this.cursor<target)this.history[this.cursor++].redo()
    this.touch()
  }
  undo(){this.jump(this.cursor-1)}
  redo(){this.jump(this.cursor+1)}
  replaceLayers(layers:Layer[],active:string,name:string){
    const before=this.layers, previous=this.active, mask=this.maskTarget
    const apply=()=>{this.layers=layers;this.active=active;this.maskTarget=false}
    apply()
    this.commit({name,redo:apply,undo:()=>{this.layers=before;this.active=previous;this.maskTarget=mask}})
  }
  private insert(layer:Layer,name:string){
    const active=this.layer
    const canNest=active?.group&&this.lineageHeight(active)<MAX_GROUP_DEPTH
    layer.parentId=canNest?active.id:active?.parentId
    const layers=[...this.layers]
    const insertAfter=canNest?this.siblings(active.id).at(-1)??active:active
    layers.splice(insertAfter?layers.indexOf(insertAfter)+1:layers.length,0,layer)
    this.replaceLayers(layers,layer.id,name)
  }
  addLayer(){this.insert(makeLayer(nm('Layer {0}').replace('{0}',String(this.layers.length+1))),'Add layer')}
  addGroup(){
    const group={...makeLayer(nm('Group {0}').replace('{0}',String(this.layers.filter(layer=>layer.group).length+1))),group:true as const}
    this.insert(group,'Add group')
  }
  addAdjustment(config:AdjustmentConfig){
    if(!validAdjustment(config)||this.selection)return
    this.insert({...makeLayer(pointAdjustments[config.kind].name),adjustment:config},'Add adjustment layer')
  }
  editAdjustment(layer:Layer,config:AdjustmentConfig){
    if(!layer.adjustment||layer.locked||!validAdjustment(config))return
    const name=layer.name===pointAdjustments[layer.adjustment.kind].name?pointAdjustments[config.kind].name:layer.name
    this.props(layer,{name,adjustment:config},'Edit adjustment layer')
  }
  removeLayer(){
    const active=this.layer
    if(!active)return
    const removed=new Set(this.subtree(active))
    const layers=this.layers.filter(layer=>!removed.has(layer))
    this.replaceLayers(layers,active.parentId??this.siblings().filter(l=>!removed.has(l)).at(-1)?.id??'',active.group?'Delete group':'Delete layer')
  }
  duplicate(){
    const original=this.layer
    if(!original)return
    const originals=this.subtree(original),ids=new Map(originals.map(node=>[node.id,crypto.randomUUID()]))
    const copies=originals.map(layer=>({
      ...layer,id:ids.get(layer.id)!,name:layer===original?`${layer.name} copy`:layer.name,
      parentId:layer.parentId?(ids.get(layer.parentId)??layer.parentId):undefined,
      pixels:new Map(layer.pixels),mask:layer.mask&&new Map(layer.mask)
    }))
    const layers=[...this.layers]
    layers.splice(layers.indexOf(original)+1,0,...copies)
    this.replaceLayers(layers,copies[0].id,original.group?'Duplicate group':'Duplicate layer')
  }
  reorder(id:string,target:string){
    const moved=this.findLayer(id), destination=this.findLayer(target)
    if(!moved||!destination||moved===destination||moved.parentId!==destination.parentId)return
    const layers=[...this.layers], from=layers.indexOf(moved), to=layers.indexOf(destination)
    layers.splice(from,1);layers.splice(to,0,moved)
    this.replaceLayers(layers,this.active,'Reorder layer')
  }
  canPlaceInside(id:string,target:string){
    const moved=this.findLayer(id),destination=this.findLayer(target)
    return Boolean(moved&&destination?.group&&moved.parentId!==destination.id&&
      this.lineageHeight(destination)+1+this.subtreeDepth(moved)<=MAX_GROUP_DEPTH&&
      !this.subtree(moved).includes(destination))
  }
  placeLayer(id:string,target:string,placement:'above'|'below'|'inside'){
    const moved=this.findLayer(id), destination=this.findLayer(target)
    if(!moved||!destination||moved===destination||(placement==='inside'&&!destination.group))return
    const parent=placement==='inside'?destination.id:destination.parentId
    const parentNode=parent?this.findLayer(parent):undefined
    if(this.subtree(moved).some(layer=>layer===destination))return
    if(parentNode&&this.lineageHeight(parentNode)+1+this.subtreeDepth(moved)>MAX_GROUP_DEPTH)return
    const before=this.layers,oldParent=moved.parentId
    const layers=before.filter(layer=>layer!==moved)
    const anchor=placement==='inside'?this.siblings(destination.id).filter(layer=>layer!==moved).at(-1)??destination:destination
    layers.splice(layers.indexOf(anchor)+(placement==='below'?0:1),0,moved)
    if(parent===oldParent&&layers.every((layer,index)=>layer===before[index]))return
    const apply=()=>{moved.parentId=parent;this.layers=layers}
    apply()
    this.commit({name:'Move layer in stack',redo:apply,undo:()=>{moved.parentId=oldParent;this.layers=before}})
  }
  moveOutOfGroup(){
    const layer=this.layer
    if(layer?.parentId)this.placeLayer(layer.id,layer.parentId,'above')
  }
  groupLayer(){
    const layer=this.layer
    if(!layer||this.lineageHeight(layer)+this.subtreeDepth(layer)>=MAX_GROUP_DEPTH)return
    const group={...makeLayer(nm('Group {0}').replace('{0}',String(this.layers.filter(item=>item.group).length+1))),group:true as const,parentId:layer.parentId}
    const before=this.layers,oldParent=layer.parentId,previousMask=this.maskTarget
    const layers=[...before]
    layers.splice(layers.indexOf(layer),0,group)
    const apply=()=>{layer.parentId=group.id;this.layers=layers;this.active=group.id;this.maskTarget=false}
    apply()
    this.commit({name:'Group layer',redo:apply,undo:()=>{layer.parentId=oldParent;this.layers=before;this.active=layer.id;this.maskTarget=previousMask}})
  }
  /** Mete varias capas en un grupo nuevo, situado donde está `anchorId` (o la más alta). Como en Procreate. */
  groupLayers(ids:string[],anchorId?:string){
    const picked=new Set(ids.map(id=>this.findLayer(id)).filter((layer):layer is Layer=>!!layer))
    const roots=[...picked].filter(layer=>{
      for(let parent=layer.parentId;parent;parent=this.findLayer(parent)?.parentId){const node=this.findLayer(parent);if(node&&picked.has(node))return false}
      return true
    }).sort((a,b)=>this.layers.indexOf(a)-this.layers.indexOf(b))
    if(!roots.length)return
    const anchor=(anchorId&&roots.find(layer=>layer.id===anchorId))||roots.at(-1)!
    const parent=anchor.parentId,parentNode=parent?this.findLayer(parent):undefined
    const depth=Math.max(...roots.map(layer=>this.subtreeDepth(layer)))
    if((parentNode?this.lineageHeight(parentNode)+1:0)+1+depth>MAX_GROUP_DEPTH)return
    const group={...makeLayer(nm('Group {0}').replace('{0}',String(this.layers.filter(item=>item.group).length+1))),group:true as const,parentId:parent}
    const rootSet=new Set(roots),before=this.layers,parents=roots.map(layer=>[layer,layer.parentId] as const),previous=this.active,previousMask=this.maskTarget
    const layers:Layer[]=[]
    for(const layer of before){
      if(layer===anchor)layers.push(group,...roots)
      else if(!rootSet.has(layer))layers.push(layer)
    }
    const apply=()=>{for(const layer of roots)layer.parentId=group.id;this.layers=layers;this.active=group.id;this.maskTarget=false}
    apply()
    this.commit({name:roots.length>1?'Group layers':'Group layer',redo:apply,undo:()=>{for(const [layer,old] of parents)layer.parentId=old;this.layers=before;this.active=previous;this.maskTarget=previousMask}})
    return group
  }
  /** Borra varias capas (con sus hijos) en un solo paso de historial. */
  removeLayers(ids:string[]){
    const removed=new Set(ids.flatMap(id=>{const layer=this.findLayer(id);return layer?this.subtree(layer):[]}))
    if(!removed.size)return
    const layers=this.layers.filter(layer=>!removed.has(layer))
    const active=removed.has(this.layer!)?(layers.at(-1)?.id??''):this.active
    this.replaceLayers(layers,active,removed.size>1?'Delete layers':'Delete layer')
  }
  /** Cambia el tamaño del lienzo sin escalar: recorta o añade espacio transparente. `dx`,`dy` desplazan el contenido. */
  resizeCanvas(width:number,height:number,dx:number,dy:number){
    width=Math.round(width);height=Math.round(height);dx=Math.round(dx);dy=Math.round(dy)
    if(width<1||height<1||width>16384||height>16384)throw Error('Dimensions must be whole pixels between 1 and 16,384.')
    if(width===this.width&&height===this.height&&!dx&&!dy)return false
    const original={width:this.width,height:this.height,layers:this.layers,selection:this.selection,lastSelection:this.lastSelection,guide:this.guide}
    const layers=this.layers.map(layer=>({...layer,pixels:this.offsetTiles(layer.pixels,dx,dy,width,height),
      mask:layer.mask&&this.offsetTiles(layer.mask,dx,dy,width,height,true)}))
    const guide=this.guide&&offsetGuide(this.guide,dx,dy)
    const apply=()=>{Object.assign(this,{width,height,layers,guide,selection:null,lastSelection:null})}
    apply()
    this.commit({name:'Canvas size',redo:apply,undo:()=>{Object.assign(this,original)}})
    return true
  }
  /** Cambia el tamaño del lienzo escalando todas las capas (remuestreo). */
  resampleCanvas(width:number,height:number){
    width=Math.round(width);height=Math.round(height)
    if(width<1||height<1||width>16384||height>16384)throw Error('Dimensions must be whole pixels between 1 and 16,384.')
    if(width===this.width&&height===this.height)return false
    if(Math.max(this.width*this.height,width*height)>67_108_864)throw Error('Resampling is limited to 64 megapixels.')
    const scaleTiles=(input:Tiles,mask=false)=>{
      const output:Tiles=new Map()
      if(!input.size&&!mask)return output
      const full=surface(this.width,this.height),fctx=context(full)
      if(mask){fctx.fillStyle='#fff';fctx.fillRect(0,0,this.width,this.height)}
      for(const [key,tile] of input){const [x,y]=coords(key);if(mask)fctx.clearRect(x*TILE,y*TILE,TILE,TILE);fctx.drawImage(tile,x*TILE,y*TILE)}
      const scaled=surface(width,height),sctx=context(scaled)
      sctx.imageSmoothingEnabled=true;sctx.imageSmoothingQuality='high'
      sctx.drawImage(full,0,0,width,height)
      for(const key of tileKeys({x:0,y:0,w:width,h:height},width,height)){
        const [x,y]=coords(key).map(n=>n*TILE),tile=surface(),ctx=context(tile)
        ctx.drawImage(scaled,x,y,TILE,TILE,0,0,TILE,TILE)
        const data=ctx.getImageData(0,0,Math.min(TILE,width-x),Math.min(TILE,height-y)).data
        let used=false
        for(let i=3;i<data.length;i+=4)if(mask?data[i]!==255||data[i-1]!==255:data[i]){used=true;break}
        if(used||mask&&input.size)output.set(key,tile)
      }
      full.width=full.height=scaled.width=scaled.height=0
      return output
    }
    const original={width:this.width,height:this.height,layers:this.layers,selection:this.selection,lastSelection:this.lastSelection,guide:this.guide}
    const layers=this.layers.map(layer=>({...layer,pixels:scaleTiles(layer.pixels),mask:layer.mask&&scaleTiles(layer.mask,true)}))
    const apply=()=>{Object.assign(this,{width,height,layers,guide:undefined,selection:null,lastSelection:null})}
    apply()
    this.commit({name:'Resample canvas',redo:apply,undo:()=>{Object.assign(this,original)}})
    return true
  }
  props(layer:Layer,patch:Partial<Layer>,name:string){
    const before:Partial<Layer>={}
    for(const key of Object.keys(patch) as (keyof Layer)[]) Object.assign(before,{[key]:layer[key]})
    Object.assign(layer,patch)
    this.commit({name,undo:()=>{Object.assign(layer,before);if(!this.layer?.mask)this.maskTarget=false},redo:()=>{Object.assign(layer,patch)}})
  }
  focus(id:string,mask=false){this.active=id;this.maskTarget=mask;this.notify()}
  select(rect:Selection|null){
    if(!rect&&this.selection)this.lastSelection=this.selection
    this.selection=rect;this.notify()
  }
  setGuide(guide:PerspectiveGuide|undefined){
    const previous=this.guide
    if(previous===guide)return
    this.guide=guide
    this.commit({name:'Perspective guide',redo:()=>{this.guide=guide},undo:()=>{this.guide=previous}})
  }
  get canReselect(){return !this.selection&&!!this.lastSelection}
  reselect(){if(this.canReselect)this.select(this.lastSelection)}

  private offsetTiles(input:Tiles,dx:number,dy:number,width:number,height:number,mask=false){
    const output:Tiles=new Map()
    for(const [key,tile] of input){
      const [tx,ty]=coords(key).map(n=>n*TILE)
      const x=tx+dx,y=ty+dy,w=Math.min(TILE,this.width-tx),h=Math.min(TILE,this.height-ty)
      for(const target of tileKeys({x,y,w,h},width,height)){
        const [left,top]=coords(target).map(n=>n*TILE)
        let next=output.get(target)
        if(!next){
          next=surface();output.set(target,next)
          if(mask){context(next).fillStyle='#fff';context(next).fillRect(0,0,TILE,TILE)}
        }
        const ctx=context(next)
        ctx.save()
        ctx.beginPath();ctx.rect(0,0,width-left,height-top);ctx.clip()
        if(mask)ctx.clearRect(x-left,y-top,w,h)
        ctx.drawImage(tile,0,0,w,h,x-left,y-top,w,h)
        ctx.restore()
      }
    }
    return output
  }
  move(dx:number,dy:number){
    const layer=this.layer
    if(!layer||!this.canEdit(layer)||this.selection||!Number.isInteger(dx)||!Number.isInteger(dy)||(!dx&&!dy))return
    const pixels=this.offsetTiles(layer.pixels,dx,dy,this.width,this.height)
    const mask=layer.mask&&this.offsetTiles(layer.mask,dx,dy,this.width,this.height,true)
    this.props(layer,{pixels,mask},'Translate layer')
  }
  cropToSelection(){
    const rect=this.selection
    if(!rect||'mask' in rect)return false
    const x=Math.max(0,Math.round(rect.x)),y=Math.max(0,Math.round(rect.y))
    const width=Math.min(this.width,Math.round(rect.x+rect.w))-x
    const height=Math.min(this.height,Math.round(rect.y+rect.h))-y
    if(width<1||height<1||(width===this.width&&height===this.height))return false
    const original={width:this.width,height:this.height,layers:this.layers,selection:rect,lastSelection:this.lastSelection,guide:this.guide}
    const layers=this.layers.map(layer=>({
      ...layer,pixels:this.offsetTiles(layer.pixels,-x,-y,width,height),
      mask:layer.mask&&this.offsetTiles(layer.mask,-x,-y,width,height,true)
    }))
    const guide=this.guide&&offsetGuide(this.guide,-x,-y)
    const apply=()=>{Object.assign(this,{width,height,layers,guide,selection:null,lastSelection:null})}
    apply()
    this.commit({name:'Crop to selection',redo:apply,undo:()=>{Object.assign(this,original)}})
    return true
  }
  applyPerspectiveCrop(result:PerspectiveCrop){
    if(result.doc!==this||result.revision!==this.contentRevision||result.sourceLayers!==this.layers||result.selection!==this.selection)
      throw Error('The document changed. Prepare the crop again.')
    const before={width:this.width,height:this.height,layers:this.layers,selection:this.selection,lastSelection:this.lastSelection}
    const apply=()=>{Object.assign(this,{width:result.width,height:result.height,layers:result.layers,selection:null,lastSelection:null})}
    apply()
    this.commit({name:'Perspective crop',undo:()=>{Object.assign(this,before)},redo:apply})
  }
  keys(){
    const results=new Set<string>()
    const add=(parent?:string)=>{
      for(const layer of this.siblings(parent)){
        if(!layer.visible)continue
        if(layer.group)add(layer.id)
        else for(const key of layer.pixels.keys())results.add(key)
      }
    }
    add()
    return results
  }
  private renderStack(out:Surface,key:string,parent:string|undefined,depth:number,limit=Infinity):boolean{
    const buffers=this.renderBuffers[depth]??= {scratch:surface(),base:surface(),group:surface()}
    const ctx=context(out),scratch=context(buffers.scratch),base=context(buffers.base)
    ctx.clearRect(0,0,TILE,TILE)
    base.clearRect(0,0,TILE,TILE)
    let drawn=false
    const stack=this.siblings(parent)
    for(let index=0;index<Math.min(stack.length,limit);index++){
      const layer=stack[index]
      if(layer.adjustment){
        if(!drawn||!layer.visible||layer.opacity===0)continue
        const data=ctx.getImageData(0,0,TILE,TILE),mask=layer.mask?.get(key)
        const coverage=mask?context(mask).getImageData(0,0,TILE,TILE).data:undefined
        const clip=layer.clip?base.getImageData(0,0,TILE,TILE).data:undefined
        applyPointAdjustment(layer.adjustment.kind,data.data,layer.adjustment.value,layer.opacity,coverage,clip,layer.adjustment)
        ctx.putImageData(data,0,0)
        continue
      }
      if(!layer.clip)base.clearRect(0,0,TILE,TILE)
      if(!layer.visible||layer.opacity===0)continue
      const pixel=layer.group?(this.renderStack(buffers.group,key,layer.id,depth+1)?buffers.group:undefined):layer.pixels.get(key)
      if(!pixel)continue
      scratch.clearRect(0,0,TILE,TILE)
      scratch.drawImage(pixel,0,0)
      const mask=layer.mask?.get(key)
      if(mask||layer.clip){
        scratch.globalCompositeOperation='destination-in'
        if(mask)scratch.drawImage(mask,0,0)
        if(layer.clip)scratch.drawImage(buffers.base,0,0)
        scratch.globalCompositeOperation='source-over'
      }
      if(!layer.clip){
        base.globalAlpha=layer.opacity
        base.drawImage(buffers.scratch,0,0)
        base.globalAlpha=1
      }
      ctx.globalAlpha=layer.opacity
      ctx.globalCompositeOperation=layer.blend
      ctx.drawImage(buffers.scratch,0,0)
      drawn=true
    }
    ctx.globalAlpha=1
    ctx.globalCompositeOperation='source-over'
    return drawn
  }
  composite(key:string){
    const cached=this.composites.get(key)
    if(cached&&!this.invalid.has(key))return cached
    const out=cached??surface()
    this.renderStack(out,key,undefined,0)
    this.composites.delete(key)
    this.composites.set(key,out)
    if(this.composites.size>96)this.composites.delete(this.composites.keys().next().value!)
    this.invalid.delete(key)
    return out
  }
  flatten(){
    const output=surface(this.width,this.height),ctx=context(output)
    for(const key of this.keys()){
      const [x,y]=coords(key)
      ctx.drawImage(this.composite(key),x*TILE,y*TILE)
    }
    return output
  }
  thumbnail(layer?:Layer,width=48,height=36){
    const thumb=surface(width,height),ctx=context(thumb),scale=Math.min(width/this.width,height/this.height)
    const keys=layer ? layer.pixels.keys():this.keys()
    for(const key of keys){
      const [x,y]=coords(key)
      ctx.drawImage(layer?.pixels.get(key)??this.composite(key),(width-this.width*scale)/2+x*TILE*scale,(height-this.height*scale)/2+y*TILE*scale,TILE*scale,TILE*scale)
    }
    return thumb
  }
  adjustmentInput(target?:Layer,size=256){
    const active=this.layer
    const parent=target?target.parentId:active?.group&&this.lineageHeight(active)<MAX_GROUP_DEPTH?active.id:active?.parentId
    const stack=this.siblings(parent)
    const limit=target?stack.indexOf(target):!active||parent===active.id?stack.length:stack.indexOf(active)+1
    const sample=surface(size,size),ctx=context(sample),tile=surface()
    const scale=Math.min(size/this.width,size/this.height)
    const keys=new Set<string>()
    const add=(layers:Layer[])=>{
      for(const layer of layers){
        if(!layer.visible)continue
        if(layer.group)add(this.siblings(layer.id))
        else for(const key of layer.pixels.keys())keys.add(key)
      }
    }
    add(stack.slice(0,Math.max(0,limit)))
    for(const key of keys){
      if(!this.renderStack(tile,key,parent,0,limit))continue
      const [x,y]=coords(key)
      ctx.drawImage(tile,(size-this.width*scale)/2+x*TILE*scale,(size-this.height*scale)/2+y*TILE*scale,TILE*scale,TILE*scale)
    }
    return ctx.getImageData(0,0,size,size).data
  }
  get bytes(){
    let tiles=this.composites.size
    for(const layer of this.layers)tiles+=layer.pixels.size+(layer.mask?.size??0)
    return tiles*TILE*TILE*4
  }
}
