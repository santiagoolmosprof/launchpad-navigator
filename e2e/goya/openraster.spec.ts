import {test,expect} from '@playwright/test'
import JSZip from 'jszip'

// OpenRaster: ida y vuelta con grupos, fusión, recorte, máscara, bloqueo y capas dispersas en 4K
test('OpenRaster export and import round-trip layers, groups, blending, clipping and masks',async ({page})=>{
  await page.goto('http://127.0.0.1:3001/foto')
  const result=await page.evaluate(async ()=>{
    const {PaintDocument,makeLayer,context,surface,TILE}=await import('/src/apps/foto/engine/document.ts')
    const {exportOpenRaster,importOpenRaster}=await import('/src/apps/foto/engine/openraster.ts')
    const doc=new PaintDocument('ORA fixture',4096,4096,300)
    const fill=(layer:{pixels:Map<string,HTMLCanvasElement>},key:string,color:string,rect=[0,0,TILE,TILE])=>{const t=surface(),c=context(t);c.fillStyle=color;c.fillRect(rect[0],rect[1],rect[2],rect[3]);layer.pixels.set(key,t)}
    const base=makeLayer('Base');fill(base,'0,0','#2040c0');fill(base,'15,15','#20c040')
    const group=makeLayer('Group A');group.group=true;group.opacity=.5
    const inner=makeLayer('Inner');inner.parentId=group.id;inner.blend='multiply';fill(inner,'0,0','#ff8000',[0,0,128,256])
    const clip=makeLayer('Clipped');clip.clip=true;fill(clip,'0,0','#ffffff',[0,0,64,64]);fill(clip,'2,0','#ffffff')
    const masked=makeLayer('Masked');masked.locked=true;masked.visible=true;fill(masked,'1,1','#c00000')
    masked.mask=new Map();fill({pixels:masked.mask},'1,1','#000',[0,0,128,256])
    const hidden=makeLayer('Hidden');hidden.visible=false;fill(hidden,'3,3','#000000')
    doc.layers=[base,group,inner,clip,masked,hidden];doc.active=masked.id
    const px=(d:InstanceType<typeof PaintDocument>,x:number,y:number)=>Array.from(context(d.flatten()).getImageData(x,y,1,1).data)
    const {blob,skipped}=await exportOpenRaster(doc)
    const back=await importOpenRaster(blob,'fallback')
    const probes=[[10,10],[200,10],[300,300],[400,300],[30,30],[600,100],[3900,3900],[800,800]]
    const ab=await blob.arrayBuffer()
    return {
      skipped,bytes:ab.byteLength,data:Array.from(new Uint8Array(ab)),
      size:[back.width,back.height,back.dpi],
      layers:back.layers.map(l=>({name:l.name,group:!!l.group,parent:l.parentId?back.layers.find(p=>p.id===l.parentId)?.name:null,blend:l.blend,clip:l.clip,opacity:Math.round(l.opacity*100),visible:l.visible,locked:l.locked,tiles:[...l.pixels.keys()].sort()})),
      before:probes.map(([x,y])=>px(doc,x,y)),after:probes.map(([x,y])=>px(back,x,y)),
    }
  })
  const zip=await JSZip.loadAsync(Uint8Array.from(result.data))
  expect(Object.keys(zip.files)[0]).toBe('mimetype')
  expect(await zip.file('mimetype')!.async('string')).toBe('image/openraster')
  expect(zip.file('mergedimage.png')).toBeTruthy()
  expect(zip.file('Thumbnails/thumbnail.png')).toBeTruthy()
  const stack=await zip.file('stack.xml')!.async('string')
  expect(stack).toContain('svg:src-atop')
  expect(stack).toContain('svg:multiply')
  expect(stack).toContain('<stack name="Group A" opacity="0.500"')
  // Un 4K disperso no se guarda como imágenes completas
  expect(result.bytes).toBeLessThan(400_000)
  expect(result.skipped).toBe(0)
  expect(result.size).toEqual([4096,4096,300])
  expect(result.layers.map((l:{name:string})=>l.name)).toEqual(['Base','Group A','Inner','Clipped','Masked','Hidden'])
  const by=Object.fromEntries(result.layers.map((l:{name:string})=>[l.name,l]))
  expect(by['Inner']).toMatchObject({parent:'Group A',blend:'multiply'})
  expect(by['Group A']).toMatchObject({group:true,opacity:50})
  expect(by['Clipped'].clip).toBe(true)
  expect(by['Masked'].locked).toBe(true)
  expect(by['Hidden'].visible).toBe(false)
  expect(by['Base'].tiles).toEqual(['0,0','15,15'])
  // La máscara se aplica a los píxeles: media tesela de «Masked» queda transparente
  for(let i=0;i<result.before.length;i++){
    const [a,b]=[result.before[i],result.after[i]]
    for(let c=0;c<4;c++)expect(Math.abs(a[c]-b[c]),`probe ${i} channel ${c}`).toBeLessThanOrEqual(2)
  }
})
