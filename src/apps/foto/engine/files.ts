import {validGuide,type PerspectiveGuide} from './perspective-guide'
import {validAdjustment} from './point-adjustments'
import {BLENDS,MAX_GROUP_DEPTH,PaintDocument,TILE,context,coords,makeLayer,surface,tileKeys,type Tiles,type Layer} from './document'
export function imageLayer(image:CanvasImageSource,width:number,height:number,name:string){
  const layer=makeLayer(name)
  for(const key of tileKeys({x:0,y:0,w:width,h:height},width,height)){
    const [x,y]=coords(key), tile=surface()
    context(tile).drawImage(image,-x*TILE,-y*TILE)
    layer.pixels.set(key,tile)
  }
  return layer
}
export function paperLayer(width:number,height:number,color:string){
  const layer=makeLayer('Background');layer.locked=true
  for(const key of tileKeys({x:0,y:0,w:width,h:height},width,height)){
    const [x,y]=coords(key),tile=surface(),ctx=context(tile)
    ctx.fillStyle=color;ctx.fillRect(0,0,Math.min(TILE,width-x*TILE),Math.min(TILE,height-y*TILE));layer.pixels.set(key,tile)
  }
  return layer
}
export async function importImage(blob:Blob,name:string){
  const image=await createImageBitmap(blob)
  try {
    const doc=new PaintDocument(name,image.width,image.height)
    const layer=imageLayer(image,doc.width,doc.height,name)
    doc.layers=[layer];doc.active=layer.id
    return doc
  }finally{image.close()}
}
export const encodeImage=(canvas:HTMLCanvasElement,type='image/png',quality=.92)=>new Promise<Blob>((resolve,reject)=>{
  canvas.toBlob(blob=>blob&&blob.type===type?resolve(blob):reject(Error('The browser could not encode this image size or format.')),type,quality)
})
type StoredTiles=[string,Blob][]
type StoredLayer=Omit<Layer,'pixels'|'mask'> & {pixels:StoredTiles;mask?:StoredTiles}
type Stored={version:1|2|3;guide?:PerspectiveGuide;id:string;name:string;width:number;height:number;dpi:number;active:string;layers:StoredLayer[]}
async function encodeTiles(tiles:Tiles):Promise<StoredTiles>{
  const result:StoredTiles=[]
  const entries=[...tiles]
  for(let i=0;i<entries.length;i+=16){
    result.push(...await Promise.all(entries.slice(i,i+16).map(async ([key,tile]):Promise<[string,Blob]>=>[key,await encodeImage(tile)])))
  }
  return result
}
export async function serialize(doc:PaintDocument):Promise<Stored>{
  const {name,width,height,dpi,active,id,guide}=doc
  const layers=doc.layers.map(layer=>({...layer,pixels:new Map(layer.pixels),mask:layer.mask&&new Map(layer.mask)}))
  return {guide,version:guide?3:layers.some(layer=>layer.group||layer.adjustment||layer.parentId!==undefined)?2:1,name,width,height,dpi,active,id,layers:await Promise.all(layers.map(async ({pixels,mask,...layer})=>({...layer,pixels:await encodeTiles(pixels),mask:mask&&await encodeTiles(mask)})))}
}
export async function restore(data:Stored){
  if(data.version!==1&&data.version!==2&&data.version!==3)throw Error('Unsupported layered document version.')
  const doc=new PaintDocument(data.name,data.width,data.height,data.dpi)
  if(data.guide!==undefined&&(data.version!==3||!validGuide(data.guide)))throw Error('Invalid perspective guide metadata.')
  doc.guide=data.guide
  if(typeof data.name!=='string'||!Number.isFinite(data.dpi)||data.dpi<=0||!Array.isArray(data.layers))throw Error('Invalid document metadata.')
  const decode=async (entries:StoredTiles)=>{
    const tiles:Tiles=new Map()
    for(const [key,blob] of entries){
      const [x,y]=coords(key)
      if(!/^\d+,\d+$/.test(key)||x*TILE>=doc.width||y*TILE>=doc.height||tiles.has(key))throw Error('Invalid or duplicate tile coordinates.')
      const image=await createImageBitmap(blob)
      try {
        if(image.width!==TILE||image.height!==TILE)throw Error('Invalid tile dimensions.')
        const tile=surface();context(tile).drawImage(image,0,0);tiles.set(key,tile)
      }finally{image.close()}
    }
    return tiles
  }
  const ids=new Map<string,StoredLayer>()
  for(const layer of data.layers){
    if(ids.has(layer.id)||typeof layer.id!=='string'||typeof layer.name!=='string'||!BLENDS.includes(layer.blend)||!Number.isFinite(layer.opacity)||layer.opacity<0||layer.opacity>1)throw Error('Unsupported or invalid layer settings.')
    if((layer.parentId!==undefined&&typeof layer.parentId!=='string')||
      (layer.group!==undefined&&(layer.group!==true||layer.pixels.length||layer.alphaLocked||layer.adjustment))||
      (layer.adjustment!==undefined&&(!validAdjustment(layer.adjustment)||layer.pixels.length||layer.alphaLocked||layer.blend!=='source-over'))||
      (data.version===1&&(layer.group||layer.adjustment||layer.parentId!==undefined)))throw Error('Invalid layer hierarchy.')
    ids.set(layer.id,layer)
  }
  for(const layer of data.layers){
    let parent=layer.parentId,depth=0
    while(parent!==undefined){
      const group=ids.get(parent)
      if(!group?.group||++depth>MAX_GROUP_DEPTH)throw Error('Invalid or cyclic layer hierarchy.')
      parent=group.parentId
    }
  }
  for(const {pixels,mask,...layer} of data.layers){
    doc.layers.push({...layer,pixels:await decode(pixels),mask:mask&&await decode(mask)})
  }
  doc.id=data.id;doc.active=ids.has(data.active)?data.active:doc.siblings().at(-1)?.id??''

  return doc
}
async function database(){
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('gremio-paint',1)
    request.onupgradeneeded=()=>request.result.createObjectStore('documents',{keyPath:'id'})
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)
  })
}
const queues=new Map<string,Promise<void>>()
/** Gremio: aviso tras cada guardado local (registro común, miniatura en Recientes). */
let savedHook:((doc:PaintDocument)=>void)|undefined
export function onSaved(hook:((doc:PaintDocument)=>void)|undefined){savedHook=hook}
export function saveLocal(doc:PaintDocument){
  const prior=queues.get(doc.id)??Promise.resolve()
  const pending=prior.catch(()=>{}).then(async ()=>{
    const rev=doc.revision, data=await serialize(doc),db=await database()
    try {
      await new Promise<void>((resolve,reject)=>{
        const tx=db.transaction('documents','readwrite')
        tx.objectStore('documents').put({...data,updated:Date.now()})
        tx.oncomplete=()=>resolve()
        tx.onerror=()=>reject(tx.error)
        tx.onabort=()=>reject(tx.error??Error('Local save canceled.'))
      })
      if(doc.revision===rev){doc.dirty=false;doc.notify()}
      try{savedHook?.(doc)}catch{/* El registro común es opcional. */}
    }finally{db.close()}
  })
  queues.set(doc.id,pending)
  const clear=()=>{if(queues.get(doc.id)===pending)queues.delete(doc.id)}
  pending.then(clear,clear)
  return pending
}
/** Gremio: elimina un documento del almacén local. */
export async function removeLocal(id:string){
  const db=await database()
  try{
    await new Promise<void>((resolve,reject)=>{const tx=db.transaction('documents','readwrite');tx.objectStore('documents').delete(id);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error)})
  }finally{db.close()}
}
export async function recent(){
  const db=await database()
  try {
    return await new Promise<(Stored&{updated:number})[]>((resolve,reject)=>{
      const request=db.transaction('documents').objectStore('documents').getAll()
      request.onsuccess=()=>resolve(request.result.sort((a,b)=>b.updated-a.updated))
      request.onerror=()=>reject(request.error)
    })
  }finally{db.close()}
}
const dataURL=(blob:Blob)=>new Promise<string>((resolve,reject)=>{
  const reader=new FileReader()
  reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob)
})
export async function nativeBlob(doc:PaintDocument){
  const data=await serialize(doc)
  const pack=(entries:StoredTiles)=>Promise.all(entries.map(async ([key,blob])=>[key,await dataURL(blob)]))
  const layers=await Promise.all(data.layers.map(async ({pixels,mask,...layer})=>({...layer,pixels:await pack(pixels),mask:mask&&await pack(mask)})))
  return new Blob([JSON.stringify({format:'goya',...data,layers})],{type:'application/json'})
}
function assertFields(value:unknown,allowed:string[]){
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid layered document metadata.')
  const unknown=Object.keys(value).find(key=>!allowed.includes(key))
  if(unknown)throw Error(`The layered document contains an unsupported field: ${unknown}.`)
}
export async function openNative(file:Blob){
  const payload=JSON.parse(await file.text())
  assertFields(payload,['format','version','id','name','width','height','dpi','active','layers','guide'])
  const {format,layers,...data}=payload
  if((format!=='goya'&&format!=='gremio-paint')||(data.version!==1&&data.version!==2&&data.version!==3)||!Array.isArray(layers))throw Error('Unsupported layered document format.')
  const unpack=(entries:[string,string][])=>Promise.all(entries.map(async ([key,url]):Promise<[string,Blob]>=>{
    if(typeof url!=='string'||!url.startsWith('data:image/png;base64,'))throw Error('Unsupported tile encoding.')
    const bytes=Uint8Array.from(atob(url.slice(22)), character=>character.charCodeAt(0))
    return [key,new Blob([bytes],{type:'image/png'})]
  }))
  const decoded:StoredLayer[]=[]
  if(typeof data.id!=='string'||typeof data.active!=='string')throw Error('Invalid document identifiers.')
  for(const source of layers){
    assertFields(source,['id','name','pixels','mask','visible','locked','opacity','blend','clip','alphaLocked',...(data.version>=2?['group','parentId','adjustment']:[])])
    const {pixels,mask,...layer}=source
    if(!Array.isArray(pixels)||(mask!==undefined&&!Array.isArray(mask))||
      [layer.visible,layer.locked,layer.clip].some(value=>typeof value!=='boolean')||
      (layer.alphaLocked!==undefined&&typeof layer.alphaLocked!=='boolean'))throw Error('Invalid layer data.')
    decoded.push({...layer,pixels:await unpack(pixels),mask:mask&&await unpack(mask)})
  }
  return restore({...data,layers:decoded})
}
export function download(blob:Blob,name:string){
  const url=URL.createObjectURL(blob),link=document.createElement('a')
  link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),30_000)
}
