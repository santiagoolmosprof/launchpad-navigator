import {test,expect} from '@playwright/test'

test('perspective handles independently move a corner and commit a selection in one step',async ({page})=>{
  await page.goto('/foto')
  await expect(page.getByRole('button',{name:'Close Alpine Reverie'})).toBeVisible()
  await page.getByRole('button',{name:'New document',exact:true}).click()
  const modal=page.getByRole('dialog')
  await modal.getByLabel('Name',{exact:true}).fill('Perspective test')
  await modal.getByLabel('Width (px)').fill('280')
  await modal.getByLabel('Height (px)').fill('200')
  await modal.getByRole('button',{name:'Create document'}).click()
  const board=(await page.getByTestId('artboard').boundingBox())!
  const drag=async(x:number,y:number,dx:number,dy:number)=>{
    await page.mouse.move(x,y);await page.mouse.down()
    await page.mouse.move(x+dx,y+dy,{steps:6});await page.mouse.up()
  }
  await page.getByRole('button',{name:'Rectangular marquee',exact:true}).click()
  await drag(board.x+32,board.y+48,132,90)
  const outline=page.locator('.marquee path').first()
  const original=await outline.getAttribute('d')
  await page.getByRole('button',{name:'Edit',exact:true}).click()
  await page.getByRole('button',{name:'Fill with foreground',exact:true}).click()
  await page.getByRole('button',{name:'Edit',exact:true}).click()
  await page.getByRole('button',{name:'Perspective on canvas',exact:true}).click()
  const frame=page.getByTestId('transform-move')
  const before=(await frame.getAttribute('points'))!.split(' ')
  const corner=(await page.getByTestId('transform-scale-1').boundingBox())!
  await drag(corner.x+corner.width/2,corner.y+corner.height/2,-37,21)
  const moved=(await frame.getAttribute('points'))!.split(' ')
  expect(moved[1]).not.toBe(before[1])
  expect([moved[0],moved[2],moved[3]]).toEqual([before[0],before[2],before[3]])
  await page.getByRole('button',{name:'Numeric…',exact:true}).click()
  await expect(modal.getByLabel('Corner 2 X',{exact:true})).toHaveValue('127')
  await modal.getByRole('button',{name:'Apply transform',exact:true}).click()
  await expect(outline).not.toHaveAttribute('d',original!)
  await page.getByRole('button',{name:'Undo',exact:true}).click()
  await expect(outline).toHaveAttribute('d',original!)
  await page.getByRole('button',{name:'Select',exact:true}).click()
  await page.getByRole('button',{name:/^Invert selection/}).click()
  await expect(outline).not.toHaveAttribute('d',original!)
  await page.getByRole('button',{name:'Undo',exact:true}).click()
  await expect(outline).toHaveAttribute('d',original!)
  await page.keyboard.press('Control+d')
  await expect(outline).toHaveCount(0)
  await page.getByRole('button',{name:'Select',exact:true}).click()
  await page.getByRole('button',{name:/^Reselect/}).click()
  await expect(outline).toHaveAttribute('d',original!)
})

test('projective resampling moves real pixels and layer masks across a tile boundary',async ({page})=>{
  await page.goto('http://127.0.0.1:3001/foto')
  const result=await page.evaluate(async ()=>{
    const {PaintDocument,makeLayer,context,surface}=await import('/src/apps/foto/engine/document.ts')
    const {project,perspectiveMatrix,validQuad}=await import('/src/apps/foto/engine/perspective.ts')
    const {transformLayer,applyTransform,defaultTransform}=await import('/src/apps/foto/engine/transform.ts')
    const doc=new PaintDocument('Warp',512,220),layer=makeLayer('source')
    doc.layers=[layer];doc.active=layer.id
    const tile=surface(),mask=surface()
    context(tile).fillStyle='#f02465';context(tile).fillRect(200,40,55,120)
    context(mask).fillStyle='#fff';context(mask).fillRect(0,0,256,256);context(mask).clearRect(232,40,16,120)
    layer.pixels.set('0,0',tile);layer.mask=new Map([['0,0',mask]])
    const quad=[{x:105,y:6},{x:578,y:55},{x:500,y:221},{x:81,y:175}] as const
    const corners=[...quad] as [typeof quad[0],typeof quad[1],typeof quad[2],typeof quad[3]]
    const matrix=perspectiveMatrix({x:0,y:0,w:512,h:220},corners),inverse=matrix.inverse()
    const sample=(x:number,y:number)=>Array.from(context(doc.flatten()).getImageData(x,y,1,1).data)
    const p=project(matrix,211,89),q=project(matrix,241,89),testPoint=project(inverse,p.x,p.y)
    const before=sample(211,89)
    const preview=await transformLayer(doc,{...defaultTransform,perspective:corners,sampling:'nearest'})
    const unchanged=sample(211,89)
    applyTransform(doc,preview)
    const actual=sample(Math.floor(p.x),Math.floor(p.y))
    const blocked=sample(Math.floor(q.x),Math.floor(q.y))
    doc.undo()
    return {mapped:[p.x,p.y],roundtrip:[testPoint.x,testPoint.y],before,unchanged,actual,blocked,undone:sample(211,89),
      invalid:validQuad([corners[0],corners[2],corners[1],corners[3]])}
  })
  expect(result.mapped[0]).toBeGreaterThan(256)
  expect(result.roundtrip[0]).toBeCloseTo(211,6)
  expect(result.roundtrip[1]).toBeCloseTo(89,6)
  expect(result.actual).toEqual([240,36,101,255])
  expect(result.blocked).toEqual([0,0,0,0])
  expect(result.unchanged).toEqual(result.before)
  expect(result.undone).toEqual(result.before)
  expect(result.invalid).toBe(false)
})

test('inverting coverage remains sparse and complements a softened edge',async ({page})=>{
  await page.goto('http://127.0.0.1:3001/foto')
  const result=await page.evaluate(async ()=>{
    const {PaintDocument,makeLayer,context}=await import('/src/apps/foto/engine/document.ts')
    const {invertSelection,selectionTile}=await import('/src/apps/foto/engine/selection.ts')
    const {featherSelection}=await import('/src/apps/foto/engine/refine-selection.ts')
    const {Stroke,BRUSHES}=await import('/src/apps/foto/engine/brush.ts')
    const doc=new PaintDocument('Complement',4096,4096),layer=makeLayer('source')
    doc.layers=[layer];doc.active=layer.id
    const original=await featherSelection(doc,{x:245,y:20,w:42,h:40},9)
    const inverse=invertSelection(doc,original)
    const coverage=(selection:typeof inverse,x:number)=>{
      const tile=selectionTile(selection,`${Math.floor(x/256)},0`)
      return tile?context(tile).getImageData(x%256,40,1,1).data[3]:0
    }
    doc.select(inverse)
    for(const x of [266,3900]){
      const stroke=new Stroke(doc,BRUSHES[0],12,1,'#ff0000',false)
      stroke.add([{x,y:40,pressure:1}]);stroke.finish()
    }
    const alpha=(x:number)=>{
      const key=`${Math.floor(x/256)},0`
      const tile=layer.pixels.get(key)
      return tile?context(tile).getImageData(x%256,40,1,1).data[3]:0
    }
    return {sums:[242,245,251,255,256,266,280,3920].map(x=>coverage(original,x)+coverage(inverse,x)),
      tiles:'mask' in inverse?inverse.mask.size:-1,inside:alpha(266),outside:alpha(3900),exact:invertSelection(doc,inverse)===original}
  })
  expect(result.sums).toEqual([255,255,255,255,255,255,255,255])
  expect(result.tiles).toBe(0)
  expect([result.inside,result.outside]).toEqual([0,255])
  expect(result.exact).toBe(true)
})
