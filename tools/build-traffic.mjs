// Builds the light traffic cars from the full player models.
//   models/traffic/<car>.glb      near version (smooth panels, dark glass, no interior)
//   models/traffic/<car>_far.glb  far version (very few triangles, 2 materials)
// Run: npm i @gltf-transform/{core,extensions,functions} meshoptimizer sharp && node tools/build-traffic.mjs
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, flatten, join, weld, prune, textureCompress, clearNodeTransform } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

// name: [length m, paint materials, glass materials, interior materials (hidden once glass is dark)]
const CARS = {
  bmw_m5_cs: [4.98, /Paint_Material$/, /Window_Material/, /SeatBelt|EngineA|Interior/],
  mercedes_cls63: [4.99, /FFFFFFFF__prim/, /AC464646__spec_trans/, /carpet|int0100/],
  mercedes_g63: [4.87, /^Material\.001$/, /(?!)/, /(?!)/],
  toyota_gt86: [4.24, /^body/, /^glass/i, /(?!)/],
  peugeot_206: [3.83, /kebulo|remapelegy?bod/, /(?!)/, /salo/],
};

// Traffic cars never move their bones: apply the rest pose to the vertices and remove the skeleton.
function bakeSkins(doc) {
  const mul = (a, b) => a.map((_, i) => [0, 1, 2, 3].reduce((t, k) => t + a[k * 4 + i % 4] * b[(i >> 2) * 4 + k], 0));
  const skinned = doc.getRoot().listNodes().filter(n => n.getSkin() && n.getMesh()), done = [];
  for (const node of skinned) {
    const skin = node.getSkin(), ibm = skin.getInverseBindMatrices();
    const joints = skin.listJoints().map((j, i) => mul(j.getWorldMatrix(), ibm.getElement(i, [])));
    const mesh = doc.createMesh(node.getName());
    for (const src of node.getMesh().listPrimitives()) {
      const prim = src.clone(), J = src.getAttribute('JOINTS_0'), W = src.getAttribute('WEIGHTS_0');
      const pos = src.getAttribute('POSITION').clone(), nor = src.getAttribute('NORMAL')?.clone();
      for (let i = 0; i < pos.getCount(); i++) {
        const j = J.getElement(i, []), w = W.getElement(i, []), sum = w.reduce((a, b) => a + b, 0) || 1;
        const m = new Array(16).fill(0);
        for (let k = 0; k < 4; k++) if (w[k]) for (let e = 0; e < 16; e++) m[e] += joints[j[k]][e] * w[k] / sum;
        const apply = (a, t) => { const [x, y, z] = a.getElement(i, []); return [0, 1, 2].map(r => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r] * t); };
        pos.setElement(i, apply(pos, 1));
        if (nor) { const n = apply(nor, 0), l = Math.hypot(...n) || 1; nor.setElement(i, n.map(v => v / l)); }
      }
      prim.setAttribute('POSITION', pos).setAttribute('JOINTS_0', null).setAttribute('WEIGHTS_0', null);
      if (nor) prim.setAttribute('NORMAL', nor);
      mesh.addPrimitive(prim);
    }
    done.push(mesh); node.setMesh(null).setSkin(null);
  }
  for (const mesh of done) doc.getRoot().listScenes()[0].addChild(doc.createNode(mesh.getName()).setMesh(mesh));
  for (const skin of doc.getRoot().listSkins()) skin.dispose();
  for (const a of doc.getRoot().listAnimations()) a.dispose();
}

async function averageColor(material) {
  const [r, g, b, a] = material.getBaseColorFactor();
  const image = material.getBaseColorTexture()?.getImage();
  if (!image) return [r, g, b];
  const { channels } = await sharp(await sharp(image).removeAlpha().toColourspace('srgb').png().toBuffer()).stats();
  const lin = v => Math.pow(v / 255, 2.2);
  return [r * lin(channels[0].mean), g * lin(channels[1].mean), b * lin(channels[2].mean)];
}

// Simplify while respecting normals, so body panels stay smooth instead of dented.
function simplify(doc, budget, maxError, unit, flags) {
  const prims = doc.getRoot().listNodes().flatMap(node => (node.getMesh()?.listPrimitives() || [])
    .map(prim => ({ prim, scale: Math.max(...node.getWorldScale().map(Math.abs)) * unit })));
  const total = prims.reduce((n, { prim }) => n + prim.getIndices().getCount() / 3, 0);
  const ratio = Math.min(1, budget / total);
  for (const { prim, scale } of prims) {
    const pos = prim.getAttribute('POSITION'), nor = prim.getAttribute('NORMAL'), n = pos.getCount();
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), v = [];
    for (let i = 0; i < n; i++) { P.set(pos.getElement(i, v), i * 3); if (nor) N.set(nor.getElement(i, v), i * 3); }
    const indices = new Uint32Array(prim.getIndices().getArray());
    const target = Math.max(3, Math.floor(indices.length * ratio / 3) * 3);
    const [out] = MeshoptSimplifier.simplifyWithAttributes(indices, P, 3, N, 3, [0.6, 0.6, 0.6], null, target, maxError / scale, ['ErrorAbsolute', ...flags]);
    if (!out.length) { prim.dispose(); continue; }
    prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(out.slice()).setBuffer(doc.getRoot().listBuffers()[0]));
  }
}

const triangles = doc => doc.getRoot().listMeshes().flatMap(m => m.listPrimitives()).reduce((n, p) => n + p.getIndices().getCount() / 3, 0);

for (const [name, [length, paint, glass, interior]] of Object.entries(CARS)) {
  for (const far of [false, true]) {
    const doc = await io.read(`models/${name}.glb`);
    bakeSkins(doc);
    const materials = doc.getRoot().listMaterials();
    for (const prim of doc.getRoot().listMeshes().flatMap(m => m.listPrimitives()))
      if (interior.test(prim.getMaterial()?.getName() || '')) prim.dispose();
    for (const m of materials) {
      if (paint.test(m.getName())) m.setDoubleSided(true);
      for (const ext of m.listExtensions()) if (ext.extensionName === 'KHR_materials_transmission') ext.dispose();
      if (glass.test(m.getName())) m.setBaseColorFactor([0.012, 0.018, 0.028, 1]).setBaseColorTexture(null)
        .setAlphaMode('OPAQUE').setMetallicFactor(0.6).setRoughnessFactor(0.08);
    }
    if (far) {
      // all non-paint materials become one vertex-coloured material: two draw calls per car
      const other = doc.createMaterial('far_trim').setMetallicFactor(0.3).setRoughnessFactor(0.45);
      const body = doc.createMaterial(materials.find(m => paint.test(m.getName())).getName())
        .setMetallicFactor(0.75).setRoughnessFactor(0.3).setDoubleSided(true);
      const colors = new Map();
      for (const m of materials) colors.set(m, await averageColor(m));
      for (const prim of doc.getRoot().listMeshes().flatMap(m => m.listPrimitives())) {
        const m = prim.getMaterial(), isPaint = m && paint.test(m.getName());
        const n = prim.getAttribute('POSITION').getCount();
        for (const s of prim.listSemantics()) if (s !== 'POSITION' && s !== 'NORMAL') prim.setAttribute(s, null);
        const c = new Float32Array(n * 3), rgb = isPaint ? [1, 1, 1] : colors.get(m) || [0.02, 0.02, 0.02];
        for (let i = 0; i < n; i++) c.set(rgb, i * 3);
        prim.setAttribute('COLOR_0', doc.createAccessor().setType('VEC3').setArray(c).setBuffer(doc.getRoot().listBuffers()[0]));
        prim.setMaterial(isPaint ? body : other);
      }
    }
    // drop unused UVs and round normals, so that neighbouring triangles can share vertices
    for (const prim of doc.getRoot().listMeshes().flatMap(m => m.listPrimitives())) {
      const m = prim.getMaterial();
      if (!m?.getBaseColorTexture() && !m?.getNormalTexture() && !m?.getMetallicRoughnessTexture() && !m?.getEmissiveTexture() && !m?.getOcclusionTexture())
        for (const s of prim.listSemantics()) if (/TEXCOORD|TANGENT/.test(s)) prim.setAttribute(s, null);
      const nor = prim.getAttribute('NORMAL'), v = [];
      for (let i = 0; nor && i < nor.getCount(); i++) {
        const q = nor.getElement(i, v).map(x => Math.round(x * 24)), l = Math.hypot(...q) || 1;
        nor.setElement(i, q.map(x => x / l));
      }
    }
    await doc.transform(prune(), flatten());
    // bake node rotations into the vertices: the game measures cars by their bounding boxes
    for (const node of doc.getRoot().listNodes()) {
      if (!node.getMesh()) continue;
      // meshes and vertex data can be shared between nodes: give each node its own copy first
      const mesh = doc.createMesh(node.getName());
      for (const src of node.getMesh().listPrimitives()) {
        const prim = src.clone();
        for (const s of prim.listSemantics()) prim.setAttribute(s, prim.getAttribute(s).clone());
        prim.setIndices(prim.getIndices().clone());
        mesh.addPrimitive(prim);
      }
      clearNodeTransform(node.setMesh(mesh));
    }
    await doc.transform(dedup(), join(), weld());
    const b = getBounds(doc.getRoot().listScenes()[0]);
    const unit = length / Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2]);
    simplify(doc, far ? 9000 : 30000, far ? 0.07 : name === 'peugeot_206' ? 0.0045 : name === 'mercedes_cls63' ? 0.007 : 0.012, unit, far ? ['Prune', 'Permissive'] : ['LockBorder']);
    await doc.transform(weld());
    await doc.transform(prune({ keepAttributes: false }), textureCompress({ encoder: sharp, resize: [256, 256] }));
    const file = `models/traffic/${name}${far ? '_far' : ''}.glb`;
    await io.write(file, doc);
    console.log(file, triangles(doc), 'triangles', doc.getRoot().listMaterials().length, 'materials');
  }
}
