import {tileKeys,type Rect} from './document'
import type {Corner} from './perspective'

export type Mesh={bounds:Rect;size:2|3|4;nodes:Corner[]}
export type TileInverse=(key:string)=>(x:number,y:number,out:Corner)=>boolean
type Cell={source:Rect;bounds:Rect;origin:Corner;ex:number;ey:number;fx:number;fy:number;gx:number;gy:number}

export function regularMesh(bounds:Rect,size:Mesh['size']=2):Mesh{
  const side=size+1
  const nodes=Array.from({length:side*side},(_,i)=>({
    x:bounds.x+(i%side)*bounds.w/size,y:bounds.y+Math.floor(i/side)*bounds.h/size
  }))
  return {bounds,size,nodes}
}

export function resizeMesh(mesh:Mesh,size:Mesh['size']):Mesh{
  if(size===mesh.size)return mesh
  if(isRegularMesh(mesh))return regularMesh(mesh.bounds,size)
  const side=size+1,sourceSide=mesh.size+1
  const nodes=Array.from({length:side**2},(_,index)=>{
    const x=(index%side)*mesh.size/size,y=Math.floor(index/side)*mesh.size/size
    const ix=Math.min(mesh.size-1,Math.floor(x)),iy=Math.min(mesh.size-1,Math.floor(y))
    const u=x-ix,v=y-iy,start=iy*sourceSide+ix
    const [a,b,c,d]=[mesh.nodes[start],mesh.nodes[start+1],mesh.nodes[start+sourceSide+1],mesh.nodes[start+sourceSide]]
    const mix=(axis:'x'|'y')=>(a[axis]*(1-u)+b[axis]*u)*(1-v)+(d[axis]*(1-u)+c[axis]*u)*v
    return {x:mix('x'),y:mix('y')}
  })
  return {bounds:mesh.bounds,size,nodes}
}

export function isRegularMesh(mesh:Mesh){
  return regularMesh(mesh.bounds,mesh.size).nodes.every((point,i)=>point.x===mesh.nodes[i]?.x&&point.y===mesh.nodes[i]?.y)
}

const cross=(ax:number,ay:number,bx:number,by:number)=>ax*by-ay*bx
const orientation=(a:Corner,b:Corner,c:Corner)=>cross(b.x-a.x,b.y-a.y,c.x-a.x,c.y-a.y)
const bbox=(points:Corner[]):Rect=>{
  const x=Math.min(...points.map(p=>p.x)),y=Math.min(...points.map(p=>p.y))
  return {x,y,w:Math.max(...points.map(p=>p.x))-x,h:Math.max(...points.map(p=>p.y))-y}
}
function quads(mesh:Mesh){
  const side=mesh.size+1
  return Array.from({length:mesh.size**2},(_,i)=>{
    const x=i%mesh.size,y=Math.floor(i/mesh.size),start=y*side+x
    return [mesh.nodes[start],mesh.nodes[start+1],mesh.nodes[start+side+1],mesh.nodes[start+side]]
  })
}
export function validMesh(mesh:Mesh){
  const side=mesh.size+1
  if(![2,3,4].includes(mesh.size)||mesh.nodes.length!==side**2||
    ![mesh.bounds.x,mesh.bounds.y,mesh.bounds.w,mesh.bounds.h].every(Number.isFinite)||mesh.bounds.w<=0||mesh.bounds.h<=0||
    mesh.nodes.some(point=>!Number.isFinite(point.x)||!Number.isFinite(point.y)||Math.abs(point.x)>100_000||Math.abs(point.y)>100_000))return false
  if(quads(mesh).some(quad=>quad.some((p,i)=>orientation(p,quad[(i+1)%4],quad[(i+2)%4])<1e-5)))return false
  const perimeter=[
    ...Array.from({length:mesh.size},(_,i)=>i),
    ...Array.from({length:mesh.size},(_,i)=>i*side+mesh.size),
    ...Array.from({length:mesh.size},(_,i)=>side*mesh.size+mesh.size-i),
    ...Array.from({length:mesh.size},(_,i)=>(mesh.size-i)*side)
  ].map(index=>mesh.nodes[index])
  const liesOn=(p:Corner,a:Corner,b:Corner)=>Math.abs(orientation(a,b,p))<1e-6&&
    p.x>=Math.min(a.x,b.x)-1e-6&&p.x<=Math.max(a.x,b.x)+1e-6&&p.y>=Math.min(a.y,b.y)-1e-6&&p.y<=Math.max(a.y,b.y)+1e-6
  for(let i=0;i<perimeter.length;i++){
    const a=perimeter[i],b=perimeter[(i+1)%perimeter.length]
    for(let j=i+2;j<perimeter.length;j++){
      if(i===0&&j===perimeter.length-1)continue
      const c=perimeter[j],d=perimeter[(j+1)%perimeter.length]
      if(orientation(a,b,c)*orientation(a,b,d)<0&&orientation(c,d,a)*orientation(c,d,b)<0||
        liesOn(a,c,d)||liesOn(b,c,d)||liesOn(c,a,b)||liesOn(d,a,b))return false
    }
  }
  return true
}

function forward(cell:Cell,u:number,v:number):Corner{
  return {x:cell.origin.x+cell.ex*u+cell.fx*v+cell.gx*u*v,
    y:cell.origin.y+cell.ey*u+cell.fy*v+cell.gy*u*v}
}

function solve(cell:Cell,x:number,y:number,out:Corner){
  const tx=x-cell.origin.x,ty=y-cell.origin.y
  const {ex,ey,fx,fy,gx,gy}=cell
  const a=-cross(fx,fy,gx,gy),b=cross(tx,ty,gx,gy)-cross(fx,fy,ex,ey),c=cross(tx,ty,ex,ey)
  const epsilon=1e-7
  function evaluate(v:number){
    if(v<-epsilon||v>1+epsilon||!Number.isFinite(v))return false
    const ux=ex+gx*v,uy=ey+gy*v
    const u=((tx-fx*v)*ux+(ty-fy*v)*uy)/(ux*ux+uy*uy)
    if(u<-epsilon||u>1+epsilon||!Number.isFinite(u))return false
    out.x=cell.source.x+Math.max(0,Math.min(1,u))*cell.source.w
    out.y=cell.source.y+Math.max(0,Math.min(1,v))*cell.source.h
    return true
  }
  if(Math.abs(a)<1e-10*Math.max(1,Math.abs(b)))return evaluate(-c/b)
  const discriminant=b*b-4*a*c
  if(discriminant<0)return false
  const q=-.5*(b+(b<0?-1:1)*Math.sqrt(discriminant))
  return evaluate(q/a)||evaluate(q===0?-b/(2*a):c/q)
}

export function meshMapping(mesh:Mesh,width:number,height:number){
  if(!validMesh(mesh))throw Error('Keep mesh cells convex and avoid overlapping the edges.')
  const sw=mesh.bounds.w/mesh.size,sh=mesh.bounds.h/mesh.size
  const cells:Cell[]=quads(mesh).map(([a,b,c,d],i)=>({
    origin:a,bounds:bbox([a,b,c,d]),source:{x:mesh.bounds.x+(i%mesh.size)*sw,y:mesh.bounds.y+Math.floor(i/mesh.size)*sh,w:sw,h:sh},
    ex:b.x-a.x,ey:b.y-a.y,fx:d.x-a.x,fy:d.y-a.y,gx:c.x-b.x-d.x+a.x,gy:c.y-b.y-d.y+a.y
  }))
  const bins=new Map<string,Cell[]>()
  for(const cell of cells)for(const key of tileKeys(cell.bounds,width,height)){
    const list=bins.get(key)
    if(list)list.push(cell);else bins.set(key,[cell])
  }
  const inverse:TileInverse=key=>{
    const candidates=bins.get(key)??[]
    return (x,y,out)=>{
      for(const cell of candidates){
        const {bounds}=cell
        if(x<bounds.x||x>bounds.x+bounds.w||y<bounds.y||y>bounds.y+bounds.h)continue
        if(solve(cell,x,y,out))return true
      }
      return false
    }
  }
  function affected(source:Rect){
    const keys=new Set<string>()
    for(const cell of cells){
      const domain=cell.source
      const x=Math.max(domain.x,source.x),y=Math.max(domain.y,source.y)
      const right=Math.min(domain.x+domain.w,source.x+source.w),bottom=Math.min(domain.y+domain.h,source.y+source.h)
      if(x>=right||y>=bottom)continue
      const patch=[[x,y],[right,y],[right,bottom],[x,bottom]].map(([px,py])=>
        forward(cell,(px-domain.x)/domain.w,(py-domain.y)/domain.h))
      for(const key of tileKeys(bbox(patch),width,height))keys.add(key)
    }
    return keys
  }
  return {inverse,affected}
}
