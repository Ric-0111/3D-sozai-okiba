// 単位は cm、Y が上、正面が +Z。yaw=0 で奥(-Z)を向く
{
const $ = id => document.getElementById(id), T = THREE, main = $('stage'), canvas = $('view');
const EYE = 155, R = 21, STEP = 27, HEAD = 150;            // 目の高さ、体の半径、またげる段差、体の上端
const touch = matchMedia('(pointer:coarse)').matches;
let data, model, meshes = [], person, mode = 'orbit', style = 0, hiddenF = new Set(), dirty = true, grid, token = 0;
const fail = t => { $('load').hidden = false; $('loadT').textContent = t; $('loadB').parentNode.hidden = true; };

// ---------------------------------------------------------------- 描画: 1回目に色・向き・奥行き、2回目に線
let gl, target, quad, qcam, qscene;
const U = { pal: { value: [] }, lo: { value: new T.Vector3() }, sc: { value: new T.Vector3() } };
const cam = new T.PerspectiveCamera(50, 1, 5, 30000), scene = new T.Scene();
const VS = `in vec4 nm;uniform vec3 lo,sc,off;out vec3 vN,vP;flat out int vM;
void main(){vec3 p=lo+position*sc+off;vP=p;vN=nm.xyz/127.;vM=int(nm.w+.5);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`;
const FS = `precision highp float;uniform vec3 pal[48];uniform vec3 eye;uniform float door;uniform int keep;in vec3 vN,vP;flat in int vM;
layout(location=0) out vec4 oC;layout(location=1) out vec4 oN;
void main(){if(door>.5&&vM!=keep&&distance(eye.xz,vP.xz)<190.&&abs(eye.y-vP.y)<230.)discard;
vec3 n=normalize(vN),v=mat3(viewMatrix)*n;vec3 l=normalize(vec3(-.45,.7,.6));float s=.45+.55*clamp(dot(v,l)*.5+.5,0.,1.);
oC=vec4((sqrt(pal[vM])*.75+.25)*s,1.);oN=vec4(n*.5+.5,float(vM+1)/255.);}`;
const EV = `out vec2 q;void main(){gl_Position=vec4(position.xy,0.,1.);}`;
const EF = `precision highp float;precision highp sampler2D;uniform sampler2D tC,tN,tD;uniform float nr,fr;uniform int style;out vec4 o;ivec2 S;
float iz(ivec2 p){float d=texelFetch(tD,clamp(p,ivec2(0),S-1),0).r;return d>=1.?0.:1./nr-d*(1./nr-1./fr);}
bool hit(ivec2 a,ivec2 d){ivec2 b=a+d;float p=iz(a),q=iz(b);if(p==0.&&q==0.)return false;if(p==0.||q==0.)return true;
vec4 m=texelFetch(tN,clamp(a,ivec2(0),S-1),0),n=texelFetch(tN,clamp(b,ivec2(0),S-1),0);if(dot(normalize(m.xyz*2.-1.),normalize(n.xyz*2.-1.))<.94)return true;if(abs(m.a-n.a)>.002)return true;
float p0=iz(a-d),q1=iz(b+d);float e=min(p0>0.?abs(q-2.*p+p0):1e9,q1>0.?abs(p-2.*q+q1):1e9);return e>.004*max(p,q);}
void main(){S=textureSize(tN,0);ivec2 p=ivec2(gl_FragCoord.xy);vec4 c=texelFetch(tC,p,0);vec3 k=c.a>.5&&style!=1?c.rgb:vec3(1.);
if(style!=2&&(hit(p,ivec2(1,0))||hit(p,ivec2(0,1))))k=vec3(.07,.08,.12);o=vec4(k,1.);}`;
function initGL() {
  gl = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  if (!gl.capabilities.isWebGL2) throw 0;
  gl.outputColorSpace = T.LinearSRGBColorSpace; gl.autoClear = true;
  target = new T.WebGLMultipleRenderTargets(4, 4, 2, { minFilter: T.NearestFilter, magFilter: T.NearestFilter });
  target.depthTexture = new T.DepthTexture(4, 4, T.UnsignedIntType);
  quad = new T.ShaderMaterial({ glslVersion: T.GLSL3, vertexShader: EV, fragmentShader: EF, depthTest: false, depthWrite: false, uniforms: { tC: { value: target.texture[0] }, tN: { value: target.texture[1] }, tD: { value: target.depthTexture }, nr: { value: 5 }, fr: { value: 1 }, style: { value: 0 } } });
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const m = new T.Mesh(g, quad); m.frustumCulled = false; qscene = new T.Scene(); qscene.add(m); qcam = new T.Camera();
}
function material(m, off) {
  const pal = Array.from({ length: 48 }, (_, i) => new T.Vector3(...(m.pal[i] || [.8, .8, .8])));
  return new T.ShaderMaterial({ glslVersion: T.GLSL3, vertexShader: VS, fragmentShader: FS, side: T.FrontSide, uniforms: { pal: { value: pal }, lo: { value: new T.Vector3(...m.lo) }, sc: { value: new T.Vector3(...m.sc) }, off: { value: off || new T.Vector3() }, eye: { value: cam.position }, door: { value: 0 }, keep: { value: m.keep } } });
}
function resize() {
  const w = main.clientWidth, h = main.clientHeight; if (!w || !h) return;
  gl.setPixelRatio(1); const k = Math.min(2, Math.max(devicePixelRatio || 1, 1.5)); const W = Math.round(w * k), H = Math.round(h * k);
  gl.setSize(W, H, false); target.setSize(W, H); cam.aspect = w / h; dirty = true;
}
function draw() {
  cam.fov = mode === 'walk' ? (cam.aspect < 1 ? 82 : 66) : (cam.aspect < 1 ? 52 : 40); cam.updateProjectionMatrix();
  quad.uniforms.nr.value = cam.near; quad.uniforms.fr.value = cam.far; quad.uniforms.style.value = style;
  gl.setClearColor(0xffffff, 0); gl.setRenderTarget(target); gl.render(scene, cam); gl.setRenderTarget(null); gl.render(qscene, qcam);
}

// ---------------------------------------------------------------- 読み込み
async function fetchBin(m, show) { const b = await window.loadFile(m.file, { gz: true, show: show && (p => $('loadB').style.width = p + '%') }); if (b.length !== m.bytes) throw 'size'; return b.buffer; }
function build(m, buf, off) {
  const pos = new T.BufferAttribute(new Uint16Array(buf, 0, m.nv * 4), 4), nm = new T.BufferAttribute(new Int8Array(buf, m.nv * 8, m.nv * 4), 4), idx = new Uint32Array(buf, m.nv * 12, m.ni);
  return (m.parts || [{ name: '人物', a: 0, n: m.ni }]).map(p => {
    const g = new T.BufferGeometry(); g.setAttribute('position', pos); g.setAttribute('nm', nm); g.setIndex(new T.BufferAttribute(idx.subarray(p.a, p.a + p.n), 1));
    const o = new T.Mesh(g, material(m, off)); o.frustumCulled = false; o.userData = p; p.door = /扉$/.test(p.name) && m.id === 'dorm-plan'; return o;
  });
}
async function open(id) {
  const my = ++token; model = data.models.find(m => m.id === id) || data.models[0]; $('model').value = model.id;
  $('load').hidden = false; $('loadT').textContent = model.name + ' を読み込んでいます'; $('loadB').style.width = 0; $('loadB').parentNode.hidden = false; keys.clear(); joy.x = joy.y = 0;
  for (const o of meshes) { scene.remove(o); o.geometry.dispose(); o.material.dispose(); } meshes = []; grid = null;
  let buf; try { buf = await fetchBin(model, true); } catch (e) { if (my === token) fail('読み込めませんでした。ページを開き直してください'); return; }
  if (my !== token) return; meshes = build(model, buf); meshes.forEach(o => scene.add(o)); model.pos = new Uint16Array(buf, 0, model.nv * 4); model.idx = new Uint32Array(buf, model.nv * 12, model.ni);
  hiddenF = new Set(); person.material.uniforms.off.value.set(...model.person);
  $('folders').replaceChildren(...model.folders.map((f, i) => { const l = document.createElement('label'), c = document.createElement('input'); c.type = 'checkbox'; c.checked = true; c.id = 'f' + i; c.onchange = () => { c.checked ? hiddenF.delete(i) : hiddenF.add(i); marks(); dirty = true; }; l.append(c, f.name); return l; }));
  shift = {}; $('pick').replaceChildren(...(model.items ? [new Option('すべて並べる', -1), ...model.folders.map((f, i) => new Option(f.name, i))] : []));
  $('spot').replaceChildren(...model.spots.map((s, i) => new Option(s.name, i)));
  $('floors').replaceChildren(...(model.presets || []).map(([n, h]) => { const b = document.createElement('button'); b.textContent = n; b.onclick = () => { hiddenF = new Set(h); marks(); fit(); }; b.dataset.h = h.join(); return b; }));
  $('autoL').hidden = !model.folders.some(f => f.out); fit(true); setMode(mode, true); marks(); $('load').hidden = true; for (const n of [$('walk'), $('person').parentNode]) n.hidden = !!model.small; if (model.small) $('person').checked = false; $('aim').hidden = !!model.small && $('autoL').hidden;
}
function marks() { const k = [...hiddenF].sort().join(); for (const b of $('floors').children) b.setAttribute('aria-pressed', b.dataset.h === k); model.folders.forEach((_, i) => $('f' + i).checked = !hiddenF.has(i)); }

// ---------------------------------------------------------------- 回して見る
const orb = { yaw: 0, pitch: 0, dist: 1, at: new T.Vector3(), size: 1 };
let shift = {};
function fit(all) {
  let lo = model.lo, hi = lo.map((v, i) => v + model.sc[i] * 65535), top = hi[1]; const h = hiddenF.size;
  if (model.presets && h) top = [0, 930, 640, 330][h] || top;
  if (model.items) { const v = model.items.map((b, i) => shift[i] ? b.map((x, k) => x + shift[i][k % 3]) : b).filter((_, i) => !hiddenF.has(i)); if (v.length) { lo = [0, 1, 2].map(k => Math.min(...v.map(b => b[k]))); hi = [0, 1, 2].map(k => Math.max(...v.map(b => b[k + 3]))); top = hi[1]; } }
  if (model.fit) [lo, hi, top] = [model.fit[0], model.fit[1], model.fit[1][1]]; orb.at.set((lo[0] + hi[0]) / 2, (lo[1] + top) / 2, (lo[2] + hi[2]) / 2); orb.size = Math.hypot(hi[0] - lo[0], top - lo[1], hi[2] - lo[2]) / 2;
  if (all || h) { orb.yaw = model.yaw || -28; orb.pitch = model.pitch || (model.outdoor && !h ? 16 : 42); }
  const t = Math.tan((cam.aspect < 1 ? 52 : 40) * Math.PI / 360); orb.dist = orb.size / t / Math.min(1, cam.aspect) * (cam.aspect < 1 ? .95 : .92); if (model.items && h) orb.dist *= 1.32; orb.at.y -= orb.size * (model.presets ? .2 : .09); dirty = true;
}
function orbitCam() {
  const y = orb.yaw * Math.PI / 180, p = orb.pitch * Math.PI / 180; cam.position.set(orb.at.x + Math.sin(y) * Math.cos(p) * orb.dist, orb.at.y + Math.sin(p) * orb.dist, orb.at.z + Math.cos(y) * Math.cos(p) * orb.dist);
  cam.near = Math.max(5, orb.dist * .03); cam.far = orb.dist + orb.size * 6; cam.lookAt(orb.at);
}
function pan(dx, dy) { const s = 2 * orb.dist * Math.tan(cam.fov * Math.PI / 360) / main.clientHeight, e = cam.matrix.elements; for (let i = 0; i < 3; i++) orb.at.setComponent(i, orb.at.getComponent(i) - e[i] * dx * s + e[4 + i] * dy * s); dirty = true; }
function zoom(k) { orb.dist = Math.min(Math.max(orb.dist * k, 40), orb.size * 8); dirty = true; }

// ---------------------------------------------------------------- 歩く: 床に乗り、壁や家具を通り抜けない(扉は近づくと開く)
const me = { x: 0, y: 0, z: 0, eye: 0, yaw: 0, pitch: 0 }, keys = new Set(), joy = { x: 0, y: 0 }, CELL = 60;
function buildGrid() {
  const { pos, idx, lo, sc } = model, skip = new Uint8Array(model.ni / 3); meshes.forEach(o => { if (o.userData.door) skip.fill(1, o.userData.a / 3, (o.userData.a + o.userData.n) / 3); });
  const nx = Math.ceil(sc[0] * 65535 / CELL) + 1, nz = Math.ceil(sc[2] * 65535 / CELL) + 1, cnt = new Uint32Array(nx * nz + 1), box = [0, 0, 0, 0];
  const span = t => { let a = 65535, b = 0, c = 65535, d = 0; for (let k = 0; k < 3; k++) { const v = idx[t * 3 + k] * 4, x = pos[v], z = pos[v + 2]; if (x < a) a = x; if (x > b) b = x; if (z < c) c = z; if (z > d) d = z; } box[0] = a * sc[0] / CELL | 0; box[1] = b * sc[0] / CELL | 0; box[2] = c * sc[2] / CELL | 0; box[3] = d * sc[2] / CELL | 0; };
  const each = f => { for (let t = 0; t < skip.length; t++) if (!skip[t]) { span(t); for (let i = box[0]; i <= box[1]; i++) for (let j = box[2]; j <= box[3]; j++) f(j * nx + i, t); } };
  each(c => cnt[c + 1]++); for (let i = 0; i < nx * nz; i++) cnt[i + 1] += cnt[i]; const at = cnt.slice(), list = new Uint32Array(cnt[nx * nz]); each((c, t) => list[at[c]++] = t);
  return { nx, nz, cnt, list, seen: new Uint32Array(skip.length), stamp: 0 };
}
const tri = new Float64Array(9);
function near(x, z, r, f) {
  const { lo, sc, pos, idx } = model, g = grid, c = (v, k, n) => Math.min(Math.max(Math.floor((v - lo[k]) / CELL), 0), n - 1); g.stamp++;
  for (let j = c(z - r, 2, g.nz); j <= c(z + r, 2, g.nz); j++) for (let i = c(x - r, 0, g.nx); i <= c(x + r, 0, g.nx); i++) for (let q = g.cnt[j * g.nx + i]; q < g.cnt[j * g.nx + i + 1]; q++) {
    const t = g.list[q]; if (g.seen[t] === g.stamp) continue; g.seen[t] = g.stamp;
    for (let k = 0; k < 3; k++) { const v = idx[t * 3 + k] * 4; for (let a = 0; a < 3; a++) tri[k * 3 + a] = lo[a] + pos[v + a] * sc[a]; } f(tri);
  }
}
function ground(x, z, y) {
  let best = model.outdoor ? 0 : -1e9; if (best > y + STEP) best = -1e9;
  near(x, z, 1, t => {
    const ax = t[0], az = t[2], bx = t[3] - ax, bz = t[5] - az, cx = t[6] - ax, cz = t[8] - az, d = bx * cz - cx * bz; if (Math.abs(d) < 1e-3) return;
    const px = x - ax, pz = z - az, u = (px * cz - cx * pz) / d, v = (bx * pz - px * bz) / d; if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) return;
    const h = t[1] + u * (t[4] - t[1]) + v * (t[7] - t[1]); if (h <= y + STEP && h > best) best = h;
  }); return best;
}
function closest(x, z, y) {                               // 体の高さの帯に入る面のうち、いちばん近い所
  let d2 = R * R, hx = 0, hz = 0, hit = false; const lo = y + STEP, hi = y + HEAD;
  near(x, z, R, t => {
    if (Math.max(t[1], t[4], t[7]) <= lo || Math.min(t[1], t[4], t[7]) >= hi) return; let P = [[t[0], t[1], t[2]], [t[3], t[4], t[5]], [t[6], t[7], t[8]]];
    for (const [h, s] of [[lo, 1], [hi, -1]]) { const q = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], u = (a[1] - h) * s, v = (b[1] - h) * s; if (u >= 0) q.push(a); if (u * v < 0) { const k = u / (u - v); q.push([a[0] + (b[0] - a[0]) * k, h, a[2] + (b[2] - a[2]) * k]); } } P = q; if (!P.length) return; }
    for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], ex = b[0] - a[0], ez = b[2] - a[2], L = ex * ex + ez * ez, k = L ? Math.min(Math.max(((x - a[0]) * ex + (z - a[2]) * ez) / L, 0), 1) : 0, qx = a[0] + ex * k, qz = a[2] + ez * k, d = (x - qx) ** 2 + (z - qz) ** 2; if (d < d2) { d2 = d; hx = qx; hz = qz; hit = true; } }
  }); return hit ? [hx, hz, Math.sqrt(d2)] : null;
}
function place(x, z, y) {                                 // 立てる所なら移動して true
  for (let i = 0; i < 5; i++) { const c = closest(x, z, y); if (!c || c[2] > R - .05) break; if (c[2] < .01) return false; const k = (R - c[2]) / c[2]; x += (x - c[0]) * k; z += (z - c[1]) * k; }
  const c = closest(x, z, y); if (c && c[2] < R - 3) return false; const g = ground(x, z, y); if (g < y - 60) return false; me.x = x; me.z = z; me.y = g; return true;
}
function step(dt) {
  let f = joy.y, s = joy.x; if (keys.has('KeyW') || keys.has('ArrowUp')) f += 1; if (keys.has('KeyS') || keys.has('ArrowDown')) f -= 1; if (keys.has('KeyD')) s += 1; if (keys.has('KeyA')) s -= 1;
  const turn = (keys.has('ArrowRight') || keys.has('KeyE') ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('KeyQ') ? 1 : 0); if (turn) { me.yaw += turn * 95 * dt; dirty = true; }
  const n = Math.hypot(f, s); if (n > .05) {
    const run = keys.has('ShiftLeft') || keys.has('ShiftRight'), v = (run ? 520 : 230) * Math.min(n, 1) * dt, a = me.yaw * Math.PI / 180, dx = (Math.sin(a) * f + Math.cos(a) * s) / n * v, dz = (-Math.cos(a) * f + Math.sin(a) * s) / n * v, m = Math.ceil(v / 8);
    for (let i = 0; i < m; i++) if (!place(me.x + dx / m, me.z + dz / m, me.y) && !place(me.x + dx / m, me.z, me.y)) place(me.x, me.z + dz / m, me.y); dirty = true;
  }
  const d = me.y - me.eye; if (Math.abs(d) > .1) { me.eye += d * Math.min(1, dt * 11); dirty = true; } else me.eye = me.y;
}
function walkCam() {
  const a = me.yaw * Math.PI / 180, p = me.pitch * Math.PI / 180; cam.position.set(me.x, me.eye + EYE, me.z); cam.near = 6; cam.far = 30000; cam.lookAt(me.x + Math.sin(a) * Math.cos(p), me.eye + EYE + Math.sin(p), me.z - Math.cos(a) * Math.cos(p));
  const r = (model.rooms || []).find(r => me.x >= r[1] - 12 && me.x <= r[2] + 12 && me.z >= r[3] - 12 && me.z <= r[4] + 12 && me.y > r[5] - 150 && me.y < r[5] + 150), st = r && me.y > r[5] + 30 || r && me.y < r[5] - 30;
  $('here').hidden = !model.rooms; $('here').textContent = r ? (st ? '階段' : r[0]) : '外';
}
function goto(i) { const s = model.spots[i] || model.spots[0]; $('spot').value = i; Object.assign(me, { x: s.p[0], y: s.p[1], z: s.p[2], eye: s.p[1], yaw: s.yaw, pitch: s.pitch }); grid = grid || buildGrid(); const [x, z] = [me.x, me.z]; for (let r = 0; r < 160; r += 12) for (let k = 0; k < 8; k++) if (place(x + r * Math.cos(k * .785), z + r * Math.sin(k * .785), s.p[1])) { me.eye = me.y; dirty = true; return; } dirty = true; }
function pick(L) {                          // 並べた物から、番号 L の物だけ見せる(空なら全部)
  shift = {}; if (L.length > 1) { const a = model.items[L[0]], b = model.items[L[1]]; shift[L[1]] = [a[3] + (a[3] - a[0]) * .18 - b[0], a[1] - b[1], (a[2] + a[5] - b[2] - b[5]) / 2]; }      // 閉じた形の右どなりに、開いた形を寄せる
  for (const o of meshes) o.material.uniforms.off.value.set(...(shift[o.userData.f] || [0, 0, 0]));
  hiddenF = new Set(L.length ? model.items.map((_, k) => k).filter(k => !L.includes(k)) : []); marks(); fit(true); const b = model.items[L[L.length - 1]]; person.material.uniforms.off.value.set(...(b ? [b[3] + (shift[L[L.length - 1]] || [0])[0] + 45, 0, (b[2] + b[5]) / 2] : model.person));
}
$('pick').onchange = e => { const v = +e.target.value; pick(v === -2 ? pair : v < 0 ? [] : [v]); if (window.onPick) window.onPick(v === -2 ? pair[0] : v); };
let pair = [];
function setMode(m, fresh) {
  const ch = m !== mode || fresh; mode = m; $('orbit').setAttribute('aria-pressed', m === 'orbit'); $('walk').setAttribute('aria-pressed', m === 'walk'); const w = m === 'walk';
  $('spot').hidden = !w; $('stick').hidden = !(w && touch); $('here').hidden = true; $('pick').hidden = w || !model.items; $('floors').hidden = w || !model.presets; $('reset').hidden = w;
  $('help').textContent = w ? (touch ? '左の丸で歩く。画面をなぞると見回す' : 'WASD か ↑↓ で歩く、←→ とドラッグで見回す、Shift で走る') : (touch ? '1本指で回す、2本指で移動と拡大' : 'ドラッグで回す、右ドラッグで移動、ホイールで拡大');
  $('help').hidden = false; clearTimeout(setMode.t); setMode.t = setTimeout(() => $('help').hidden = true, 7000); if (w && ch) { if (model.presets) { hiddenF.clear(); marks(); } goto(0); } dirty = true;
}

// ---------------------------------------------------------------- 表示の切り替え
const dirV = new T.Vector3();
function show() {
  const w = mode === 'walk', auto = $('auto').checked && !w, c = model.ctr || model.lo.map((v, i) => v + model.sc[i] * 32767), hide = new Set(hiddenF);
  if (auto) model.folders.forEach((f, i) => { if (f.out && (f.out[1] ? cam.position.y > f.at || !f.at && cam.position.y > model.lo[1] + model.sc[1] * 52000 : f.out[0] * (cam.position.x - c[0]) + f.out[2] * (cam.position.z - c[2]) > f.at)) hide.add(i); });
  for (const o of meshes) { o.visible = !hide.has(o.userData.f); o.material.uniforms.door.value = w && o.userData.door ? 1 : 0; } person.visible = $('person').checked;
}

// ---------------------------------------------------------------- 操作
const pt = new Map();
canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); pt.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button }); canvas.focus({ preventScroll: true }); });
canvas.addEventListener('pointermove', e => {
  const p = pt.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y;
  if (mode === 'walk') { me.yaw -= dx * .24 * (touch ? 1.15 : 1); me.pitch = Math.min(Math.max(me.pitch + dy * .2, -80), 80); }
  else if (pt.size >= 2) { const o = [...pt.entries()].find(([k]) => k !== e.pointerId)[1], a = Math.hypot(p.x - o.x, p.y - o.y), b = Math.hypot(e.clientX - o.x, e.clientY - o.y); if (a > 5 && b > 5) zoom(a / b); pan(dx / 2, dy / 2); }
  else if (p.b === 2 || p.b === 1 || e.shiftKey) pan(dx, dy);
  else { orb.yaw -= dx * .35; orb.pitch = Math.min(Math.max(orb.pitch + dy * .3, -30), 89); }
  p.x = e.clientX; p.y = e.clientY; dirty = true;
});
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(t, e => pt.delete(e.pointerId));
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => { e.preventDefault(); if (mode === 'orbit') zoom(Math.exp(Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY), 120) * .0012)); }, { passive: false });
const st = $('stick'), kn = st.firstElementChild, mv = e => { const b = st.getBoundingClientRect(); let x = (e.clientX - b.left) / b.width * 2 - 1, y = (e.clientY - b.top) / b.height * 2 - 1; const n = Math.max(1, Math.hypot(x, y)); x /= n; y /= n; joy.x = x; joy.y = -y; kn.style.transform = `translate(${x * 40}px,${y * 40}px)`; };
st.addEventListener('pointerdown', e => { st.setPointerCapture(e.pointerId); st.on = e.pointerId; mv(e); }); st.addEventListener('pointermove', e => { if (st.on === e.pointerId) mv(e); });
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) st.addEventListener(t, () => { st.on = null; joy.x = joy.y = 0; kn.style.transform = ''; });
addEventListener('keydown', e => { if (mode !== 'walk' || /SELECT|INPUT/.test(e.target.tagName) || e.ctrlKey || e.metaKey) return; if (/^(Key[WASDQE]|Arrow|Shift)/.test(e.code)) { keys.add(e.code); if (!e.code.startsWith('Shift')) e.preventDefault(); } });
addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
$('model').onchange = e => open(e.target.value); $('orbit').onclick = () => setMode('orbit'); $('walk').onclick = () => setMode('walk');
$('spot').onchange = e => { goto(+e.target.value); canvas.focus({ preventScroll: true }); };
$('reset').onclick = () => fit(true); $('person').onchange = $('auto').onchange = () => dirty = true;
$('showBtn').onclick = () => { const h = $('panel').hidden = !$('panel').hidden; $('showBtn').setAttribute('aria-expanded', !h); $('showBtn').textContent = h ? '表示' : '閉じる'; };
$('style').onclick = e => { const b = e.target.closest('button'); if (!b) return; style = +b.dataset.s; for (const x of $('style').children) x.setAttribute('aria-pressed', x === b); dirty = true; };

let last = 0;
function tick(t) { const dt = Math.min((t - last) / 1000, .1); last = t; if (model && meshes.length) { if (mode === 'walk' && grid) step(dt); if (dirty) { dirty = false; mode === 'walk' ? walkCam() : orbitCam(); cam.updateMatrixWorld(); show(); draw(); } } requestAnimationFrame(tick); }
let boot;                                                 // 最初に開いたときだけ準備する
async function prepare() {
  try { initGL(); } catch (e) { fail('このブラウザでは3Dを表示できません。別のブラウザか、新しい版でお試しください'); return false; }
  new ResizeObserver(resize).observe(main);
  try { data = window.siteData; person = build(data.person, await fetchBin(data.person))[0]; } catch (e) { fail('読み込めませんでした。ページを開き直してください'); return false; }
  scene.add(person); $('model').replaceChildren(...data.models.map(m => new Option(m.name, m.id))); requestAnimationFrame(tick); return true;
}
let want = null;
window.openViewer = async (id, at = []) => { want = id + at; $('load').hidden = false; $('loadT').textContent = '読み込んでいます'; $('loadB').parentNode.hidden = false; $('loadB').style.width = 0; if (!await (boot = boot || prepare()) || want !== id + at) return; mode = 'orbit'; resize(); await open(id);
  if (want === id + at && at.length && model.id === id && model.pos) { pair = at; if (at.length > 1) $('pick').prepend(new Option('閉じた形と開いた形', -2)); $('pick').value = at.length > 1 ? -2 : at[0]; pick(at); } window.viewer.shown = id + (at.length ? '~' + at[0] : ''); };
window.closeViewer = () => { want = null; token++; for (const o of meshes) { scene.remove(o); o.geometry.dispose(); o.material.dispose(); } meshes = []; grid = null; keys.clear(); mode = 'orbit'; if (model) model.pos = model.idx = null; };
window.viewer = { shown: '', get hidden() { return hiddenF.size; }, me, orb, goto, setMode, place, step, keys, get model() { return model; } };
}
