import {test,expect} from '@playwright/test'

test('nested groups, touch-friendly moves and adjustment editing work through the layer panel',async ({page})=>{
  await page.goto('/foto')
  await expect(page.getByRole('button',{name:'Close Alpine Reverie'})).toBeVisible()
  await page.getByRole('button',{name:'New document',exact:true}).click()
  const modal=page.getByRole('dialog')
  await modal.getByLabel('Name',{exact:true}).fill('Organized document')
  await modal.getByLabel('Width (px)').fill('220')
  await modal.getByLabel('Height (px)').fill('180')
  await modal.getByRole('button',{name:'Create document'}).click()
  const command=async(menu:string,label:string|RegExp)=>{
    await page.getByRole('button',{name:menu,exact:true}).click()
    await page.getByRole('button',{name:label,exact:typeof label==='string'}).click()
  }
  await command('Edit','Fill with foreground')
  await command('Layer','Group selected layer')
  await page.getByRole('button',{name:'New group',exact:true}).click()
  await page.getByRole('button',{name:'Select Paint layer',exact:true}).click()
  await command('Layer','Move into group…')
  await modal.getByRole('button',{name:'Group 2',exact:true}).click()
  const paintRow=page.locator('.layer-row').filter({has:page.getByRole('button',{name:'Select Paint layer',exact:true})})
  await expect(paintRow).toHaveAttribute('data-depth','2')
  await page.getByRole('button',{name:'Collapse Group 1',exact:true}).click()
  await expect(paintRow).toHaveCount(0)
  await page.getByRole('button',{name:'Expand Group 1',exact:true}).click()
  await expect(paintRow).toHaveAttribute('data-depth','2')
  await command('Filter','Add adjustment layer…')
  await modal.getByLabel('Adjustment type').selectOption('invert')
  await modal.getByRole('button',{name:'Create adjustment layer'}).click()
  await expect(page.getByRole('button',{name:'Select Invert colours',exact:true})).toBeVisible()
  await page.getByRole('button',{name:'Edit adjustment',exact:true}).click()
  await modal.getByLabel('Adjustment type').selectOption('brightness')
  await modal.getByLabel('Adjustment amount').fill('40')
  await modal.getByRole('button',{name:'Save adjustment',exact:true}).click()
  await expect(page.getByRole('button',{name:'Select Brightness',exact:true})).toBeVisible()
  await page.getByRole('button',{name:'Undo',exact:true}).click()
  await expect(page.getByRole('button',{name:'Select Invert colours',exact:true})).toBeVisible()
  await page.getByRole('button',{name:'Add layer mask'}).click()
  await expect(page.getByRole('button',{name:'Edit mask for Invert colours',exact:true})).toBeVisible()
})

test('groups are isolated, masks and adjustment alpha survive export and grouped native reopening',async ({page})=>{
  await page.goto('http://127.0.0.1:3001/foto')
  const result=await page.evaluate(async ()=>{
    const {PaintDocument,makeLayer,context,surface}=await import('/src/apps/foto/engine/document.ts')
    const {nativeBlob,openNative}=await import('/src/apps/foto/engine/files.ts')
    const {Stroke,BRUSHES}=await import('/src/apps/foto/engine/brush.ts')
    const doc=new PaintDocument('Groups',32,16)
    const solid=(name:string,color:string,x=0,width=32)=>{
      const layer=makeLayer(name),tile=surface(),ctx=context(tile)
      ctx.fillStyle=color;ctx.fillRect(x,0,width,16);layer.pixels.set('0,0',tile)
      return layer
    }
    const background=solid('Backdrop','#0000ff')
    const foreground=solid('Foreground','#ff0000',0,24)
    doc.layers=[background,foreground];doc.active=foreground.id
    doc.groupLayer()
    const group=doc.layer!
    doc.props(group,{opacity:.5},'Group opacity')
    const rgb=(document:typeof doc,x:number)=>Array.from(context(document.flatten()).getImageData(x,5,1,1).data)
    const mixed=rgb(doc,5)
    doc.addGroup()
    const nested=doc.layer!
    doc.placeLayer(foreground.id,nested.id,'inside')
    doc.placeLayer(group.id,nested.id,'inside')
    const refusesCycle=group.parentId===undefined
    doc.focus(foreground.id)
    doc.addAdjustment({kind:'invert',value:0})
    const adjustment=doc.layer!
    const adjusted=rgb(doc,5)
    const outside=rgb(doc,28)
    doc.props(adjustment,{mask:new Map()},'Adjustment mask')
    doc.focus(adjustment.id,true)
    const stroke=new Stroke(doc,BRUSHES[0],14,1,'#000000',false)
    stroke.add([{x:5,y:5,pressure:1}]);stroke.finish()
    const masked=rgb(doc,5)
    const outsideMask=rgb(doc,19)
    doc.focus(group.id)
    doc.props(group,{visible:false},'Hide group')
    const hidden=rgb(doc,19)
    doc.undo()
    doc.props(group,{mask:new Map()},'Group mask')
    doc.focus(group.id,true)
    const groupStroke=new Stroke(doc,BRUSHES[0],8,1,'#000000',false)
    groupStroke.add([{x:14,y:5,pressure:1}]);groupStroke.finish()
    const groupMasked=rgb(doc,14)
    doc.focus(group.id)
    const encoded=await nativeBlob(doc)
    const payload=JSON.parse(await encoded.text())
    const restored=await openNative(encoded)
    doc.duplicate()
    const cloned=doc.rows().filter(({layer})=>layer.name==='Foreground').length
    doc.removeLayer()
    const removed=doc.rows().filter(({layer})=>layer.name==='Foreground').length
    doc.undo()
    const undo=doc.rows().filter(({layer})=>layer.name==='Foreground').length
    const corrupt={...payload,layers:payload.layers.map((item:{id:string})=>item.id===group.id?{...item,parentId:nested.id}:item)}
    let rejected=false
    try{await openNative(new Blob([JSON.stringify(corrupt)]))}catch{rejected=true}
    return {mixed,adjusted,outside,masked,outsideMask,hidden,groupMasked,refusesCycle,version:payload.version,
      restored:rgb(restored,19),original:rgb(doc,19),depth:restored.rows().find(({layer})=>layer.id===foreground.id)?.depth,cloned,removed,undo,rejected}
  })
  const near=(pixel:number[],expected:number[])=>{
    expect(pixel[3]).toBe(expected[3])
    expect(Math.max(...pixel.slice(0,3).map((value,index)=>Math.abs(value-expected[index])))).toBeLessThanOrEqual(2)
  }
  near(result.mixed,[128,0,127,255])
  near(result.adjusted,[0,128,255,255])
  expect(result.outside).toEqual([0,0,255,255])
  expect(result.masked).toEqual(result.mixed)
  expect(result.outsideMask).toEqual(result.adjusted)
  expect(result.hidden).toEqual(result.outside)
  expect(result.groupMasked).toEqual(result.outside)
  expect(result.refusesCycle).toBe(true)
  expect(result.version).toBe(2)
  expect(result.restored).toEqual(result.adjusted)
  expect(result.depth).toBe(2)
  expect([result.cloned,result.removed,result.undo]).toEqual([2,1,2])
  expect(result.rejected).toBe(true)
})

test('levels remap the composite while preserving original colour and alpha',async ({page})=>{
  await page.goto('http://127.0.0.1:3001/foto')
  const result=await page.evaluate(async ()=>{
    const {PaintDocument,makeLayer,context,surface}=await import('/src/apps/foto/engine/document.ts')
    const doc=new PaintDocument('Levels',4,4)
    const source=makeLayer('Source'),tile=surface(),ctx=context(tile)
    ctx.fillStyle='rgba(64,128,192,.5)';ctx.fillRect(0,0,4,4)
    source.pixels.set('0,0',tile);doc.layers=[source];doc.active=source.id
    const px=()=>Array.from(context(doc.flatten()).getImageData(1,1,1,1).data)
    const before=px()
    doc.addAdjustment({kind:'levels',value:1,black:64,white:192})
    const after=px()
    const original=Array.from(ctx.getImageData(1,1,1,1).data)
    doc.undo()
    return {before,after,original,undo:px()}
  })
  expect(result.after.slice(0,2)).toEqual([0,128])
  expect(result.after[2]).toBeGreaterThanOrEqual(253)
  expect(result.after[3]).toBe(128)
  expect(result.original).toEqual(result.before)
  expect(result.undo).toEqual(result.before)
})
