// Car table. Put your licensed models in /models using the `file` names below.
//   scale      : null = auto-fit the model to `size[0]` (length, metres); or a number
//   rotationY  : radians, so the car's nose points to -Z (try Math.PI if it drives backwards)
//   wheels     : regex matching wheel node names (each wheel should be its own node)
//   frontWheels: regex matching the steering wheels among those
//   paint      : regex matching paint material names (gets clear coat + garage colour)
//   tail       : regex matching tail-light material names (glow)
//   lodFile    : optional low-poly .glb used beyond 70 m
//   exhaust    : nitro flame x offsets (metres); exhaustY = height
//   size       : [length, width, height]
const Q = [-0.62, -0.45, 0.45, 0.62], T = [-0.55, 0.55];

function car(name, file, size, exhaust, [speed, accel, handling, braking, nitro], price, extra = {}) {
  return {
    name, file: `models/${file}.glb`, size, exhaust, exhaustY: 0.38,
    stats: { speed, accel, handling, braking, nitro }, price,
    scale: null, rotationY: 0,
    wheels: /wheel|tyre|tire|rim/i, frontWheels: /(front|_f[lr]\b|\bf[lr]_)/i,
    paint: /paint|body|carpaint/i, tail: /tail|rear.?light|brake.?light/i,
    lodFile: null, ...extra
  };
}

// speed km/h, accel m/s², handling 0..1, braking m/s², nitro (seconds)
export const CARS = [
  car('BMW M5 CS', 'bmw_m5_cs', [4.98, 1.90, 1.47], Q, [305, 8.6, .70, 15, 3.5], 0, { wheels: /(?!)/, frontWheels: null, heavy: true, rotationY: Math.PI, paint: /Paint_Material$/, tail: /RED_GLASS/, credit: '"2022 BMW M5 CS" by Ddiaz Design (CC BY-NC-SA 4.0)' }),
  car('Mercedes-Benz CLS 500', 'mercedes_cls500', [4.94, 1.88, 1.42], T, [250, 6.2, .60, 13, 3], 0),
  car('Mercedes-AMG CLS 63', 'mercedes_cls63', [4.99, 1.88, 1.41], Q, [300, 7.6, .66, 14, 3.2], 0, { heavy: true, wheels: /Wheel_(F|R)(L|R)/, frontWheels: /Wheel_F/, rotationY: Math.PI, paint: /FFFFFFFF__prim/, tail: /lights128__spec_R/, credit: '"Mercedes Benz Cls 63" by romanian_guy_0069 (CC BY 4.0)' }),
  car('Porsche 911 Turbo S', 'porsche_911_turbo_s', [4.54, 1.90, 1.30], T, [330, 10.2, .88, 18, 3.5], 18000),
  car('Mercedes-AMG G 63', 'mercedes_g63', [4.87, 1.98, 1.97], [-1.0, 1.0], [220, 7.0, .48, 12, 3], 0, { exhaustY: 0.45, rotationY: Math.PI, wheels: /^Circle/, frontWheels: null, paint: /^Material\.001$/, tail: /^Material\.01[23]$/,
    credit: 'Model: "Mercedes Benz G-class W263" by Lexyc16 (CC BY 4.0)' }),
  car('Porsche 911 GT3 RS', 'porsche_911_gt3rs', [4.57, 1.90, 1.32], [-0.1, 0.1], [296, 9.4, .96, 19, 3], 0, { wheels: /(?!)/, frontWheels: null, heavy: true, rotationY: Math.PI, paint: /carPaint|^BODYY/, tail: /(?!)/, credit: '"PORSHE GT3 RS" by blenderbett (CC BY 4.0)' }),
  car('BMW M4 Competition', 'bmw_m4_competition', [4.79, 1.89, 1.39], Q, [290, 8.2, .78, 16, 3.2], 7000),
  car('BMW M3 Competition', 'bmw_m3_competition', [4.79, 1.90, 1.43], Q, [290, 8.1, .76, 16, 3.2], 6500),
  car('Mercedes-AMG GT 63 S', 'mercedes_amg_gt63s', [5.05, 1.95, 1.45], Q, [315, 8.9, .72, 16, 3.5], 12000),
  car('Mercedes-AMG E 63 S', 'mercedes_e63s', [4.99, 1.91, 1.46], Q, [300, 8.7, .70, 15, 3.3], 8000),
  car('Audi RS6 Avant', 'audi_rs6', [5.00, 1.95, 1.47], T, [305, 8.5, .72, 15, 3.5], 10000),
  car('Audi RS7', 'audi_rs7', [5.01, 1.95, 1.42], T, [305, 8.5, .72, 15, 3.5], 10500),
  car('Audi R8 V10', 'audi_r8_v10', [4.43, 1.94, 1.24], T, [330, 9.4, .86, 17, 3.2], 17000),
  car('Nissan GT-R R35', 'nissan_gtr_r35', [4.71, 1.90, 1.37], Q, [315, 9.8, .84, 17, 3.8], 13000),
  car('Toyota Supra MK4', 'toyota_supra_mk4', [4.52, 1.81, 1.28], [0.55], [285, 7.4, .76, 14, 4.5], 5000),
  car('Lamborghini Huracan', 'lamborghini_huracan', [4.52, 1.93, 1.17], [-0.2, 0.2], [325, 9.8, .90, 18, 3.5], 22000, { exhaustY: 0.6 }),
  car('Lamborghini Urus', 'lamborghini_urus', [5.11, 2.02, 1.64], Q, [305, 8.4, .58, 14, 3.5], 15000),
  car('Ferrari 488 GTB', 'ferrari_488_gtb', [4.57, 1.95, 1.21], T, [330, 10.0, .90, 18, 3.5], 24000),
  car('McLaren 720S', 'mclaren_720s', [4.54, 1.93, 1.20], [-0.15, 0.15], [341, 10.4, .92, 19, 3.5], 28000, { exhaustY: 0.75 }),
  car('Dodge Challenger Hellcat', 'dodge_hellcat', [5.02, 1.93, 1.46], T, [318, 8.0, .56, 13, 4], 9500),
  car('Toyota GT86', 'toyota_gt86', [4.24, 1.78, 1.29], [-0.55, 0.55], [260, 7.2, .84, 15, 3.5], 0, { heavy: true, frontWheels: null, rotationY: Math.PI, wheels: /(?!)/, paint: /^body/, tail: /^red/, credit: '"Toyota GT86 3D Model (Free)" by Mpgs.studio3DModels (CC BY 4.0)' }),
  car('Peugeot 206', 'peugeot_206', [3.83, 1.65, 1.43], [0.45], [210, 5.8, .72, 12, 3], 0, { heavy: true, frontWheels: null, rotationY: Math.PI, wheels: /^wheel/i, paint: /kebulo|remapelegy?bod/, tail: /(?!)/, credit: '"Peugeot 206" by Alvier (CC BY 4.0)' }),
  car('McLaren P1', 'mclaren_p1', [4.59, 1.95, 1.19], [-0.15, 0.15], [350, 10.8, .92, 19, 3.8], 0, { heavy: true, frontWheels: null, rotationY: Math.PI, wheels: /^WHEEL_/, paint: /^Carpaint$/, tail: /^Taillights$/, credit: '"Mclaren P1" by vecarz (CC BY 4.0)' }),
];
// Only cars with a real 3D model appear in the garage and shop.
const HAVE = /(bmw_m5_cs|cls63|g63|gt3rs|gt86|peugeot_206|mclaren_p1)\.glb$/;
CARS.forEach(c => c.hidden = !HAVE.test(c.file));
export const STARTER = 1;
export const PAINTS = ['#9aa0a8', '#101114', '#eef0f2', '#b3121b', '#0b3d91', '#0f5c3a', '#e0a100', '#5b2a86'];
export const LANE = 3.6;
export const LANES = [-5.4, -1.8, 1.8, 5.4];
export const QUALITY = {
  Low:    { dpr: 1,    shadow: 0,    reflect: false, bloom: false, blur: false, msaa: 0, trees: 0.3 },
  Medium: { dpr: 1.25, shadow: 1024, reflect: false, bloom: true,  blur: false, msaa: 0, trees: 0.6 },
  High:   { dpr: 1.75, shadow: 2048, reflect: true,  bloom: true,  blur: true,  msaa: 4, trees: 1 },
};
