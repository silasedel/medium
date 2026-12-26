// Renderer, sky, sun cascades, fog and the action-camera post stack.
import * as THREE from 'three';
import { clamp, damp, deg, texture } from './util.js';

const v3 = a => `vec3(${a.map(x => (+x).toFixed(5)).join(',')})`;

// Patch the shared shader chunks once per level (constants are baked in).
export function patchChunks(def) {
  const C = THREE.ShaderChunk, f = def.fog;
  if (!C._lfb) C._lfb = C.lights_fragment_begin;
  const a = C._lfb.indexOf('#if ( NUM_DIR_LIGHTS > 0 )'), b = C._lfb.indexOf('#if ( NUM_RECT_AREA_LIGHTS');
  C.lights_fragment_begin = C._lfb.slice(0, a) + /* glsl */`
  float sunShadow = 1.0;
  #if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
    getDirectionalLightInfo( directionalLights[ 0 ], directLight );
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
    {
      vec3 c0 = vDirectionalShadowCoord[0].xyz, c1 = vDirectionalShadowCoord[1].xyz;
      vec3 e0 = abs(c0 - 0.5); float inN = 1.0 - smoothstep(0.42, 0.49, max(e0.x, max(e0.y, e0.z)));
      float s1 = 1.0, s0 = 1.0;
      if (inN < 1.0) { vec3 e1 = abs(c1 - 0.5); float inF = 1.0 - smoothstep(0.44, 0.495, max(e1.x, max(e1.y, e1.z))); if (inF > 0.0) s1 = mix(1.0, getShadow(directionalShadowMap[1], directionalLightShadows[1].shadowMapSize, 1.0, directionalLightShadows[1].shadowBias, directionalLightShadows[1].shadowRadius, vDirectionalShadowCoord[1]), inF); }
      if (inN > 0.0) s0 = getShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, 1.0, directionalLightShadows[0].shadowBias, directionalLightShadows[0].shadowRadius, vDirectionalShadowCoord[0]);
      sunShadow = receiveShadow ? mix(s1, s0, inN) : 1.0;
      #ifdef TERRAIN_NL
      sunShadow *= smoothstep(0.02, 0.20, dot(normalize(vWN), ${v3(sunDir(def).toArray())}));
      #endif
      directLight.color *= sunShadow;
    }
    #endif
    RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  #endif
  ` + C._lfb.slice(b);
  C.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vFogV;\n#endif';
  C.fog_vertex = '#ifdef USE_FOG\n vFogV = mvPosition.xyz;\n#endif';
  C.fog_pars_fragment = /* glsl */`#ifdef USE_FOG
    varying vec3 vFogV;
    vec3 applyFog(vec3 col, vec3 vv) {
      float d = length(vv); vec3 dir = (vec4(vv / d, 0.0) * viewMatrix).xyz;
      float hh = dir.y * d; const float H = ${f.h.toFixed(5)};
      float th = abs(hh * H) > 1e-3 ? (1.0 - exp(-hh * H)) / (hh * H) : 1.0;
      float od = ${f.dens.toFixed(6)} * d * clamp(th, 0.0, 6.0);
      float am = 1.0 - exp(-od);
      float sn = pow(max(dot(dir, ${v3(sunDir(def).toArray())}), 0.0), 7.0);
      vec3 fc = ${v3(f.col)} + ${v3(f.sun)} * (sn * 0.65);
      vec3 ext = exp(-od * vec3(0.72, 1.0, 1.35));       // slight wavelength dependence
      return col * ext + fc * (1.0 - ext);
    }
  #endif`;
  C.fog_fragment = '#ifdef USE_FOG\n gl_FragColor.rgb = applyFog(gl_FragColor.rgb, vFogV);\n#endif';
}
export function sunDir(def) { const e = def.sun.el * deg, a = def.sun.az * deg; return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); }

const FS = /* glsl */`in vec3 position; out vec2 uv; void main(){ uv = position.xy*0.5+0.5; gl_Position = vec4(position.xy,0.0,1.0); }`;
const HEAD = 'precision highp float; precision highp sampler2D; in vec2 uv; out vec4 o;\n';
const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));

class Pass {
  constructor(frag, uniforms = {}, opt = {}) {
    this.mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FS, fragmentShader: HEAD + frag, uniforms, depthTest: false, depthWrite: false, ...opt });
    this.mesh = new THREE.Mesh(tri, this.mat); this.mesh.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.mesh); this.u = uniforms;
  }
  run(r, target) { r.setRenderTarget(target); r.render(this.scene, Pass.cam); }
}
Pass.cam = new THREE.Camera();
const U = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { value: v }]));

export class Render {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false, alpha: false });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NoToneMapping; r.info.autoReset = false; r.autoClear = false;
    r.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.scale = 1.2; this.camera = new THREE.PerspectiveCamera(100, 16 / 9, 0.07, 5000); this.scene = new THREE.Scene();
    this.lensV = 37; this.exposure = 1; this.blur = 1; this.first = true; this.shake = 0; this.wet = 0; this.time = 0;
    this.prevVP = new THREE.Matrix4(); this.vp = new THREE.Matrix4(); this.inv = new THREE.Matrix4();
    this.initPasses();
  }
  initPasses() {
    this.ao = new Pass(/* glsl */`uniform sampler2D tD; uniform mat4 iP; uniform vec2 px; uniform float pr;
      vec3 vp(vec2 u){ vec4 h = iP*vec4(u*2.0-1.0, texture(tD,u).r*2.0-1.0, 1.0); return h.xyz/h.w; }
      void main(){ vec3 p = vp(uv); if(-p.z > 95.0){ o = vec4(1.0); return; }
        vec3 dx1 = vp(uv+vec2(px.x,0.0))-p, dx2 = p-vp(uv-vec2(px.x,0.0)), dy1 = vp(uv+vec2(0.0,px.y))-p, dy2 = p-vp(uv-vec2(0.0,px.y));
        vec3 n = normalize(cross(abs(dx1.z)<abs(dx2.z)?dx1:dx2, abs(dy1.z)<abs(dy2.z)?dy1:dy2));
        float a = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(0.06711056,0.00583715))))*6.2831, occ=0.0; float R = clamp(-p.z*0.12, 0.10, 1.6);
        float rp = R*pr/(-p.z);
        for(int i=0;i<10;i++){ float t=(float(i)+0.6)/10.0, r=t*t*rp; float g=a+float(i)*2.39996; vec2 q=uv+vec2(cos(g),sin(g))*r*vec2(px.x/px.y,1.0);
          vec3 d=vp(q)-p; float l=length(d); occ += max(dot(n,d/(l+1e-4))-0.12,0.0)*smoothstep(R*1.6,R*0.3,l); }
        o = vec4(mix(clamp(1.0-occ*0.24,0.0,1.0),1.0,smoothstep(30.0,90.0,-p.z))); }`, U({ tD: null, iP: new THREE.Matrix4(), px: new THREE.Vector2(), pr: 1 }));
    this.aoB = new Pass(/* glsl */`uniform sampler2D t; uniform vec2 px; void main(){ float s=0.0; for(int x=-1;x<=2;x++)for(int y=-1;y<=2;y++) s+=texture(t,uv+(vec2(x,y)-0.5)*px).r; o=vec4(s/16.0); }`, U({ t: null, px: new THREE.Vector2() }));
    this.down = new Pass(/* glsl */`uniform sampler2D t; uniform vec2 px; uniform float pre;
      vec3 s(vec2 d){ vec3 c = texture(t,uv+d*px).rgb; c = min(c, vec3(60.0)); return pre>0.5 ? c/(1.0+0.12*max(c.r,max(c.g,c.b))) : c; }
      void main(){ vec3 a=s(vec2(0)), b=s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)), c=s(vec2(-2,-2))+s(vec2(2,-2))+s(vec2(-2,2))+s(vec2(2,2)), d=s(vec2(0,-2))+s(vec2(0,2))+s(vec2(-2,0))+s(vec2(2,0));
        vec3 r = a*0.125+b*0.125+c*0.03125+d*0.0625; o=vec4(max(r,vec3(0.0)),1.0); }`, U({ t: null, px: new THREE.Vector2(), pre: 0 }));
    this.up = new Pass(/* glsl */`uniform sampler2D t; uniform vec2 px; uniform float k; vec3 s(float x,float y){ return texture(t,uv+vec2(x,y)*px).rgb; }
      void main(){ o=vec4((s(0.,0.)*4.0+(s(-1.,0.)+s(1.,0.)+s(0.,-1.)+s(0.,1.))*2.0+s(-1.,-1.)+s(1.,-1.)+s(-1.,1.)+s(1.,1.))/16.0*k,1.0); }`, U({ t: null, px: new THREE.Vector2(), k: 1 }), { blending: THREE.AdditiveBlending, transparent: true });
    this.lum = new Pass(/* glsl */`uniform sampler2D t, p; uniform float k; void main(){ float s=0.0, w=0.0; for(int x=0;x<8;x++)for(int y=0;y<8;y++){ vec2 u=(vec2(x,y)+0.5)/8.0; float g=1.0-0.75*length(u-vec2(0.5,0.45)); s+=g*log(max(dot(texture(t,u).rgb,vec3(0.25,0.65,0.1)),1e-4)); w+=g; }
      float l=exp(s/w), q=texture(p,vec2(0.5)).r; o=vec4(q>0.0? mix(q,l,k):l); }`, U({ t: null, p: null, k: 1 }));
    this.ray = new Pass(/* glsl */`uniform sampler2D tD; uniform vec3 sunS, sunC; uniform float asp; void main(){ if(sunS.z<=0.0){ o=vec4(0.0); return; } vec2 dl=sunS.xy-uv; float g=exp(-length(dl*vec2(asp,1.0))*2.6), acc=0.0; float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
      for(int i=0;i<56;i++){ vec2 q=uv+dl*(float(i)+j)/56.0*0.8; if(q.x>0.0&&q.x<1.0&&q.y>0.0&&q.y<1.0) acc+=step(0.99999,texture(tD,q).r)*(1.0-float(i)/68.0); } o=vec4(sunC*acc*g*0.0021*sunS.z,1.0); }`, U({ tD: null, sunS: new THREE.Vector3(), sunC: new THREE.Vector3(), asp: 1 }));
    this.rayB = new Pass(/* glsl */`uniform sampler2D t; uniform vec2 px; void main(){ vec3 s=vec3(0.0); for(int x=-2;x<=2;x++)for(int y=-2;y<=2;y++) s+=texture(t,uv+vec2(x,y)*px).rgb; o=vec4(s/25.0,1.0); }`, U({ t: null, px: new THREE.Vector2() }));
    this.comp = new Pass(/* glsl */`uniform sampler2D tC,tD,tB,tA,tL,tF,tR; uniform mat4 reproj; uniform vec2 srcTan; uniform float asp,lc,shut,expo,time,sat,con,warm,rain,flash,haze; 
      vec2 lens(vec2 u){ vec2 p=(u*2.0-1.0)*vec2(asp,1.0); float r=length(p)+1e-5; float th=2.0*atan(r*lc*0.5); return p/r*tan(th)/srcTan*0.5+0.5; }
      vec3 agx(vec3 v){ const mat3 A=mat3(0.842479062253094,0.0423282422610123,0.0423756549057051,0.0784335999999992,0.878468636469772,0.0784336,0.0792237451477643,0.0791661274605434,0.879142973793104);
        v=A*v; v=clamp(log2(max(v,1e-10)),-12.47393,4.026069); v=(v+12.47393)/16.5; vec3 x2=v*v,x4=x2*x2; v=15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+0.4298*x2+0.1191*v-0.00232;
        return mat3(1.19687900512017,-0.0528968517574562,-0.0529716355144438,-0.0980208811401368,1.15190312990417,-0.0980434501171241,-0.0990297440797205,-0.0989611768448433,1.15107367264116)*v; }
      void main(){
        vec2 u=uv; float wetA=0.0;
        if(rain>0.0){ vec4 f=texture(tF,uv); u+= (f.xy-0.5)*0.09*f.a*rain; wetA=f.a*rain; }
        vec2 s=lens(u); float d=texture(tD,s).r; vec4 c0=texture(tC,s);
        vec4 h=reproj*vec4(s*2.0-1.0,d*2.0-1.0,1.0); vec2 pv=h.xy/h.w*0.5+0.5; vec2 vel=(s-pv)*shut; float L=length(vel*vec2(asp,1.0)); if(L>0.085) vel*=0.085/L;
        float bike=1.0-smoothstep(0.15,0.55,c0.a); vel*=1.0-bike; vec3 col=min(c0.rgb,vec3(80.0)); 
        if(L>0.0012 && bike<0.9){ float w=1.0; int n=int(clamp(L*300.0,7.0,22.0)); float N=float(n), j=fract(sin(dot(gl_FragCoord.xy+fract(time*7.31)*vec2(97.3,53.1),vec2(12.9898,78.233)))*43758.5453)-0.5;
          for(int i=0;i<n;i++){ float t=(float(i)+0.5+j)/N-0.5; vec4 q=texture(tC,s+vel*t); float k=smoothstep(0.2,0.7,q.a); col+=min(q.rgb,vec3(80.0))*k; w+=k; } col/=w; }
        float ao=texture(tA,s).r; col*=mix(1.0,ao,0.85);
        vec3 bl=texture(tB,s).rgb; col=mix(col,bl,0.045+0.10*wetA); 
        if(haze>0.002){ vec2 hp=1.0/vec2(textureSize(tD,0)); vec4 dq=vec4(d,texture(tD,s+vec2(hp.x,0.0)).r,texture(tD,s+vec2(0.0,hp.y)).r,texture(tD,s-hp).r); vec4 zq=350.0/(5000.0-dq*4999.93); vec2 w=s*vec2(3.0*asp,3.0)+vec2(-time*1.9,time*0.1); float v=0.5+0.25*sin(w.x*2.1+sin(w.y*2.7+time)*1.4)+0.25*sin(w.x*4.7-w.y*3.1+time*2.0); float a=1.0-dot(exp(-zq*haze*(0.045+0.03*v)),vec4(0.25)); col=mix(col,vec3(1.02,0.56,0.27)*(0.72+0.35*v),a*0.97); }
        col+=texture(tR,s).rgb*(1.0-haze*0.8);
        float l=texture(tL,vec2(0.5)).r; float ev=expo*0.17/pow(clamp(l,0.02,6.0),0.72); 
        col*=ev; float vg=length((uv-0.5)*vec2(asp,1.0)); col*=1.0-0.42*smoothstep(0.45,1.15,vg);
        col=agx(col*1.35); float g=dot(col,vec3(0.2126,0.7152,0.0722)); col=mix(vec3(g),col,sat*1.12); col=(col-0.5)*con*1.10+0.5; col+=vec3(warm,warm*0.25,-warm)*0.6*(1.0-abs(g*2.0-1.0)); col=mix(col,vec3(0.0),flash);
        o=vec4(clamp(col,0.0,1.0),1.0); }`,
      U({ tR: null, tC: null, tD: null, tB: null, tA: null, tL: null, tF: null, reproj: new THREE.Matrix4(), srcTan: new THREE.Vector2(), asp: 1, lc: 1, shut: 0.5, expo: 1, time: 0, sat: 1, con: 1, warm: 0, rain: 0, flash: 0, haze: 0}));
    this.fin = new Pass(/* glsl */`uniform sampler2D t; uniform vec2 px; uniform float time, asp;
      void main(){ vec2 q=(uv-0.5); float r2=dot(q*vec2(asp,1.0),q*vec2(asp,1.0)); vec2 ca=q*r2*0.0017;
        vec3 c=vec3(texture(t,uv+ca).r,texture(t,uv).g,texture(t,uv-ca).b);
        vec3 a=texture(t,uv+vec2(0,-px.y)).rgb,b=texture(t,uv+vec2(-px.x,0)).rgb,d=texture(t,uv+vec2(px.x,0)).rgb,e=texture(t,uv+vec2(0,px.y)).rgb;
        vec3 mn=min(c,min(min(a,b),min(d,e))),mx=max(c,max(max(a,b),max(d,e))); vec3 am=sqrt(clamp(min(mn,1.0-mx)/max(mx,1e-3),0.0,1.0)); vec3 w=-am*0.155;
        c=clamp((c+(a+b+d+e)*w)/(1.0+4.0*w),0.0,1.0);
        float n=fract(sin(dot(gl_FragCoord.xy+fract(time)*vec2(311.7,173.3),vec2(12.9898,78.233)))*43758.5453)-0.5; float l=dot(c,vec3(0.3,0.6,0.1)); c+=n*0.032*(1.0-l*0.6);
        o=vec4(c,1.0); }`, U({ t: null, px: new THREE.Vector2(), time: 0, asp: 1 }));
  }
  resize(w, h, dpr) {
    const cap = Math.sqrt(this.maxOut / (w * h)); const d = Math.min(dpr, cap); this.cssW = w; this.cssH = h; this.dpr = d;
    this.r.setPixelRatio(1); this.r.setSize(Math.round(w * d), Math.round(h * d), false); this.scale = clamp(Math.sqrt(this.maxOut / (w * d * h * d)), 1, 1.2); this.alloc();
  }
  maxOut = 8.4e6;
  alloc() {
    const W = this.r.domElement.width, H = this.r.domElement.height; this.W = W; this.H = H;
    const w = Math.max(64, Math.round(W * this.scale)), h = Math.max(64, Math.round(H * this.scale));
    for (const t of this.rts || []) t.dispose(); this.rts = [];
    const mk = (a, b, o = {}) => { const t = new THREE.WebGLRenderTarget(Math.max(1, a | 0), Math.max(1, b | 0), { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, ...o }); this.rts.push(t); return t; };
    const dt = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); dt.minFilter = dt.magFilter = THREE.NearestFilter;
    this.main = mk(w, h, { depthBuffer: true, samples: this.samples ?? 4, depthTexture: dt });
    this.aoRT = mk(w / 2, h / 2, { type: THREE.UnsignedByteType, format: THREE.RedFormat }); this.aoRT2 = mk(w / 2, h / 2, { type: THREE.UnsignedByteType, format: THREE.RedFormat });
    this.bl = []; let a = w / 2, b = h / 2; for (let i = 0; i < 6; i++) { this.bl.push(mk(a, b)); a /= 2; b /= 2; }
    this.rayRT = [mk(w / 4, h / 4), mk(w / 4, h / 4)]; this.lums = [mk(1, 1), mk(1, 1)]; this.ldr = mk(W, H, { type: THREE.UnsignedByteType }); this.first = true;
  }
  setScale(s) { s = clamp(s, 0.6, 1.6); if (Math.abs(s - this.scale) > 0.03) { this.scale = s; this.alloc(); } }

  async setupLevel(def, scene) {
    this.scene = scene; this.def = def; this.sun = sunDir(def); this.first = true;
    scene.fog = new THREE.FogExp2(0xffffff, 0.001);
    const tex = await texture(`sky/${def.key}.webp`, false, { mip: false }); tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
    const rot = def.sky.sunU / 360 + 0.5 - def.sun.az / 360;
    // the photo's own sun is slid up or down to sit exactly where the light comes from
    const el = def.sun.el, off = el - def.sky.sunE, f3 = v => { const q = v.toFixed(4); return v < 0 ? `(${q})` : q; }, lo = f3(el * 0.7), hi = f3(el + 8);
    const fr = (ibl) => /* glsl */`varying vec3 vD; uniform sampler2D t; 
      vec3 sky(vec3 d){ float e=asin(clamp(d.y,-1.0,1.0))*57.29578; e=e<${lo}?e*${f3((el * 0.7 - off) / (el * 0.7))}:e<${hi}?e-${f3(off)}:mix(${f3(el + 8 - off)},90.0,(e-${hi})/(90.0-${hi})); vec2 u=vec2(fract(atan(d.x,-d.z)/6.2831853+${rot.toFixed(5)}), (90.0-e)/100.0); vec3 c=textureLod(t,u,0.0).rgb; c=pow(c,vec3(2.2)); return c/max(1.0-c,0.012)*${def.sky.scale.toFixed(3)}*${v3(def.sky.tint)}; }
      void main(){ vec3 d=normalize(vD); vec3 c=sky(vec3(d.x,max(d.y,0.004),d.z)); vec3 S=${v3(this.sun.toArray())}; float m=max(dot(d,S),0.0);
        vec3 fc=${v3(def.fog.col)}+${v3(def.fog.sun)}*pow(m,7.0)*0.65;
        ${ibl ? `if(d.y<0.0) c=mix(fc*0.6, ${v3(def.ground || [0.10, 0.09, 0.07])}, smoothstep(0.0,-0.25,d.y)); c=min(c,vec3(12.0));` : `c=mix(c, fc, smoothstep(${def.sky.haze || 0.16},-0.005,d.y)*0.9); c+=${v3(def.sun.color)}*(pow(m,900.0)*${def.night ? '3.0' : '9.0'}+pow(m,60.0)*0.35*${def.night ? '0.6' : '1.0'});`}
        gl_FragColor=vec4(c,1.0); }`;
    const vs = 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.0); gl_Position=p.xyww; }';
    const geo = new THREE.SphereGeometry(1, 64, 40), mat = ibl => new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fr(ibl), uniforms: { t: { value: tex } }, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false });
    const s1 = new THREE.Scene(), m1 = new THREE.Mesh(geo, mat(true)); m1.frustumCulled = false; s1.add(m1);
    const pm = new THREE.PMREMGenerator(this.r); const env = pm.fromScene(s1, 0, 0.1, 100); pm.dispose(); if (this.env) this.env.dispose(); this.env = env;
    scene.environment = env.texture; scene.environmentIntensity = def.ibl; if (def.bounce) { const h = new THREE.HemisphereLight(new THREE.Color(...def.bounce.map((v, i) => v * [0.16, 0.20, 0.30][i])), new THREE.Color(...def.bounce), 1); scene.add(h); }
    const sky = new THREE.Mesh(geo, mat(false)); sky.frustumCulled = false; sky.renderOrder = 50; scene.add(sky);
    this.suns = [0, 1].map(i => { const l = new THREE.DirectionalLight(new THREE.Color(...def.sun.color), i ? 0 : def.sun.power); l.castShadow = true; l.shadow.mapSize.set(i ? 2048 : 3072, i ? 2048 : 3072); l.shadow.bias = i ? -0.0012 : -0.0004; l.shadow.normalBias = i ? 0.35 : 0.035; l.shadow.radius = i ? 1.4 : 1.8; const c = l.shadow.camera, R = i ? 150 : 24; c.left = c.bottom = -R; c.right = c.top = R; c.near = 1; c.far = i ? 700 : 260; l.R = R; scene.add(l, l.target); return l; });
    this.suns[1].shadow.autoUpdate = false; this.farAt = new THREE.Vector3(1e9, 0, 0);
    const g = def.grade, u = this.comp.u; u.sat.value = g.sat; u.con.value = g.con; u.warm.value = g.warm; u.expo.value = def.exposure;
  }
  placeSuns(focus, dir) {
    const up = new THREE.Vector3(0, 1, 0), rt = new THREE.Vector3().crossVectors(up, this.sun).normalize(), u2 = new THREE.Vector3().crossVectors(this.sun, rt);
    this.suns.forEach((l, i) => {
      const c = focus.clone().addScaledVector(dir, l.R * (i ? 0.62 : 0.62)); 
      if (i) { if (c.distanceTo(this.farAt) < 22) return; this.farAt.copy(c); l.shadow.needsUpdate = true; }
      const st = 2 * l.R / l.shadow.mapSize.x, a = Math.round(c.dot(rt) / st) * st, b = Math.round(c.dot(u2) / st) * st, d = c.dot(this.sun);
      l.target.position.set(0, 0, 0).addScaledVector(rt, a).addScaledVector(u2, b).addScaledVector(this.sun, d);
      l.position.copy(l.target.position).addScaledVector(this.sun, i ? 350 : 130); l.updateMatrixWorld(); l.target.updateMatrixWorld();
    });
  }
  render(dt, o = {}) {
    const r = this.r, cam = this.camera, asp = this.W / this.H; r.info.reset(); this.time += dt;
    const lc = 2 * Math.tan(this.lensV * deg / 2), rc = Math.hypot(asp, 1), tc = Math.tan(2 * Math.atan(rc * lc / 2)), ty = tc / rc, tx = tc * asp / rc; 
    cam.fov = 2 * Math.atan(ty) / deg; cam.aspect = tx / ty; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); if (this.first || o.cut) this.prevVP.copy(this.vp);
    r.setRenderTarget(this.main); r.setClearColor(0, 1); r.clear(); r.render(this.scene, cam);
    const u = this.comp.u;
    this.ao.u.tD.value = this.main.depthTexture; this.ao.u.iP.value.copy(cam.projectionMatrixInverse); this.ao.u.px.value.set(1 / this.aoRT.width, 1 / this.aoRT.height); this.ao.u.pr.value = 0.5 / ty; this.ao.run(r, this.aoRT);
    this.aoB.u.t.value = this.aoRT.texture; this.aoB.u.px.value.set(1 / this.aoRT.width, 1 / this.aoRT.height); this.aoB.run(r, this.aoRT2);
    let src = this.main.texture, sw = this.main.width, sh = this.main.height;
    this.bl.forEach((b, i) => { this.down.u.t.value = src; this.down.u.px.value.set(1 / sw, 1 / sh); this.down.u.pre.value = i === 0 ? 1 : 0; this.down.run(r, b); src = b.texture; sw = b.width; sh = b.height; });
    this.lum.u.t.value = this.bl[4].texture; this.lum.u.p.value = this.lums[0].texture; this.lum.u.k.value = this.first || o.cut ? 1 : 1 - Math.exp(-dt * 2.2); this.lum.run(r, this.lums[1]); this.lums.reverse();
    for (let i = 5; i > 0; i--) { this.up.u.t.value = this.bl[i].texture; this.up.u.px.value.set(1 / this.bl[i].width, 1 / this.bl[i].height); this.up.u.k.value = 0.62; this.up.run(r, this.bl[i - 1]); }
    this.inv.copy(this.vp).invert(); u.reproj.value.multiplyMatrices(this.prevVP, this.inv); this.prevVP.copy(this.vp);
    u.tC.value = this.main.texture; u.tD.value = this.main.depthTexture; u.tB.value = this.bl[0].texture; u.tA.value = this.aoRT2.texture; u.tL.value = this.lums[0].texture; u.tF.value = o.rainTex || null; u.rain.value = o.rainTex ? o.rain : 0; u.flash.value = o.fade || 0; u.haze.value = this.haze || 0;
    u.srcTan.value.set(tx, ty); u.asp.value = asp; u.lc.value = lc; u.time.value = this.time % 10; u.shut.value = this.first ? 0 : (o.shutter ?? 0.5) * clamp(dt > 0 ? (1 / 60) / dt : 0, 0.3, 4);
    const sp = this.sun.clone().multiplyScalar(1000).add(cam.position).project(cam), vis = sp.z < 1 && this.sun.dot(cam.getWorldDirection(new THREE.Vector3())) > 0; const ry = this.ray.u; ry.tD.value = this.main.depthTexture; ry.asp.value = asp; ry.sunS.value.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5, vis ? 1 : 0); ry.sunC.value.set(...this.def.sun.color).multiplyScalar(this.def.sun.power * 0.5);
    this.ray.run(r, this.rayRT[0]); this.rayB.u.t.value = this.rayRT[0].texture; this.rayB.u.px.value.set(1 / this.rayRT[0].width, 1 / this.rayRT[0].height); this.rayB.run(r, this.rayRT[1]); this.rayB.u.t.value = this.rayRT[1].texture; this.rayB.u.px.value.multiplyScalar(2.5); this.rayB.run(r, this.rayRT[0]); this.rayB.u.t.value = this.rayRT[0].texture; this.rayB.run(r, this.rayRT[1]); u.tR.value = this.rayRT[1].texture;
    this.comp.run(r, this.ldr);
    this.fin.u.t.value = this.ldr.texture; this.fin.u.px.value.set(1 / this.W, 1 / this.H); this.fin.u.time.value = this.time % 7; this.fin.u.asp.value = asp; this.fin.run(r, null);
    this.first = false;
  }
}
