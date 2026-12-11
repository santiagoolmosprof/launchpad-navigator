import {test,expect} from '@playwright/test'

test('wide pen strokes have a continuous silhouette and spray stays even between sparse samples',async ({page})=>{
  await page.goto('http://127.0.0.1:3001/foto')
  const result=await page.evaluate(async ()=>{
    const {PaintDocument,makeLayer,context}=await import('/src/apps/foto/engine/document.ts')
    const {Stroke,BRUSHES}=await import('/src/apps/foto/engine/brush.ts')
    function trace(name:string,y:number,flow=1){
      const doc=new PaintDocument(name,960,300)
      doc.layers=[makeLayer('Artwork')];doc.active=doc.layers[0].id
      const brush=BRUSHES.find(b=>b.name===name)!
      const stroke=new Stroke(doc,brush,203,1,'#306090',false,'none',0,flow)
      for(const x of [30,110,320,500,700,930])stroke.add([{x,y,pressure:1}])
      stroke.finish()
      return context(doc.flatten())
    }
    const ink=trace('Studio Pen',140)
    const row=ink.getImageData(32,39,898,1).data
    const penValues=Array.from({length:898},(_,i)=>row[i*4+3])
    const lowFlow=trace('Studio Pen',140,.37).getImageData(32,140,898,1).data
    const flowValues=Array.from({length:898},(_,i)=>lowFlow[i*4+3])
    const spray=trace('Spray Paint',140)
    const bands=Array.from({length:24},(_,index)=>{
      const pixels=spray.getImageData(180+index*24,124,24,32).data
      let total=0
      for(let i=3;i<pixels.length;i+=4)total+=pixels[i]
      return total/768
    })
    return {penMin:Math.min(...penValues),penMax:Math.max(...penValues),flowMin:Math.min(...flowValues),flowMax:Math.max(...flowValues),sprayMin:Math.min(...bands),sprayMax:Math.max(...bands)}
  })
  expect(result.penMin).toBe(255)
  expect(result.penMax).toBe(255)
  expect([result.flowMin,result.flowMax]).toEqual([94,94])
  expect(result.sprayMin).toBeGreaterThan(6)
  expect(result.sprayMax/result.sprayMin).toBeLessThan(1.45)
})

test('editable channel curves display a histogram and change only the selected channel',async ({page})=>{
  await page.goto('/foto')
  await expect(page.getByRole('button',{name:'Close Alpine Reverie'})).toBeVisible()
  await page.getByRole('button',{name:'Filter',exact:true}).click()
  await page.getByRole('button',{name:'Add adjustment layer…',exact:true}).click()
  const modal=page.getByRole('dialog')
  await modal.getByLabel('Adjustment type').selectOption('curves')
  await expect(modal.getByTestId('curve-histogram')).toBeVisible()
  await modal.getByLabel('Channel',{exact:true}).selectOption('blue')
  await modal.getByRole('button',{name:'Add point',exact:true}).click()
  await modal.getByLabel('Output',{exact:true}).fill('73')
  await modal.getByRole('button',{name:'Create adjustment layer'}).click()
  await page.getByRole('button',{name:'Edit adjustment',exact:true}).click()
  await expect(modal.getByLabel('Channel',{exact:true})).toHaveValue('blue')
  await modal.getByLabel('Point',{exact:true}).selectOption('1')
  await expect(modal.getByLabel('Output',{exact:true})).toHaveValue('73')
})

test('curves preserve alpha, constrain interpolation, and round-trip their control points',async ({page})=>{
  await page.goto('http://127.0.0.1:3001/foto')
  const result=await page.evaluate(async ()=>{
    const {PaintDocument,makeLayer,context,surface}=await import('/src/apps/foto/engine/document.ts')
    const {curveLookup,colourHistogram}=await import('/src/apps/foto/engine/curves.ts')
    const {nativeBlob,openNative}=await import('/src/apps/foto/engine/files.ts')
    const doc=new PaintDocument('Curve',8,8),layer=makeLayer('Paint'),tile=surface(),ctx=context(tile)
    ctx.fillStyle='#4080c0';ctx.fillRect(0,0,8,8)
    layer.pixels.set('0,0',tile);doc.layers=[layer];doc.active=layer.id
    const point=[{x:0,y:0},{x:192,y:72},{x:255,y:220}]
    const table=curveLookup(point)
    const histogram=colourHistogram(doc.adjustmentInput())
    doc.addAdjustment({kind:'curves',value:0,curve:point,channel:'blue'})
    const restored=await openNative(await nativeBlob(doc))
    const out=(document:typeof doc)=>Array.from(context(document.flatten()).getImageData(4,4,1,1).data)
    return {original:Array.from(ctx.getImageData(4,4,1,1).data),result:out(doc),restored:out(restored),curve:restored.layer?.adjustment?.curve,
      monotonicallyIncreasing:table.every((value,index)=>!index||table[index-1]<=value),blueCount:histogram.blue[192]}
  })
  expect(result.original).toEqual([64,128,192,255])
  expect(result.result).toEqual([64,128,72,255])
  expect(result.restored).toEqual(result.result)
  expect(result.curve).toEqual([{x:0,y:0},{x:192,y:72},{x:255,y:220}])
  expect(result.monotonicallyIncreasing).toBe(true)
  expect(result.blueCount).toBeGreaterThan(0)
})

test('wide pen filters rapid pressure variation without dropping raster coverage',async ({page})=>{
  await page.goto('http://127.0.0.1:3001/foto')
  const widths=await page.evaluate(async ()=>{
    const {PaintDocument,makeLayer,context}=await import('/src/apps/foto/engine/document.ts')
    const {Stroke,BRUSHES}=await import('/src/apps/foto/engine/brush.ts')
    const doc=new PaintDocument('Pressure',520,200)
    doc.layers=[makeLayer('Artwork')];doc.active=doc.layers[0].id
    const stroke=new Stroke(doc,BRUSHES[0],110,1,'#306090',false)
    for(let i=0;i<100;i++)stroke.add([{x:12+i*5,y:100,pressure:i%2?.28:.92}])
    stroke.finish()
    const ctx=context(doc.flatten())
    return Array.from({length:50},(_,i)=>{
      const pixels=ctx.getImageData(150+i*5,40,1,120).data
      return pixels.filter((alpha,index)=>index%4===3&&alpha>200).length
    })
  })
  expect(Math.min(...widths)).toBeGreaterThan(60)
  expect(Math.max(...widths)-Math.min(...widths)).toBeLessThan(12)
})
