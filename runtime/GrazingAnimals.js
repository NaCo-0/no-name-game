// Draw the joint poses once at double resolution. All herds share this atlas.
export const ANIMALS = 'grazing-animals';
export const ANIMAL_SHADOWS = 'grazing-shadows';

// Project each pose in both directions. Mirroring the finished shadow would
// also mirror the light. Reuse the canvas when the editor changes the light.
export function updateAnimalShadows(scene, light) {
  const { dx, dy, blur } = light;
  const source = scene.textures.get(ANIMALS).getSourceImage();
  const exists = scene.textures.exists(ANIMAL_SHADOWS);
  const atlas = exists ? scene.textures.get(ANIMAL_SHADOWS)
    : scene.textures.createCanvas(ANIMAL_SHADOWS, 8 * 256, 8 * 128);
  const c = atlas.context;
  c.clearRect(0, 0, 2048, 1024);
  c.save();
  c.filter = 'blur(' + blur * .5 + 'px)';
  for (let frame = 0; frame < 64; frame++) {
    const x = frame % 8 * 256, y = Math.floor(frame / 8) * 128;
    if (!exists) atlas.add(frame, 0, x, y, 256, 128);
    c.setTransform(frame < 32 ? 1 : -1, 0, -dx, -dy, x + 128, y + 64);
    c.drawImage(source, frame % 8 * 144, Math.floor(frame % 32 / 8) * 112,
      144, 112, -36, -47, 72, 56);
  }
  c.restore();
  c.save();
  c.globalCompositeOperation = 'source-in';
  c.fillStyle = 'rgb(20,20,15)';
  c.fillRect(0, 0, 2048, 1024);
  c.restore();
  atlas.refresh();
}
export function makeAnimals(scene) {
  if (scene.textures.exists(ANIMALS)) return;
  const atlas = scene.textures.createCanvas(ANIMALS, 8 * 144, 4 * 112);
  const c = atlas.context;
  for (let frame = 0; frame < 32; frame++) {
    const x = frame % 8 * 144, y = Math.floor(frame / 8) * 112;
    atlas.add(frame, 0, x, y, 144, 112);
    c.save();
    c.translate(x + 72, y + 94);
    c.scale(2, 2);
    drawAnimal(c, frame >= 16, frame % 16);
    c.restore();
  }
  atlas.refresh();
}

function drawAnimal(c, deer, pose) {
  const phase = pose * Math.PI / 4;
  const walk = pose < 8;
  const graze = walk ? 0 : (pose - 8) / 7;
  const ink = '#523928', coat = deer ? '#cf905d' : '#f5e8cc';
  const shade = deer ? '#a46543' : '#d1b99a';
  const cream = '#fff4db';
  c.strokeStyle = ink;
  c.lineWidth = 1.15;
  c.lineJoin = c.lineCap = 'round';
  function paint(path, fill, outline = true) {
    c.fillStyle = fill;
    c.fill(path);
    if (outline) c.stroke(path);
  }
  function oval(x, y, w, h, color, angle = 0, outline = true) {
    const p = new Path2D();
    p.ellipse(x, y, w, h, angle, 0, Math.PI * 2);
    paint(p, color, outline);
  }
  const shape = (d, color, edge) => paint(new Path2D(d), color, edge);
  const lift = deer ? 4 : 0;
  const bob = walk ? Math.cos(phase * 2) * 0.6 : 0;
  for (let i = 0; i < 4; i++) {
    const front = i % 2, far = i < 2;
    const x = (front ? 9 : -12) + (far ? 3 : 0);
    const a = phase + [0, 1.5, 1, .5][i] * Math.PI;
    const dx = walk ? 4 * Math.sin(a) : 0;
    const y = (far ? -5 : -1) - (walk ? 3 * Math.max(0, Math.cos(a)) : 0);
    const knee = x + dx * .5 + (front ? 1 : -2);
    const path = new Path2D();
    path.moveTo(x, -15 - lift + bob);
    path.lineTo(knee, -8 - lift / 2);
    path.lineTo(x + dx, y);
    c.lineWidth = 3.8;
    c.strokeStyle = ink;
    c.stroke(path);
    c.lineWidth = 1.7;
    c.strokeStyle = far ? '#91684b' : '#dfb789';
    c.stroke(path);
    c.strokeStyle = ink;
    c.lineWidth = 1.15;
    oval(x + dx + .3, y, 1.9, 1.25, ink, 0, false);
  }
  c.translate(0, bob - lift);
  oval(-18, -21, 5, 3, cream, .6);
  if (deer) {
    oval(-2, -18, 17, 8.5, coat);
    shape('M-18 -16 Q-6 -11 13 -17 Q10 -9 -2 -10 Q-14 -10 -18 -16', shade, false);
    oval(-13, -17, 3, 5, cream, .5, false);
    for (const [x,y] of [[-8,-21],[-4,-19],[0,-21]]) oval(x,y,1.3,1,cream,0,false);
  } else {
    shape('M-19 -15 Q-23 -21 -18 -24 Q-18 -30 -11 -29 Q-6 -34 0 -30 Q7 -33 10 -28 Q18 -28 16 -20 Q20 -13 13 -11 Q11 -6 5 -9 Q0 -5 -5 -9 Q-11 -6 -14 -11 Q-20 -10 -19 -15Z',coat);
    shape('M-18 -19 Q-15 -15 -11 -17 Q-8 -13 -3 -15 Q2 -12 7 -16 L14 -20 Q17 -13 12 -12 Q10 -8 5 -10 Q0 -6 -5 -10 Q-11 -7 -13 -12 Q-19 -11 -18 -19', shade,false);
    oval(-7,-25,5,2.4,cream,-.25,false);
  }
  // Rotate around the shoulder, then the poll, to reach the grass.
  c.translate(10, -18);
  c.rotate((deer ? 1.85 : 1.53) * graze);
  const neck = deer ? 14 : 7;
  c.scale(1, neck / 14);
  shape('M-5 -2 L3 -16 L9 -13 L5 3 Q2 7 -4 5',deer ? coat : shade);
  c.scale(1, 14 / neck);
  c.translate(6,-neck);
  c.rotate(.22 - graze * 1.1);
  oval(-4,-3,5,2.1,shade,.35);
  oval(3,-5,2,4.6,coat,.6);
  shape('M-5 -2 Q0 -8 6 -4 L11 2 Q12 6 6 7 L1 6 Q-6 4 -5 -2Z',deer ? coat : '#957157');
  oval(7,4,4,2.4,cream,0,false);
  oval(10,2.8,1.8,1.5,ink,0,false);
  oval(3,-.4,1.4,1.7,'#34251e',0,false);
  oval(3.4,-1,.45,.45,cream,0,false);
  if (!deer) shape('M-6 -1 Q-10 -6 -5 -7 Q-2 -12 2 -8 Q8 -9 7 -4 Q5 -1 1 -3 Q-3 0 -6 -1Z',coat);
}
