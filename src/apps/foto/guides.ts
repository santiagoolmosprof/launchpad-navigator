import {create} from 'zustand'

/** Guías de alineación: líneas horizontales o verticales en coordenadas del documento.
 *  Se guardan en este dispositivo por documento, no dentro del archivo, para no cambiar el formato. */
export type Guide={id:string;axis:'x'|'y';at:number}
type GuideState={byDoc:Record<string,Guide[]>;visible:boolean;snap:boolean}
const KEY='goya:guides'
function read():GuideState{
  try{const value=JSON.parse(localStorage.getItem(KEY)??'');if(value&&typeof value==='object')return {byDoc:value.byDoc??{},visible:value.visible!==false,snap:value.snap!==false}}catch{/* sin guías guardadas */}
  return {byDoc:{},visible:true,snap:true}
}
export const useGuides=create<GuideState>(()=>typeof localStorage==='undefined'?{byDoc:{},visible:true,snap:true}:read())
useGuides.subscribe(state=>{try{localStorage.setItem(KEY,JSON.stringify(state))}catch{/* almacenamiento lleno o bloqueado */}})
const EMPTY:Guide[]=[]
export const guidesOf=(id:string)=>useGuides.getState().byDoc[id]??EMPTY
export const useDocGuides=(id:string)=>useGuides(state=>state.byDoc[id]??EMPTY)
function put(id:string,guides:Guide[]){useGuides.setState(state=>({byDoc:{...state.byDoc,[id]:guides}}))}
export function addGuide(id:string,axis:'x'|'y',at:number){
  const guide={id:crypto.randomUUID(),axis,at:Math.round(at)}
  put(id,[...guidesOf(id),guide]);useGuides.setState({visible:true})
  return guide
}
export function moveGuide(id:string,guide:string,at:number){put(id,guidesOf(id).map(item=>item.id===guide?{...item,at:Math.round(at)}:item))}
export function removeGuide(id:string,guide:string){put(id,guidesOf(id).filter(item=>item.id!==guide))}
export function clearGuides(id:string){put(id,[])}

type Point={x:number;y:number}
/** Líneas a las que se ajusta: guías visibles, bordes y centro del lienzo. */
export function snapLines(id:string,width:number,height:number){
  const {visible,snap}=useGuides.getState()
  if(!snap)return null
  const guides=visible?guidesOf(id):EMPTY
  return {x:[0,width/2,width,...guides.filter(g=>g.axis==='x').map(g=>g.at)],y:[0,height/2,height,...guides.filter(g=>g.axis==='y').map(g=>g.at)]}
}
/** Ajusta un punto a la línea más cercana dentro del margen (en píxeles del documento). */
export function snapPoint(id:string,width:number,height:number,point:Point,tolerance:number):Point{
  const lines=snapLines(id,width,height)
  if(!lines)return point
  const near=(value:number,list:number[])=>{let best=value,distance=tolerance;for(const line of list){const d=Math.abs(line-value);if(d<=distance){distance=d;best=line}}return best}
  return {x:near(point.x,lines.x),y:near(point.y,lines.y)}
}
/** Desplazamiento que alinea alguno de los valores (bordes y centro de una caja) con una línea. */
export function snapOffset(values:number[],lines:number[],tolerance:number){
  let best=0,distance=tolerance
  for(const value of values)for(const line of lines){const d=Math.abs(line-value);if(d<distance){distance=d;best=line-value}}
  return best
}
