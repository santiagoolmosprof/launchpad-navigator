import {test,expect} from '@playwright/test'

test('canvas handles move, scale and rotate artwork, then cancel or apply in one history step',async ({page})=>{
  await page.goto('/foto')
  await expect(page.getByRole('button',{name:'Close Alpine Reverie'})).toBeVisible()
  await page.getByRole('button',{name:'New document',exact:true}).click()
  const modal=page.getByRole('dialog')
  await modal.getByLabel('Name',{exact:true}).fill('Handles')
  await modal.getByLabel('Width (px)').fill('280')
  await modal.getByLabel('Height (px)').fill('210')
  await modal.getByRole('button',{name:'Create document'}).click()
  const board=(await page.getByTestId('artboard').boundingBox())!
  const drag=async(x:number,y:number,dx:number,dy:number)=>{
    await page.mouse.move(x,y);await page.mouse.down()
    await page.mouse.move(x+dx,y+dy,{steps:6});await page.mouse.up()
  }
  await page.getByRole('button',{name:'Rectangular marquee',exact:true}).click()
  await drag(board.x+30,board.y+50,104,75)
  const original=await page.locator('.marquee path').first().getAttribute('d')
  await page.getByRole('button',{name:'Edit',exact:true}).click()
  await page.getByRole('button',{name:'Fill with foreground',exact:true}).click()
  const start=async()=>{
    await page.getByRole('button',{name:'Edit',exact:true}).click()
    await page.getByRole('button',{name:'Transform on canvas',exact:true}).click()
  }
  await start()
  const frame=page.getByTestId('transform-move')
  const before=await frame.getAttribute('points')
  await drag(board.x+49,board.y+70,32,14)
  await expect(frame).not.toHaveAttribute('points',before!)
  const pivot=page.getByTestId('transform-pivot')
  const pivotStart=(await pivot.boundingBox())!
  const translated=await frame.getAttribute('points')
  await drag(pivotStart.x+pivotStart.width/2,pivotStart.y+pivotStart.height/2,11,7)
  await expect(frame).toHaveAttribute('points',translated!)
  const scale=page.getByTestId('transform-scale-2')
  const corner=(await scale.boundingBox())!
  const scaledFrom=await frame.getAttribute('points')
  await drag(corner.x+corner.width/2,corner.y+corner.height/2,23,19)
  await expect(frame).not.toHaveAttribute('points',scaledFrom!)
  const rotate=(await page.getByTestId('transform-rotate').boundingBox())!
  const rotatedFrom=await frame.getAttribute('points')
  await drag(rotate.x+rotate.width/2,rotate.y+rotate.height/2,30,0)
  await expect(frame).not.toHaveAttribute('points',rotatedFrom!)
  await page.getByRole('button',{name:'Cancel transform',exact:true}).click()
  await expect(frame).toHaveCount(0)
  await expect(page.locator('.marquee path').first()).toHaveAttribute('d',original!)
  await start()
  await drag(board.x+49,board.y+70,32,14)
  await page.getByRole('button',{name:'Apply transform',exact:true}).click()
  await expect(frame).toHaveCount(0)
  await expect(page.locator('.marquee path').first()).not.toHaveAttribute('d',original!)
  await page.getByRole('button',{name:'Undo',exact:true}).click()
  await expect(page.locator('.marquee path').first()).toHaveAttribute('d',original!)
  await page.getByRole('button',{name:'Select',exact:true}).click()
  await page.getByRole('button',{name:'Feather selection…',exact:true}).click()
  await modal.getByLabel('Feather radius (px)').fill('9')
  await modal.getByRole('button',{name:'Apply feather',exact:true}).click()
  await expect(page.locator('.marquee path').first()).not.toHaveAttribute('d',original!)
  await page.getByRole('button',{name:'Undo',exact:true}).click()
  await expect(page.locator('.marquee path').first()).toHaveAttribute('d',original!)
})

test('feathered coverage is continuous across tiles and constrains real paint',async ({page})=>{
  await page.goto('http://127.0.0.1:3001/foto')
  const result=await page.evaluate(async ()=>{
    const {PaintDocument,makeLayer,context}=await import('/src/apps/foto/engine/document.ts')
    const {featherSelection}=await import('/src/apps/foto/engine/refine-selection.ts')
    const {paintRegion}=await import('/src/apps/foto/engine/adjustments.ts')
    const doc=new PaintDocument('Soft edges',520,96),layer=makeLayer('source')
    doc.layers=[layer];doc.active=layer.id
    const rectangle={x:226,y:24,w:60,h:44}
    doc.select(await featherSelection(doc,rectangle,12))
    paintRegion(doc,'#f00a38')
    const ctx=context(doc.flatten())
    const alpha=(x:number,y:number)=>ctx.getImageData(x,y,1,1).data[3]
    return {centre:[alpha(255,43),alpha(256,43)],seam:[alpha(255,24),alpha(256,24)],inside:alpha(240,29),outside:alpha(240,17),far:alpha(240,6)}
  })
  expect(result.centre).toEqual([255,255])
  expect(result.seam[0]).toBe(result.seam[1])
  expect(result.inside).toBeGreaterThan(result.seam[0])
  expect(result.seam[0]).toBeGreaterThan(result.outside)
  expect(result.outside).toBeGreaterThan(0)
  expect(result.far).toBe(0)
})
