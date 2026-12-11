import {PaintDocument,TILE,context,copy,surface,tileKeys,type Layer,type Tiles} from './document'
import type {Corner} from './perspective'
import {resampleTiles} from './resample'
import {selectionTile,type Selection} from './selection'

export type LiquifyMode='push'|'pucker'|'bloat'|'twirl'|'restore'|'smooth'|'freeze'|'thaw'
export const liquifyModes:[LiquifyMode,string][]=[
  ['push','Push'],['pucker','Pucker'],['bloat','Bloat'],['twirl','Twirl'],['restore','Restore'],
  ['smooth','Smooth'],['freeze','Freeze'],['thaw','Thaw']
]
const STEP=4,BLOCK=32,STRIDE=2048
const MAX_DISPLACEMENT=2048
const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value))

export class LiquifyField {
  readonly affected=new Set<string>()
  changes=0
  freezeRevision=0
  private blocks=new Map<number,Float32Array>()
  private writable=new Set<number>()
  private frozen=new Map<number,Float32Array>()
  private writableFrozen=new Set<number>()
  private scratch=new Float32Array(0)
  constructor(readonly width:number,readonly height:number){}
  clone(){
    const next=new LiquifyField(this.width,this.height)
    next.blocks=new Map(this.blocks);next.changes=this.changes
    for(const key of this.affected)next.affected.add(key)
    next.frozen=new Map(this.frozen);next.freezeRevision=this.freezeRevision
    this.writable.clear();this.writableFrozen.clear()
    return next
  }
  displacement(x:number,y:number,out:Corner){
    const fx=clamp(x/STEP,0,Math.ceil(this.width/STEP)),fy=clamp(y/STEP,0,Math.ceil(this.height/STEP))
    const gx=Math.floor(fx),gy=Math.floor(fy),u=fx-gx,v=fy-gy
    let dx=0,dy=0
    for(let i=0;i<4;i++){
      const a=i%2,b=i>>1
      const weight=(a?u:1-u)*(b?v:1-v)
      if(!weight)continue
      const ix=gx+a,iy=gy+b
      const block=this.blocks.get(Math.floor(iy/BLOCK)*STRIDE+Math.floor(ix/BLOCK))
      if(!block)continue
      const index=((iy%BLOCK)*BLOCK+ix%BLOCK)*2
      dx+=block[index]*weight;dy+=block[index+1]*weight
    }
    out.x=dx;out.y=dy
  }
  private put(x:number,y:number,dx:number,dy:number){
    const key=Math.floor(y/BLOCK)*STRIDE+Math.floor(x/BLOCK)
    let block=this.blocks.get(key)
    if(!block&&dx===0&&dy===0)return
    if(!this.writable.has(key)){
      block=block?.slice()??new Float32Array(BLOCK*BLOCK*2)
      this.blocks.set(key,block);this.writable.add(key)
    }
    const index=((y%BLOCK)*BLOCK+x%BLOCK)*2
    block![index]=dx;block![index+1]=dy
  }
  private protection(x:number,y:number){
    const key=Math.floor(y/BLOCK)*STRIDE+Math.floor(x/BLOCK)
    return this.frozen.get(key)?.[(y%BLOCK)*BLOCK+x%BLOCK]??0
  }
  get hasFreeze(){return this.frozen.size>0}
  clearFreeze(){
    if(!this.hasFreeze)return
    this.frozen.clear();this.writableFrozen.clear();this.changes++;this.freezeRevision++
  }
  *freezeTiles(){
    const visible=new Set<number>()
    for(const key of this.frozen.keys()){
      visible.add(key)
      if(key%STRIDE)visible.add(key-1)
      if(key>=STRIDE)visible.add(key-STRIDE)
      if(key%STRIDE&&key>=STRIDE)visible.add(key-STRIDE-1)
    }
    for(const key of visible){
      const x=(key%STRIDE)*BLOCK,y=Math.floor(key/STRIDE)*BLOCK
      const samples=new Uint8ClampedArray((BLOCK+1)**2)
      for(let row=0;row<=BLOCK;row++)for(let col=0;col<=BLOCK;col++)
        samples[row*(BLOCK+1)+col]=this.protection(x+col,y+row)*160
      if(samples.some(Boolean))yield {x:x*STEP,y:y*STEP,step:STEP,size:BLOCK+1,samples}
    }
  }
  private paintFreeze(mode:'freeze'|'thaw',centre:Corner,radius:number,strength:number,left:number,top:number,right:number,bottom:number){
    const touched=new Set<number>()
    for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
      const falloff=clamp((1-Math.hypot(x*STEP-centre.x,y*STEP-centre.y)/radius)/.45,0,1)
      if(!falloff)continue
      const amount=falloff**2*(3-2*falloff)*strength
      const current=this.protection(x,y)
      const next=Math.fround(mode==='freeze'?current+(1-current)*amount:current*(1-amount))
      if(next===current)continue
      const key=Math.floor(y/BLOCK)*STRIDE+Math.floor(x/BLOCK)
      let block=this.frozen.get(key)
      if(!this.writableFrozen.has(key)){
        block=block?.slice()??new Float32Array(BLOCK*BLOCK)
        this.frozen.set(key,block);this.writableFrozen.add(key)
      }
      block![(y%BLOCK)*BLOCK+x%BLOCK]=next<1/255?0:next
      touched.add(key)
    }
    if(touched.size){this.changes++;this.freezeRevision++}
    for(const key of touched)if(!this.frozen.get(key)!.some(Boolean)){
      this.frozen.delete(key);this.writableFrozen.delete(key)
    }
  }
  stamp(mode:LiquifyMode,centre:Corner,radius:number,pressure:number,motion:Corner={x:0,y:0}){
    if(![centre.x,centre.y,radius,pressure,motion.x,motion.y].every(Number.isFinite)||radius<4||radius>640||pressure<=0)return
    if(mode==='push'&&Math.hypot(motion.x,motion.y)<.01||(mode==='restore'||mode==='smooth')&&!this.affected.size)return
    const left=Math.max(0,Math.floor((centre.x-radius)/STEP)),top=Math.max(0,Math.floor((centre.y-radius)/STEP))
    const right=Math.min(Math.ceil(this.width/STEP),Math.ceil((centre.x+radius)/STEP))
    const bottom=Math.min(Math.ceil(this.height/STEP),Math.ceil((centre.y+radius)/STEP))
    if(left>right||top>bottom)return
    const strength=clamp(pressure,0,1)
    if(mode==='freeze'||mode==='thaw'){
      this.paintFreeze(mode,centre,radius,strength,left,top,right,bottom)
      return
    }
    const cols=right-left+1,length=cols*(bottom-top+1)*2
    if(this.scratch.length<length)this.scratch=new Float32Array(length)
    const result=this.scratch,d={x:0,y:0}
    let changed=false
    for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
      const px=x*STEP,py=y*STEP,vx=px-centre.x,vy=py-centre.y,t=Math.hypot(vx,vy)/radius
      if(t>=1)continue
      const amount=(1-t*t)**2*strength*(1-this.protection(x,y))
      const index=((y-top)*cols+x-left)*2
      this.displacement(px,py,d)
      const previousX=d.x,previousY=d.y
      let tx=0,ty=0
      if(!amount){d.x=previousX;d.y=previousY}
      else if(mode==='restore'){d.x*=1-amount;d.y*=1-amount}
      else if(mode==='smooth'){
        let meanX=0,meanY=0
        for(let row=-1;row<=1;row++)for(let col=-1;col<=1;col++){
          const weight=(row===0?2:1)*(col===0?2:1)/16
          this.displacement(px+col*STEP,py+row*STEP,d)
          meanX+=d.x*weight;meanY+=d.y*weight
        }
        d.x=previousX+(meanX-previousX)*amount
        d.y=previousY+(meanY-previousY)*amount
      }
      else{
        if(mode==='push'){tx=-motion.x*amount;ty=-motion.y*amount}
        if(mode==='pucker'||mode==='bloat'){
          const factor=(mode==='pucker'?1:-1)*amount*.32
          tx=vx*factor;ty=vy*factor
        }
        if(mode==='twirl'){
          const angle=-amount*.64,s=Math.sin(angle),c=Math.cos(angle)
          tx=vx*c-vy*s-vx;ty=vx*s+vy*c-vy
        }
        this.displacement(px+tx,py+ty,d)
        d.x=clamp(d.x+tx,-MAX_DISPLACEMENT,MAX_DISPLACEMENT)
        d.y=clamp(d.y+ty,-MAX_DISPLACEMENT,MAX_DISPLACEMENT)
      }
      result[index]=d.x;result[index+1]=d.y
      if(Math.abs(d.x-previousX)>.00001||Math.abs(d.y-previousY)>.00001)changed=true
    }
    if(!changed)return
    this.changes++
    for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
      if(Math.hypot(x*STEP-centre.x,y*STEP-centre.y)>=radius)continue
      const index=((y-top)*cols+x-left)*2
      this.put(x,y,result[index],result[index+1])
    }
    for(const key of tileKeys({x:centre.x-radius-STEP,y:centre.y-radius-STEP,w:(radius+STEP)*2,h:(radius+STEP)*2},this.width,this.height))this.affected.add(key)
  }
}

export type LiquifyResult={
  source:Layer;pixels:Tiles;mask?:Tiles;revision:number;selection:Selection|null;maskTarget:boolean;affected:string[]
}
export async function prepareLiquify(doc:PaintDocument,field:LiquifyField,signal?:AbortSignal):Promise<LiquifyResult>{
  const source=doc.layer,selection=doc.selection,maskTarget=doc.maskTarget,revision=doc.contentRevision
  if(!source||!doc.canEdit(source,maskTarget))throw Error('Select an unlocked layer or mask to liquify.')
  if(field.width!==doc.width||field.height!==doc.height)throw Error('The canvas size changed. Start Liquify again.')
  const affected=[...field.affected]
  if(affected.length>384)throw Error('Liquify covers more than 384 tiles. Apply the current warp before editing more areas.')
  const originalPixels=source.pixels,originalMask=source.mask
  const masks=new Map<string,HTMLCanvasElement>()
  if(selection)for(const key of affected){
    const mask=selectionTile(selection,key)
    if(mask)masks.set(key,mask)
  }
  const keys=selection?[...masks.keys()]:affected
  const toSource=()=> (x:number,y:number,out:Corner)=>{
    field.displacement(x,y,out)
    out.x+=x;out.y+=y
    return true
  }
  async function render(tiles:Tiles,alphaOnly=false,lockAlpha=false){
    const output=await resampleTiles(tiles,doc,doc,toSource,keys,'bilinear',alphaOnly,undefined,signal)
    const result=new Map(tiles)
    for(const key of keys){
      if(signal?.aborted)throw new DOMException('Liquify cancelled.','AbortError')
      const previous=tiles.get(key),next=output.get(key)
      if(!selection&&!lockAlpha){
        if(next)result.set(key,next);else result.delete(key)
        continue
      }
      if(lockAlpha&&!previous){result.delete(key);continue}
      const coverage=masks.get(key)
      const tile=next??surface(),ctx=context(tile)
      if(alphaOnly&&!next){ctx.fillStyle='#fff';ctx.fillRect(0,0,TILE,TILE)}
      if(coverage){
        ctx.globalCompositeOperation='destination-in';ctx.drawImage(coverage,0,0)
        ctx.globalCompositeOperation='source-over'
        if(previous||alphaOnly){
          const remaining=previous?copy(previous):surface(),remain=context(remaining)
          if(!previous){remain.fillStyle='#fff';remain.fillRect(0,0,TILE,TILE)}
          remain.globalCompositeOperation='destination-out';remain.drawImage(coverage,0,0)
          ctx.globalCompositeOperation='lighter';ctx.drawImage(remaining,0,0);ctx.globalCompositeOperation='source-over'
        }
      }
      if(lockAlpha&&previous){
        const adjusted=ctx.getImageData(0,0,TILE,TILE),original=context(previous).getImageData(0,0,TILE,TILE)
        for(let i=3;i<adjusted.data.length;i+=4)adjusted.data[i]=original.data[i]
        ctx.putImageData(adjusted,0,0)
      }
      result.set(key,tile)
    }
    return result
  }
  const pixels=maskTarget?originalPixels:await render(originalPixels,false,source.alphaLocked)
  const mask=originalMask&&(maskTarget||(!selection&&!source.alphaLocked)?await render(originalMask,true):originalMask)
  if(signal?.aborted)throw new DOMException('Liquify cancelled.','AbortError')
  if(doc.layer!==source||doc.selection!==selection||doc.maskTarget!==maskTarget||doc.contentRevision!==revision||
    source.pixels!==originalPixels||source.mask!==originalMask)throw Error('The layer changed. Start Liquify again.')
  return {source,pixels,mask,revision,selection,maskTarget,affected}
}

export function liquifyScene(doc:PaintDocument,result:LiquifyResult){
  const scene=new PaintDocument(doc.name,doc.width,doc.height,doc.dpi)
  scene.layers=doc.layers.map(layer=>layer===result.source?{...layer,pixels:result.pixels,mask:result.mask}:layer)
  return scene
}

export function applyLiquify(doc:PaintDocument,result:LiquifyResult){
  if(doc.layer!==result.source||doc.selection!==result.selection||doc.maskTarget!==result.maskTarget||doc.contentRevision!==result.revision)
    throw Error('The layer changed. Start Liquify again.')
  if(!result.affected.length)return
  const {source,pixels,mask}=result,previous={pixels:source.pixels,mask:source.mask}
  const apply=()=>{Object.assign(source,{pixels,mask})}
  apply();doc.commit({name:'Liquify',redo:apply,undo:()=>{Object.assign(source,previous)}},result.affected)
}
