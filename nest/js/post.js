// 動畫風（試作）：描邊、光暈、動畫調色。網址加 ?anime=1 才會開。
// 一個全螢幕的後製：先把畫面畫到一張圖上（含深度），再用深度的落差畫出描邊（線條用物件自己的深色，不是死黑），
// 亮的地方（營火、燈）往外暈開，最後調成溫暖、柔和的動畫色調。
import * as THREE from '../vendor/three.module.min.js';

export const ANIME = /[?&]anime=1/.test(location.search);
let rt = null, quad = null, mat = null, oscene = null, ocam = null;

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const FS = `
uniform sampler2D tColor; uniform sampler2D tDepth; uniform vec2 px; uniform float cNear; uniform float cFar; uniform float night; varying vec2 vUv;
float lin(vec2 uv){ float z = texture2D(tDepth, uv).x * 2.0 - 1.0; return (2.0 * cNear * cFar) / (cFar + cNear - z * (cFar - cNear)); }
vec3 sat(vec3 c, float s){ float l = dot(c, vec3(0.299, 0.587, 0.114)); return mix(vec3(l), c, s); }
void main(){
  vec3 c = min(texture2D(tColor, vUv).rgb, vec3(1.0)); /* 太亮的先壓回來，調飽和才不會變成螢光粉紅 */
  /* 描邊：上下左右的深度跟中間差太多（物件的輪廓）就畫線；遠的地方線比較淡，不會一片黑 */
  vec2 o1 = px * 1.5; float d = lin(vUv), dl = lin(vUv - vec2(o1.x, 0.0)), dr = lin(vUv + vec2(o1.x, 0.0)), du = lin(vUv + vec2(0.0, o1.y)), dd = lin(vUv - vec2(0.0, o1.y));
  /* 用「深度的轉折」而不是「深度的差」：平平斜斜的地面不會被當成輪廓（不然草地會出現一條條橫紋） */
  float g = max(abs(dl + dr - 2.0 * d), abs(du + dd - 2.0 * d));
  float edge = smoothstep(0.04, 0.14, g / max(d, 0.5) * 6.0) * smoothstep(0.12, 0.3, g) * (1.0 - smoothstep(45.0, 140.0, d)); /* 落差太小（深度精度的雜訊）不畫 */
  /* 物件裡面的線：顏色突然變很多的地方（衣服、頭髮、屋頂的分界）畫淡淡的線 */
  vec3 cl = min(texture2D(tColor, vUv - vec2(o1.x, 0.0)).rgb, vec3(1.0)), cr = min(texture2D(tColor, vUv + vec2(o1.x, 0.0)).rgb, vec3(1.0)), cu = min(texture2D(tColor, vUv + vec2(0.0, o1.y)).rgb, vec3(1.0)), cd = min(texture2D(tColor, vUv - vec2(0.0, o1.y)).rgb, vec3(1.0));
  float ce = length(cl - cr) + length(cu - cd); edge = max(edge, smoothstep(0.45, 0.8, ce) * 0.5 * (1.0 - smoothstep(6.0, 16.0, d)));
  vec3 ink = mix(c * vec3(0.38, 0.36, 0.48), vec3(0.16, 0.13, 0.22), 0.35); /* 線的顏色：物件本身的顏色壓暗、偏藍紫 */
  c = mix(c, ink, edge);
  /* 光暈：周圍亮的地方往外暈開（營火、燈籠、太陽反光） */
  vec3 glow = vec3(0.0); float r = 5.0;
  for (int i = 0; i < 12; i++) { float a = float(i) * 0.5236; vec2 o = vec2(cos(a), sin(a)) * px * r * (1.0 + mod(float(i), 2.0)); vec3 s = texture2D(tColor, vUv + o).rgb; float sl = dot(s, vec3(0.299, 0.587, 0.114)); glow += s * max(sl - 0.95, 0.0); }
  c += min(glow * (0.12 + night * 0.2), vec3(0.35)); /* 只有真的會發光的（火、燈）才暈開，臉不會發光 */
  /* 動畫調色：飽和一點、暗部偏藍紫、亮部偏暖，四周微暗 */
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = sat(c, 1.3); c = pow(c, vec3(1.08)); /* 更飽和、對比高一點（不要灰灰的） */
  c = mix(c, c * vec3(0.86, 0.9, 1.12), (1.0 - smoothstep(0.15, 0.55, l)) * 0.55);
  c = mix(c, c * vec3(1.06, 1.02, 0.94), smoothstep(0.55, 0.95, l) * 0.6);
  vec2 v = vUv - 0.5; c *= 1.0 - dot(v, v) * 0.35;
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
  #include <colorspace_fragment>
}`;
function setup(R) {
  const s = R.getDrawingBufferSize(new THREE.Vector2());
  rt = new THREE.WebGLRenderTarget(s.x, s.y, { samples: 4, type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace });
  rt.depthTexture = new THREE.DepthTexture(s.x, s.y); rt.depthTexture.type = THREE.FloatType; /* 32 位元深度：精度夠，地面才不會出現一條條橫紋 */
  mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, depthTest: false, depthWrite: false,
    uniforms: { tColor: { value: rt.texture }, tDepth: { value: rt.depthTexture }, px: { value: new THREE.Vector2(1 / s.x, 1 / s.y) }, cNear: { value: 0.1 }, cFar: { value: 900 }, night: { value: 0 } } });
  quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false; oscene = new THREE.Scene(); oscene.add(quad); ocam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
}
/* 用動畫風畫一格（沒開就照原本的畫法） */
export function renderFrame(R, scene, cam, night = 0) {
  if (!ANIME) return R.render(scene, cam);
  if (!rt) setup(R);
  const s = R.getDrawingBufferSize(new THREE.Vector2()); if (rt.width !== s.x || rt.height !== s.y) { rt.setSize(s.x, s.y); mat.uniforms.px.value.set(1 / s.x, 1 / s.y); }
  mat.uniforms.cNear.value = cam.near; mat.uniforms.cFar.value = cam.far; mat.uniforms.night.value = night;
  R.setRenderTarget(rt); R.render(scene, cam); R.setRenderTarget(null); R.render(oscene, ocam);
}
