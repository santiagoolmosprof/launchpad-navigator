import {selectionTile,type Selection} from './selection'
import {TILE,context,coords,surface,tileKeys,type PaintDocument,type Tiles} from './document'
export type Brush = {name:string; category:string; hardness:number; spacing:number; flow:number; shape:number; grain:number; tip?:'round'|'chisel'|'square'|'spray'; angle?:number; pressureSize?:number; pressureFlow?:number; scatter?:number; taper?:number}
export const BRUSHES:Brush[]=[
  {name:'Studio Pen',category:'Inking',hardness:1,spacing:.075,flow:1,shape:1,grain:0},
  {name:'Soft Round',category:'Airbrush',hardness:.08,spacing:.08,flow:.14,shape:1,grain:0,pressureFlow:1,taper:.5},
  {name:'Graphite Pencil',category:'Sketching',hardness:.75,spacing:.14,flow:.8,shape:.65,grain:.72,pressureFlow:.85,scatter:.08},
  {name:'Dry Gouache',category:'Painting',hardness:.7,spacing:.18,flow:.62,shape:.65,grain:.43,scatter:.17},
  {name:'Flat Bristle',category:'Painting',hardness:.86,spacing:.11,flow:.83,shape:.3,grain:.35,angle:-.3,scatter:.09},
  {name:'Technical Pen',category:'Inking',hardness:1,spacing:.08,flow:1,shape:1,grain:0,pressureSize:0,taper:.35},
  {name:'Chisel Marker',category:'Markers',hardness:1,spacing:.035,flow:1,shape:.38,grain:0,tip:'chisel',angle:-.7,pressureSize:.35,taper:.3},
  {name:'Pastel Chalk',category:'Dry Media',hardness:.76,spacing:.15,flow:.56,shape:.82,grain:.8,tip:'chisel',angle:.28,scatter:.3,pressureFlow:.65},
  {name:'Watercolour Wash',category:'Painting',hardness:.34,spacing:.09,flow:.095,shape:.86,grain:.22,scatter:.16,pressureFlow:.85},
  {name:'Spray Paint',category:'Effects',hardness:1,spacing:.065,flow:.2,shape:1,grain:0,tip:'spray',scatter:.12,pressureFlow:.45,taper:.25},
  {name:'Pixel Block',category:'Pixel Art',hardness:1,spacing:.07,flow:1,shape:1,grain:0,tip:'square',pressureSize:0,taper:0}
]
export type Symmetry='none'|'vertical'|'horizontal'|'both'|'radial'
export type Point={x:number;y:number;pressure:number;angle?:number;t?:number}
const TIP_SIZE=192
const tips=new WeakMap<Brush,Map<string,HTMLCanvasElement>>()
function brushTip(brush:Brush,color:string,variant=0,grainScale=1){
  const key=color+':'+variant+':'+grainScale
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
        ctx.globalAlpha=brush.grain*grainScale*(.25+(i*11%13)/18)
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
/** Opciones de dinámica que usa la interfaz: afinado de las puntas y textura de papel fija en el lienzo. */
export type StrokeDynamics={taper?:boolean;paperGrain?:boolean}
type PathPoint=Point&{t?:number}
const grains=new Map<number,HTMLCanvasElement>()
/** Textura de papel de 512 px que se repite sin costuras, fija en el lienzo como el grano de Procreate. */
function paperGrain(strength:number){
  const level=Math.round(strength*20)/20
  const cached=grains.get(level)
  if(cached)return cached
  const size=512,canvas=surface(size,size),ctx=context(canvas),image=ctx.createImageData(size,size)
  const field=new Float32Array(size*size)
  let seed=0x9e3779b1
  const random=()=>{seed=(Math.imul(seed^seed>>>15,0x2c1b3c6d)+0x6d2b79f5)>>>0;return seed/4294967296}
  for(const [cell,weight] of [[32,.1],[16,.16],[8,.24],[4,.28],[2,.22]] as const){
    const n=size/cell,lattice=Float32Array.from({length:n*n},random)
    for(let y=0;y<size;y++){
      const gy=y/cell,y0=Math.floor(gy),fy=gy-y0,sy=fy*fy*(3-2*fy),r0=(y0%n)*n,r1=((y0+1)%n)*n
      for(let x=0;x<size;x++){
        const gx=x/cell,x0=Math.floor(gx),fx=gx-x0,sx=fx*fx*(3-2*fx),c0=x0%n,c1=(x0+1)%n
        const top=lattice[r0+c0]+(lattice[r0+c1]-lattice[r0+c0])*sx,bottom=lattice[r1+c0]+(lattice[r1+c1]-lattice[r1+c0])*sx
        field[y*size+x]+=(top+(bottom-top)*sy)*weight
      }
    }
  }
  for(let i=0;i<field.length;i++){
    const tooth=Math.min(1,Math.max(0,(field[i]-.34)/.3))
    image.data[i*4+3]=Math.round(255*(1-level*(1-tooth*tooth*(3-2*tooth))))
  }
  ctx.putImageData(image,0,0)
  grains.set(level,canvas)
  return canvas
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
  /** Recorrido ya filtrado; se vuelve a pintar entero al levantar para afinar el final. */
  private path:PathPoint[]=[]
  private rendered=0
  private travelled=0
  private endLength:number|null=null
  private spring:{x:number;y:number;vx:number;vy:number;t:number}|null=null
  private raw:PathPoint|null=null
  private pen=false
  constructor(private doc:PaintDocument,private brush:Brush,private size:number,private opacity:number,private color:string,private erase:boolean,private symmetry:Symmetry='none',private smoothing=0,private flow=1,radialCopies=6,private dynamics:StrokeDynamics={}){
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
    const grain=this.grainOnPaper()
    this.tip=hardRound(brush)?null:brushTip(brush,this.color,0,grain?.35:1)
    this.continuous=!this.tip&&brush.flow===1&&!brush.pressureFlow
    if(brush.tip==='spray')this.sprayTips=Array.from({length:8},(_,index)=>brushTip(brush,this.color,index))
  }
  private grainOnPaper(){return Boolean(this.dynamics.paperGrain&&this.brush.grain&&this.brush.tip!=='square')}
  add(points:Point[],settle=false){
    if(!this.tiles||this.flow===0||this.opacity===0)return
    this.path.push(...this.filter(points,settle))
    const changed=new Set<string>()
    this.render(changed)
    this.rebuild(changed)
    if(changed.size)this.doc.paintUpdate(changed)
  }
  /**
   * StreamLine: la punta sigue al lápiz como una masa unida por un muelle con amortiguación crítica.
   * Da inercia y curvas limpias sin rebotes; al levantar, la punta alcanza al lápiz siguiendo su impulso.
   */
  private filter(points:Point[],settle:boolean){
    const out:PathPoint[]=[],amount=Math.max(0,Math.min(1,this.smoothing))
    for(const input of points as PathPoint[]){
      if(input.pressure<1)this.pen=true
      const time=input.t??(this.raw?.t??0)+1000/120
      const previous=this.raw
      this.raw={...input,t:time}
      if(!this.spring){this.spring={x:input.x,y:input.y,vx:0,vy:0,t:time};out.push({...input,t:time});continue}
      if(amount<.01){this.spring.x=input.x;this.spring.y=input.y;this.spring.t=time;out.push({...input,t:time});continue}
      const dt=Math.max(1,Math.min(48,time-this.spring.t))
      const speed=previous?Math.hypot(input.x-previous.x,input.y-previous.y)/dt:0
      this.integrate(this.raw,dt,amount,speed,out)
      this.spring.t=time
    }
    if(settle&&this.spring&&this.raw&&amount>=.01){
      const target=this.raw
      for(let i=0;i<160;i++){
        this.integrate(target,6,amount,0,out)
        const s=this.spring
        if(Math.hypot(target.x-s.x,target.y-s.y)<.4&&Math.hypot(s.vx,s.vy)<.02)break
      }
      out.push({...target})
    }
    return out
  }
  private integrate(target:PathPoint,dt:number,amount:number,speed:number,out:PathPoint[]){
    const s=this.spring!
    // Más StreamLine baja la frecuencia del muelle; la velocidad la sube para que los trazos rápidos no se retrasen.
    const hz=3.2+30*(1-amount)**2+Math.min(14,speed*5),omega=Math.PI*2*hz
    const steps=Math.ceil(dt/4),h=dt/steps/1000
    for(let i=0;i<steps;i++){
      const ax=omega*omega*(target.x-s.x)-2*omega*s.vx,ay=omega*omega*(target.y-s.y)-2*omega*s.vy
      s.vx+=ax*h;s.vy+=ay*h
      s.x+=s.vx*h;s.y+=s.vy*h
    }
    out.push({...target,x:s.x,y:s.y})
  }
  private render(changed:Set<string>){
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
    const deposit=(point:Point&{d?:number})=>{
      const diameter=this.diameter(point.pressure,point.d??this.travelled),seed=++this.count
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
    const symmetries=<P extends Point>(a:P,b:P,draw:(a:P,b:P)=>void)=>{
      draw(a,b)
      if(this.rotations.length){
        const cx=this.doc.width/2,cy=this.doc.height/2
        if(Math.hypot(a.x-cx,a.y-cy)<.005&&Math.hypot(b.x-cx,b.y-cy)<.005)return
        for(const {angle,cos,sin} of this.rotations){
          const rotate=(p:P):P=>({...p,x:cx+(p.x-cx)*cos-(p.y-cy)*sin,
            y:cy+(p.x-cx)*sin+(p.y-cy)*cos,angle:(p.angle??0)+angle})
          draw(rotate(a),rotate(b))
        }
        return
      }
      const vertical=(this.symmetry==='vertical'||this.symmetry==='both')&&(Math.abs(this.doc.width-a.x*2)>.01||Math.abs(this.doc.width-b.x*2)>.01)
      const horizontal=(this.symmetry==='horizontal'||this.symmetry==='both')&&(Math.abs(this.doc.height-a.y*2)>.01||Math.abs(this.doc.height-b.y*2)>.01)
      const mirror=(p:P,x:boolean,y:boolean):P=>({...p,x:x?this.doc.width-p.x:p.x,y:y?this.doc.height-p.y:p.y,angle:(x?Math.PI:0)+(x!==y?-1:1)*(p.angle??0)})
      if(vertical)draw(mirror(a,true,false),mirror(b,true,false))
      if(horizontal)draw(mirror(a,false,true),mirror(b,false,true))
      if(vertical&&horizontal)draw(mirror(a,true,true),mirror(b,true,true))
    }
    const mark=(point:Point&{d:number})=>symmetries(point,point,deposit)
    const sweep=(a:Point&{d:number},b:Point&{d:number})=>symmetries(a,b,(p,q)=>{
      const r1=this.diameter(p.pressure,p.d)/2,r2=this.diameter(q.pressure,q.d)/2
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
      const start=this.travelled
      this.travelled+=distance
      if(this.continuous){sweep({...a,d:start},{...b,d:start+distance});return}
      let offset=this.untilNext
      const rotation=((b.angle??0)-(a.angle??0)+Math.PI*3)%(Math.PI*2)-Math.PI
      while(offset<=distance){
        const t=offset/distance,pressure=a.pressure+(b.pressure-a.pressure)*t
        mark({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,pressure,angle:(a.angle??0)+rotation*t,d:start+offset})
        offset+=this.spacing(pressure,start+offset)
      }
      this.untilNext=offset-distance
    }
    for(;this.rendered<this.path.length;this.rendered++){
      const input=this.path[this.rendered]
      const previous=this.last
      if(!previous){
        this.last=input;mark({...input,d:0});this.untilNext=this.spacing(input.pressure,0)
        continue
      }
      const point={...input}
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
  }
  private rebuild(changed:Iterable<string>){
    const tiles=this.tiles!,grain=this.grainOnPaper()?paperGrain(this.brush.grain):null
    for(const key of changed){
      const next=context(tiles.get(key)!),before=this.before.get(key)
      next.clearRect(0,0,TILE,TILE)
      if(before)next.drawImage(before,0,0)
      else if(this.maskTarget){next.fillStyle='#fff';next.fillRect(0,0,TILE,TILE)}
      let marks=this.marks.get(key)!
      const complex=this.selection&&'mask' in this.selection
      if(complex||grain){
        const masked=this.maskedMarks??=surface(),ctx=context(masked)
        ctx.clearRect(0,0,TILE,TILE);ctx.drawImage(marks,0,0)
        ctx.globalCompositeOperation='destination-in'
        if(complex){
          let coverage=this.coverage.get(key)
          if(!coverage){coverage=selectionTile(this.selection!,key);if(coverage)this.coverage.set(key,coverage)}
          if(coverage)ctx.drawImage(coverage,0,0)
          else ctx.clearRect(0,0,TILE,TILE)
        }
        if(grain){
          const [tx,ty]=coords(key)
          ctx.drawImage(grain,-(tx&1)*TILE,-(ty&1)*TILE)
        }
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
  }
  /** Afinado de inicio y final: el trazo nace y muere en punta, como con presión en Procreate. */
  private taper(distance:number){
    const strength=this.dynamics.taper?this.brush.taper??.85:0
    if(!strength||this.brush.tip==='square')return 1
    let span=Math.max(10,Math.min(220,this.size*1.7))
    if(this.endLength!==null){
      if(this.endLength<3)return 1
      span=Math.min(span,this.endLength*.45)
    }
    const ease=(x:number)=>{const v=Math.max(0,Math.min(1,x));return v*(2-v)}
    let k=ease(distance/span)
    if(this.endLength!==null)k=Math.min(k,ease((this.endLength-distance)/span))
    const floor=this.pen?.55:.1
    return 1-strength*(1-(floor+(1-floor)*k))
  }
  private diameter(pressure:number,distance=0){
    return Math.max(1,this.size*(1-(this.brush.pressureSize??.82)*(1-pressure))*this.taper(distance))
  }
  private spacingRatio(){
    if(this.brush.tip==='spray')return .65
    if(this.brush.grain||this.brush.hardness<1)return .72
    return 1
  }
  private spacing(pressure:number,distance=0){
    const space=this.diameter(pressure,distance)*this.brush.spacing*this.spacingRatio()
    if(this.brush.tip==='chisel'&&!this.brush.grain)return Math.max(.23,Math.min(1,space))
    return Math.max(this.tip?.width===1?.4:.23,space)
  }
  finish(){
    if(!this.tiles || !this.before.size)return
    // Al levantar se repinta el recorrido sabiendo su longitud, para afinar también el final.
    if(this.dynamics.taper&&(this.brush.taper??.85)>0&&this.brush.tip!=='square'&&this.path.length>1){
      this.endLength=this.travelled
      for(const marks of this.marks.values())context(marks).clearRect(0,0,TILE,TILE)
      this.last=null;this.tangent=null;this.untilNext=0;this.count=0;this.travelled=0;this.rendered=0
      const changed=new Set<string>(this.marks.keys())
      this.render(changed)
      this.rebuild(changed)
    }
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
