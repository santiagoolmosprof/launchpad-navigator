import {test,expect} from '@playwright/test'

test('continuous pressure strokes cross tile boundaries and only notify the UI on commit',async ({page})=>{
  await page.goto('http://127.0.0.1:3001/foto')
  const result=await page.evaluate(async ()=>{
    const {PaintDocument,makeLayer,context}=await import('/src/apps/foto/engine/document.ts')
    const {Stroke,BRUSHES}=await import('/src/apps/foto/engine/brush.ts')
    const doc=new PaintDocument('Pressure',800,160)
    doc.layers=[makeLayer('Paint')];doc.active=doc.layers[0].id
    const changes={ui:0,render:0}
    doc.listeners.add(()=>changes.ui++)
    doc.renderListeners.add(()=>changes.render++)
    const stroke=new Stroke(doc,BRUSHES[0],26,.45,'#2ca6d4',false)
    for(let i=0;i<120;i++)stroke.add([{x:20+i*6,y:80,pressure:i%2?.17:1}])
    const during={...changes}
    stroke.finish()
    const ctx=context(doc.flatten())
    const values=Array.from({length:690},(_,i)=>ctx.getImageData(i+30,80,1,1).data[3])
    return {during,after:changes,min:Math.min(...values),max:Math.max(...values),history:doc.history.length}
  })
  expect(result.during.ui).toBe(0)
  expect(result.during.render).toBeGreaterThan(0)
  expect(result.after.ui).toBe(1)
  expect(result.history).toBe(1)
  expect(result.min).toBeGreaterThanOrEqual(112)
  expect(result.max).toBeLessThanOrEqual(116)
})

test('brush library search, favourites and dynamics update the active workspace',async ({page})=>{
  await page.goto('/foto')
  await expect(page.getByRole('button',{name:'Close Alpine Reverie'})).toBeVisible()
  await page.getByRole('button',{name:'Brush library',exact:true}).click()
  const search=page.getByRole('searchbox',{name:'Search brushes'})
  await search.fill('marker')
  const marker=page.getByRole('button',{name:/^Chisel Marker/})
  await expect(marker).toBeVisible()
  await expect(page.getByRole('button',{name:/^Pastel Chalk/})).toHaveCount(0)
  await page.getByRole('button',{name:'Favourite Chisel Marker'}).click()
  await search.fill('')
  await page.getByRole('button',{name:'Show favourite brushes'}).click()
  await marker.click()
  await expect(page.getByRole('combobox',{name:'Brush preset'}).locator('option:checked')).toHaveText('Chisel Marker')
  await page.getByRole('slider',{name:'Brush flow'}).fill('37')
  await page.getByRole('slider',{name:'Stroke smoothing'}).fill('29')
  await expect(page.getByText('37%',{exact:true})).toBeVisible()
  await expect(page.getByText('29%',{exact:true})).toBeVisible()
})

test('the scratchpad paints real pixels without adding a document history entry',async ({page})=>{
  await page.goto('/foto')
  await expect(page.getByRole('button',{name:'Close Alpine Reverie'})).toBeVisible()
  await page.getByRole('button',{name:'Brush library',exact:true}).click()
  await page.getByRole('button',{name:'Test brush',exact:true}).click()
  const pad=page.locator('canvas[aria-label="Brush test canvas"]')
  const box=(await pad.boundingBox())!
  const hasInk=()=>pad.evaluate((canvas:HTMLCanvasElement)=>{
    const data=canvas.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height).data
    return data.some((value,index)=>index%4===3&&value>0)
  })
  await page.mouse.click(box.x+50,box.y+55)
  await expect.poll(hasInk).toBe(true)
  await page.getByRole('button',{name:'Clear test canvas'}).click()
  await expect.poll(hasInk).toBe(false)
  await page.getByRole('button',{name:'Close dialog'}).click()
  await expect(page.getByRole('button',{name:'Undo',exact:true})).toBeDisabled()
})
