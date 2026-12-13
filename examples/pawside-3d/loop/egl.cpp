/* Offline OpenGL ES 3.0 film renderer. Reads the same geometry, transforms and shaders as the WebGL scene. */
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <cmath>
#include <map>
#include <vector>
#include <string>
#include <algorithm>
using namespace std;
using I=int; using U=unsigned; using F=float; using P=void*;
extern "C" {
 P eglGetDisplay(P); I eglInitialize(P,I*,I*); I eglChooseConfig(P,const I*,P*,I,I*); P eglCreateContext(P,P,P,const I*);
 P eglCreatePbufferSurface(P,P,const I*); I eglMakeCurrent(P,P,P,P);I eglGetError();
 const char* glGetString(U);U glGetError();void glViewport(I,I,I,I); U glCreateProgram();U glCreateShader(U);
 void glShaderSource(U,I,const char**,I*); void glCompileShader(U);void glGetShaderiv(U,U,I*);void glGetShaderInfoLog(U,I,I*,char*);
 void glAttachShader(U,U);void glLinkProgram(U);void glUseProgram(U);void glGetProgramiv(U,U,I*);void glGetProgramInfoLog(U,I,I*,char*);I glGetUniformLocation(U,const char*);
 void glUniform4fv(I,I,F*);void glUniformMatrix4fv(I,I,unsigned char,F*);void glUniform1i(I,I);
 void glGenBuffers(I,U*);void glBindBuffer(U,U);void glBufferData(U,long,const void*,U);void glVertexAttribPointer(U,I,U,unsigned char,I,const void*);void glEnableVertexAttribArray(U);
 void glGenVertexArrays(I,U*);void glBindVertexArray(U); void glDrawElements(U,I,U,const void*);
 void glEnable(U);void glDisable(U);void glClear(U);void glCullFace(U);void glDepthMask(unsigned char);void glBlendFunc(U,U);void glDepthFunc(U);
 void glReadPixels(I,I,I,I,U,U,P);void glClearColor(F,F,F,F);
 void glRenderbufferStorageMultisample(U,I,U,I,I);void glGenFramebuffers(I,U*);void glGenRenderbuffers(I,U*);void glBindRenderbuffer(U,U);void glBindFramebuffer(U,U);void glRenderbufferStorage(U,U,I,I);void glFramebufferRenderbuffer(U,U,U,U);void glBlitFramebuffer(I,I,I,I,I,I,I,I,U,U);void glGenTextures(I,U*);void glBindTexture(U,U);void glTexParameteri(U,U,I);void glTexImage2D(U,I,I,I,I,I,U,U,const void*);void glGenerateMipmap(U);
}
void check(bool ok){if(!ok){fprintf(stderr,"GL / read error! %x , %x\n",eglGetError(),glGetError()); exit(1);}}
void rd(P p,size_t n){check(fread(p,1,n,stdin)==n);}
int num(){int n;rd(&n,4);return n;}
void shader(U prog,U type){
 string src(num(),' ');rd(src.data(),src.size());const char*s=src.data();U sh=glCreateShader(type);
 glShaderSource(sh,1,&s,nullptr);glCompileShader(sh);I ok;glGetShaderiv(sh,0x8b81,&ok);if(!ok){char b[8192];glGetShaderInfoLog(sh,8192,nullptr,b);fprintf(stderr,"%s\n",b);exit(1);}glAttachShader(prog,sh);
}
struct Geo {U vao=0,v=0,e=0; I n=0;}; map<int,Geo> geo;
int main(int argc,char**argv){
 setenv("EGL_PLATFORM","surfaceless",1);
 I w=num(),h=num(),ms=num(); P display=eglGetDisplay(nullptr);check(eglInitialize(display,nullptr,nullptr));
 I attrs[]={0x3033,1,0x3040,0x40,0x3024,8,0x3023,8,0x3022,8,0x3021,8,0x3025,24,0x3031,0,0x3038};
 P config;I count;check(eglChooseConfig(display,attrs,&config,1,&count)&&count);
 I ca[]={0x3098,3,0x3038}; P ctx=eglCreateContext(display,config,nullptr,ca);check(ctx);
 I sa[]={0x3057,w,0x3056,h,0x3038};P surf=eglCreatePbufferSurface(display,config,sa);check(surf);check(eglMakeCurrent(display,surf,surf,ctx));
 fprintf(stderr,"Renderer %s, %dx%d %dx\n",glGetString(0x1f01),w,h,ms);
 U pr=glCreateProgram();shader(pr,0x8b31);shader(pr,0x8b30);glLinkProgram(pr);I ok;glGetProgramiv(pr,0x8b82,&ok);
 if(!ok){char b[8192];glGetProgramInfoLog(pr,8192,nullptr,b);fprintf(stderr,"%s\n",b);return 1;}
 glUseProgram(pr);
 auto uni=[&](const char*name){return glGetUniformLocation(pr,name);};
 I vp=uni("vp"),world=uni("model"),col=uni("paint"),arg=uni("arg"),eye=uni("eye"),clock=uni("frame"),paws=uni("paws[0]"),head=uni("head");
 int tw=num(),th=num(); vector<unsigned char> tex(tw*th*4);rd(tex.data(),tex.size());U tid;glGenTextures(1,&tid);glBindTexture(3553,tid);glTexImage2D(3553,0,6408,tw,th,0,6408,5121,tex.data());glGenerateMipmap(3553);glTexParameteri(3553,10241,9987);glTexParameteri(3553,10240,9729);glUniform1i(uni("atlas"),0);
 glViewport(0,0,w,h);glEnable(2929);glDepthFunc(515);glBlendFunc(770,771);glClearColor(0,0,0,0);
 U rdFBO=0,rbo,fsaa=0,mcolor,mdepth;
 if(ms){glGenFramebuffers(1,&rdFBO);glBindFramebuffer(36160,rdFBO);glGenRenderbuffers(1,&rbo);glBindRenderbuffer(36161,rbo);glRenderbufferStorage(36161,32856,w,h);glFramebufferRenderbuffer(36160,36064,36161,rbo);glGenFramebuffers(1,&fsaa);glBindFramebuffer(36160,fsaa);
 glGenRenderbuffers(1,&mcolor);glBindRenderbuffer(36161,mcolor);glRenderbufferStorageMultisample(36161,ms,32856,w,h);glFramebufferRenderbuffer(36160,36064,36161,mcolor);
 glGenRenderbuffers(1,&mdepth);glBindRenderbuffer(36161,mdepth);glRenderbufferStorageMultisample(36161,ms,33190,w,h);glFramebufferRenderbuffer(36160,36096,36161,mdepth);
 }
 vector<unsigned char> pixels(w*h*4);
 for(;;){
  int n=num();if(n<0)break;
  for(int i=0;i<n;i++){
    I id=num(),nn=num(),ne=num();auto& g=geo[id];if(!g.vao){glGenVertexArrays(1,&g.vao);glGenBuffers(1,&g.v);glGenBuffers(1,&g.e);}
    glBindVertexArray(g.vao);glBindBuffer(34962,g.v);
    vector<float> v(nn);rd(v.data(),nn*4);glBufferData(34962,nn*4,v.data(),35048);
    for(int j=0;j<3;j++){glEnableVertexAttribArray(j);glVertexAttribPointer(j,j==2?2:3,5126,0,32,(P)(long)(12*j));}
    if(ne){vector<U> ind(ne);rd(ind.data(),ne*4);glBindBuffer(34963,g.e);glBufferData(34963,ne*4,ind.data(),35044);g.n=ne;}
  }
  F f[36];rd(f,sizeof f);glUniformMatrix4fv(vp,1,0,f);glUniform4fv(eye,1,f+16);glUniform4fv(clock,1,f+20);glUniform4fv(paws,2,f+24);glUniform4fv(head,1,f+32);
  glDepthMask(1);glClear(0x4100);I lastFlags=-1;
  int nm=num();for(int i=0;i<nm;i++){
   int id=num(),flags=num();F m[24];rd(m,sizeof m);
   if(flags!=lastFlags){if(flags&1){glEnable(3042);glDepthMask(0);}else{glDisable(3042);glDepthMask(1);}
    if(flags&2)glDisable(2884);else{glEnable(2884);glCullFace(flags&4?1028:1029);}lastFlags=flags;}
   glUniformMatrix4fv(world,1,0,m);glUniform4fv(col,1,m+16);glUniform4fv(arg,1,m+20);Geo& g=geo.at(id);glBindVertexArray(g.vao);glDrawElements(4,g.n,5125,nullptr);
  }
  {auto err=glGetError();if(err)fprintf(stderr,"draw %x\n",err);}if(ms){glBindFramebuffer(36009,rdFBO);glBlitFramebuffer(0,0,w,h,0,0,w,h,16384,9728);glBindFramebuffer(36160,rdFBO);}
 glReadPixels(0,0,w,h,6408,5121,pixels.data());
 if(ms)glBindFramebuffer(36160,fsaa);{auto err=glGetError();if(err){fprintf(stderr,"gl:%x at end\n",err);}}
  for(int y=h-1;y>=0;y--)fwrite(&pixels[y*w*4],1,w*4,stdout);
 }
}
