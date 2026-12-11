import {test,expect} from '@playwright/test'
test('tile pixels, pressure, erase, mask, clip, blend, select, translate, history, and native serialization',async ({page})=>{
  await page.goto('http://127.0.0.1:3001/foto')
  const result=await page.evaluate(async ()=>{
    const {PaintDocument,makeLayer,context}=await import('/src/apps/foto/engine/document.ts')
    const {BRUSHES,Stroke}=await import('/src/apps/foto/engine/brush.ts')
    const {nativeBlob,openNative,encodeImage,importImage}=await import('/src/apps/foto/engine/files.ts')
    const doc=new PaintDocument('Pixel fixture',520,96)
    const base=makeLayer('Base')
    doc.layers=[base];doc.active=base.id
    const draw=(x:number,y:number,color:string,size=20,pressure=1,erase=false)=>{
      const stroke=new Stroke(doc,BRUSHES[0],size,1,color,erase)
      stroke.add([{x,y,pressure}]);stroke.finish()
    }
    const pixel=(x:number,y:number,d=doc)=>Array.from(context(d.flatten()).getImageData(x,y,1,1).data)
    doc.select({x:0,y:0,w:256,h:96})
    draw(252,32,'#808080')
    const selection=[pixel(252,32),pixel(257,32)]
    doc.select(null)
    draw(280,32,'#ff0000',24,.15)
    draw(320,32,'#ff0000',24,1)
    const pressure=[pixel(286,32)[3],pixel(326,32)[3]]
    doc.addLayer()
    const above=doc.layer!
    doc.props(above,{clip:true,blend:'multiply'},'Set clipping and blending')
    draw(254,32,'#ff8000',24)
    const clip=[pixel(252,32),pixel(259,32)]
    doc.props(above,{mask:new Map()},'Add mask')
    doc.focus(above.id,true)
    draw(252,32,'#000000',6)
    const mask=[pixel(252,32),pixel(249,32)]
    doc.focus(base.id)
    draw(320,32,'#000000',8,1,true)
    const erased=pixel(320,32)
    doc.undo()
    const undo=pixel(320,32)
    doc.redo()
    const redo=pixel(320,32)
    doc.move(16,12)
    const moved=[pixel(336,44),pixel(342,44),pixel(326,32)]
    doc.undo()
    const native=await openNative(await nativeBlob(doc))
    const png=await importImage(await encodeImage(doc.flatten()),'PNG fixture')
    return {selection,pressure,clip,mask,erased,undo,redo,moved,roundtrip:pixel(252,32,native),png:pixel(252,32,png),pngTransparent:pixel(400,60,png),layers:native.layers.length,maskTiles:native.layers[1].mask.size}
  })
  expect(result.selection).toEqual([[128,128,128,255],[0,0,0,0]])
  expect(result.pressure).toEqual([0,255])
  expect(result.clip[0]).toEqual([128,64,0,255])
  expect(result.clip[1]).toEqual([0,0,0,0])
  expect(result.mask[0]).toEqual([128,128,128,255])
  expect(result.mask[1][1]).toBeLessThan(128)
  expect(result.erased).toEqual([0,0,0,0])
  expect(result.undo).toEqual([255,0,0,255])
  expect(result.redo).toEqual([0,0,0,0])
  expect(result.moved).toEqual([[0,0,0,0],[255,0,0,255],[0,0,0,0]])
  expect(result.roundtrip).toEqual(result.mask[0])
  expect(result.png).toEqual(result.roundtrip)
  expect(result.pngTransparent).toEqual([0,0,0,0])
  expect([result.layers,result.maskTiles]).toEqual([2,1])
})
