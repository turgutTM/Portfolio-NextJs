// Shaders for the baked room. Every surface reads its colour and its light from pictures made in Blender,
// so the page shows soft shadows and bounced light without calculating any of it.

/* ids of the lights that can be switched, in the order of the light maps */
export const LIGHTS = ["lamp", "warm", "flame", "arcade", "neon", "led"];

export const roomVert = /* glsl */ `
varying vec2 vB; varying vec3 vN, vP, vM;
#ifdef IMG
varying vec2 vI; attribute vec2 uv2;
#endif
void main(){
  #ifdef IMG
  vI = uv; vB = uv2;
  #else
  vB = uv;
  #endif
  vM = color.rgb;
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const roomFrag = /* glsl */ `
uniform sampler2D tAlb, tDay, tNight, tL0, tL1, tL2, tL3, tL4, tL5;
uniform sampler2D tExtra;                    // floor boards, or the picture of a poster
uniform float uNight, rDay, rNight, rL[6];
uniform vec3 uL[6], uE[6], uHl;              // light colours, glow colours, hover tint
varying vec2 vB; varying vec3 vN, vP, vM;
#ifdef IMG
varying vec2 vI;
#endif
float sq(float x){ return x*x; }
void main(){
  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
  #ifdef IMG
  vec3 alb = texture2D(tExtra, vI).rgb;
  #else
  vec3 alb = texture2D(tAlb, vB).rgb;
  #endif
  #ifdef SHELL
  vec3 boards = texture2D(tExtra, vec2((vP.x + 5.3)/3.2, 1. - (5.3 - vP.z)/3.2)).rgb;
  if (N.y > .9 && vP.y > -.004 && vP.y < .01) alb = boards;
  #endif

  vec3 d = texture2D(tDay, vB).rgb, n = texture2D(tNight, vB).rgb;
  d = d*d*rDay; n = n*n*rNight*1.3;
  vec3 irr = mix(d, n, uNight);
  irr += uL[0]*sq(texture2D(tL0, vB).r)*rL[0];
  irr += uL[1]*sq(texture2D(tL1, vB).r)*rL[1];
  irr += uL[2]*sq(texture2D(tL2, vB).r)*rL[2];
  irr += uL[3]*sq(texture2D(tL3, vB).r)*rL[3];
  irr += uL[4]*sq(texture2D(tL4, vB).r)*rL[4];
  irr += uL[5]*sq(texture2D(tL5, vB).r)*rL[5];

  // soft reflections of a made-up studio, dimmed where little light arrives
  float me = vM.x, ro = vM.y;
  vec3 V = normalize(vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]));
  vec3 F0 = mix(vec3(.04), alb, me), Rr = reflect(-V, N);
  vec3 F = F0 + (max(vec3(1. - ro), F0) - F0) * pow(1. - max(dot(N, V), 0.), 5.);
  float w = mix(.12, .75, ro), sky = smoothstep(.15 - w, .55 + w, Rr.y);
  float box = smoothstep(.62 - w*.6, .8 + w*.3, dot(Rr, normalize(vec3(.75, .55, .45))));
  vec3 env = mix(vec3(.20, .17, .15), vec3(.80, .86, 1.), sky) + vec3(1., .93, .82)*box*(1.6 - ro);
  float lit = dot(irr, vec3(.3, .5, .2));
  vec3 tint = irr/max(lit, .001);
  vec3 spec = env * F * mix(vec3(1.), tint, .7) * min(lit*1.15, 1.6);
  vec3 H = normalize(V + normalize(vec3(8., 13., 9.5)));
  float gl = mix(14., 420., (1. - ro)*(1. - ro));
  spec += F * vec3(1., .92, .8) * pow(max(dot(N, H), 0.), gl) * (gl + 8.)*.018 * smoothstep(.55, 1.3, d.g) * (1. - uNight);

  vec3 col = alb*(1. - me)*irr + spec;
  int id = int(floor(vM.z*6. + .001));       // 1 lamp, 2 warm, 3 arcade, 4 neon, 5 led
  if (id >= 4){ vec3 g = id == 4 ? uE[4] : uE[5]; float c = pow(max(dot(N, V), 0.), 3.); col = alb*irr*.12 + g + vec3(max(g.r, max(g.g, g.b)))*c*(id == 4 ? .42 : .16); }   // glass tubes: coloured rim, white core
  else if (id > 0) col += alb*(id == 1 ? uE[0] : id == 2 ? uE[1] : uE[3]);
  col += uHl;
  gl_FragColor = vec4(col, 1.);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}`;

/* plain 0..1 picture surface */
export const uvVert = /* glsl */ `
varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;

/* arcade tube: scan lines, soft corners, a little colour fringe */
export const crtFrag = /* glsl */ `
uniform sampler2D tA; uniform float uT, uPow, uFit; varying vec2 vUv;
void main(){
  vec2 q = vUv*2. - 1.; q *= 1. + dot(q.yx, q.yx)*.018; vec2 p = q*.5 + .5;
  vec2 e = smoothstep(vec2(0.), vec2(.012, .015), p) * smoothstep(vec2(0.), vec2(.012, .015), 1. - p);
  vec2 s = vec2((p.x - .5)*uFit + .5, p.y);
  vec3 c = vec3(texture2D(tA, s + vec2(.0014, 0.)).r, texture2D(tA, s).g, texture2D(tA, s - vec2(.0014, 0.)).b);
  c *= .90 + .10*sin(p.y*190.*3.14159); c *= 1.18 - .42*dot(q, q)*.5;
  c += .035*exp(-pow(fract(p.y - uT*.12)*7., 2.));
  c = mix(vec3(.05, .035, .09), c, uPow) + vec3(.10, .11, .16)*smoothstep(.9, 0., distance(vUv, vec2(.2, .12)))*.5;
  gl_FragColor = vec4(c*e.x*e.y + vec3(.03,.025,.05)*(1. - e.x*e.y), 1.);
}`;

/* window: the day picture fades into the night picture */
export const skyFrag = /* glsl */ `
uniform sampler2D tA, tB; uniform float uNight; varying vec2 vUv;
void main(){ gl_FragColor = vec4(mix(texture2D(tA, vUv).rgb, texture2D(tB, vUv).rgb, uNight), 1.); }`;

/* Pabito's flame: a teardrop that sways, glassy in the middle and dense at the rim */
export const flameVert = /* glsl */ `
uniform float uT, uSeed, uH; varying vec3 vN2; varying float vY;
void main(){
  float y = clamp(position.y/uH, 0., 1.), k = y*y; vY = y;
  vec3 p = position;
  p.x += (sin(uT*2.3 + y*4. + uSeed)*.055 + sin(uT*5.1 + y*8. + uSeed*2.)*.018)*k;
  p.z += cos(uT*2.9 + y*5. + uSeed)*.035*k;
  p.y *= 1. + .045*sin(uT*3.7 + uSeed);
  p.xz *= 1. + .025*sin(uT*4.3 + y*6. + uSeed);
  vN2 = normalize(normalMatrix*normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
}`;
export const flameFrag = /* glsl */ `
uniform vec3 uC, uTip; uniform float uA, uHot; varying vec3 vN2; varying float vY;
void main(){
  float f = 1. - abs(normalize(vN2).z);
  vec3 c = mix(uC, uTip, smoothstep(.35, 1., vY)) * (.92 + .28*f + uHot);
  gl_FragColor = vec4(c, mix(uA, 1., smoothstep(.15, .85, f)));
}`;

/* halos around everything that glows: one draw call */
export const haloVert = /* glsl */ `
attribute float aSize, aId; uniform float uPx, uG[6]; uniform vec3 uGC[6]; varying vec3 vC;
void main(){
  int i = int(aId + .5); vC = uGC[i]*uG[i];
  vec4 m = modelViewMatrix * vec4(position, 1.); m.z += .28;
  gl_Position = projectionMatrix * m; gl_PointSize = aSize*uPx;
}`;
export const haloFrag = /* glsl */ `
varying vec3 vC; void main(){
  float r = length(gl_PointCoord - .5)*2.; if (r > 1.) discard;
  float a = pow(1. - r, 2.6); gl_FragColor = vec4(vC*a, 0.);
}`;
