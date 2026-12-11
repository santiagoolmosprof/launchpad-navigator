import {test,expect,type Page} from '@playwright/test'
import {readFile} from 'node:fs/promises'

async function documentWithGuide(page:Page,layout?:'desktop'){
  await page.goto('/foto')
  if(layout)await page.getByLabel('Interface layout').selectOption(layout)
  await expect(page.getByRole('button',{name:'Close Alpine Reverie'})).toBeVisible()
  await page.getByRole('button',{name:'New document',exact:true}).click()
  const modal=page.getByRole('dialog')
  await modal.getByLabel('Name',{exact:true}).fill('Perspective study')
  await modal.getByLabel('Width (px)').fill('320')
  await modal.getByLabel('Height (px)').fill('240')
  await modal.getByRole('button',{name:'Create document'}).click()
  await page.getByRole('button',{name:'View',exact:true}).click()
  await page.getByRole('button',{name:'Perspective guide…',exact:true}).click()
  return page.getByRole('region',{name:'Perspective guide settings'})
}

async function png(page:Page){
  await page.getByRole('button',{name:'Export',exact:true}).click()
  const pending=page.waitForEvent('download')
  await page.getByRole('button',{name:'Export image',exact:true}).click()
  return readFile((await (await pending).path())!)
}

test('custom points can be added, moved, saved and restored while exports exclude the guide',async ({page})=>{
  const panel=await documentWithGuide(page)
  await panel.getByLabel('Guide projection').selectOption('custom')
  const board=(await page.getByTestId('artboard').boundingBox())!
  await panel.getByRole('button',{name:'Add point',exact:true}).click()
  await page.mouse.click(board.x+54,board.y+143)
  await panel.getByRole('button',{name:'Add point',exact:true}).click()
  await page.mouse.click(board.x+240,board.y+157)
  await expect(page.getByTestId('perspective-family')).toHaveCount(6)
  const handle=page.getByTestId('guide-point-0').locator('.perspective-hit')
  const box=(await handle.boundingBox())!,start=Number(await handle.getAttribute('cx'))
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2)
  await page.mouse.down()
  await page.mouse.move(box.x+box.width/2+21,box.y+box.height/2+12,{steps:5})
  await page.mouse.up()
  expect(Number(await handle.getAttribute('cx'))).toBeCloseTo(start+21,0)
  await page.keyboard.press('Control+z')
  expect(Number(await handle.getAttribute('cx'))).toBeCloseTo(start,0)
  await page.keyboard.press('Control+Shift+z')
  expect(Number(await handle.getAttribute('cx'))).toBeCloseTo(start+21,0)
  await panel.getByRole('button',{name:'Close guide settings'}).click()
  const visiblePng=await png(page)
  await page.getByRole('button',{name:'View',exact:true}).click()
  await page.getByRole('button',{name:'Hide drawing guide',exact:true}).click()
  expect(await png(page)).toEqual(visiblePng)
  await page.getByRole('button',{name:'View',exact:true}).click()
  await page.getByRole('button',{name:'Show drawing guide',exact:true}).click()
  const saved=page.waitForEvent('download')
  await page.keyboard.press('Control+Shift+s')
  const data=await readFile((await (await saved).path())!)
  const file=JSON.parse(data.toString())
  expect(file.version).toBe(3)
  expect(file.guide.points).toHaveLength(6)
  await page.getByRole('button',{name:'Close Perspective study',exact:true}).click()
  await page.locator('input[type=file]').setInputFiles({name:'perspective.gremio',mimeType:'application/json',buffer:data})
  await expect(page.getByTestId('perspective-family')).toHaveCount(6)
})

test('fisheye switches to a curved projection, and painting assist constrains real strokes',async ({page})=>{
  const panel=await documentWithGuide(page)
  await panel.getByLabel('Guide projection').selectOption('fisheye')
  await expect(page.getByTestId('perspective-family')).toHaveCount(3)
  await expect(page.getByRole('group',{name:'Fisheye handles'}).getByRole('button')).toHaveCount(5)
  const fan=(await page.getByTestId('perspective-family').first().getAttribute('d'))!
  const right=page.getByTestId('guide-point-0').locator('.perspective-hit')
  const left=page.getByTestId('guide-point-1').locator('.perspective-hit')
  const original=Number(await right.getAttribute('cx')),leftX=await left.getAttribute('cx')
  const handle=(await right.boundingBox())!
  await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2)
  await page.mouse.down()
  await page.mouse.move(handle.x+handle.width/2+34,handle.y+handle.height/2+7,{steps:5})
  await page.mouse.up()
  expect(Number(await right.getAttribute('cx'))).toBeCloseTo(original+34,0)
  await expect(left).toHaveAttribute('cx',leftX!)
  await expect(page.getByTestId('perspective-family').first()).not.toHaveAttribute('d',fan)
  const saved=page.waitForEvent('download')
  await page.keyboard.press('Control+Shift+s')
  const native=JSON.parse((await readFile((await (await saved).path())!)).toString())
  expect(native.guide.stretch[0]).toBeGreaterThan(1)
  await page.keyboard.press('Control+z')
  await expect(page.getByTestId('perspective-family').first()).toHaveAttribute('d',fan)

  await panel.getByLabel('Field of view (°)').fill('220')
  await panel.getByLabel('Field of view (°)').press('Enter')
  await expect(page.getByTestId('perspective-family').first()).not.toHaveAttribute('d',fan)
  await panel.getByLabel('Guide projection').selectOption('one')
  await panel.getByLabel('Drawing assist').check()
  await panel.getByRole('button',{name:'Close guide settings'}).click()
  await page.getByRole('slider',{name:'Size',exact:true}).fill('6')
  const board=(await page.getByTestId('artboard').boundingBox())!
  await page.mouse.move(board.x+25,board.y+180)
  await page.mouse.down()
  await page.mouse.move(board.x+25,board.y+186)
  await page.mouse.move(board.x+46,board.y+181,{steps:4})
  await page.mouse.move(board.x+155,board.y+204,{steps:10})
  await page.mouse.up()
  const bytes=[...await png(page)]
  const alpha=await page.evaluate(async data=>{
    const bitmap=await createImageBitmap(new Blob([Uint8Array.from(data)],{type:'image/png'}))
    const canvas=document.createElement('canvas');canvas.width=320;canvas.height=240
    const ctx=canvas.getContext('2d')!;ctx.drawImage(bitmap,0,0)
    return [[120,180],[120,198],[260,45]].map(([x,y])=>ctx.getImageData(x,y,1,1).data[3])
  },bytes)
  expect(alpha).toEqual([255,0,0])
  await page.getByRole('button',{name:'View',exact:true}).click()
  await page.getByRole('button',{name:'Perspective guide…',exact:true}).click()
  await panel.getByLabel('Guide projection').selectOption('two')
  await panel.getByRole('button',{name:'Close guide settings'}).click()
  await page.mouse.move(board.x+160,board.y+155)
  await page.mouse.down()
  await page.mouse.move(board.x+166,board.y+155)
  await page.mouse.move(board.x+163,board.y+222,{steps:10})
  await page.mouse.up()
  const verticalPng=[...await png(page)]
  const vertical=await page.evaluate(async data=>{
    const bitmap=await createImageBitmap(new Blob([Uint8Array.from(data)],{type:'image/png'}))
    const canvas=document.createElement('canvas');canvas.width=320;canvas.height=240
    const ctx=canvas.getContext('2d')!;ctx.drawImage(bitmap,0,0)
    return [[160,210],[167,210]].map(([x,y])=>ctx.getImageData(x,y,1,1).data[3])
  },verticalPng)
  expect(vertical).toEqual([255,0])
})

test('fisheye uses equidistant angular mapping and genuinely curved projected 3D lines',async ({page})=>{
  await page.goto('http://127.0.0.1:3001/foto')
  const result=await page.evaluate(async ()=>{
    const {guidePreset,guidePaths,projectFisheye,fisheyeVanishingPoints,guideConstraint,moveGuidePoint,validGuide}=await import('/src/apps/foto/engine/perspective-guide.ts')
    const guide=guidePreset('fisheye',600,600)
    const p=projectFisheye(guide,{x:1,y:0,z:1})!
    const sample=guidePaths(guide,600,600)[0].path.split('M')[1].split('L').map((pair:string)=>pair.split(' ').map(Number))
    const [a,b,c]=[sample[0],sample[48],sample[96]]
    const bend=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
    // The projected x-family is the image of a great circle in camera space.
    const start=projectFisheye(guide,{x:.1,y:.3,z:1})!
    const across=projectFisheye(guide,{x:.35,y:.3,z:1})!
    const constrain=guideConstraint(guide,start,1)!
    constrain(across)
    const onCurve=projectFisheye(guide,{x:1,y:.3,z:1})!
    const end=constrain(onCurve)[0]
    const stretched=moveGuidePoint(guide,0,{x:guide.centre.x+guide.radius*1.5,y:guide.centre.y})
    const warpedStart=projectFisheye(stretched,{x:.1,y:.3,z:1})!
    const warpedAcross=projectFisheye(stretched,{x:.35,y:.3,z:1})!
    const warpedTarget=projectFisheye(stretched,{x:1,y:.3,z:1})!
    const warpAssist=guideConstraint(stretched,warpedStart,1)!
    warpAssist(warpedAcross)
    const snapped=warpAssist(warpedTarget)[0]
    const warpError=Math.hypot(snapped.x-warpedTarget.x,snapped.y-warpedTarget.y)
    const extent=fisheyeVanishingPoints(stretched)[0].x-guide.centre.x
    return {mapped:(p.x-guide.centre.x)/guide.radius,count:fisheyeVanishingPoints(guide).length,bend,
      warpError,extent,valid:validGuide(stretched),behind:projectFisheye(guide,{x:0,y:0,z:-1}),snap:Math.hypot(end.x-onCurve.x,end.y-onCurve.y)}
  })
  expect(result.mapped).toBeCloseTo(.5,8)
  expect(result.count).toBe(5)
  expect(Math.abs(result.bend)).toBeGreaterThan(100)
  expect(result.behind).toBeNull()
  expect(result.snap).toBeLessThan(.001)
  expect(result.warpError).toBeLessThan(.001)
  expect(result.extent).toBeCloseTo(423,5)
  expect(result.valid).toBe(true)
})

test('assist waits for clear intent, retains pressure and supports verticals in two-point perspective',async ({page})=>{
  await page.goto('http://127.0.0.1:3001/foto')
  const result=await page.evaluate(async ()=>{
    const {guidePreset,guideConstraint}=await import('/src/apps/foto/engine/perspective-guide.ts')
    const guide=guidePreset('two',320,240),start={x:160,y:170}
    const atZoom=(zoom:number)=>{
      const constrain=guideConstraint<{x:number;y:number;pressure:number}>(guide,start,zoom)!
      const point=(x:number,y:number,pressure:number)=>({x:start.x+x/zoom,y:start.y+y/zoom,pressure})
      const first=constrain(point(6,0,.2))
      const locked=constrain(point(2,22,.55))
      const finished=constrain(point(45,50,.8),true)
      const shortStroke=guideConstraint(guide,start,zoom)!
      const short=shortStroke(point(0,5,.3),true)
      return {first,locked,finished,short}
    }
    const custom={...guidePreset('custom',320,240),points:[{x:260,y:170},{x:260,y:190}]}
    const close=guideConstraint(custom,start,1)!
    const uncertain=close({x:172,y:171.2})
    const clear=close({x:184,y:174.8})
    return {views:[atZoom(.5),atZoom(1),atZoom(4)],uncertain,clear}
  })
  for(const view of result.views){
    expect(view.first).toHaveLength(0)
    expect(view.locked.map(point=>point.pressure)).toEqual([.2,.55])
    expect(view.locked.every(point=>point.x===160)).toBe(true)
    expect(view.finished[0].x).toBe(160)
    expect(view.short[0].y).toBeGreaterThan(170)
  }
  expect(result.uncertain).toHaveLength(0)
  expect(result.clear[1].y).toBeCloseTo(174.8,5)
})

test.describe('Tablet workspace',()=>{
  test.use({viewport:{width:1024,height:768},hasTouch:true})
  test('places and selects vanishing points by touch and preserves tools when switching back',async ({page})=>{
    page.setDefaultTimeout(7500)
    await documentWithGuide(page,'desktop')
    await page.getByLabel('Interface layout').selectOption('tablet')
    await expect(page.locator('main')).toHaveClass(/layout-tablet/)
    const panel=page.getByRole('region',{name:'Perspective guide settings'})
    await panel.getByLabel('Guide projection').selectOption('custom')
    const board=(await page.getByTestId('artboard').boundingBox())!
    await panel.getByRole('button',{name:'Add point'}).tap()
    await page.touchscreen.tap(board.x+130,board.y+145)
    await expect(panel.getByRole('button',{name:'Select point 5'})).toHaveAttribute('aria-pressed','true')
    await panel.getByRole('button',{name:'Select point 1'}).tap()
    const hit=page.getByTestId('guide-point-4').locator('.perspective-hit')
    const target=(await hit.boundingBox())!
    await page.touchscreen.tap(target.x+target.width/2,target.y+target.height/2)
    await expect(panel.getByRole('button',{name:'Select point 5'})).toHaveAttribute('aria-pressed','true')
    const advanced=panel.getByRole('button',{name:'Guide settings',exact:true})
    await expect(advanced).toHaveAttribute('aria-expanded','false')
    await advanced.tap()
    await expect(advanced).toHaveAttribute('aria-expanded','true')
    const client=await page.context().newCDPSession(page)
    const touch=(type:'touchStart'|'touchMove'|'touchEnd',x:number,y:number)=>
      client.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]})
    const x=target.x+target.width/2,y=target.y+target.height/2
    await touch('touchStart',x,y)
    await touch('touchMove',x+28,y+18)
    await touch('touchEnd',0,0)
    await client.detach()
    await expect.poll(async()=> (await hit.boundingBox())!.x).toBeGreaterThan(target.x+20)
    const number=panel.getByLabel('Point X (px)')
    await number.fill('-1900')
    await number.press('Enter')
    await expect(hit).toBeVisible()
    await expect.poll(async()=> (await hit.boundingBox())!.x).toBeGreaterThanOrEqual(50)
    await panel.getByRole('button',{name:'Close guide settings'}).tap()
    await page.getByRole('button',{name:'Layers',exact:true}).tap()
    await page.getByRole('button',{name:'Add raster layer',exact:true}).tap()
    await page.getByRole('button',{name:'Close workspace panels'}).tap()
    await page.getByRole('button',{name:'Application menus'}).tap()
    await page.getByRole('button',{name:'Edit',exact:true}).tap()
    await expect(page.getByRole('button',{name:'Liquify on canvas',exact:true})).toBeVisible()
    await page.getByLabel('Interface layout').selectOption('desktop')
    await expect(page.locator('main')).toHaveClass(/layout-desktop/)
    await expect(page.getByRole('button',{name:'Edit',exact:true})).toBeVisible()
    await page.reload()
    await expect(page.getByLabel('Interface layout')).toHaveValue('desktop')
  })
})

test('2D and isometric guides rotate and persist, with assistance on real raster strokes',async ({page})=>{
  const panel=await documentWithGuide(page)
  const projection=panel.getByLabel('Guide projection')
  const baseline=await png(page)
  await projection.selectOption('grid')
  const families=page.getByTestId('perspective-family')
  await expect(families).toHaveCount(2)
  const spacing=panel.getByLabel('Grid spacing (px)')
  const original=await families.first().getAttribute('d')
  await spacing.fill('32')
  await spacing.press('Enter')
  await expect(families.first()).not.toHaveAttribute('d',original!)
  const rotation=panel.getByLabel('Grid rotation (°)')
  await rotation.fill('22')
  await rotation.press('Enter')
  const origin=page.getByTestId('guide-point-0').locator('.perspective-hit')
  const box=(await origin.boundingBox())!
  const x=box.x+box.width/2,y=box.y+box.height/2
  await page.mouse.move(x,y)
  await page.mouse.down()
  await page.mouse.move(x+18,y+12,{steps:5})
  await page.mouse.up()
  await expect.poll(async()=> (await origin.boundingBox())!.x).toBeGreaterThan(box.x+15)
  expect(await png(page)).toEqual(baseline)
  const saved=page.waitForEvent('download')
  await page.keyboard.press('Control+Shift+s')
  const data=await readFile((await (await saved).path())!)
  expect(JSON.parse(data.toString()).guide).toMatchObject({mode:'grid',spacing:32,roll:22,centre:{x:178,y:132}})
  await page.getByRole('button',{name:'Close guide settings'}).click()
  await page.getByRole('button',{name:'Close Perspective study',exact:true}).click()
  await page.locator('input[type=file]').setInputFiles({name:'grid.gremio',mimeType:'application/json',buffer:data})
  await expect(families).toHaveCount(2)
  await page.getByRole('button',{name:'View',exact:true}).click()
  await page.getByRole('button',{name:'Perspective guide…',exact:true}).click()
  await expect(rotation).toHaveValue('22')
  await projection.selectOption('isometric')
  await expect(families).toHaveCount(3)
  await panel.getByLabel('Drawing assist').check()
  await panel.getByRole('button',{name:'Close guide settings'}).click()
  await page.getByRole('slider',{name:'Size',exact:true}).fill('6')
  const board=(await page.getByTestId('artboard').boundingBox())!
  await page.mouse.move(board.x+35,board.y+40)
  await page.mouse.down()
  await page.mouse.move(board.x+165,board.y+130,{steps:12})
  await page.mouse.up()
  const alpha=await page.evaluate(async data=>{
    const bitmap=await createImageBitmap(new Blob([Uint8Array.from(data)],{type:'image/png'}))
    const canvas=document.createElement('canvas');canvas.width=320;canvas.height=240
    const ctx=canvas.getContext('2d')!;ctx.drawImage(bitmap,0,0)
    return [[120,89],[120,99]].map(([x,y])=>ctx.getImageData(x,y,1,1).data[3])
  },[...await png(page)])
  expect(alpha).toEqual([255,0])
})

test('parallel ruler rotates on canvas and guides strokes from different origins',async ({page})=>{
  const panel=await documentWithGuide(page)
  await panel.getByLabel('Guide projection').selectOption('parallel')
  await expect(page.getByTestId('perspective-family')).toHaveCount(1)
  const handle=page.getByTestId('guide-point-1').locator('.perspective-hit')
  const box=(await handle.boundingBox())!
  const x=box.x+box.width/2,y=box.y+box.height/2
  await page.mouse.move(x,y)
  await page.mouse.down()
  await page.mouse.move(x-24,y+72,{steps:8})
  await page.mouse.up()
  await expect(panel.getByLabel('Ruler angle (°)')).toHaveValue('45')
  await panel.getByLabel('Drawing assist').check()
  await panel.getByRole('button',{name:'Close guide settings'}).click()
  await page.getByRole('slider',{name:'Size',exact:true}).fill('6')
  const board=(await page.getByTestId('artboard').boundingBox())!
  for(const startY of [40,75]){
    await page.mouse.move(board.x+35,board.y+startY)
    await page.mouse.down()
    await page.mouse.move(board.x+135,board.y+startY+118,{steps:12})
    await page.mouse.up()
  }
  const alpha=await page.evaluate(async data=>{
    const bitmap=await createImageBitmap(new Blob([Uint8Array.from(data)],{type:'image/png'}))
    const canvas=document.createElement('canvas');canvas.width=320;canvas.height=240
    const ctx=canvas.getContext('2d')!;ctx.drawImage(bitmap,0,0)
    return [[100,105],[100,140],[100,116]].map(([x,y])=>ctx.getImageData(x,y,1,1).data[3])
  },[...await png(page)])
  expect(alpha).toEqual([255,255,0])
})

test('ellipse ruler handles resize the guide and assistance paints a concentric raster arc',async ({page})=>{
  const panel=await documentWithGuide(page)
  await panel.getByLabel('Guide projection').selectOption('ellipse')
  await expect(page.getByTestId('perspective-family')).toHaveCount(4)
  const guide=page.getByTestId('perspective-family').nth(1)
  const before=await guide.getAttribute('d')
  const box=(await page.getByTestId('guide-point-1').locator('.perspective-hit').boundingBox())!
  const x=box.x+box.width/2,y=box.y+box.height/2
  await page.mouse.move(x,y)
  await page.mouse.down()
  await page.mouse.move(x+18,y+12,{steps:5})
  await page.mouse.up()
  await expect(guide).not.toHaveAttribute('d',before!)
  for(const [label,value] of [['Width radius (px)','80'],['Height radius (px)','40'],['Ellipse rotation (°)','0']]){
    const input=panel.getByLabel(label)
    await input.fill(value)
    await input.press('Enter')
  }
  await panel.getByLabel('Drawing assist').check()
  await panel.getByRole('button',{name:'Close guide settings'}).click()
  await page.getByRole('slider',{name:'Size',exact:true}).fill('6')
  const board=(await page.getByTestId('artboard').boundingBox())!
  await page.mouse.move(board.x+240,board.y+120)
  await page.mouse.down()
  for(let i=1;i<=16;i++){
    const angle=Math.PI*i/32
    await page.mouse.move(board.x+160+104*Math.cos(angle),board.y+120+52*Math.sin(angle))
  }
  await page.mouse.up()
  const alpha=await page.evaluate(async data=>{
    const bitmap=await createImageBitmap(new Blob([Uint8Array.from(data)],{type:'image/png'}))
    const canvas=document.createElement('canvas');canvas.width=320;canvas.height=240
    const ctx=canvas.getContext('2d')!;ctx.drawImage(bitmap,0,0)
    return [[216,148],[233,157],[160,160]].map(([x,y])=>ctx.getImageData(x,y,1,1).data[3])
  },[...await png(page)])
  expect(alpha).toEqual([255,0,255])
})
