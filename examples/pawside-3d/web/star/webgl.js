/* Pawside • WebGL 2 backend for the draw list shared with the film. */
(function(P){
'use strict';
P.Renderer=class {
 constructor(canvas, atlas) {
  const gl=this.gl=canvas.getContext('webgl2',{antialias:true,alpha:true,premultipliedAlpha:true,depth:true});
  if (!gl) throw new Error('需要支持 WebGL 2 的浏览器，请打开硬件加速后重试。');
  const program=gl.createProgram();
  for (const [type,src] of [[gl.VERTEX_SHADER,P.vs],[gl.FRAGMENT_SHADER,P.fs]]) {
   const shader=gl.createShader(type);
   gl.shaderSource(shader,src);
   gl.compileShader(shader);
   if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(shader));
   gl.attachShader(program,shader);
   gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  this.u={};
  for(const k of ['vp','model','eye','frame','head','paint','arg','paws[0]','atlas'])this.u[k]=gl.getUniformLocation(program,k);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,atlas);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.uniform1i(this.u.atlas,0);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0,0,0,0);
  this.cache=new WeakMap();
  this.uniforms=new Float32Array(36);
  this.drawData=new Float32Array(24);
 }
 upload(g) {
  const {gl,cache}=this;
  const prev=cache.get(g);
  if(prev && !g.dynamic)return;
  const buf=prev||{vao:gl.createVertexArray(),v:gl.createBuffer()};
  gl.bindVertexArray(buf.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,buf.v);
  gl.bufferData(gl.ARRAY_BUFFER,P.pack(g),g.dynamic?gl.DYNAMIC_DRAW:gl.STATIC_DRAW);
  if(prev)return;
  for(let j=0;j<3;j++) {
   gl.enableVertexAttribArray(j);
   gl.vertexAttribPointer(j,j===2?2:3,gl.FLOAT,false,32,j*12);
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,g.ix,gl.STATIC_DRAW);
  cache.set(g,buf);
 }
 draw({geo,params,cmd}){
  const {gl,u,uniforms:f,drawData:m}=this;
  gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
  for(let g of geo)this.upload(g);
  f.set(params);
  gl.uniformMatrix4fv(u.vp,false,f,0,16);
  gl.uniform4fv(u.eye,f,16,4);
  gl.uniform4fv(u.frame,f,20,4);
  gl.uniform4fv(u['paws[0]'],f,24,8);
  gl.uniform4fv(u.head,f,32,4);
  gl.depthMask(true);
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  let prior=-1;
  for(const d of cmd){
   const flags=d.flags;
   if(prior!==flags){
    if(flags&1)gl.enable(gl.BLEND);else gl.disable(gl.BLEND);
    gl.depthMask(!(flags&1));
    if(flags&2)gl.disable(gl.CULL_FACE);
    else{gl.enable(gl.CULL_FACE);gl.cullFace(flags&4?gl.FRONT:gl.BACK);}
    prior=flags;
   }
   m.set(d.data);
   gl.uniformMatrix4fv(u.model,false,m,0,16);
   gl.uniform4fv(u.paint,m,16,4);
   gl.uniform4fv(u.arg,m,20,4);
   gl.bindVertexArray(this.cache.get(d.geo).vao);
   gl.drawElements(gl.TRIANGLES,d.geo.ix.length,gl.UNSIGNED_INT,0);
  }
  gl.bindVertexArray(null);
 }
};
})(PAW);
