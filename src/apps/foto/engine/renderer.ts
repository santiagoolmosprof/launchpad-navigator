import {TILE,coords,context,type PaintDocument,type Surface} from './document'
export type Camera={x:number;y:number;zoom:number;angle:number;mirror:boolean}
export function cameraMatrix(camera:Camera,doc:PaintDocument){
  return new DOMMatrix().translate(camera.x,camera.y).rotate(camera.angle).scale(camera.zoom*(camera.mirror?-1:1),camera.zoom).translate(-doc.width/2,-doc.height/2)
}
export function fitCamera(w:number,h:number,doc:PaintDocument):Camera{
  return {x:w/2,y:h/2,zoom:Math.min((w-94)/doc.width,(h-82)/doc.height,1),angle:0,mirror:false}
}
function webgl(canvas:Surface){
  const gl=canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:false})
  if(!gl)return null
  const shader=(type:number,source:string)=>{
    const part=gl.createShader(type)!
    gl.shaderSource(part,source);gl.compileShader(part)
    if(!gl.getShaderParameter(part,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(part)??'Shader compilation failed')
    return part
  }
  const program=gl.createProgram()!
  const vertex=shader(gl.VERTEX_SHADER,`#version 300 es
    in vec2 point;
    uniform mat3 matrix;
    uniform vec2 origin;
    uniform vec2 size;
    uniform vec2 view;
    out vec2 uv;
    out vec2 pixel;
    void main(){ uv=point; pixel=origin+point*size; vec2 p=(matrix*vec3(pixel,1)).xy/view; gl_Position=vec4(p.x*2.-1.,1.-p.y*2.,0,1); }`)
  const fragment=shader(gl.FRAGMENT_SHADER,`#version 300 es
    precision highp float;
    uniform sampler2D tile;
    uniform bool checker;
    uniform vec2 fraction;
    in vec2 uv;
    in vec2 pixel;
    out vec4 color;
    void main(){ if(checker){float c=mod(floor(pixel.x/16.)+floor(pixel.y/16.),2.)*.10+.69; color=vec4(c,c,c,1.);}
    else color=texture(tile,uv*fraction); }`)
  gl.attachShader(program,vertex);gl.attachShader(program,fragment);gl.linkProgram(program)
  gl.deleteShader(vertex);gl.deleteShader(fragment)
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program)??'Shader linking failed')
  gl.useProgram(program)
  const location=(name:string)=>gl.getUniformLocation(program,name)
  const matrix=location('matrix'), origin=location('origin'), size=location('size'), view=location('view'), checker=location('checker'), fraction=location('fraction')
  const buffer=gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([0,0,1,0,0,1,1,1]),gl.STATIC_DRAW)
  const point=gl.getAttribLocation(program,'point')
  gl.enableVertexAttribArray(point);gl.vertexAttribPointer(point,2,gl.FLOAT,false,0,0)
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true)
  const cache=new Map<string,WebGLTexture>()
  const uploads=new WeakMap<WebGLTexture,number>()
  let previous:PaintDocument|undefined
  function draw(doc:PaintDocument,m:DOMMatrix,w:number,h:number,keys:string[]){
    if(previous!==doc){for(const texture of cache.values())gl!.deleteTexture(texture);cache.clear();previous=doc}
    gl!.viewport(0,0,canvas.width,canvas.height);gl!.clearColor(0,0,0,0);gl!.clear(gl!.COLOR_BUFFER_BIT)
    gl!.uniformMatrix3fv(matrix,false,[m.a,m.b,0,m.c,m.d,0,m.e,m.f,1]);gl!.uniform2f(view,w,h)
    gl!.uniform1i(checker,1);gl!.uniform2f(origin,0,0);gl!.uniform2f(size,doc.width,doc.height)
    gl!.drawArrays(gl!.TRIANGLE_STRIP,0,4)
    gl!.uniform1i(checker,0)
    for(const key of keys){
      const revision=doc.tileRevision(key)
      let texture=cache.get(key)
      if(!texture){
        texture=gl!.createTexture()!
        gl!.bindTexture(gl!.TEXTURE_2D,texture)
        for(const [target,value] of [[gl!.TEXTURE_WRAP_S,gl!.CLAMP_TO_EDGE],[gl!.TEXTURE_WRAP_T,gl!.CLAMP_TO_EDGE],[gl!.TEXTURE_MIN_FILTER,gl!.LINEAR],[gl!.TEXTURE_MAG_FILTER,gl!.LINEAR]])gl!.texParameteri(gl!.TEXTURE_2D,target,value)
      } else gl!.bindTexture(gl!.TEXTURE_2D,texture)
      cache.delete(key);cache.set(key,texture)
      const uploaded=uploads.get(texture)
      if(uploaded!==revision){
        const image=doc.composite(key)
        if(uploaded===undefined)gl!.texImage2D(gl!.TEXTURE_2D,0,gl!.RGBA,gl!.RGBA,gl!.UNSIGNED_BYTE,image)
        else gl!.texSubImage2D(gl!.TEXTURE_2D,0,0,0,gl!.RGBA,gl!.UNSIGNED_BYTE,image)
        uploads.set(texture,revision)
      }
      const [x,y]=coords(key).map(v=>v*TILE)
      const tw=Math.min(TILE,doc.width-x),th=Math.min(TILE,doc.height-y)
      gl!.uniform2f(origin,x,y);gl!.uniform2f(size,tw,th);gl!.uniform2f(fraction,tw/TILE,th/TILE)
      gl!.drawArrays(gl!.TRIANGLE_STRIP,0,4)
    }
    while(cache.size>384){
      const first=cache.keys().next().value!
      gl!.deleteTexture(cache.get(first)!);cache.delete(first)
    }
  }
  return {draw,dispose:()=>{for(const t of cache.values())gl.deleteTexture(t);gl.deleteBuffer(buffer);gl.deleteProgram(program)}}
}
export function createRenderer(gpuCanvas:Surface,fallback:Surface){
  let gpu:ReturnType<typeof webgl>=null
  try {gpu=webgl(gpuCanvas)}catch{ /* Canvas2D is used if GPU initialization fails. */ }
  const checker=document.createElement('canvas');checker.width=32;checker.height=32
  const c=context(checker);c.fillStyle='#b0b0b0';c.fillRect(0,0,32,32);c.fillStyle='#cacaca';c.fillRect(0,0,16,16);c.fillRect(16,16,16,16)
  const ctx=context(fallback),pattern=ctx.createPattern(checker,'repeat')!
  const lost=(event:Event)=>{event.preventDefault();gpu=null;gpuCanvas.hidden=true}
  gpuCanvas.addEventListener('webglcontextlost',lost)
  return {
    get backend(){return gpu?'WebGL2':'Canvas 2D'},
    draw(doc:PaintDocument,camera:Camera,w:number,h:number){
      const m=cameraMatrix(camera,doc), dpr=window.devicePixelRatio||1
      const canvas=gpu?gpuCanvas:fallback
      const pw=Math.round(w*dpr),ph=Math.round(h*dpr)
      if(canvas.width!==pw||canvas.height!==ph){canvas.width=pw;canvas.height=ph}
      const inv=m.inverse()
      const corners=[[0,0],[w,0],[0,h],[w,h]].map(([x,y])=>inv.transformPoint(new DOMPoint(x,y)))
      const left=Math.min(...corners.map(p=>p.x)),right=Math.max(...corners.map(p=>p.x))
      const top=Math.min(...corners.map(p=>p.y)),bottom=Math.max(...corners.map(p=>p.y))
      const keys=[...doc.keys()].filter(key=>{
        const [x,y]=coords(key).map(v=>v*TILE)
        return x<right&&x+TILE>left&&y<bottom&&y+TILE>top
      })
      if(gpu){gpu.draw(doc,m,w,h,keys);return}
      ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,pw,ph)
      ctx.setTransform(m.a*dpr,m.b*dpr,m.c*dpr,m.d*dpr,m.e*dpr,m.f*dpr)
      ctx.save();ctx.beginPath();ctx.rect(0,0,doc.width,doc.height);ctx.clip()
      ctx.fillStyle=pattern;ctx.fillRect(0,0,doc.width,doc.height)
      for(const key of keys){const [x,y]=coords(key);ctx.drawImage(doc.composite(key),x*TILE,y*TILE)}
      ctx.restore()
    },
    dispose(){gpu?.dispose();gpuCanvas.removeEventListener('webglcontextlost',lost)}
  }
}
