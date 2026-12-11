import {rgbHex} from './palette'

export async function coloursFromImage(file:File){
  const url=URL.createObjectURL(file)
  try{
    const image=new Image()
    image.src=url
    await image.decode()
    const canvas=document.createElement('canvas'),scale=72/Math.max(image.naturalWidth,image.naturalHeight)
    canvas.width=Math.max(1,Math.round(image.naturalWidth*scale))
    canvas.height=Math.max(1,Math.round(image.naturalHeight*scale))
    const ctx=canvas.getContext('2d')!
    ctx.drawImage(image,0,0,canvas.width,canvas.height)
    const {data}=ctx.getImageData(0,0,canvas.width,canvas.height)
    const buckets=new Map<number,{count:number;rgb:number[]}>()
    for(let i=0;i<data.length;i+=4){
      if(data[i+3]<128)continue
      const rgb=[data[i],data[i+1],data[i+2]]
      const key=(rgb[0]>>5)*64+(rgb[1]>>5)*8+(rgb[2]>>5)
      const bucket=buckets.get(key)
      if(!bucket){buckets.set(key,{count:1,rgb});continue}
      bucket.count++
      for(let channel=0;channel<3;channel++)bucket.rgb[channel]+=rgb[channel]
    }
    const colours=Array.from(buckets.values()).sort((a,b)=>b.count-a.count).slice(0,12)
      .map(bucket=>rgbHex(bucket.rgb.map(channel=>channel/bucket.count)))
    if(!colours.length)throw Error('The image has no opaque colours.')
    return colours
  }finally{URL.revokeObjectURL(url)}
}
