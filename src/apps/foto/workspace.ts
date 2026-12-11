import type {ShapeKind,ShapeStyle} from './engine/shapes'
import {nm} from './engine/names'
import {create} from 'zustand'
import {PaintDocument,makeLayer} from './engine/document'
import type {GradientStops,GradientStyle} from './engine/gradient'
import type {SelectionMode} from './engine/selection'
import {BRUSHES,type Symmetry} from './engine/brush'
export type Tool='move'|'select'|'ellipse'|'lasso'|'wand'|'bucket'|'gradient'|'brush'|'pencil'|'eraser'|'sample'|'hand'|'zoom'|'rotate'|'shape'
export type InterfaceLayout='auto'|'desktop'|'tablet'
export const interfaceLayouts:[InterfaceLayout,string][]=[['auto','Automatic'],['desktop','Desktop'],['tablet','Tablet']]
export function readInterfaceLayout():InterfaceLayout{
  try{
    const value=localStorage.getItem('gremio-interface-layout')
    if(value==='desktop'||value==='tablet')return value
  }catch{/* Storage is optional. */}
  return 'auto'
}
export function changeInterfaceLayout(layout:InterfaceLayout){
  useWorkspace.setState({layout})
  try{localStorage.setItem('gremio-interface-layout',layout)}catch{/* Keep the in-session preference. */}
}
export function blank(name=nm('Untitled'),w=1600,h=1100,dpi=300){
  const doc=new PaintDocument(name,w,h,dpi),layer=makeLayer(nm('Paint layer'))
  doc.layers=[layer];doc.active=layer.id
  return doc
}
type State={
  docs:PaintDocument[]; id:string; tool:Tool; foreground:string; background:string
  gradientStyle:GradientStyle;gradientStops:GradientStops; smoothing:number; flow:number; tolerance:number; selectionMode:SelectionMode; symmetry:Symmetry; radialCopies:number; size:number; opacity:number; brush:number; zen:boolean; stylus:boolean; theme:'dark'|'light';layout:InterfaceLayout
  shapeKind:ShapeKind;shapeStyle:ShapeStyle
  open:(doc:PaintDocument)=>void; close:(id:string)=>void
}
export const useWorkspace=create<State>((set)=>({
  docs:[],id:'',tool:'brush',gradientStyle:'linear',gradientStops:'background',smoothing:.35,flow:1,foreground:'#9acbbb',background:'#ffffff',selectionMode:'replace',tolerance:24,symmetry:'none',radialCopies:6,size:36,opacity:1,brush:0,zen:false,stylus:false,theme:typeof document!=='undefined'&&document.documentElement.classList.contains('dark')?'dark':'light',layout:readInterfaceLayout(),shapeKind:'rectangle',shapeStyle:'fill',
  open:doc=>set(state=>({docs:state.docs.some(d=>d.id===doc.id)?state.docs:[...state.docs,doc],id:doc.id})),
  close:id=>set(state=>{
    const docs=state.docs.filter(doc=>doc.id!==id)
    return {docs,id:state.id===id?docs.at(-1)?.id??'':state.id}
  })
}))
export const settings=useWorkspace.setState
export const activeBrush=()=>{const {tool,brush}=useWorkspace.getState();return BRUSHES[tool==='pencil'?2:tool==='eraser'?0:brush]}
