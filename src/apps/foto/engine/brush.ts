import {selectionTile,type Selection} from './selection'
import {TILE,context,coords,surface,tileKeys,type PaintDocument,type Tiles} from './document'
export type Brush = {name:string; category:string; hardness:number; spacing:number; flow:number; shape:number; grain:number; tip?:'round'|'chisel'|'square'|'spray'; angle?:number; pressureSize?:number; pressureFlow?:number; scatter?:number}
export const BRUSHES:Brush[]=[
  {name:'Studio Pen',category:'Inking',hardness:1,spacing:.075,flow:1,shape:1,grain:0},
  {name:'Soft Round',category:'Airbrush',hardness:.08,spacing:.08,flow:.14,shape:1,grain:0,pressureFlow:1},
  {name:'Graphite Pencil',category:'Sketching',hardness:.75,spacing:.14,flow:.8,shape:.65,grain:.72,pressureFlow:.85,scatter:.08},
  {name:'Dry Gouache',category:'Painting',hardness:.7,spacing:.18,flow:.62,shape:.65,grain:.43,scatter:.17},
  {name:'Flat Bristle',category:'Painting',hardness:.86,spacing:.11,flow:.83,shape:.3,grain:.35,angle:-.3,scatter:.09},
  {name:'Technical Pen',category:'Inking',hardness:1,spacing:.08,flow:1,shape:1,grain:0,pressureSize:0},
  {name:'Chisel Marker',category:'Markers',hardness:1,spacing:.035,flow:1,shape:.38,grain:0,tip:'chisel',angle:-.7,pressureSize:.35},
  {name:'Pastel Chalk',category:'Dry Media',hardness:.76,spacing:.15,flow:.56,shape:.82,grain:.8,tip:'chisel',angle:.28,scatter:.3,pressureFlow:.65},
  {name:'Watercolour Wash',category:'Painting',hardness:.34,spacing:.09,flow:.095,shape:.86,grain:.22,scatter:.16,pressureFlow:.85},
  {name:'Spray Paint',category:'Effects',hardness:1,spacing:.065,flow:.2,shape:1,grain:0,tip:'spray',scatter:.12,pressureFlow:.45},
  {name:'Pixel Block',category:'Pixel Art',hardness:1,spacing:.07,flow:1,shape:1,grain:0,tip:'square',pressureSize:0}
]
export type Symmetry='none'|'vertical'|'horizontal'|'both'|'radial'
export type Point={x:number;y:number;pressure:number;angle?:number}
const TIP_SIZE=192
const tips=new WeakMap<Brush,Map<string,HTMLCanvasElement>>()
function brushTip(brush:Brush,color:string,variant=0){
  const key=color+':'+variant
  let palette=tips.get(brush)
  if(!palette){palette=new Map();tips.set(brush,palette)}
  const cached=palette.get(key)
  if(cached)return cached
  const square=brush.tip==='square'
  const canvas=surface(square?1:TIP_SIZE,square?1:TIP_SIZE),ctx=context(canvas),radius=TIP_SIZE/2-2
  ctx.fillStyle=color
  if(square)ctx.fillRect(0,0,1,1)
  else {
    ctx.translate(TIP_SIZE/2,TIP_SIZE/2);ctx.scale(1,brush.shape)
    if(brush.hardness<1){
      const gradient=ctx.createRadialGradient(0,0,radius*brush.hardness,0,0,radius)
      gradient.addColorStop(0,color);gradient.addColorStop(1,color+'00');ctx.fillStyle=gradient
    }
    if(brush.tip==='spray'){
      let seed=0x40b1a21+variant*0x85e17
      const random=()=>{
        seed=(Math.imul(seed,1664525)+1013904223)>>>0
        return seed/4294967296
      }
      for(let i=0;i<660;i++){
        const angle=random()*Math.PI*2,distance=radius*Math.sqrt(random())
        const dot=.65+random()*1.7
        ctx.globalAlpha=(.45+random()*.55)*(1-distance/radius)**1.35
        ctx.beginPath();ctx.arc(Math.cos(angle)*distance,Math.sin(angle)*distance,dot/2,0,Math.PI*2);ctx.fill()
      }
    }else if(brush.tip==='chisel'){
      ctx.beginPath();ctx.roundRect(-radius*.85,-radius*.55,radius*1.7,radius*1.1,radius*.14);ctx.fill()
    }else{
      ctx.beginPath();ctx.arc(0,0,radius,0,Math.PI*2);ctx.fill()
    }
    if(brush.grain){
      ctx.globalCompositeOperation='destination-out'
      const count=140
      for(let i=0;i<count;i++){
        const angle=i*2.399963,distance=radius*Math.sqrt((i+.5)/count)
        const size=1.1+(i*17%11)*.38
        ctx.globalAlpha=brush.grain*(.25+(i*11%13)/18)
        ctx.fillRect(Math.cos(angle)*distance,Math.sin(angle)*distance,size,size*.8)
      }
    }
  }
  palette.set(key,canvas)
  if(palette.size>(brush.tip==='spray'?16:6))palette.delete(palette.keys().next().value!)
  return canvas
}
function hardRound(brush:Brush){
  return brush.hardness===1&&brush.shape===1&&!brush.grain&&(!brush.tip||brush.tip==='round')
}
function drawTip(ctx:CanvasRenderingContext2D,tip:HTMLCanvasElement|null,x:number,y:number,diameter:number,angle:number){
  if(!tip){
    ctx.beginPath();ctx.arc(x,y,diameter/2,0,Math.PI*2);ctx.fill()
    return
  }
  if(tip.width===1){
    const size=Math.max(1,Math.round(diameter))
    ctx.fillRect(Math.floor(x-size/2+.5),Math.floor(y-size/2+.5),size,size)
    return
  }
  const span=diameter*TIP_SIZE/(TIP_SIZE-4)
  if(angle===0){ctx.drawImage(tip,x-span/2,y-span/2,span,span);return}
  ctx.save();ctx.translate(x,y);ctx.rotate(angle)
  ctx.drawImage(tip,-span/2,-span/2,span,span);ctx.restore()
}
export function stamp(ctx:CanvasRenderingContext2D,p:Point,diameter:number,brush:Brush,color:string){
  ctx.fillStyle=color
  drawTip(ctx,hardRound(brush)?null:brushTip(brush,color),p.x,p.y,diameter,(p.angle??0)+(brush.angle??0))
}
function ellipseSweep(ctx:CanvasRenderingContext2D,a:Point,b:Point,r1:number,r2:number){
  const dx=b.x-a.x,dy=b.y-a.y,distance=Math.hypot(dx,dy)
  ctx.beginPath()
  ctx.moveTo(a.x+r1,a.y);ctx.arc(a.x,a.y,r1,0,Math.PI*2)
  ctx.moveTo(b.x+r2,b.y);ctx.arc(b.x,b.y,r2,0,Math.PI*2)
  if(distance>Math.abs(r2-r1)){
    const ux=dx/distance,uy=dy/distance,shift=(r1-r2)/distance
    const width=Math.sqrt(Math.max(0,1-shift*shift))
    const lx=ux*shift+uy*width,ly=uy*shift-ux*width
    const rx=ux*shift-uy*width,ry=uy*shift+ux*width
    ctx.moveTo(a.x+lx*r1,a.y+ly*r1)
    ctx.lineTo(b.x+lx*r2,b.y+ly*r2)
    ctx.lineTo(b.x+rx*r2,b.y+ry*r2)
    ctx.lineTo(a.x+rx*r1,a.y+ry*r1);ctx.closePath()
  }
  ctx.fill()
}
export class Stroke {
  private before=new Map<string,HTMLCanvasElement|undefined>()
  private marks:Tiles=new Map()
  private last:Point|null=null
  private untilNext=0
  private tangent:{x:number;y:number;length:number}|null=null
  private count=0
  private tip:HTMLCanvasElement|null
  private sprayTips:HTMLCanvasElement[]|undefined
  private continuous:boolean
  private maskTarget:boolean
  private tiles:Tiles|undefined
  private alphaLocked:boolean
  private selection:Selection|null
  private coverage=new Map<string,HTMLCanvasElement>()
  private maskedMarks:HTMLCanvasElement|undefined
  private maskValue:number|null=null
  private readonly rotations:{angle:number;cos:number;sin:number}[]
  constructor(private doc:PaintDocument,private brush:Brush,private size:number,private opacity:number,private color:string,private erase:boolean,private symmetry:Symmetry='none',private smoothing=0,private flow=1,radialCopies=6){
    const copies=Math.max(2,Math.min(12,Math.round(radialCopies)))
    this.rotations=symmetry==='radial'?Array.from({length:copies-1},(_,index)=>{
      const angle=(index+1)*Math.PI*2/copies
      return {angle,cos:Math.cos(angle),sin:Math.sin(angle)}
    }):[]
    this.maskTarget=doc.maskTarget
    this.selection=doc.selection
    const layer=doc.layer
    this.alphaLocked=Boolean(layer?.alphaLocked&&!doc.maskTarget)
    if(doc.canEdit(layer,doc.maskTarget)&&layer&&!(this.alphaLocked&&erase))this.tiles=doc.maskTarget?layer.mask:layer.pixels
    if(doc.maskTarget){
      const rgb=color.slice(1).match(/../g)?.map(v=>parseInt(v,16))??[0,0,0]
      this.maskValue=erase?0:(rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722)/255
      this.color='#ffffff'
    }
    this.tip=hardRound(brush)?null:brushTip(brush,this.color)
    this.continuous=!this.tip&&brush.flow===1&&!brush.pressureFlow
    if(brush.tip==='spray')this.sprayTips=Array.from({length:8},(_,index)=>brushTip(brush,this.color,index))
  }
  add(points:Point[],settle=false){
    if(!this.tiles||this.flow===0||this.opacity===0)return
    const changed=new Set<string>()
    const paint=(bounds:{x:number;y:number;w:number;h:number},alpha:number,draw:(ctx:CanvasRenderingContext2D,x:number,y:number)=>void,intersects?:(x:number,y:number)=>boolean)=>{
      if(alpha<=0)return
      for(const key of tileKeys(bounds,this.doc.width,this.doc.height)){
        const rect=this.selection
        if(rect&&(rect.x>=bounds.x+bounds.w||rect.x+rect.w<=bounds.x||rect.y>=bounds.y+bounds.h||rect.y+rect.h<=bounds.y))continue
        if(rect&&'mask' in rect&&!rect.inverted&&!rect.mask.has(key))continue
        const [tx,ty]=coords(key),x=tx*TILE,y=ty*TILE
        if(intersects&&!intersects(x,y))continue
        let marks=this.marks.get(key)
        if(!marks){
          if(this.alphaLocked&&!this.tiles!.has(key))continue
          marks=surface();this.marks.set(key,marks);this.before.set(key,this.tiles!.get(key));this.tiles!.set(key,surface())
          const ctx=context(marks)
          ctx.beginPath();ctx.rect(-x,-y,this.doc.width,this.doc.height);ctx.clip()
          if(rect&&!('mask' in rect)){ctx.beginPath();ctx.rect(rect.x-x,rect.y-y,rect.w,rect.h);ctx.clip()}
          ctx.fillStyle=this.color
        }
        const ctx=context(marks)
        ctx.globalAlpha=alpha
        draw(ctx,x,y)
        changed.add(key)
      }
    }
    const deposit=(point:Point)=>{
      const diameter=this.diameter(point.pressure),seed=++this.count
      const scatter=this.brush.scatter??0
      const noise=(n:number)=>((Math.imul(seed,n)>>>8)%127)/126-.5
      const px=point.x+noise(73243)*diameter*scatter,py=point.y+noise(15667)*diameter*scatter
      const angle=(this.brush.shape===1&&!scatter?0:point.angle??0)+(this.brush.angle??0)+noise(53479)*scatter
      const half=this.tip?diameter*.52+1:diameter/2+.5
      const flow=this.brush.flow*this.flow*(1-(this.brush.pressureFlow??0)*(1-point.pressure))
      // Distribute the same deposition over more overlapping stamps on soft and textured tips.
      const laid=this.continuous?1:1-Math.pow(1-flow,this.spacingRatio())
      const tip=this.sprayTips?.[(seed*13+(seed>>>3))%8]??this.tip
      paint({x:px-half,y:py-half,w:half*2,h:half*2},laid,(ctx,x,y)=>drawTip(ctx,tip,px-x,py-y,diameter,angle))
    }
    const symmetries=(a:Point,b:Point,draw:(a:Point,b:Point)=>void)=>{
      draw(a,b)
      if(this.rotations.length){
        const cx=this.doc.width/2,cy=this.doc.height/2
        if(Math.hypot(a.x-cx,a.y-cy)<.005&&Math.hypot(b.x-cx,b.y-cy)<.005)return
        for(const {angle,cos,sin} of this.rotations){
          const rotate=(p:Point)=>({...p,x:cx+(p.x-cx)*cos-(p.y-cy)*sin,
            y:cy+(p.x-cx)*sin+(p.y-cy)*cos,angle:(p.angle??0)+angle})
          draw(rotate(a),rotate(b))
        }
        return
      }
      const vertical=(this.symmetry==='vertical'||this.symmetry==='both')&&(Math.abs(this.doc.width-a.x*2)>.01||Math.abs(this.doc.width-b.x*2)>.01)
      const horizontal=(this.symmetry==='horizontal'||this.symmetry==='both')&&(Math.abs(this.doc.height-a.y*2)>.01||Math.abs(this.doc.height-b.y*2)>.01)
      const mirror=(p:Point,x:boolean,y:boolean)=>({...p,x:x?this.doc.width-p.x:p.x,y:y?this.doc.height-p.y:p.y,angle:(x?Math.PI:0)+(x!==y?-1:1)*(p.angle??0)})
      if(vertical)draw(mirror(a,true,false),mirror(b,true,false))
      if(horizontal)draw(mirror(a,false,true),mirror(b,false,true))
      if(vertical&&horizontal)draw(mirror(a,true,true),mirror(b,true,true))
    }
    const mark=(point:Point)=>symmetries(point,point,deposit)
    const sweep=(a:Point,b:Point)=>symmetries(a,b,(p,q)=>{
      const r1=this.diameter(p.pressure)/2,r2=this.diameter(q.pressure)/2
      const x=Math.min(p.x-r1,q.x-r2)-.5,y=Math.min(p.y-r1,q.y-r2)-.5
      const w=Math.max(p.x+r1,q.x+r2)+.5-x,h=Math.max(p.y+r1,q.y+r2)+.5-y
      const dx=q.x-p.x,dy=q.y-p.y,lengthSquared=dx*dx+dy*dy
      const rangeSquared=(Math.max(r1,r2)+Math.SQRT2*TILE/2+1)**2
      paint({x,y,w,h},1,(ctx,tx,ty)=>ellipseSweep(ctx,{...p,x:p.x-tx,y:p.y-ty},{...q,x:q.x-tx,y:q.y-ty},r1,r2),(tx,ty)=>{
        const cx=tx+TILE/2-p.x,cy=ty+TILE/2-p.y
        const t=lengthSquared?Math.max(0,Math.min(1,(cx*dx+cy*dy)/lengthSquared)):0
        return (cx-dx*t)**2+(cy-dy*t)**2<=rangeSquared
      })
    })
    const segment=(a:Point,b:Point)=>{
      const distance=Math.hypot(b.x-a.x,b.y-a.y)
      if(!distance)return
      if(this.continuous){sweep(a,b);return}
      let offset=this.untilNext
      const rotation=((b.angle??0)-(a.angle??0)+Math.PI*3)%(Math.PI*2)-Math.PI
      while(offset<=distance){
        const t=offset/distance,pressure=a.pressure+(b.pressure-a.pressure)*t
        mark({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,pressure,angle:(a.angle??0)+rotation*t})
        offset+=this.spacing(pressure)
      }
      this.untilNext=offset-distance
    }
    for(const input of points){
      const previous=this.last
      if(!previous){
        this.last=input;mark(input);this.untilNext=this.spacing(input.pressure)
        continue
      }
      const weight=settle?1:1-this.smoothing*.8
      const point={...input,x:previous.x+(input.x-previous.x)*weight,y:previous.y+(input.y-previous.y)*weight}
      const dx=point.x-previous.x,dy=point.y-previous.y,length=Math.hypot(dx,dy)
      if(length<.0001)continue
      if(this.brush.tip!=='square'&&input.pressure!==previous.pressure){
        const pressureDistance=Math.max(2,Math.min(18,this.size*.14))
        point.pressure=previous.pressure+(input.pressure-previous.pressure)*(-Math.expm1(-length/pressureDistance))
      }
      const next={x:dx/length,y:dy/length,length}
      const prior=this.tangent
      const alignment=prior?prior.x*next.x+prior.y*next.y:1
      if(!prior||alignment<-.1||alignment>.9995||length<1||this.tip?.width===1){
        segment(previous,point)
      }else{
        // A causal cubic keeps the previous tangent without buffering future input.
        const handle=Math.min(length,prior.length)/3*(.55+this.smoothing*.45)
        const ax=previous.x+prior.x*handle,ay=previous.y+prior.y*handle
        const bx=point.x-next.x*length/3,by=point.y-next.y*length/3
        const pieces=Math.max(2,Math.min(24,Math.ceil(length/4)))
        let start=previous
        const deltaAngle=((point.angle??0)-(previous.angle??0)+Math.PI*3)%(Math.PI*2)-Math.PI
        for(let i=1;i<=pieces;i++){
          const t=i/pieces,u=1-t
          const end={x:u*u*u*previous.x+3*u*u*t*ax+3*u*t*t*bx+t*t*t*point.x,
            y:u*u*u*previous.y+3*u*u*t*ay+3*u*t*t*by+t*t*t*point.y,
            pressure:previous.pressure+(point.pressure-previous.pressure)*t,angle:(previous.angle??0)+deltaAngle*t}
          segment(start,end);start=end
        }
      }
      this.tangent=next
      this.last=point
    }
    for(const key of changed){
      const next=context(this.tiles.get(key)!),before=this.before.get(key)
      next.clearRect(0,0,TILE,TILE)
      if(before)next.drawImage(before,0,0)
      else if(this.maskTarget){next.fillStyle='#fff';next.fillRect(0,0,TILE,TILE)}
      let marks=this.marks.get(key)!
      if(this.selection&&'mask' in this.selection){
        const masked=this.maskedMarks??=surface(),ctx=context(masked)
        ctx.clearRect(0,0,TILE,TILE);ctx.drawImage(marks,0,0)
        ctx.globalCompositeOperation='destination-in'
        let coverage=this.coverage.get(key)
        if(!coverage){coverage=selectionTile(this.selection,key);if(coverage)this.coverage.set(key,coverage)}
        if(coverage)ctx.drawImage(coverage,0,0)
        else ctx.clearRect(0,0,TILE,TILE)
        ctx.globalCompositeOperation='source-over'
        marks=masked
      }
      next.globalAlpha=this.opacity*(this.continuous?this.flow:1)
      next.globalCompositeOperation=this.erase||this.maskValue!==null?'destination-out':this.alphaLocked?'source-atop':'source-over'
      next.drawImage(marks,0,0)
      if(this.maskValue){
        next.globalCompositeOperation='lighter'
        next.globalAlpha=this.opacity*this.maskValue*(this.continuous?this.flow:1)
        next.drawImage(marks,0,0)
      }
      next.globalAlpha=1;next.globalCompositeOperation='source-over'
    }
    if(changed.size)this.doc.paintUpdate(changed)
  }
  private diameter(pressure:number){
    return Math.max(1,this.size*(1-(this.brush.pressureSize??.82)*(1-pressure)))
  }
  private spacingRatio(){
    if(this.brush.tip==='spray')return .65
    if(this.brush.grain||this.brush.hardness<1)return .72
    return 1
  }
  private spacing(pressure:number){
    const distance=this.diameter(pressure)*this.brush.spacing*this.spacingRatio()
    if(this.brush.tip==='chisel'&&!this.brush.grain)return Math.max(.23,Math.min(1,distance))
    return Math.max(this.tip?.width===1?.4:.23,distance)
  }
  finish(){
    if(!this.tiles || !this.before.size)return
    const tiles=this.tiles, before=this.before
    const after=new Map([...before.keys()].map(key=>[key,tiles.get(key)!]))
    const apply=(source:Map<string,HTMLCanvasElement|undefined>)=>{
      for(const [key,tile] of source)if(tile)tiles.set(key,tile);else tiles.delete(key)
    }
    this.doc.commit({name:this.maskTarget?'Paint mask':this.erase?'Eraser stroke':'Brush stroke',undo:()=>apply(before),redo:()=>apply(after)},after.keys())
  }
  cancel(){
    if(!this.tiles)return
    for(const [key,tile] of this.before)if(tile)this.tiles.set(key,tile);else this.tiles.delete(key)
    this.doc.paintUpdate(this.before.keys())
  }
}
