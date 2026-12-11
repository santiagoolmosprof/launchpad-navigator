import {test,expect} from '@playwright/test'

test.use({viewport:{width:1024,height:768},hasTouch:true})

test('tablet edge controls and popovers retain the editor commands and fit a narrow display',async ({page})=>{
  await page.goto('/foto')
  const layout=page.getByLabel('Interface layout')
  await layout.selectOption('tablet')
  await expect(page.getByTestId('artboard')).toBeVisible()
  await expect(page.getByRole('button',{name:'New document',exact:true})).toBeHidden()

  const size=page.getByRole('slider',{name:'Size',exact:true})
  const sizeBounds=(await size.boundingBox())!
  expect(sizeBounds.height).toBeGreaterThan(sizeBounds.width)
  await size.fill('72')
  await page.getByRole('slider',{name:'Opacity',exact:true}).fill('52')
  await expect(page.getByText('72 px',{exact:true})).toBeVisible()
  await expect(page.getByText('52%',{exact:true})).toBeVisible()

  await page.getByRole('button',{name:'Brush library',exact:true}).tap()
  await page.getByRole('searchbox',{name:'Search brushes'}).fill('Gouache')
  await page.getByRole('button',{name:/Dry Gouache Painting/}).tap()
  await page.getByRole('button',{name:'Tool options',exact:true}).tap()
  await expect(page.getByLabel('Brush preset')).toHaveValue('3')

  await page.getByRole('button',{name:'Colour',exact:true}).tap()
  await expect(page.getByLabel('Hex colour')).toBeVisible()
  await page.getByRole('button',{name:'Layers',exact:true}).tap()
  await expect(page.getByLabel('Hex colour')).toBeHidden()
  await page.getByRole('button',{name:'Add raster layer',exact:true}).tap()
  await expect(page.getByRole('button',{name:'Undo',exact:true})).toBeEnabled()
  await page.getByRole('button',{name:'Undo',exact:true}).tap()
  await expect(page.getByRole('button',{name:'Redo',exact:true})).toBeEnabled()

  // Las herramientas están siempre a la vista en la barra superior (sin ventana emergente).
  await page.getByRole('navigation',{name:'Painting tools'}).getByRole('button',{name:'Gradient',exact:true}).tap()
  await page.getByRole('button',{name:'Tool options',exact:true}).tap()
  await expect(page.getByLabel('Gradient shape')).toBeVisible()
  await page.getByRole('button',{name:'Application menus'}).tap()
  await page.getByRole('button',{name:'Window',exact:true}).tap()
  await page.getByRole('button',{name:'Move controls to the right'}).tap()
  await expect(page.locator('main')).toHaveClass(/tablet-controls-right/)
  const edge=(await page.getByLabel('Tablet brush and history controls').boundingBox())!
  expect(edge.x).toBeGreaterThan(950)

  await page.setViewportSize({width:390,height:844})
  await page.getByRole('button',{name:'Documents',exact:true}).tap()
  await expect(page.getByRole('button',{name:'Close Alpine Reverie'})).toBeVisible()
  await expect(page.getByRole('button',{name:'New document',exact:true})).toBeVisible()
  const header=(await page.locator('.app-header').boundingBox())!
  for(const name of ['Brush library','Layers','Colour']){
    const bounds=(await page.getByRole('button',{name,exact:true}).first().boundingBox())!
    expect(bounds.x+bounds.width).toBeLessThanOrEqual(390)
    expect(bounds.y+bounds.height).toBeLessThanOrEqual(header.y+header.height)
  }
  const strip=(await page.getByRole('navigation',{name:'Painting tools'}).boundingBox())!
  expect(strip.x+strip.width).toBeLessThanOrEqual(390)
  expect(strip.y+strip.height).toBeLessThanOrEqual(header.y+header.height)
  // Exportar vive ahora en el menú de la app (arriba a la izquierda).
  await page.getByRole('button',{name:'Application menus'}).tap()
  const exportButton=page.locator('.tablet-menu-quick').getByRole('button',{name:'Export',exact:true})
  await expect(exportButton).toBeVisible()
  const exportBounds=(await exportButton.boundingBox())!
  expect(exportBounds.x+exportBounds.width).toBeLessThanOrEqual(390)
  await page.getByRole('button',{name:'Application menus'}).tap()
  await layout.selectOption('desktop')
  await expect(page.locator('main')).toHaveClass(/layout-desktop/)
})

test('tablet colour disc and palette generator retain pinned colours and save swatches',async ({page})=>{
  await page.goto('/foto')
  const tab=page.getByRole('navigation',{name:'Tablet tools'})
  await tab.getByRole('button',{name:'Colour',exact:true}).tap()
  const disc=page.getByLabel('Saturation and value')
  const box=(await disc.boundingBox())!
  expect(box.width).toBeGreaterThan(180)
  const hex=page.getByLabel('Hex colour')
  const original=await hex.inputValue()
  await page.touchscreen.tap(box.x+box.width*.36,box.y+box.height*.32)
  await expect(hex).not.toHaveValue(original)
  await hex.fill('#721817')
  await page.getByRole('button',{name:'Palettes',exact:true}).tap()
  await page.getByRole('button',{name:'Pin current colour',exact:true}).tap()
  const palette=page.getByLabel('Generated palette')
  await expect(palette.getByLabel('Edit palette colour 2')).toHaveValue('#721817')
  await expect(palette.getByRole('button',{name:'Lock colour 2'})).toHaveAttribute('aria-pressed','true')
  await palette.getByLabel('Edit palette colour 3').fill('#2b4162')
  await palette.getByRole('button',{name:'Lock colour 3'}).tap()
  const free=palette.getByLabel('Edit palette colour 4')
  const previous=await free.inputValue()
  await page.getByRole('button',{name:'Generate',exact:true}).tap()
  await expect(free).not.toHaveValue(previous)
  await expect(palette.getByLabel('Edit palette colour 2')).toHaveValue('#721817')
  await expect(palette.getByLabel('Edit palette colour 3')).toHaveValue('#2b4162')
  await page.getByRole('button',{name:'Save to swatches',exact:true}).tap()
  await expect(page.getByRole('button',{name:'Swatch #721817',exact:true})).toBeVisible()
  await page.reload()
  await tab.getByRole('button',{name:'Colour',exact:true}).tap()
  await page.getByRole('button',{name:'Palettes',exact:true}).tap()
  await expect(palette.getByLabel('Edit palette colour 2')).toHaveValue('#721817')
  await expect(palette.getByRole('button',{name:'Lock colour 3'})).toHaveAttribute('aria-pressed','true')
})

test.describe('Colour picker views',()=>{
  test.use({deviceScaleFactor:3})
  test('renders a high-DPI disc and switches between five functional views',async ({page})=>{
    await page.goto('/foto')
    await page.getByRole('navigation',{name:'Tablet tools'}).getByRole('button',{name:'Colour',exact:true}).tap()
    const views=page.getByRole('navigation',{name:'Colour views'})
    await expect(views.getByRole('button')).toHaveCount(5)
    const disc=page.getByLabel('Saturation and value').locator('canvas')
    await expect.poll(()=>disc.evaluate((canvas:HTMLCanvasElement)=>canvas.width/canvas.getBoundingClientRect().width)).toBeGreaterThanOrEqual(2.99)
    await views.getByRole('button',{name:'Classic'}).tap()
    await expect(page.getByLabel('Classic saturation and value')).toBeVisible()
    await page.getByLabel('Hex colour').fill('#ff0000')
    await page.getByRole('slider',{name:'Hue',exact:true}).fill('120')
    await expect(page.getByLabel('Hex colour')).toHaveValue('#00FF00')
    await views.getByRole('button',{name:'Harmony'}).tap()
    await page.getByLabel('Harmony scheme').selectOption('Triadic')
    await expect(page.getByRole('button',{name:/Use harmony colour/})).toHaveCount(3)
    await page.getByRole('button',{name:'Use harmony colour 2 #0000ff'}).tap()
    await expect(page.getByLabel('Hex colour')).toHaveValue('#0000FF')
    await views.getByRole('button',{name:'Value'}).tap()
    await page.getByRole('slider',{name:'Red',exact:true}).fill('128')
    await expect(page.getByLabel('Hex colour')).toHaveValue('#8000FF')
    await expect(page.getByRole('button',{name:'Recent colour #8000ff'})).toBeVisible()
    await page.getByRole('button',{name:'Clear history'}).tap()
    await expect(page.getByRole('button',{name:'Recent colour #8000ff'})).toHaveCount(0)

    await views.getByRole('button',{name:'Palettes'}).tap()
    const png=await page.evaluate(()=>{
      const canvas=document.createElement('canvas')
      canvas.width=8;canvas.height=8
      const ctx=canvas.getContext('2d')!
      ctx.fillStyle='#336699';ctx.fillRect(0,0,8,8)
      return canvas.toDataURL().split(',')[1]
    })
    await page.getByLabel('Import palette from image').setInputFiles({name:'Lake.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')})
    await expect(page.getByLabel('Palette name')).toHaveValue('Lake')
    await page.getByRole('button',{name:'Cards',exact:true}).tap()
    const swatch=page.getByRole('button',{name:'Pick #336699',exact:true})
    await expect(swatch).toHaveText('#336699')
    await swatch.tap()
    await views.getByRole('button',{name:'Value'}).tap()
    await expect(page.getByLabel('Hex colour')).toHaveValue('#336699')
  })
})
