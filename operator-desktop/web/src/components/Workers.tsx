import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { workers, reading, observe, type Worker } from "../workers";
import { quad } from "./gl";
import { VERTEX } from "./orbShader";

const keys = Object.keys(workers) as Worker[];
// One shared WebGL context. Each viewport draws a rounded glass figure with
// its own proportions, crest, liquid colouring and breathing rhythm.
const shader = `
precision highp float;
varying vec2 vUv;
uniform float clock, identity, active;
float shape(vec3 p) {
  p.y += 0.045*sin(clock*(1.1+active)+identity);
  float yaw=0.25*sin(clock*0.5+identity);
  p.xz=mat2(cos(yaw),-sin(yaw),sin(yaw),cos(yaw))*p.xz;
  float build=fract(identity*0.381);
  float head=length((p-vec3(0.,0.25,0.))*vec3(0.93+0.23*build,1.,1.1))-0.32;
  float body=length((p+vec3(0.,0.19,0.))*vec3(1.12+0.25*build,0.90,1.24))-0.33;
  vec3 hand=p;hand.x=abs(hand.x)-(0.32+0.025*sin(clock+identity)); hand.y+=0.15;
  float arms=length(hand*vec3(1.,0.65,1.15))-0.10;
  vec3 foot=p;foot.x=abs(p.x)-0.14;foot.y+=0.53;
  float feet=length(foot*vec3(1.,1.3,0.9))-0.13;
  vec3 crest=p-vec3(0.,0.54,0.);
  crest.x=abs(crest.x)-0.12*build;
  float ears=length(crest*vec3(1.1,0.5+build,1.3))-0.1;
  return min(min(head,body),min(ears,min(arms,feet)));
}
void main(){
  vec2 uv=(vUv-0.5)*1.7;vec3 p=vec3(uv,1.3);
  float d=0.;for(int i=0;i<40;i++){ d=shape(p); if(d<0.001||p.z< -0.8)break;p.z-=max(d*0.75,0.001); }
  if(d>0.005){gl_FragColor=vec4(0.);return;}
  vec2 e=vec2(0.002,0.);vec3 n=normalize(vec3(shape(p+e.xyy)-shape(p-e.xyy),shape(p+e.yxy)-shape(p-e.yxy),shape(p+e.yyx)-shape(p-e.yyx)));
  float wave=sin(6.*p.y+3.*p.x+clock*0.55+identity);
  vec3 tint=0.57+0.39*cos(identity*1.7+vec3(0.,2.,4.)+wave);
  float rim=pow(1.-max(n.z,0.),2.);
  vec3 glass=tint*(0.66+0.25*n.y)+0.32*rim+vec3(0.85)*pow(max(dot(n,normalize(vec3(-0.45,0.66,0.7))),0.),24.);
  vec2 eye=vec2(abs(p.x)-0.105,p.y-0.28+0.045*sin(clock*(1.1+active)+identity));
  glass=mix(glass,vec3(0.08,0.12,0.24),1.-smoothstep(0.026,0.036,length(eye*vec2(1.,0.72))));
  gl_FragColor=vec4(glass*0.94,0.94);
}`;

export function Workers() {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  const [, update] = useState(0);
  useEffect(() => observe(() => update(n => n+1)), []);
  useEffect(() => {
    const canvas=ref.current;
    if (!canvas) return;
    const q=quad(canvas,VERTEX,shader);
    if (!q) return;
    const cols=5, size=128;
    q.resize(cols*size,2*size);
    const time=q.uniform("clock"), who=q.uniform("identity"), busy=q.uniform("active");
    let frame=0, visible=false;
    const draw=(now:number) => {
      q.gl.enable(q.gl.SCISSOR_TEST);
      keys.forEach((key,i)=>{
        const x=i%cols*size,y=(1-Math.floor(i/cols))*size;
        q.gl.viewport(x,y,size,size);q.gl.scissor(x,y,size,size);
        q.gl.uniform1f(who,i);q.gl.uniform1f(time,reduced?0:now/1000);q.gl.uniform1f(busy,reading(key).active?1:0);q.draw();
      });
      if (!reduced && visible && !document.hidden) frame=requestAnimationFrame(draw);
    };
    const restart=()=>{cancelAnimationFrame(frame);if(visible && !document.hidden) frame=requestAnimationFrame(draw);};
    const observer=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;restart();});
    observer.observe(canvas);document.addEventListener("visibilitychange",restart);
    return ()=>{observer.disconnect();document.removeEventListener("visibilitychange",restart);cancelAnimationFrame(frame);q.dispose();};
  }, [reduced]);
  return <section aria-labelledby="workers-heading" className="op-section"><div className="section-head"><h2 className="section-title" id="workers-heading">Workers</h2></div>
    <p className="section-note">Everyone working for you, live: what each is doing and when it last ran.</p>
    <div className="worker-stage card"><canvas ref={ref} aria-hidden="true"/><ul>{keys.map(key=>{
      const r=reading(key);return <li key={key}><strong>{workers[key]}</strong><small>{r.active?"Working":r.failed?"Failed":r.last?"Idle":"Waiting"}</small>
        <small>{r.last?new Date(r.last).toLocaleTimeString():"No run observed"}</small></li>;
    })}</ul></div></section>;
}
