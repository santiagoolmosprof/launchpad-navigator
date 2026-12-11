import type {Rect} from './document'

export type Corner={x:number;y:number}
export type Quad=[Corner,Corner,Corner,Corner]

export function rectCorners(rect:Rect):Quad{
  const {x,y,w,h}=rect
  return [{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}]
}

export function validQuad(quad:Quad){
  return quad.length===4&&quad.every((point,i)=>{
    const b=quad[(i+1)%4],c=quad[(i+2)%4]
    const cross=(b.x-point.x)*(c.y-b.y)-(b.y-point.y)*(c.x-b.x)
    return Number.isFinite(point.x)&&Number.isFinite(point.y)&&Number.isFinite(cross)&&cross>.01
  })
}

export function perspectiveMatrix(rect:Rect,quad:Quad){
  if(rect.w<=0||rect.h<=0||!validQuad(quad))throw Error('Keep the four perspective corners separate and in order.')
  const [a,b,c,d]=quad
  const dx1=b.x-c.x,dx2=d.x-c.x,dx3=a.x-b.x+c.x-d.x
  const dy1=b.y-c.y,dy2=d.y-c.y,dy3=a.y-b.y+c.y-d.y
  const determinant=dx1*dy2-dx2*dy1
  const g=(dx3*dy2-dx2*dy3)/determinant,h=(dx1*dy3-dx3*dy1)/determinant
  if(![g,h,g+h].every(value=>Number.isFinite(value)&&1+value>1e-5))throw Error('This perspective is too extreme.')
  const ax=(b.x-a.x+g*b.x)/rect.w,bx=(d.x-a.x+h*d.x)/rect.h
  const ay=(b.y-a.y+g*b.y)/rect.w,by=(d.y-a.y+h*d.y)/rect.h
  const gu=g/rect.w,hv=h/rect.h
  return new DOMMatrix([
    ax,ay,0,gu,bx,by,0,hv,0,0,1,0,
    a.x-ax*rect.x-bx*rect.y,a.y-ay*rect.x-by*rect.y,0,1-gu*rect.x-hv*rect.y
  ])
}

export function project(matrix:DOMMatrix,x:number,y:number):Corner{
  const w=matrix.m14*x+matrix.m24*y+matrix.m44
  return {x:(matrix.a*x+matrix.c*y+matrix.e)/w,y:(matrix.b*x+matrix.d*y+matrix.f)/w}
}
