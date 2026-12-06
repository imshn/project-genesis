import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';

/**
 * GPU placement of every particle: x = q + g_A ψ_A + g_B ψ_B (periodic wrap). In Zel'dovich mode
 * ψ_A is the displacement field and g_A = D; in N-body mode ψ_A, ψ_B are the two snapshots that
 * bracket the current time and g_A, g_B their interpolation weights. Colour:   collapsing axes n = #{i : D λᵢ > λ_th}
 * Mirrors StructureSubsystem/classifyCell on the CPU (which produces the statistics shown
 * in the inspector); the GPU path exists only to place and colour hundreds of thousands of
 * billboards every frame without CPU uploads.
 */
const GLSL_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 q;
attribute vec3 psi;
attribute vec3 psiB;
attribute vec3 lambda;
uniform mat4 view;
uniform mat4 projection;
uniform float growth;
uniform float gA;
uniform float gB;
uniform float boxSize;
uniform float threshold;
uniform float pointSize;
uniform float displayScale;
uniform float brightness;
varying vec4 vColor;
varying vec2 vUV;
void main(void) {
  vec3 x = q + gA * psi + gB * psiB;
  x = x - boxSize * floor(x / boxSize) - 0.5 * boxSize;
  vec4 viewPos = view * vec4(x * displayScale, 1.0);
  float n = step(threshold, growth * lambda.x) + step(threshold, growth * lambda.y) + step(threshold, growth * lambda.z);
  vec3 c = vec3(0.22, 0.32, 0.75);
  float a = 0.09;
  if (n > 0.5) { c = vec3(0.25, 0.75, 0.85); a = 0.28; }
  if (n > 1.5) { c = vec3(1.0, 0.72, 0.35); a = 0.6; }
  if (n > 2.5) { c = vec3(1.0, 0.95, 0.88); a = 0.9; }
  vColor = vec4(c, a * brightness);
  vUV = position.xy;
  viewPos.xy += position.xy * pointSize;
  gl_Position = projection * viewPos;
}`;

const GLSL_FRAGMENT = /* glsl */ `
precision highp float;
varying vec4 vColor;
varying vec2 vUV;
void main(void) {
  float r2 = dot(vUV, vUV);
  if (r2 > 1.0) discard;
  float fall = 1.0 - r2;
  gl_FragColor = vec4(vColor.rgb * vColor.a * fall * fall, 1.0);
}`;

const WGSL_VERTEX = /* wgsl */ `
attribute position : vec3f;
attribute q : vec3f;
attribute psi : vec3f;
attribute psiB : vec3f;
attribute lambda : vec3f;
uniform view : mat4x4f;
uniform projection : mat4x4f;
uniform growth : f32;
uniform gA : f32;
uniform gB : f32;
uniform boxSize : f32;
uniform threshold : f32;
uniform pointSize : f32;
uniform displayScale : f32;
uniform brightness : f32;
varying vColor : vec4f;
varying vUV : vec2f;
@vertex
fn main(input : VertexInputs) -> FragmentInputs {
  var x : vec3f = vertexInputs.q + uniforms.gA * vertexInputs.psi + uniforms.gB * vertexInputs.psiB;
  x = x - uniforms.boxSize * floor(x / uniforms.boxSize) - vec3f(0.5 * uniforms.boxSize);
  var viewPos : vec4f = uniforms.view * vec4f(x * uniforms.displayScale, 1.0);
  let l = uniforms.growth * vertexInputs.lambda;
  let n = step(uniforms.threshold, l.x) + step(uniforms.threshold, l.y) + step(uniforms.threshold, l.z);
  var c = vec3f(0.22, 0.32, 0.75);
  var a = 0.09;
  if (n > 0.5) { c = vec3f(0.25, 0.75, 0.85); a = 0.28; }
  if (n > 1.5) { c = vec3f(1.0, 0.72, 0.35); a = 0.6; }
  if (n > 2.5) { c = vec3f(1.0, 0.95, 0.88); a = 0.9; }
  vertexOutputs.vColor = vec4f(c, a * uniforms.brightness);
  vertexOutputs.vUV = vertexInputs.position.xy;
  viewPos = vec4f(viewPos.xy + vertexInputs.position.xy * uniforms.pointSize, viewPos.zw);
  vertexOutputs.position = uniforms.projection * viewPos;
}`;

const WGSL_FRAGMENT = /* wgsl */ `
varying vColor : vec4f;
varying vUV : vec2f;
@fragment
fn main(input : FragmentInputs) -> FragmentOutputs {
  let r2 = dot(fragmentInputs.vUV, fragmentInputs.vUV);
  if (r2 > 1.0) { discard; }
  let fall = 1.0 - r2;
  fragmentOutputs.color = vec4f(fragmentInputs.vColor.rgb * fragmentInputs.vColor.a * fall * fall, 1.0);
}`;

export function registerCosmicWebShaders(): void {
  ShaderStore.ShadersStore.cosmicWebVertexShader = GLSL_VERTEX;
  ShaderStore.ShadersStore.cosmicWebPixelShader = GLSL_FRAGMENT;
  ShaderStore.ShadersStoreWGSL.cosmicWebVertexShader = WGSL_VERTEX;
  ShaderStore.ShadersStoreWGSL.cosmicWebPixelShader = WGSL_FRAGMENT;
}

/** Galaxy markers: one billboard per galaxy, position supplied by the CPU (display units). */
const GAL_GLSL_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 center;
attribute vec4 style;
uniform mat4 view;
uniform mat4 projection;
varying vec2 vUV;
varying float vSel;
varying float vMorph;
varying float vSeed;
void main(void) {
  vec4 viewPos = view * vec4(center, 1.0);
  viewPos.xy += position.xy * style.x;
  vUV = position.xy;
  vSel = style.y;
  vMorph = style.z;
  vSeed = style.w;
  gl_Position = projection * viewPos;
}`;
// Spiral: bulge + exponential disk + two logarithmic arms; elliptical: smooth de Vaucouleurs-like glow.
const GAL_GLSL_FRAGMENT = /* glsl */ `
precision highp float;
varying vec2 vUV;
varying float vSel;
varying float vMorph;
varying float vSeed;
void main(void) {
  float R = length(vUV);
  if (R > 1.0) discard;
  float a = vSeed * 6.2831;
  vec2 p = vec2(cos(a) * vUV.x - sin(a) * vUV.y, sin(a) * vUV.x + cos(a) * vUV.y);
  p.y /= mix(0.3, 1.0, fract(vSeed * 7.13));
  float r = length(p);
  float th = atan(p.y, p.x);
  float arms = pow(0.5 + 0.5 * cos(2.0 * th - 8.0 * log(r + 0.04)), 3.0);
  vec3 spiral = vec3(1.0, 0.86, 0.62) * exp(-r * r * 60.0) * 2.2 + vec3(0.55, 0.72, 1.0) * exp(-r * 4.5) * (0.18 + arms * 1.1);
  vec3 ell = vec3(1.0, 0.76, 0.5) * exp(-pow(r * 3.2, 0.7)) * 1.6;
  vec3 col = mix(spiral, ell, vMorph) * (1.0 - smoothstep(0.7, 1.0, R));
  float ring = vSel * smoothstep(0.78, 0.86, R) * (1.0 - smoothstep(0.92, 1.0, R));
  col += vec3(0.5, 0.85, 1.0) * ring;
  gl_FragColor = vec4(col, 1.0);
}`;
const GAL_WGSL_VERTEX = /* wgsl */ `
attribute position : vec3f;
attribute center : vec3f;
attribute style : vec4f;
uniform view : mat4x4f;
uniform projection : mat4x4f;
varying vUV : vec2f;
varying vSel : f32;
varying vMorph : f32;
varying vSeed : f32;
@vertex
fn main(input : VertexInputs) -> FragmentInputs {
  var viewPos : vec4f = uniforms.view * vec4f(vertexInputs.center, 1.0);
  viewPos = vec4f(viewPos.xy + vertexInputs.position.xy * vertexInputs.style.x, viewPos.zw);
  vertexOutputs.vUV = vertexInputs.position.xy;
  vertexOutputs.vSel = vertexInputs.style.y;
  vertexOutputs.vMorph = vertexInputs.style.z;
  vertexOutputs.vSeed = vertexInputs.style.w;
  vertexOutputs.position = uniforms.projection * viewPos;
}`;
const GAL_WGSL_FRAGMENT = /* wgsl */ `
varying vUV : vec2f;
varying vSel : f32;
varying vMorph : f32;
varying vSeed : f32;
@fragment
fn main(input : FragmentInputs) -> FragmentOutputs {
  let uv = fragmentInputs.vUV;
  let R = length(uv);
  if (R > 1.0) { discard; }
  let a = fragmentInputs.vSeed * 6.2831;
  var p = vec2f(cos(a) * uv.x - sin(a) * uv.y, sin(a) * uv.x + cos(a) * uv.y);
  p.y = p.y / mix(0.3, 1.0, fract(fragmentInputs.vSeed * 7.13));
  let r = length(p);
  let th = atan2(p.y, p.x);
  let arms = pow(0.5 + 0.5 * cos(2.0 * th - 8.0 * log(r + 0.04)), 3.0);
  let spiral = vec3f(1.0, 0.86, 0.62) * exp(-r * r * 60.0) * 2.2 + vec3f(0.55, 0.72, 1.0) * exp(-r * 4.5) * (0.18 + arms * 1.1);
  let ell = vec3f(1.0, 0.76, 0.5) * exp(-pow(r * 3.2, 0.7)) * 1.6;
  var col = mix(spiral, ell, fragmentInputs.vMorph) * (1.0 - smoothstep(0.7, 1.0, R));
  let ring = fragmentInputs.vSel * smoothstep(0.78, 0.86, R) * (1.0 - smoothstep(0.92, 1.0, R));
  col = col + vec3f(0.5, 0.85, 1.0) * ring;
  fragmentOutputs.color = vec4f(col, 1.0);
}`;

export function registerGalaxyShaders(): void {
  ShaderStore.ShadersStore.galaxyMarkerVertexShader = GAL_GLSL_VERTEX;
  ShaderStore.ShadersStore.galaxyMarkerPixelShader = GAL_GLSL_FRAGMENT;
  ShaderStore.ShadersStoreWGSL.galaxyMarkerVertexShader = GAL_WGSL_VERTEX;
  ShaderStore.ShadersStoreWGSL.galaxyMarkerPixelShader = GAL_WGSL_FRAGMENT;
}
