export type CurvePoint={x:number;y:number}
export type CurveChannel='rgb'|'red'|'green'|'blue'
export const identityCurve=():CurvePoint[]=>[{x:0,y:0},{x:255,y:255}]

export function validCurve(points:unknown):points is CurvePoint[]{
  return Array.isArray(points)&&points.length>=2&&points.length<=16&&
    points.every((point,index)=>point&&typeof point==='object'&&Object.keys(point).length===2&&
      Number.isInteger(point.x)&&Number.isInteger(point.y)&&point.x>=0&&point.x<=255&&point.y>=0&&point.y<=255&&
      (index===0||points[index-1].x<point.x))&&points[0].x===0&&points.at(-1).x===255
}

export function curveLookup(points:CurvePoint[]){
  const tangents=points.slice(1).map((point,index)=>(point.y-points[index].y)/(point.x-points[index].x))
  const slopes=points.map((_,i)=>{
    if(i===0)return tangents[0]
    if(i===points.length-1)return tangents[i-1]
    const before=tangents[i-1],after=tangents[i]
    return before*after>0?2*before*after/(before+after):0
  })
  // Limit each segment's derivatives to keep interpolation inside its endpoint values.
  tangents.forEach((slope,i)=>{
    if(slope===0){slopes[i]=0;slopes[i+1]=0;return}
    const norm=Math.hypot(slopes[i]/slope,slopes[i+1]/slope)
    if(norm>3){slopes[i]*=3/norm;slopes[i+1]*=3/norm}
  })
  const values=new Uint8ClampedArray(256)
  for(let i=0;i<points.length-1;i++){
    const a=points[i],b=points[i+1],span=b.x-a.x
    for(let x=a.x;x<=b.x;x++){
      const t=(x-a.x)/span,u=1-t
      values[x]=u*u*(1+2*t)*a.y+t*t*(3-2*t)*b.y+u*u*t*span*slopes[i]-u*t*t*span*slopes[i+1]
    }
  }
  return values
}

export function colourHistogram(data:Uint8ClampedArray){
  const histogram={
    rgb:new Float32Array(256),red:new Float32Array(256),green:new Float32Array(256),blue:new Float32Array(256)
  }
  for(let i=0;i<data.length;i+=4){
    const alpha=data[i+3]/255
    if(!alpha)continue
    const r=data[i],g=data[i+1],b=data[i+2]
    histogram.red[r]+=alpha;histogram.green[g]+=alpha;histogram.blue[b]+=alpha
    histogram.rgb[Math.round(r*.2126+g*.7152+b*.0722)]+=alpha
  }
  return histogram
}
