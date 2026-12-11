import {test,expect} from '@playwright/test'
import {readFile} from 'node:fs/promises'

test('the perspective crop has an editable output size, real preview, and reversible canvas resize',async ({page})=>{
  await page.goto('/foto')
  await expect(page.getByRole('button',{name:'Close Alpine Reverie'})).toBeVisible()
  const art=page.getByTestId('artboard')
  const original=await art.evaluate(element=>element.style.width)
  async function start(){
    await page.getByRole('button',{name:'Image',exact:true}).click()
    await page.getByRole('button',{name:'Perspective crop on canvas',exact:true}).click()
  }
  await start()
  const frame=page.getByTestId('transform-move')
  const before=await frame.getAttribute('points')
  const handle=(await page.getByTestId('transform-scale-1').boundingBox())!
  await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2)
  await page.mouse.down()
  await page.mouse.move(handle.x+handle.width/2-40,handle.y+handle.height/2+25,{steps:5})
  await page.mouse.up()
  await expect(frame).not.toHaveAttribute('points',before!)
  await page.getByRole('button',{name:'Preview and size…',exact:true}).click()
  const dialog=page.getByRole('dialog')
  await dialog.getByLabel('Output width (px)').fill('680')
  await dialog.getByLabel('Output height (px)').fill('420')
  await dialog.getByRole('button',{name:'Preview',exact:true}).click()
  await expect(dialog.getByRole('img',{name:'Perspective crop preview'})).toBeVisible()
  await expect(art).toHaveCSS('width',original)
  await dialog.getByRole('button',{name:'Crop document',exact:true}).click()
  await expect(art).toHaveCSS('width','680px')
  await expect(art).toHaveCSS('height','420px')
  await expect(page.locator('.layer-row')).toHaveCount(2)
  await page.getByRole('button',{name:'Undo',exact:true}).click()
  await expect(art).toHaveCSS('width',original)
})

test('dragging a linear gradient respects the marquee and renders real raster pixels',async ({page})=>{
  await page.goto('/foto')
  await expect(page.getByRole('button',{name:'Close Alpine Reverie'})).toBeVisible()
  await page.getByRole('button',{name:'New document',exact:true}).click()
  const modal=page.getByRole('dialog')
  await modal.getByLabel('Name',{exact:true}).fill('Gradient')
  await modal.getByLabel('Width (px)').fill('320')
  await modal.getByLabel('Height (px)').fill('160')
  await modal.getByRole('button',{name:'Create document'}).click()
  const board=(await page.getByTestId('artboard').boundingBox())!
  const drag=async(x:number,y:number,dx:number,dy:number)=>{
    await page.mouse.move(board.x+x,board.y+y);await page.mouse.down()
    await page.mouse.move(board.x+x+dx,board.y+y+dy,{steps:8});await page.mouse.up()
  }
  await page.getByRole('button',{name:'Rectangular marquee',exact:true}).click()
  await drag(25,20,270,120)
  await page.getByRole('button',{name:'Gradient',exact:true}).click()
  await page.keyboard.press('d')
  await expect(page.getByLabel('Gradient shape')).toHaveValue('linear')
  await drag(40,70,230,0)
  await expect(page.getByRole('button',{name:'Undo',exact:true})).toBeEnabled()
  await page.getByRole('button',{name:'Export',exact:true}).click()
  const saved=page.waitForEvent('download')
  await page.getByRole('button',{name:'Export image',exact:true}).click()
  const bytes=[...await readFile((await (await saved).path())!)]
  const pixels=await page.evaluate(async data=>{
    const bitmap=await createImageBitmap(new Blob([Uint8Array.from(data)],{type:'image/png'}))
    const canvas=document.createElement('canvas');canvas.width=320;canvas.height=160
    const ctx=canvas.getContext('2d')!;ctx.drawImage(bitmap,0,0)
    return [[20,90],[40,90],[155,90],[270,90],[302,90]].map(([x,y])=>Array.from(ctx.getImageData(x,y,1,1).data))
  },bytes)
  expect(pixels[0]).toEqual([0,0,0,0])
  expect(pixels[1][0]).toBeLessThan(3)
  expect(pixels[2][0]).toBeGreaterThan(120)
  expect(pixels[2][0]).toBeLessThan(136)
  expect(pixels[3]).toEqual([255,255,255,255])
  expect(pixels[4]).toEqual([0,0,0,0])
})

test('perspective crop transforms a locked layer and its mask across tile boundaries',async ({page})=>{
  await page.goto('http://127.0.0.1:3001/foto')
  const result=await page.evaluate(async ()=>{
    const {PaintDocument,makeLayer,context,surface}=await import('/src/apps/foto/engine/document.ts')
    const {preparePerspectiveCrop}=await import('/src/apps/foto/engine/perspective-crop.ts')
    const {perspectiveMatrix,project}=await import('/src/apps/foto/engine/perspective.ts')
    const doc=new PaintDocument('Crop',520,200),layer=makeLayer('source')
    const first=surface(),second=surface(),mask=surface()
    context(first).fillStyle='#f02836';context(first).fillRect(0,0,256,200)
    context(second).fillStyle='#2450cf';context(second).fillRect(0,0,256,200)
    context(mask).fillStyle='#fff';context(mask).fillRect(0,0,256,200);context(mask).clearRect(55,40,120,115)
    layer.pixels=new Map([['0,0',first],['1,0',second]]);layer.mask=new Map([['1,0',mask]]);layer.locked=true
    doc.layers=[layer];doc.active=layer.id
    doc.groupLayer()
    const quad=[{x:60,y:15},{x:460,y:28},{x:420,y:181},{x:46,y:162}] as [{x:number;y:number},{x:number;y:number},{x:number;y:number},{x:number;y:number}]
    const width=330,height=145
    const toOutput=perspectiveMatrix({x:0,y:0,w:width,h:height},quad).inverse()
    const sample=(x:number,y:number)=>{
      const p=project(toOutput,x,y)
      return Array.from(context(doc.flatten()).getImageData(Math.floor(p.x),Math.floor(p.y),1,1).data)
    }
    const result=await preparePerspectiveCrop(doc,quad,width,height)
    const sizeBefore=[doc.width,doc.height]
    doc.applyPerspectiveCrop(result)
    const pixels=[sample(200,70),sample(275,70),sample(330,90)]
    const sizeAfter=[doc.width,doc.height],structure=doc.layers.every(node=>node.group||node.locked&&node.parentId===doc.active)
    doc.undo()
    return {sizeBefore,pixels,sizeAfter,structure,undone:[doc.width,doc.height],original:doc.findLayer(layer.id)===layer}
  })
  expect(result.sizeBefore).toEqual([520,200])
  expect(result.sizeAfter).toEqual([330,145])
  expect(result.structure).toBe(true)
  expect(result.pixels).toEqual([[240,40,54,255],[36,80,207,255],[0,0,0,0]])
  expect(result.undone).toEqual(result.sizeBefore)
  expect(result.original).toBe(true)
})

test('radial and mask gradients respect transparency and alpha lock',async ({page})=>{
  await page.goto('http://127.0.0.1:3001/foto')
  const result=await page.evaluate(async ()=>{
    const {PaintDocument,makeLayer,context}=await import('/src/apps/foto/engine/document.ts')
    const {paintGradient}=await import('/src/apps/foto/engine/gradient.ts')
    const doc=new PaintDocument('Gradient',300,100),layer=makeLayer('Raster')
    doc.layers=[layer];doc.active=layer.id
    const alpha=(x:number,y:number)=>context(doc.flatten()).getImageData(x,y,1,1).data[3]
    const paint={style:'radial',stops:'transparent',foreground:'#ff0000',background:'#ffffff',opacity:1} as const
    await paintGradient(doc,{x:180.5,y:50.5},{x:290.5,y:50.5},paint)
    const radial=[alpha(180,50),alpha(235,50),alpha(295,50)]
    doc.props(layer,{alphaLocked:true},'Alpha lock')
    await paintGradient(doc,{x:120,y:50},{x:150,y:50},{...paint,style:'linear',stops:'background'})
    const locked=alpha(235,50)
    doc.props(layer,{mask:new Map()},'Mask')
    doc.focus(layer.id,true)
    await paintGradient(doc,{x:180.5,y:50.5},{x:240.5,y:50.5},{...paint,style:'linear',stops:'background',foreground:'#000000'})
    const mask=[alpha(180,50),alpha(210,50),alpha(245,50)]
    doc.undo()
    return {radial,locked,mask,undo:alpha(180,50)}
  })
  expect(result.radial[0]).toBe(255)
  expect(result.radial[1]).toBeGreaterThanOrEqual(126)
  expect(result.radial[1]).toBeLessThanOrEqual(129)
  expect(result.radial[2]).toBe(0)
  expect(result.locked).toBe(result.radial[1])
  expect(result.mask[0]).toBe(0)
  expect(result.mask[1]).toBeGreaterThan(60)
  expect(result.mask[1]).toBeLessThan(110)
  expect(result.undo).toBe(255)
})
