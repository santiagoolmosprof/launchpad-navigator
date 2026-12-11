import {test,expect} from '@playwright/test'

async function openAdjustment(page:import('@playwright/test').Page){
  await page.getByRole('button',{name:'Filter',exact:true}).click()
  await page.getByRole('button',{name:'Add adjustment layer…',exact:true}).click()
  return page.getByRole('dialog')
}

test('live adjustment comparison updates real pixels without adding a layer on cancel',async ({page})=>{
  await page.goto('/foto')
  await expect(page.getByRole('button',{name:'Close Alpine Reverie'})).toBeVisible()
  const baseline=await page.locator('.layer-row').count()
  const dialog=await openAdjustment(page)
  const after=dialog.locator('canvas[aria-label="After adjustment preview"]')
  const before=dialog.locator('canvas[aria-label="Before adjustment preview"]')
  const pixels=(canvas:typeof after)=>canvas.evaluate((node:HTMLCanvasElement)=>{
    const ctx=node.getContext('2d')!
    return Array.from(ctx.getImageData(node.width/2|0,node.height/2|0,1,1).data)
  })
  await expect.poll(async()=> (await pixels(after))[3]).toBe(255)
  const old=await pixels(after)
  await dialog.getByLabel('Adjustment amount').fill('65')
  await expect.poll(()=>pixels(after)).not.toEqual(old)
  await dialog.getByRole('button',{name:'Before',exact:true}).click()
  await expect(before).toBeVisible()
  await expect(after).toBeHidden()
  const unaltered=await pixels(before)
  await dialog.getByRole('button',{name:'Cancel',exact:true}).click()
  await expect(page.locator('.layer-row')).toHaveCount(baseline)
  await expect(page.getByRole('button',{name:'Undo',exact:true})).toBeDisabled()
  const next=await openAdjustment(page)
  await next.getByRole('button',{name:'Before',exact:true}).click()
  await expect.poll(()=>pixels(before)).toEqual(unaltered)
})

test('selected pixels can be previewed, moved and undone in the workspace',async ({page})=>{
  await page.goto('/foto')
  await expect(page.getByRole('button',{name:'Close Alpine Reverie'})).toBeVisible()
  await page.getByRole('button',{name:'New document',exact:true}).click()
  const dialog=page.getByRole('dialog')
  await dialog.getByLabel('Name',{exact:true}).fill('Selected transform')
  await dialog.getByLabel('Width (px)').fill('250')
  await dialog.getByLabel('Height (px)').fill('170')
  await dialog.getByRole('button',{name:'Create document'}).click()
  const board=(await page.getByTestId('artboard').boundingBox())!
  await page.getByRole('button',{name:'Rectangular marquee',exact:true}).click()
  await page.mouse.move(board.x+20,board.y+20);await page.mouse.down()
  await page.mouse.move(board.x+100,board.y+90,{steps:6});await page.mouse.up()
  await page.getByRole('button',{name:'Edit',exact:true}).click()
  await page.getByRole('button',{name:'Fill with foreground',exact:true}).click()
  const path=page.locator('.marquee path').first()
  const original=await path.getAttribute('d')
  await page.getByRole('button',{name:'Edit',exact:true}).click()
  await page.getByRole('button',{name:/^Free transform…/}).click()
  await dialog.getByLabel('Horizontal offset').fill('60')
  await dialog.getByLabel('Pivot X (px)').fill('30')
  await dialog.getByRole('button',{name:'Preview',exact:true}).click()
  await expect(dialog.getByRole('img',{name:'Transformed document preview'})).toBeVisible()
  await expect(path).toHaveAttribute('d',original!)
  await dialog.getByRole('button',{name:'Apply transform',exact:true}).click()
  await expect(path).not.toHaveAttribute('d',original!)
  await page.getByRole('button',{name:'Undo',exact:true}).click()
  await expect(path).toHaveAttribute('d',original!)
})

test('selected pixels cross tiles while keeping unselected pixels and the layer mask intact',async ({page})=>{
  await page.goto('http://127.0.0.1:3001/foto')
  const result=await page.evaluate(async ()=>{
    const {PaintDocument,makeLayer,context,surface}=await import('/src/apps/foto/engine/document.ts')
    const {paintRegion}=await import('/src/apps/foto/engine/adjustments.ts')
    const {transformLayer,applyTransform,defaultTransform}=await import('/src/apps/foto/engine/transform.ts')
    const doc=new PaintDocument('Move pieces',530,120),layer=makeLayer('source')
    doc.layers=[layer];doc.active=layer.id
    doc.select({x:235,y:20,w:42,h:30})
    paintRegion(doc,'#f01837')
    doc.select({x:270,y:20,w:5,h:30})
    paintRegion(doc,'#2159a0')
    const mask=surface(),maskCtx=context(mask)
    maskCtx.fillStyle='#fff';maskCtx.fillRect(0,0,256,256);maskCtx.clearRect(36,20,3,30)
    doc.props(layer,{mask:new Map([['1,0',mask]])},'Mask')
    doc.select({x:240,y:20,w:25,h:30})
    const selection=doc.selection
    const px=(x:number)=>Array.from(context(doc.flatten()).getImageData(x,30,1,1).data)
    const preview=await transformLayer(doc,{...defaultTransform,x:50,sampling:'nearest'})
    const before=[px(244),px(286),px(272)]
    applyTransform(doc,preview)
    const actual=[px(244),px(286),px(290),px(293),px(298),px(272),px(239)]
    const movedSelection=doc.selection
    const preserved=layer.mask?.get('1,0')===mask
    doc.undo()
    return {before,actual,movedX:movedSelection?.x,movedWidth:movedSelection?.w,preserved,selectionRestored:doc.selection===selection,undo:[px(244),px(286),px(272)]}
  })
  expect(result.before).toEqual([[240,24,55,255],[0,0,0,0],[33,89,160,255]])
  expect(result.actual).toEqual([
    [0,0,0,0],[0,0,0,0],[240,24,55,255],[0,0,0,0],
    [240,24,55,255],[33,89,160,255],[240,24,55,255]
  ])
  expect([result.movedX,result.movedWidth,result.preserved,result.selectionRestored]).toEqual([290,25,true,true])
  expect(result.undo).toEqual(result.before)
})
