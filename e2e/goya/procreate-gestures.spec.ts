import {test,expect,type Page} from '@playwright/test'

test.use({viewport:{width:1194,height:834},hasTouch:true})

/** Toques reales con varios dedos a través del protocolo de Chromium (no equivale a un iPad físico). */
async function touches(page:Page){
  const cdp=await page.context().newCDPSession(page)
  const send=(type:string,points:[number,number][])=>cdp.send('Input.dispatchTouchEvent',{type:type as 'touchStart',touchPoints:points.map(([x,y],index)=>({x,y,id:index+1}))})
  return {
    async tap(points:[number,number][]){await send('touchStart',points);await page.waitForTimeout(50);await send('touchEnd',[])},
    async drag(from:[number,number],to:[number,number],{steps=10,hold=0}={}){
      await send('touchStart',[from]);if(hold)await page.waitForTimeout(hold)
      for(let i=1;i<=steps;i++){await send('touchMove',[[from[0]+(to[0]-from[0])*i/steps,from[1]+(to[1]-from[1])*i/steps]]);await page.waitForTimeout(16)}
      await send('touchEnd',[])
    }
  }
}
async function open(page:Page){
  await page.goto('/foto')
  await page.getByLabel('Interface layout').selectOption('tablet')
  await expect(page.getByTestId('artboard')).toBeVisible()
  const box=(await page.getByTestId('painting-surface').boundingBox())!
  return {x:box.x+box.width/2,y:box.y+box.height/2}
}
/** Paso actual del historial (el panel se cierra al tocar el lienzo, así que se abre y se cierra cada vez). */
async function current(page:Page){
  await page.getByRole('navigation',{name:'Tablet tools'}).getByRole('button',{name:'Layers',exact:true}).tap()
  await page.getByRole('button',{name:'History',exact:true}).tap()
  const text=await page.locator('.history-list button.selected').textContent()
  await page.getByRole('navigation',{name:'Tablet tools'}).getByRole('button',{name:'Layers',exact:true}).tap()
  return text
}
const undo=(page:Page)=>page.getByRole('button',{name:'Undo',exact:true})

test('finger bucket fill, two-finger tap undo and three-finger tap redo',async ({page})=>{
  const centre=await open(page),touch=await touches(page)
  await page.getByRole('navigation',{name:'Painting tools'}).getByRole('button',{name:'Paint bucket',exact:true}).tap()
  await touch.tap([[centre.x-150,centre.y]])
  await page.waitForTimeout(500)
  expect(await current(page)).toBe('Fill with foreground')
  await touch.tap([[centre.x-200,centre.y],[centre.x-100,centre.y]])
  await expect(page.locator('.gesture-toast')).toHaveText('Undo')
  expect(await current(page)).toBe('Earliest retained state')
  await touch.tap([[centre.x-250,centre.y],[centre.x-150,centre.y],[centre.x-50,centre.y]])
  await expect(page.locator('.gesture-toast')).toHaveText('Redo')
  expect(await current(page)).toBe('Fill with foreground')
})

test('shapes, colour drop, brush preview, guides and live canvas size',async ({page})=>{
  test.setTimeout(90_000)
  const centre=await open(page),touch=await touches(page)
  const tools=page.getByRole('navigation',{name:'Painting tools'})
  await tools.getByRole('button',{name:'Shapes',exact:true}).tap()
  await page.getByRole('button',{name:'Tool options',exact:true}).tap()
  await page.getByRole('button',{name:'Ellipse',exact:true}).tap()
  await page.getByRole('button',{name:'Tool options',exact:true}).tap()
  await touch.drag([centre.x-150,centre.y-100],[centre.x-20,centre.y+20])
  await expect(undo(page)).toBeEnabled()
  await page.getByRole('slider',{name:'Size',exact:true}).fill('120')
  await expect(page.locator('.brush-preview')).toHaveCount(0)
  await page.getByRole('button',{name:'Brush library',exact:true}).tap()
  await page.getByRole('button',{name:'Brush library',exact:true}).tap()
  await page.getByRole('slider',{name:'Size',exact:true}).fill('90')
  await expect(page.locator('.brush-preview-label')).toHaveText('90 px · 100 %')
  await expect(page.locator('.brush-preview')).toHaveCount(0,{timeout:3000})

  const colour=(await page.getByRole('navigation',{name:'Tablet tools'}).getByRole('button',{name:'Colour',exact:true}).boundingBox())!
  await touch.drag([colour.x+colour.width/2,colour.y+colour.height/2],[centre.x+200,centre.y+120],{steps:16})
  await page.waitForTimeout(500)
  await page.waitForTimeout(500)
  expect(await current(page)).toBe('Fill with foreground')

  await page.getByRole('button',{name:'Application menus'}).tap()
  await page.getByRole('button',{name:'View',exact:true}).tap()
  await page.getByRole('button',{name:'Add vertical guide',exact:true}).tap()
  await expect(page.getByLabel('Vertical guide')).toHaveCount(1)

  await page.getByRole('button',{name:'Application menus'}).tap()
  await page.locator('.tablet-menu-quick').getByRole('button',{name:'Canvas size'}).tap()
  const width=page.getByLabel('Canvas width'),before=Number(await width.inputValue())
  const handle=(await page.locator('.canvas-resize-handle.handle-e circle').first().boundingBox())!
  await touch.drag([handle.x+handle.width/2,handle.y+handle.height/2],[handle.x+handle.width/2+100,handle.y+handle.height/2])
  const after=Number(await width.inputValue())
  expect(after).toBeGreaterThan(before)
  await page.getByRole('button',{name:'Apply',exact:true}).tap()
  await expect(page.locator('.canvas-caption')).toContainText(`${after} ×`)
  await undo(page).tap()
  await expect(page.locator('.canvas-caption')).toContainText(`${before} ×`)
})

test('layers: swipe to multi-select and drop one layer on another to make a folder',async ({page})=>{
  await open(page);const touch=await touches(page)
  await page.getByRole('navigation',{name:'Tablet tools'}).getByRole('button',{name:'Layers',exact:true}).tap()
  await page.getByRole('button',{name:'Add raster layer',exact:true}).tap()
  await page.getByRole('button',{name:'Add raster layer',exact:true}).tap()
  const rows=page.locator('.layer-row')
  await expect(rows).toHaveCount(4)
  const second=(await rows.nth(1).boundingBox())!
  await touch.drag([second.x+150,second.y+second.height/2],[second.x+260,second.y+second.height/2],{steps:6})
  await expect(page.locator('.layer-row.picked')).toHaveCount(1)
  await expect(page.getByRole('toolbar',{name:'Selected layers'})).toContainText('2 selected')
  await page.getByRole('button',{name:'Clear layer selection'}).tap()
  const top=(await rows.nth(0).boundingBox())!,third=(await rows.nth(2).boundingBox())!
  await touch.drag([top.x+150,top.y+top.height/2],[third.x+150,third.y+third.height/2],{steps:12,hold:550})
  await expect(page.locator('.layer-row',{hasText:'Layer group'})).toHaveCount(1)
  await expect(page.locator('.layer-row[data-depth="1"]')).toHaveCount(2)
})
