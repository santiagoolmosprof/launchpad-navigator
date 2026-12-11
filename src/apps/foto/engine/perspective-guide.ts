export type GuidePoint={x:number;y:number}
export type GuideMode='one'|'two'|'three'|'custom'|'fisheye'|'grid'|'isometric'|'parallel'|'ellipse'
export type PerspectiveGuide={
  mode:GuideMode; visible:boolean; assist:boolean; points:GuidePoint[]
  centre:GuidePoint; horizon:number; radius:number; fov:number; roll:number; density:number; opacity:number; spacing?:number; ellipseRadii?:[number,number]; stretch?:[number,number,number,number]
}
type Vec3={x:number;y:number;z:number}
export const GUIDE_LIMIT=12
export const guideColours=['#59baff','#fb8aa8','#ffc15b','#6cdbab','#bd9bff','#ff936c']
const axes:Vec3[]=[{x:1,y:0,z:0},{x:0,y:1,z:0},{x:0,y:0,z:1}]
export const FISHEYE_CENTRE=4
export const fisheyeLabels=['Right','Left','Down','Up','Lens centre']
const fisheyeAxes=[axes[0],{x:-1,y:0,z:0},axes[1],{x:0,y:-1,z:0},axes[2]]
const modes:GuideMode[]=['one','two','three','custom','fisheye','grid','isometric','parallel','ellipse']
const dot=(a:Vec3,b:Vec3)=>a.x*b.x+a.y*b.y+a.z*b.z
const cross=(a:Vec3,b:Vec3):Vec3=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x})
const unit=(a:Vec3):Vec3|null=>{
  const length=Math.hypot(a.x,a.y,a.z)
  return length>1e-8?{x:a.x/length,y:a.y/length,z:a.z/length}:null
}
const rotate=(x:number,y:number,angle:number)=>({x:x*Math.cos(angle)-y*Math.sin(angle),y:x*Math.sin(angle)+y*Math.cos(angle)})
const decimals=(point:GuidePoint)=>`${point.x.toFixed(2)} ${point.y.toFixed(2)}`
export const isDrawingGrid=(mode:GuideMode)=>mode==='grid'||mode==='isometric'||mode==='parallel'

function gridAngles(guide:PerspectiveGuide){
  const turn=guide.roll*Math.PI/180
  const axes=guide.mode==='parallel'?[0]:guide.mode==='grid'?[0,Math.PI/2]:[Math.PI/6,-Math.PI/6,Math.PI/2]
  return axes.map(angle=>angle+turn)
}

export function guidePreset(mode:GuideMode,width:number,height:number,previous?:PerspectiveGuide):PerspectiveGuide{
  const horizon=height*.46,left={x:width*.09,y:horizon},right={x:width*.91,y:horizon}
  const up={x:width*.5,y:height*.05},low={x:width*.5,y:height*.88}
  const points=mode==='one'?[{x:width*.5,y:horizon}]:mode==='two'?[left,right]:
    mode==='three'?[left,right,up]:mode==='custom'?[left,right,up,low]:[]
  return {mode,visible:true,assist:previous?.assist??false,centre:{x:width/2,y:height/2},
    points,horizon,ellipseRadii:mode==='ellipse'?[Math.max(4,width*.26),Math.max(4,height*.21)]:undefined,
    spacing:isDrawingGrid(mode)?previous?.spacing??48:undefined,radius:Math.max(1,Math.min(width,height)*.47),fov:180,roll:0,
    density:previous?.density??9,opacity:previous?.opacity??.62}
}

export function validGuide(value:unknown):value is PerspectiveGuide{
  if(!value||typeof value!=='object')return false
  const g=value as PerspectiveGuide
  const inRange=(n:number,min:number,max:number)=>Number.isFinite(n)&&n>=min&&n<=max
  const point=(p:GuidePoint)=>p&&inRange(p.x,-1e6,1e6)&&inRange(p.y,-1e6,1e6)
  const count={one:1,two:2,three:3,custom:g.points?.length,fisheye:0,grid:0,isometric:0,parallel:0,ellipse:0}[g.mode]
  return modes.includes(g.mode)&&typeof g.visible==='boolean'&&typeof g.assist==='boolean'&&
    point(g.centre)&&Array.isArray(g.points)&&g.points.length===count&&g.points.length<=GUIDE_LIMIT&&
    (g.mode!=='custom'||g.points.length>=1)&&g.points.every(point)&&inRange(g.horizon,-1e6,1e6)&&
    inRange(g.radius,1,1e6)&&inRange(g.fov,90,240)&&inRange(g.roll,-180,180)&&
    (isDrawingGrid(g.mode)?inRange(g.spacing!,4,8192):g.spacing===undefined)&&
    (g.mode==='ellipse'?Array.isArray(g.ellipseRadii)&&g.ellipseRadii.length===2&&
      g.ellipseRadii.every(radius=>inRange(radius,4,32768)):g.ellipseRadii===undefined)&&
    (g.stretch===undefined||(g.mode==='fisheye'&&Array.isArray(g.stretch)&&g.stretch.length===4&&
      g.stretch.every(scale=>inRange(scale,.25,4))))&&
    Number.isInteger(g.density)&&inRange(g.density,3,24)&&inRange(g.opacity,.1,1)
}

export function ellipseHandles(guide:PerspectiveGuide){
  const [rx,ry]=guide.ellipseRadii!
  const angle=guide.roll*Math.PI/180
  return [{x:0,y:0},rotate(rx,0,angle),rotate(0,ry,angle)]
    .map(({x,y},index)=>({point:{x:x+guide.centre.x,y:y+guide.centre.y},index}))
}

export function moveGuidePoint(guide:PerspectiveGuide,index:number,point:GuidePoint):PerspectiveGuide{
  if(guide.mode==='fisheye'){
    if(index===FISHEYE_CENTRE)return {...guide,centre:point}
    const axis=fisheyeAxes[index]
    if(!axis)return guide
    const local=rotate(point.x-guide.centre.x,point.y-guide.centre.y,-guide.roll*Math.PI/180)
    const stretch:NonNullable<PerspectiveGuide['stretch']>=[...(guide.stretch??[1,1,1,1])]
    stretch[index]=Math.max(.25,Math.min(4,(local.x*axis.x+local.y*axis.y)*guide.fov/(180*guide.radius)))
    return {...guide,stretch}
  }
  if(guide.mode==='ellipse'){
    if(index===0)return {...guide,centre:point}
    const dx=point.x-guide.centre.x,dy=point.y-guide.centre.y
    const radius=(value:number)=>Math.max(4,Math.min(32768,value))
    const [rx,ry]=guide.ellipseRadii!
    if(index===1&&Math.hypot(dx,dy)>1e-6)return {...guide,roll:Math.atan2(dy,dx)*180/Math.PI,ellipseRadii:[radius(Math.hypot(dx,dy)),ry]}
    if(index===2)return {...guide,ellipseRadii:[rx,radius(rotate(dx,dy,-guide.roll*Math.PI/180).y)]}
    return guide
  }
  if(guide.mode==='parallel'&&index===1){
    const dx=point.x-guide.centre.x,dy=point.y-guide.centre.y
    return Math.hypot(dx,dy)>1e-6?{...guide,roll:Math.atan2(dy,dx)*180/Math.PI}:guide
  }
  if(isDrawingGrid(guide.mode))return {...guide,centre:point}
  const onHorizon=guide.mode!=='custom'&&index<2
  return {...guide,horizon:onHorizon?point.y:guide.horizon,points:guide.points.map((current,i)=>
    i===index?point:onHorizon&&i<2?{...current,y:point.y}:current)}
}

export function offsetGuide(guide:PerspectiveGuide,x:number,y:number):PerspectiveGuide{
  const shift=(point:GuidePoint)=>({x:point.x+x,y:point.y+y})
  return {...guide,centre:shift(guide.centre),points:guide.points.map(shift),horizon:guide.horizon+y}
}

function directionScale(guide:PerspectiveGuide,x:number,y:number){
  const stretch=guide.stretch
  if(!stretch)return 1
  const xx=x*x,yy=y*y
  return (stretch[x>=0?0:1]*xx+stretch[y>=0?2:3]*yy)/(xx+yy)
}

export function projectFisheye(guide:PerspectiveGuide,vector:Vec3):GuidePoint|null{
  const planar=Math.hypot(vector.x,vector.y)
  const angle=Math.atan2(planar,vector.z),limit=guide.fov*Math.PI/360
  if(angle>limit+1e-7)return null
  if(planar<1e-8)return vector.z>0?guide.centre:null
  const distance=guide.radius*angle/limit*directionScale(guide,vector.x,vector.y)
  const p=rotate(distance*vector.x/planar,distance*vector.y/planar,guide.roll*Math.PI/180)
  return {x:guide.centre.x+p.x,y:guide.centre.y+p.y}
}

function unproject(guide:PerspectiveGuide,point:GuidePoint,clamp=false):Vec3|null{
  const p=rotate(point.x-guide.centre.x,point.y-guide.centre.y,-guide.roll*Math.PI/180)
  const distance=Math.hypot(p.x,p.y)
  if(distance<1e-8)return {x:0,y:0,z:1}
  const fraction=distance/(guide.radius*directionScale(guide,p.x,p.y))
  if(fraction>1+1e-8&&!clamp)return null
  const angle=Math.min(1,fraction)*guide.fov*Math.PI/360
  return {x:Math.sin(angle)*p.x/distance,y:Math.sin(angle)*p.y/distance,z:Math.cos(angle)}
}

export function fisheyeHandles(guide:PerspectiveGuide){
  return fisheyeAxes.flatMap((axis,index)=>{
    const point=projectFisheye(guide,axis)
    return point?[{index,point}]:[]
  })
}

export function fisheyeVanishingPoints(guide:PerspectiveGuide){
  return fisheyeHandles(guide).map(({point})=>point)
}

export function fisheyeOutline(guide:PerspectiveGuide){
  const limit=guide.fov*Math.PI/360
  return Array.from({length:120},(_,i)=>{
    const angle=i*Math.PI/60
    const point=projectFisheye(guide,{x:Math.cos(angle)*Math.sin(limit),y:Math.sin(angle)*Math.sin(limit),z:Math.cos(limit)})!
    return (i===0?'M':'L')+decimals(point)
  }).join('')+'Z'
}

function fan(point:GuidePoint,width:number,height:number,count:number){
  const reach=2*Math.max(Math.hypot(point.x,point.y),Math.hypot(width-point.x,height-point.y),width,height)
  const inside=point.x>=0&&point.x<=width&&point.y>=0&&point.y<=height
  const centre=Math.atan2(height/2-point.y,width/2-point.x)
  const spread=[[0,0],[width,0],[width,height],[0,height]].map(([x,y])=>{
    const angle=Math.atan2(y-point.y,x-point.x)-centre
    return Math.atan2(Math.sin(angle),Math.cos(angle))
  })
  const min=inside?0:Math.min(...spread),max=inside?Math.PI:Math.max(...spread)
  return Array.from({length:count},(_,index)=>{
    const angle=centre+min+(max-min)*index/(inside?count:count-1)
    const dx=Math.cos(angle)*reach,dy=Math.sin(angle)*reach
    return `M${decimals({x:point.x-(inside?dx:0),y:point.y-(inside?dy:0)})}L${decimals({x:point.x+dx,y:point.y+dy})}`
  }).join('')
}

function regularGridPaths(guide:PerspectiveGuide,width:number,height:number){
  const spacing=guide.spacing??48
  const reach=Math.hypot(width,height)
  const corners=[{x:0,y:0},{x:width,y:0},{x:0,y:height},{x:width,y:height}]
  return gridAngles(guide).map((angle,index)=>{
    const dx=Math.cos(angle),dy=Math.sin(angle)
    const projections=corners.map(({x,y})=>x*-dy+y*dx)
    const origin=guide.centre.x*-dy+guide.centre.y*dx
    // Draw every nth line on dense documents, keeping the visible lines on the same lattice.
    const stride=Math.max(1,Math.ceil(reach/(spacing*192)))
    const step=spacing*stride
    const first=Math.ceil((Math.min(...projections)-origin)/step)
    const last=Math.floor((Math.max(...projections)-origin)/step)
    let path=''
    for(let i=first;i<=last;i++){
      const offset=origin+i*step
      const x=-dy*offset,y=dx*offset
      path+=`M${decimals({x:x-dx*reach,y:y-dy*reach})}L${decimals({x:x+dx*reach,y:y+dy*reach})}`
    }
    return {path,colour:guideColours[index]}
  })
}

export function guidePaths(guide:PerspectiveGuide,width:number,height:number){
  if(guide.mode==='ellipse'){
    const [rx,ry]=guide.ellipseRadii!,{x,y}=guide.centre,angle=guide.roll*Math.PI/180
    return [.5,1,1.5,2].map(factor=>{
      const r=rotate(rx*factor,0,angle),a=decimals({x:x+r.x,y:y+r.y}),b=decimals({x:x-r.x,y:y-r.y})
      const arc=`A${rx*factor} ${ry*factor} ${guide.roll} 0 1 `
      return {colour:factor===1?guideColours[0]:guideColours[1],path:`M${a}${arc}${b}${arc}${a}Z`}
    })
  }
  if(isDrawingGrid(guide.mode))return regularGridPaths(guide,width,height)
  if(guide.mode!=='fisheye'){
    const families=guide.points.map((point,index)=>({colour:guideColours[index%guideColours.length],path:fan(point,width,height,guide.density)}))
    if(guide.mode==='one'||guide.mode==='two'){
      let path=''
      for(let i=1;i<guide.density;i++){
        const x=width*i/guide.density,y=height*i/guide.density
        path+=`M${x} 0v${height}`
        if(guide.mode==='one')path+=`M0 ${y}h${width}`
      }
      families.push({colour:'#8ca5b5',path})
    }
    return families
  }
  return axes.map((_,axis)=>{
    let path=''
    const count=Math.ceil(guide.density*1.35)
    for(let i=0;i<count;i++){
      const direction=Math.PI*2*i/count
      let previous:GuidePoint|null=null
      // An equidistant lens maps rays of a 3D straight line to a curved screen trace.
      for(let j=0;j<=96;j++){
        const t=Math.tan(-Math.PI*.499+Math.PI*.998*j/96)
        const values=[0,0,0]
        values[axis]=t;values[(axis+1)%3]=Math.cos(direction);values[(axis+2)%3]=Math.sin(direction)
        const point=projectFisheye(guide,{x:values[0],y:values[1],z:values[2]})
        if(point)path+=(previous?'L':'M')+decimals(point)
        previous=point
      }
    }
    return {path,colour:guideColours[axis]}
  })
}

function guideCandidates(guide:PerspectiveGuide,start:GuidePoint){
  const candidates:((point:GuidePoint)=>GuidePoint)[]=[]
  if(guide.mode==='fisheye'){
    const ray=unproject(guide,start)
    if(!ray)return candidates
    const limitZ=Math.cos(guide.fov*Math.PI/360)
    for(const axis of axes){
      const normal=unit(cross(ray,axis))
      if(!normal)continue
      const front=unit({x:-normal.z*normal.x,y:-normal.z*normal.y,z:1-normal.z*normal.z})
      const side=front&&cross(normal,front)
      candidates.push(point=>{
        const next=unproject(guide,point,true)!
        const d=dot(next,normal)
        let projected=unit({x:next.x-d*normal.x,y:next.y-d*normal.y,z:next.z-d*normal.z})
        if(!projected)return start
        if(projected.z<limitZ&&front&&side){
          // Keep the projection on the visible arc, even if the pointer leaves the lens.
          const c=Math.max(-1,Math.min(1,limitZ/front.z))
          const s=Math.sqrt(1-c*c)*(dot(projected,side)<0?-1:1)
          projected={x:front.x*c+side.x*s,y:front.y*c+side.y*s,z:front.z*c+side.z*s}
        }
        return projectFisheye(guide,projected)??start
      })
    }
    return candidates
  }
  const vectors=isDrawingGrid(guide.mode)?gridAngles(guide).map(angle=>({x:Math.cos(angle),y:Math.sin(angle)})):guide.points.map(point=>({x:point.x-start.x,y:point.y-start.y}))
  if(guide.mode==='one')vectors.push({x:1,y:0})
  if(guide.mode==='one'||guide.mode==='two')vectors.push({x:0,y:1})
  for(const vector of vectors){
    const length=Math.hypot(vector.x,vector.y)
    if(length<1e-8)continue
    const x=vector.x/length,y=vector.y/length
    candidates.push(point=>{
      const distance=(point.x-start.x)*x+(point.y-start.y)*y
      return {x:start.x+distance*x,y:start.y+distance*y}
    })
  }
  return candidates
}

export function guideConstraint<T extends GuidePoint>(guide:PerspectiveGuide,start:GuidePoint,zoom:number){
  if(guide.mode==='ellipse'){
    const [rx,ry]=guide.ellipseRadii!,angle=guide.roll*Math.PI/180
    const {x:cx,y:cy}=guide.centre
    const initial=rotate(start.x-cx,start.y-cy,-angle)
    const ring=Math.hypot(initial.x/rx,initial.y/ry)
    if(ring*Math.min(rx,ry)*zoom<2)return undefined
    let previous=start
    return (point:T):T[]=>{
      const local=rotate(point.x-cx,point.y-cy,-angle)
      const distance=Math.hypot(local.x/rx,local.y/ry)
      if(distance*Math.min(rx,ry)*zoom>=2){
        const mapped=rotate(local.x*ring/distance,local.y*ring/distance,angle)
        previous={x:cx+mapped.x,y:cy+mapped.y}
      }
      return [{...point,...previous}]
    }
  }
  const candidates=guideCandidates(guide,start)
  if(!candidates.length)return undefined
  let chosen:((point:GuidePoint)=>GuidePoint)|undefined
  const samples:T[]=[]
  return (point:T,finished=false):T[]=>{
    if(chosen)return [{...point,...chosen(point)}]
    const travel=Math.hypot(point.x-start.x,point.y-start.y)*zoom
    if(travel>=2){
      samples.push(point)
      if(samples.length>64)samples.shift()
    }
    if(!finished&&travel<10)return []
    if(travel<2)return []
    let best=Infinity,runnerUp=Infinity,winner=candidates[0]
    for(const apply of candidates){
      const projected=apply(point)
      const error=Math.hypot(projected.x-point.x,projected.y-point.y)*zoom
      if(error<best){runnerUp=best;best=error;winner=apply}
      else runnerUp=Math.min(runnerUp,error)
    }
    if(!finished&&travel<22&&runnerUp-best<travel*.12)return []
    chosen=winner
    const replay=samples.map(sample=>({...sample,...winner(sample)}))
    samples.length=0
    return replay
  }
}
