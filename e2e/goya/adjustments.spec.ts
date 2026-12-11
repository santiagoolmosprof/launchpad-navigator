import {test,expect} from '@playwright/test'

test('adjustments, selection fill, flatten copy, and history work through the menus',async ({page})=>{
  await page.goto('/foto')
  await expect(page.getByRole('button',{name:'Close Alpine Reverie'})).toBeVisible()
  await page.getByRole('button',{name:'New document',exact:true}).click()
  const modal=page.getByRole('dialog')
  await modal.getByLabel('Name',{exact:true}).fill('Adjustment test')
  await modal.getByLabel('Width (px)').fill('280')
  await modal.getByLabel('Height (px)').fill('100')
  await modal.getByRole('button',{name:'Create document'}).click()
  const command=async(menu:string,label:string)=>{
    await page.getByRole('button',{name:menu,exact:true}).click()
    await page.getByRole('button',{name:label,exact:true}).click()
  }
  await command('Edit','Fill with foreground')
  await command('Filter','Invert colours')
  await command('Filter','Gaussian blur…')
  await modal.getByLabel('Radius (px)').fill('7')
  await modal.getByRole('button',{name:'Apply adjustment'}).click()
  await expect(modal).toBeHidden()
  await page.getByRole('button',{name:'History',exact:true}).click()
  await expect(page.getByRole('button',{name:'Gaussian blur',exact:true})).toBeVisible()
  await page.getByRole('button',{name:'Undo',exact:true}).click()
  await page.getByRole('button',{name:'Redo',exact:true}).click()
  await command('Image','Flatten visible to new document')
  await expect(page.getByRole('button',{name:'Close Adjustment test flattened',exact:true})).toBeVisible()
  await expect(page.getByRole('button',{name:'Select Flattened artwork'})).toBeVisible()
})

test('filters and clear affect real pixels, honor selection, preserve alpha and undo across tile seams',async ({page})=>{
  await page.goto('http://127.0.0.1:3001/foto')
  const result=await page.evaluate(async ()=>{
    const {PaintDocument,makeLayer,context}=await import('/src/apps/foto/engine/document.ts')
    const {adjustLayer,paintRegion}=await import('/src/apps/foto/engine/adjustments.ts')
    const doc=new PaintDocument('fixture',520,100)
    doc.layers=[makeLayer('source')];doc.active=doc.layers[0].id
    const pixel=(x:number,y:number)=>Array.from(context(doc.flatten()).getImageData(x,y,1,1).data)
    doc.select({x:244,y:20,w:12,h:30})
    paintRegion(doc,'#204080')
    await adjustLayer(doc,'invert')
    const inverted=pixel(250,35)
    doc.undo()
    const undone=pixel(250,35)
    doc.select({x:256,y:15,w:40,h:50})
    await adjustLayer(doc,'blur',4)
    const selection=[pixel(250,35),pixel(257,35),pixel(280,35)]
    paintRegion(doc,null)
    const cleared=pixel(257,35)
    doc.undo()
    const recovered=pixel(257,35)
    return {inverted,undone,selection,cleared,recovered}
  })
  expect(result.inverted).toEqual([223,191,127,255])
  expect(result.undone).toEqual([32,64,128,255])
  expect(result.selection[0]).toEqual(result.undone)
  expect(result.selection[1][3]).toBeGreaterThan(0)
  expect(result.selection[1][3]).toBeLessThan(255)
  expect(result.selection[2]).toEqual([0,0,0,0])
  expect(result.cleared).toEqual([0,0,0,0])
  expect(result.recovered).toEqual(result.selection[1])
})

test('quadrant and radial symmetry paint and undo four raster dabs in a single stroke',async ({page})=>{
  await page.goto('/foto')
  await expect(page.getByRole('button',{name:'Close Alpine Reverie'})).toBeVisible()
  await page.getByRole('button',{name:'New document',exact:true}).click()
  const modal=page.getByRole('dialog')
  await modal.getByLabel('Name',{exact:true}).fill('Symmetry')
  await modal.getByLabel('Width (px)').fill('200')
  await modal.getByLabel('Height (px)').fill('160')
  await modal.getByRole('button',{name:'Create document'}).click()
  await page.getByRole('combobox',{name:'Drawing symmetry'}).selectOption('both')
  const board=(await page.getByTestId('artboard').boundingBox())!
  await page.mouse.click(board.x+30,board.y+30)
  const exported=page.waitForEvent('download')
  await page.getByRole('button',{name:'Export',exact:true}).click()
  await page.getByRole('button',{name:'Export image',exact:true}).click()
  const path=await (await exported).path()
  const fs=await import('node:fs/promises')
  const bytes=[...await fs.readFile(path!)]
  const pixels=await page.evaluate(async data=>{
    const bitmap=await createImageBitmap(new Blob([Uint8Array.from(data)],{type:'image/png'}))
    const canvas=document.createElement('canvas');canvas.width=200;canvas.height=160
    const ctx=canvas.getContext('2d')!
    ctx.drawImage(bitmap,0,0)
    return [[30,30],[170,30],[30,130],[170,130],[100,80]].map(([x,y])=>ctx.getImageData(x,y,1,1).data[3])
  },bytes)
  expect(pixels).toEqual([255,255,255,255,0])
  await page.getByRole('button',{name:'Undo',exact:true}).click()
  await expect(page.getByRole('button',{name:'Undo',exact:true})).toBeDisabled()
  await page.getByLabel('Drawing symmetry').selectOption('radial')
  await page.getByLabel('Radial divisions').selectOption('4')
  await page.getByRole('slider',{name:'Size',exact:true}).fill('6')
  await page.mouse.click(board.x+145,board.y+80)
  const radialExport=page.waitForEvent('download')
  await page.getByRole('button',{name:'Export',exact:true}).click()
  await page.getByRole('button',{name:'Export image',exact:true}).click()
  const radialBytes=[...await fs.readFile((await (await radialExport).path())!)]
  const copies=await page.evaluate(async data=>{
    const bitmap=await createImageBitmap(new Blob([Uint8Array.from(data)],{type:'image/png'}))
    const canvas=document.createElement('canvas');canvas.width=200;canvas.height=160
    const ctx=canvas.getContext('2d')!;ctx.drawImage(bitmap,0,0)
    return [[145,80],[100,125],[55,80],[100,35],[100,80]].map(([x,y])=>ctx.getImageData(x,y,1,1).data[3])
  },radialBytes)
  expect(copies).toEqual([255,255,255,255,0])
  await page.getByRole('button',{name:'Undo',exact:true}).click()
  await expect(page.getByRole('button',{name:'Undo',exact:true})).toBeDisabled()

})

test('each point adjustment maps known colours without changing alpha',async ({page})=>{
  await page.goto('http://127.0.0.1:3001/foto')
  const result=await page.evaluate(async ()=>{
    const {PaintDocument,makeLayer,context}=await import('/src/apps/foto/engine/document.ts')
    const {adjustLayer,paintRegion}=await import('/src/apps/foto/engine/adjustments.ts')
    const doc=new PaintDocument('fixture',4,4)
    doc.layers=[makeLayer('source')];doc.active=doc.layers[0].id
    paintRegion(doc,'#204080')
    const cases=[['grayscale',0],['brightness',10],['contrast',20],['saturation',-100],['exposure',100],['threshold',75],['posterize',4]] as const
    const result=[]
    for(const [kind,value] of cases){
      await adjustLayer(doc,kind,value)
      result.push(Array.from(context(doc.flatten()).getImageData(0,0,1,1).data))
      doc.undo()
    }
    return result
  })
  expect(result).toEqual([
    [62,62,62,255],[58,90,154,255],[0,32,128,255],[62,62,62,255],
    [47,90,176,255],[0,0,0,255],[0,85,170,255]
  ])
})
