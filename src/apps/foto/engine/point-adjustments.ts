import {curveLookup,validCurve,type CurveChannel,type CurvePoint} from './curves'
export const pointAdjustments = {
  invert:{name:'Invert colours'},
  grayscale:{name:'Grayscale'},
  brightness:{name:'Brightness',range:[-100,100,20]},
  contrast:{name:'Contrast',range:[-100,100,20]},
  saturation:{name:'Saturation',range:[-100,100,25]},
  exposure:{name:'Exposure',range:[-300,300,50]},
  threshold:{name:'Threshold',range:[0,255,128]},
  posterize:{name:'Posterize',range:[2,32,5]},
  levels:{name:'Levels',range:[.1,10,1]},
  curves:{name:'Curves'}
} satisfies Record<string,{name:string;range?:number[]}>
export type PointAdjustment=keyof typeof pointAdjustments
export type AdjustmentConfig={kind:PointAdjustment;value:number;black?:number;white?:number;curve?:CurvePoint[];channel?:CurveChannel}
export function rangeFor(kind:PointAdjustment){
  return (pointAdjustments[kind] as {range?:number[]}).range
}

export function validAdjustment(config:unknown):config is AdjustmentConfig{
  if(!config||typeof config!=='object')return false
  const {kind,value,black,white}=config as AdjustmentConfig
  if(!Object.prototype.hasOwnProperty.call(pointAdjustments,kind)||!Number.isFinite(value))return false
  if(kind==='curves')return Object.keys(config).length===4&&value===0&&validCurve((config as AdjustmentConfig).curve)&&
    ['rgb','red','green','blue'].includes((config as AdjustmentConfig).channel??'')
  if(kind==='levels'){
    return Object.keys(config).length===4&&value>=.1&&value<=10&&
      black!==undefined&&white!==undefined&&Number.isInteger(black)&&Number.isInteger(white)&&black>=0&&white<=255&&black<white
  }
  if(Object.keys(config).length!==2)return false
  const range=rangeFor(kind)
  return range?value>=range[0]&&value<=range[1]&&(kind!=='posterize'||Number.isInteger(value)):value===0
}

const luminance=(r:number,g:number,b:number)=>r*.2126+g*.7152+b*.0722
export function applyPointAdjustment(kind:PointAdjustment,pixels:Uint8ClampedArray,value:number,opacity=1,mask?:Uint8ClampedArray,clip?:Uint8ClampedArray,levels?:AdjustmentConfig){
  const contrast=(100+value)/(100-value*.99)
  const exposure=kind==='exposure'?Uint8ClampedArray.from({length:256},(_,channel)=>{
    const encoded=channel/255
    const linear=(encoded<=.04045?encoded/12.92:((encoded+.055)/1.055)**2.4)*2**(value/100)
    return 255*(linear<=.0031308?linear*12.92:1.055*linear**(1/2.4)-.055)
  }):undefined
  const curve=kind==='curves'&&levels?.curve?curveLookup(levels.curve):undefined
  const curveChannel=levels?.channel==='red'?0:levels?.channel==='green'?1:levels?.channel==='blue'?2:-1
  const lookup=kind==='levels'&&levels?Uint8ClampedArray.from({length:256},(_,channel)=>{
    const black=levels.black??0,white=levels.white??255
    return 255*(Math.max(0,Math.min(1,(channel-black)/(white-black)))**(1/value))
  }):undefined
  for(let i=0;i<pixels.length;i+=4){
    if(pixels[i+3]===0)continue
    const mix=opacity*(mask?mask[i+3]/255:1)*(clip?clip[i+3]/255:1)
    if(!mix)continue
    const luma=luminance(pixels[i],pixels[i+1],pixels[i+2])
    for(let j=i;j<i+3;j++){
      const channel=pixels[j]
      let next=channel
      switch(kind){
        case 'invert':next=255-channel;break
        case 'grayscale':next=luma;break
        case 'brightness':next=channel+value*2.55;break
        case 'contrast':next=(channel-127.5)*contrast+127.5;break
        case 'saturation':next=luma+(channel-luma)*(1+value/100);break
        case 'exposure':next=exposure![channel];break
        case 'threshold':next=luma>=value?255:0;break
        case 'posterize':next=Math.round(channel/255*(value-1))/(value-1)*255;break
        case 'levels':next=lookup?.[channel]??channel;break
        case 'curves':if(curve&&(curveChannel<0||j-i===curveChannel))next=curve[channel];break
      }
      pixels[j]=channel+(Math.max(0,Math.min(255,next))-channel)*mix
    }
  }
}
