import {test,expect} from '@playwright/test'

test('mesh nodes, grid density, reset, cancellation and commit work from the canvas',async ({page})=>{
  await page.goto('/foto')
  await expect(page.getByRole('button',{name:'Close Alpine Reverie'})).toBeVisible()
  await page.getByRole('button',{name:'New document',exact:true}).click()
  const modal=page.getByRole('dialog')
  await modal.getByLabel('Name',{exact:true}).fill('Mesh study')
  await modal.getByLabel('Width (px)').fill('280')
  await modal.getByLabel('Height (px)').fill('210')
  await modal.getByRole('button',{name:'Create document'}).click()
  const board=(await page.getByTestId('artboard').boundingBox())!
  const drag=async(x:number,y:number,dx:number,dy:number)=>{
    await page.mouse.move(x,y);await page.mouse.down()
    await page.mouse.move(x+dx,y+dy,{steps:6});await page.mouse.up()
  }
  await page.getByRole('button',{name:'Rectangular marquee',exact:true}).click()
  await drag(board.x+30,board.y+48,160,103)
  const outline=page.locator('.marquee path').first()
  const original=await outline.getAttribute('d')
  await page.getByRole('button',{name:'Edit',exact:true}).click()
  await page.getByRole('button',{name:'Fill with foreground',exact:true}).click()
  async function begin(){
    await page.getByRole('button',{name:'Edit',exact:true}).click()
    await page.getByRole('button',{name:'Mesh warp on canvas',exact:true}).click()
  }
  await begin()
  const toolbar=page.getByLabel('Mesh warp actions')
  await expect(page.getByTestId(/^mesh-node-/)).toHaveCount(9)
  await toolbar.getByLabel('Mesh size').selectOption('4')
  await expect(page.getByTestId(/^mesh-node-/)).toHaveCount(25)
  await toolbar.getByLabel('Mesh size').selectOption('2')
  const node=page.getByTestId('mesh-node-4').locator('.transform-hit')
  const initial=Number(await node.getAttribute('cx'))
  const handle=(await node.boundingBox())!
  await drag(handle.x+handle.width/2,handle.y+handle.height/2,25,11)
  expect(Number(await node.getAttribute('cx'))).toBeCloseTo(initial+25)
  await toolbar.getByLabel('Mesh size').selectOption('4')
  expect(Number(await page.getByTestId('mesh-node-12').locator('.transform-hit').getAttribute('cx'))).toBeCloseTo(initial+25)
  await toolbar.getByLabel('Mesh size').selectOption('2')
  await toolbar.getByRole('button',{name:'Reset mesh',exact:true}).click()
  expect(Number(await node.getAttribute('cx'))).toBeCloseTo(initial)
  await toolbar.getByRole('button',{name:'Cancel',exact:true}).click()
  await expect(outline).toHaveAttribute('d',original!)
  await begin()
  const edge=(await page.getByTestId('mesh-node-1').boundingBox())!
  await drag(edge.x+edge.width/2,edge.y+edge.height/2,9,-20)
  await toolbar.getByRole('button',{name:'Apply warp',exact:true}).click()
  await expect(outline).not.toHaveAttribute('d',original!)
  await page.getByRole('button',{name:'Undo',exact:true}).click()
  await expect(outline).toHaveAttribute('d',original!)
})

test('inverse mesh warping remaps original pixels and layer masks without a tile seam',async ({page})=>{
  await page.goto('http://127.0.0.1:3001/foto')
  const result=await page.evaluate(async ()=>{
    const {PaintDocument,makeLayer,context,surface}=await import('/src/apps/foto/engine/document.ts')
    const {regularMesh,validMesh,meshMapping}=await import('/src/apps/foto/engine/mesh.ts')
    const {transformLayer,applyTransform,defaultTransform}=await import('/src/apps/foto/engine/transform.ts')
    const doc=new PaintDocument('Mesh',512,200),layer=makeLayer('source')
    const first=surface(),second=surface(),mask=surface()
    context(first).fillStyle='#f02836';context(first).fillRect(0,0,256,200)
    context(second).fillStyle='#2450cf';context(second).fillRect(0,0,256,200)
    context(mask).fillStyle='#fff';context(mask).fillRect(0,0,256,200);context(mask).clearRect(8,78,22,44)
    layer.pixels=new Map([['0,0',first],['1,0',second]]);layer.mask=new Map([['1,0',mask]])
    doc.layers=[layer];doc.active=layer.id
    const mesh=regularMesh({x:0,y:0,w:512,h:200})
    mesh.nodes[4]={x:296,y:120}
    const mapping=meshMapping(mesh,512,200)
    const source={x:0,y:0}
    const solved=mapping.inverse('1,0')(296,120,source)
    const invalid=validMesh({...mesh,nodes:mesh.nodes.map((point,index)=>index===4?{x:-25,y:120}:point)})
    const rgb=(x:number,y:number)=>Array.from(context(doc.flatten()).getImageData(x,y,1,1).data)
    const original=rgb(270,100)
    const preview=await transformLayer(doc,{...defaultTransform,mesh,sampling:'nearest'})
    const sourceIntact=layer.pixels.get('0,0')===first&&layer.mask.get('1,0')===mask
    applyTransform(doc,preview)
    const output=[rgb(286,119),rgb(299,119),rgb(308,119)]
    const seam=[rgb(255,117)[3],rgb(256,117)[3]]
    doc.undo()
    return {solved,source,invalid,original,output,seam,undo:rgb(270,100),sourceIntact}
  })
  expect(result.solved).toBe(true)
  expect(result.source.x).toBeCloseTo(256,6)
  expect(result.source.y).toBeCloseTo(100,6)
  expect(result.invalid).toBe(false)
  expect(result.sourceIntact).toBe(true)
  expect(result.output).toEqual([[240,40,54,255],[36,80,207,255],[0,0,0,0]])
  expect(result.seam).toEqual([255,255])
  expect(result.undo).toEqual(result.original)
})
