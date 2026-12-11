import {test,expect} from '@playwright/test'
import {readFile} from 'node:fs/promises'

test('Liquify brushes preview a draft and cancel or commit as one history entry',async ({page})=>{
  await page.goto('/foto')
  await expect(page.getByRole('button',{name:'Close Alpine Reverie'})).toBeVisible()
  await page.getByRole('button',{name:'New document',exact:true}).click()
  const modal=page.getByRole('dialog')
  await modal.getByLabel('Name',{exact:true}).fill('Liquify study')
  await modal.getByLabel('Width (px)').fill('280')
  await modal.getByLabel('Height (px)').fill('210')
  await modal.getByRole('button',{name:'Create document'}).click()
  const board=(await page.getByTestId('artboard').boundingBox())!
  const drag=async(x:number,y:number,dx:number,dy:number)=>{
    await page.mouse.move(board.x+x,board.y+y);await page.mouse.down()
    await page.mouse.move(board.x+x+dx,board.y+y+dy,{steps:8});await page.mouse.up()
  }
  await page.getByRole('button',{name:'Rectangular marquee',exact:true}).click()
  await drag(56,60,98,90)
  await page.getByRole('button',{name:'Edit',exact:true}).click()
  await page.getByRole('button',{name:'Fill with foreground',exact:true}).click()
  await page.keyboard.press('Control+d')
  await page.getByRole('button',{name:'History',exact:true}).click()
  const open=async()=>{
    await page.getByRole('button',{name:'Edit',exact:true}).click()
    await page.getByRole('button',{name:'Liquify on canvas',exact:true}).click()
  }
  const controls=page.getByLabel('Liquify controls')
  await open()
  await controls.getByLabel('Grid',{exact:true}).check()
  const grid=page.locator('.liquify-grid')
  const baseline=await grid.getAttribute('d')
  const mode=controls.getByLabel('Liquify mode')
  const freeze=page.locator('.liquify-freeze-preview')
  await mode.selectOption('freeze')
  await page.mouse.click(board.x+105,board.y+100)
  await expect(freeze).toHaveCount(1)
  await expect(controls.getByRole('button',{name:'Apply liquify'})).toBeDisabled()
  await controls.getByLabel('Show freeze').uncheck()
  await expect(freeze).toHaveCount(0)
  await controls.getByLabel('Show freeze').check()
  await controls.getByRole('button',{name:'Clear freeze'}).click()
  await expect(freeze).toHaveCount(0)
  await controls.getByRole('button',{name:'Undo stroke',exact:true}).click()
  await expect(freeze).toHaveCount(1)
  await controls.getByRole('button',{name:'Clear freeze'}).click()
  await mode.selectOption('push')
  await drag(118,105,38,19)
  await expect(grid).not.toHaveAttribute('d',baseline!)
  await controls.getByRole('button',{name:'Undo stroke',exact:true}).click()
  await expect(grid).toHaveAttribute('d',baseline!)
  await controls.getByLabel('Liquify mode').selectOption('bloat')
  await page.mouse.click(board.x+105,board.y+100)
  await expect(grid).not.toHaveAttribute('d',baseline!)
  await controls.getByRole('button',{name:'Cancel',exact:true}).click()
  await expect(page.getByRole('button',{name:'Liquify',exact:true})).toHaveCount(0)
  await open()
  await drag(118,105,40,16)
  await controls.getByRole('button',{name:'Apply liquify',exact:true}).click()
  await expect(controls).toHaveCount(0)
  await expect(page.getByRole('button',{name:'Liquify',exact:true})).toHaveCount(1)
  await page.getByRole('button',{name:'Undo',exact:true}).click()
  await expect(page.getByRole('button',{name:'Fill with foreground',exact:true})).toHaveClass('selected')
  await open()
  const beforeZoom=(await page.getByTestId('artboard').boundingBox())!.width
  await page.getByRole('button',{name:'Zoom in',exact:true}).click()
  await expect.poll(async()=> (await page.getByTestId('artboard').boundingBox())!.width).toBeGreaterThan(beforeZoom)
})

test('inverse field pushes real pixels and their mask over a tile boundary without rewriting distant tiles',async ({page})=>{
  await page.goto('http://127.0.0.1:3001/foto')
  const result=await page.evaluate(async ()=>{
    const {PaintDocument,makeLayer,context,surface}=await import('/src/apps/foto/engine/document.ts')
    const {LiquifyField,prepareLiquify,applyLiquify}=await import('/src/apps/foto/engine/liquify.ts')
    const doc=new PaintDocument('Liquify pixels',520,160),layer=makeLayer('source')
    const first=surface(),second=surface(),distant=surface(),mask=surface()
    context(first).fillStyle='#f02836';context(first).fillRect(225,40,31,85)
    context(second).fillStyle='#2450cf';context(second).fillRect(0,0,256,160)
    context(distant).fillStyle='#2450cf';context(distant).fillRect(0,0,8,160)
    context(mask).fillStyle='#fff';context(mask).fillRect(0,0,256,256);context(mask).clearRect(235,50,8,60)
    layer.pixels=new Map([['0,0',first],['1,0',second],['2,0',distant]])
    layer.mask=new Map([['0,0',mask]])
    doc.layers=[layer];doc.active=layer.id
    const field=new LiquifyField(520,160)
    field.stamp('push',{x:250,y:80},52,1,{x:18,y:0})
    const px=(x:number)=>Array.from(context(doc.flatten()).getImageData(x,80,1,1).data)
    const preview=await prepareLiquify(doc,field)
    const original=[px(254),px(264)],unchanged=preview.pixels.get('2,0')===distant
    applyLiquify(doc,preview)
    const transformed=[px(254),px(264)]
    doc.undo()
    const undo=[px(254),px(264)]
    const selection={x:256,y:54,w:18,h:60}
    doc.select(selection)
    const selective=await prepareLiquify(doc,field)
    applyLiquify(doc,selective)
    return {original,transformed,undo,unchanged,tiles:field.affected.size,selective:[px(254),px(264)],
      maskRemains:layer.mask.get('0,0')===mask,selectionRemains:doc.selection===selection}
  })
  expect(result.original).toEqual([[240,40,54,255],[36,80,207,255]])
  expect(result.transformed).toEqual([[0,0,0,0],[240,40,54,255]])
  expect(result.undo).toEqual(result.original)
  expect(result.unchanged).toBe(true)
  expect(result.tiles).toBe(2)
  expect(result.selective).toEqual([[240,40,54,255],[240,40,54,255]])
  expect([result.maskRemains,result.selectionRemains]).toEqual([true,true])
})

test('Pucker, Bloat, Twirl and Restore alter a local vector field and preserve snapshots',async ({page})=>{
  await page.goto('http://127.0.0.1:3001/foto')
  const result=await page.evaluate(async ()=>{
    const {LiquifyField}=await import('/src/apps/foto/engine/liquify.ts')
    const centre={x:64,y:64},out={x:0,y:0}
    const pucker=new LiquifyField(512,512)
    pucker.stamp('pucker',centre,48,1);pucker.displacement(76,64,out)
    const pinch=out.x
    const bloat=new LiquifyField(512,512)
    bloat.stamp('bloat',centre,48,1);bloat.displacement(76,64,out)
    const bulge=out.x
    const twirl=new LiquifyField(512,512)
    twirl.stamp('twirl',centre,48,1);twirl.displacement(76,64,out)
    const twist=out.y
    const draft=bloat.clone()
    draft.stamp('restore',{x:76,y:64},32,1);draft.displacement(76,64,out)
    const restored=out.x
    bloat.displacement(76,64,out)
    const snapshot=out.x
    draft.displacement(450,450,out)
    return {pinch,bulge,twist,restored,snapshot,distant:[out.x,out.y]}
  })
  expect(result.pinch).toBeGreaterThan(0)
  expect(result.bulge).toBeLessThan(0)
  expect(result.twist).toBeLessThan(0)
  expect(result.restored).toBeCloseTo(0,8)
  expect(result.snapshot).toBe(result.bulge)
  expect(result.distant).toEqual([0,0])
})

test('Liquify freeze preserves pixels and mask, thaw permits warping and smooth attenuates a peak',async ({page})=>{
  await page.goto('http://127.0.0.1:3001/foto')
  const result=await page.evaluate(async ()=>{
    const {PaintDocument,makeLayer,context,surface}=await import('/src/apps/foto/engine/document.ts')
    const {LiquifyField,prepareLiquify}=await import('/src/apps/foto/engine/liquify.ts')
    const doc=new PaintDocument('Freeze',160,160),layer=makeLayer('source')
    const key='0,0',tile=surface(),mask=surface()
    context(tile).fillStyle='#f02836';context(tile).fillRect(0,0,80,160)
    context(tile).fillStyle='#2450cf';context(tile).fillRect(80,0,80,160)
    context(mask).fillStyle='#fff';context(mask).fillRect(80,0,80,160)
    layer.pixels.set(key,tile);layer.mask=new Map([[key,mask]])
    doc.layers=[layer];doc.active=layer.id
    const centre={x:92,y:80},motion={x:30,y:0},out={x:0,y:0}
    const field=new LiquifyField(160,160)
    field.stamp('freeze',centre,24,1)
    const freezeOnly=field.affected.size===0
    field.stamp('push',centre,44,1,motion)
    field.stamp('smooth',centre,44,1)
    const protectedResult=await prepareLiquify(doc,field)
    const draft=field.clone()
    draft.stamp('thaw',centre,44,1)
    draft.stamp('push',centre,44,1,motion)
    const warpedResult=await prepareLiquify(doc,draft)
    const sample=(canvas:HTMLCanvasElement)=>Array.from(context(canvas).getImageData(92,80,1,1).data)
    const peak=new LiquifyField(160,160)
    peak.stamp('push',centre,5,1,motion)
    peak.displacement(92,80,out)
    const before=Math.abs(out.x)
    peak.stamp('smooth',centre,20,1)
    peak.displacement(92,80,out)
    return {freezeOnly,copyOnWrite:field.hasFreeze&&!draft.hasFreeze,before,after:Math.abs(out.x),
      protectedPixel:sample(protectedResult.pixels.get(key)!),protectedMask:sample(protectedResult.mask!.get(key)!)[3],
      warpedPixel:sample(warpedResult.pixels.get(key)!),warpedMask:sample(warpedResult.mask!.get(key)!)[3]}
  })
  expect(result.freezeOnly).toBe(true)
  expect(result.copyOnWrite).toBe(true)
  expect(result.protectedPixel).toEqual([36,80,207,255])
  expect(result.protectedMask).toBe(255)
  expect(result.warpedPixel).toEqual([240,40,54,255])
  expect(result.warpedMask).toBe(0)
  expect(result.after).toBeGreaterThan(0)
  expect(result.after).toBeLessThan(result.before)
})

test('Liquify reference follows the camera and is excluded from committed pixels',async ({page})=>{
  await page.goto('/foto')
  await expect(page.getByRole('button',{name:'Close Alpine Reverie'})).toBeVisible()
  await page.getByRole('button',{name:'New document',exact:true}).click()
  const modal=page.getByRole('dialog')
  await modal.getByLabel('Width (px)').fill('280')
  await modal.getByLabel('Height (px)').fill('210')
  await modal.getByRole('button',{name:'Create document'}).click()
  const board=(await page.getByTestId('artboard').boundingBox())!
  const drag=async(x:number,y:number,dx:number,dy:number)=>{
    await page.mouse.move(board.x+x,board.y+y);await page.mouse.down()
    await page.mouse.move(board.x+x+dx,board.y+y+dy,{steps:8});await page.mouse.up()
  }
  await page.getByRole('button',{name:'Rectangular marquee',exact:true}).click()
  await drag(56,60,98,90)
  const edit=page.getByRole('button',{name:'Edit',exact:true})
  await edit.click()
  await page.getByRole('button',{name:'Fill with foreground',exact:true}).click()
  await page.keyboard.press('Control+d')
  const controls=page.getByLabel('Liquify controls')
  const open=async()=>{
    await edit.click()
    await page.getByRole('button',{name:'Liquify on canvas',exact:true}).click()
  }
  const exportPng=async()=>{
    await page.getByRole('button',{name:'Export',exact:true}).click()
    const download=page.waitForEvent('download')
    await page.getByRole('button',{name:'Export image',exact:true}).click()
    return readFile((await (await download).path())!)
  }
  const warp=async()=>{
    await drag(118,105,38,19)
    await controls.getByRole('button',{name:'Apply liquify',exact:true}).click()
    await expect(controls).toHaveCount(0)
  }
  await open()
  await warp()
  const withoutReference=await exportPng()
  await page.keyboard.press('Control+z')
  await open()
  const chooser=page.waitForEvent('filechooser')
  await controls.getByRole('button',{name:'Add reference'}).click()
  await (await chooser).setFiles('public/goya/alpine-study.jpg')
  const image=page.locator('.liquify-reference')
  await expect(image).toHaveAttribute('href',/^blob:/)
  await expect(image).toHaveAttribute('opacity','0.4')
  await controls.getByRole('slider',{name:'Reference opacity'}).focus()
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowRight')
  await expect(image).toHaveAttribute('opacity','0.01')
  await controls.getByLabel('Show reference').uncheck()
  await expect(image).toHaveCount(0)
  await controls.getByLabel('Show reference').check()
  const before=await image.getAttribute('transform')
  await page.getByRole('button',{name:'Zoom in',exact:true}).click()
  await expect(image).not.toHaveAttribute('transform',before!)
  await page.getByRole('button',{name:'Zoom out',exact:true}).click()
  await expect(image).toHaveAttribute('transform',before!)
  await controls.getByRole('button',{name:'Remove reference'}).click()
  await expect(image).toHaveCount(0)
  await controls.getByLabel('Liquify reference image').setInputFiles('public/goya/alpine-study.jpg')
  await expect(image).toHaveCount(1)
  await warp()
  expect(await exportPng()).toEqual(withoutReference)
  await open()
  await expect(image).toHaveCount(0)
})
