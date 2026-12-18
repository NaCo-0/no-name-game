import { ANIMALS, ANIMAL_SHADOWS, makeAnimals, updateAnimalShadows } from './GrazingAnimals.js';

function randomStream(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// A world-space lattice drifts continuously. Recycle only offscreen sprites.
function cloudTexture(scene, index) {
  const key = 'cloud-shadow-' + index;
  if (scene.textures.exists(key)) return key;
  const tex = scene.textures.createCanvas(key, 512, 256);
  const c = tex.context, rand = randomStream(107 + index * 177);
  const p = new Path2D();
  for (let i = 0; i < 20; i++) {
    const x = 120 + rand() * 272;
    const y = 128 + (rand() - .5) * 67;
    const r = 28 + rand() * 57;
    p.moveTo(x + r, y);
    p.ellipse(x, y, r, r * .61, 0, 0, Math.PI * 2);
  }
  c.filter = 'blur(15px)';
  c.fillStyle = '#26354b';
  c.fill(p);
  tex.refresh();
  return key;
}

export class WorldAmbience {
  constructor(scene, { width, height, project, section, objects, light, walkable = () => true }) {
    this.scene = scene;
    this.light = light;
    // Above terrain props, buildings and herds, below labels and fog.
    this.cloudDepth = 1000 + width + height + 1;
    this.time = 0;
    this.clouds = [];
    this.animals = [];
    this.cloudsEnabled = this.herdsEnabled = true;
    this.cloudKeys = [0,1,2].map(i => cloudTexture(scene, i));
    makeAnimals(scene);
    this.herds = [];
    const rand = randomStream(31028);
    // Keep an entire grazing area clear of scenery, not just the centre.
    const occupied = new Set();
    for (const o of objects) occupied.add(Math.floor(o.tileX) + width * Math.floor(o.tileY));
    const clear = (x, y) => {
      for (let i = x - 3; i <= x + 3; i++) {
        for (let j = y - 3; j <= y + 3; j++) {
          if (occupied.has(i + width * j) || !walkable(i, j)) return false;
        }
      }
      return true;
    };
    for (let x = 5; x < width - 18; x += 22) {
      for (let y = 5; y < height - 18; y += 22) {
        const tx = x + Math.floor(rand() * 14), ty = y + Math.floor(rand() * 14);
        const area = section(tx, ty);
        if (area == null || area === 255 || !clear(tx, ty)) continue;
        const deer = area === 2 || area === 3 || (area === 1 && rand() < .5);
        const members = [];
        const count = 3 + Math.floor(rand() * 3);
        for (let n = 0; n < count; n++) {
          members.push({
            x: ((n % 3) - 1) * 114 + (n > 2 ? 57 : 0),
            y: (n > 2 ? 39 : -25) + rand() * 11,
            offset: rand() * 30, period: 10 + rand() * 5, size: .72 + rand() * .28,
          });
        }
        this.herds.push({ ...project(tx, ty), tx, ty, members, deer });
      }
    }
  }

  update(delta, zoom, blocked) {
    this.time += Math.min(delta, 100) / 1000;
    const view = this.scene.cameras.main.worldView;
    let clouds = 0, animals = 0;
    if (this.cloudsEnabled && zoom > .09) {
      const dx = this.time * 30, dy = this.time * 8;
      const opacity = .145 * Math.min(1, (zoom - .09) / .16);
      for (let i = Math.floor((view.left - dx - 1200) / 1690); i <= (view.right - dx + 1200) / 1690; i++) {
        for (let j = Math.floor((view.top - dy - 650) / 910); j <= (view.bottom - dy + 650) / 910; j++) {
          const rand = randomStream(Math.imul(i, 73856093) ^ Math.imul(j, 19349663));
          const key = this.cloudKeys[Math.floor(rand() * 3)];
          if (!this.clouds[clouds]) this.clouds.push(this.scene.add.image(0, 0, key).setDepth(this.cloudDepth));
          const sprite = this.clouds[clouds++];
          const size = 1050 + rand() * 640;
          sprite.setTexture(key).setVisible(true).setAlpha(opacity * (.65 + rand() * .35))
            .setDisplaySize(size, size * .5).setFlipX(rand() < .5)
            .setPosition(i * 1690 + dx + (rand() - .5) * 680, j * 910 + dy + (rand() - .5) * 360);
        }
      }
    }
    if (this.herdsEnabled && zoom > .3) {
      const { dx, dy, blur } = this.light;
      if (this.lastLight?.dx !== dx || this.lastLight?.dy !== dy || this.lastLight?.blur !== blur) {
        updateAnimalShadows(this.scene, this.light);
        this.lastLight = { dx, dy, blur };
      }
      for (const h of this.herds) {
        if (h.x < view.left - 195 || h.x > view.right + 195 || h.y < view.top - 105 || h.y > view.bottom + 105) continue;
        if (blocked?.(h.tx, h.ty)) continue;
        for (const m of h.members) {
          if (!this.animals[animals]) {
            this.animals.push({
              sprite: this.scene.add.image(0, 0, ANIMALS).setOrigin(.5, 47/56),
              shadow: this.scene.add.image(0, 0, ANIMAL_SHADOWS).setDepth(1).setBlendMode('MULTIPLY'),
            });
          }
          const { sprite, shadow } = this.animals[animals++];
          const t = (this.time + m.offset) / m.period;
          const direction = Math.floor(t) % 2 ? -1 : 1;
          const seconds = (t % 1) * m.period;
          const distance = direction * (Math.min(1, seconds / 4) - .5);
          const feeding = Math.min(1, (seconds - 4) / 1.3, (m.period - seconds) / 1.2);
          const pose = seconds < 4 ? Math.floor(seconds * 6) % 8 :
            8 + Math.round(feeding * (6.6 + .4 * Math.sin(seconds * 5)));
          const depth = 1000 + h.tx + h.ty + m.y / 32;
          if (sprite.depth !== depth) sprite.setDepth(depth);
          const frame = (h.deer ? 16 : 0) + pose;
          if (sprite.frame.name !== frame) sprite.setFrame(frame);
          sprite.setVisible(true).setScale(m.size * .5).setFlipX(direction < 0)
            .setAlpha(Math.min(1, (zoom - .3) * 5))
            .setPosition(h.x + m.x + distance * 44, h.y + m.y + distance * 12);
          const shadowFrame = frame + (direction < 0 ? 32 : 0);
          if (shadow.frame.name !== shadowFrame) shadow.setFrame(shadowFrame);
          shadow.setVisible(true).setScale(m.size).setAlpha(.4 * sprite.alpha).setPosition(sprite.x, sprite.y);
        }
      }
    }
    for (let i = clouds; i < this.clouds.length; i++) this.clouds[i].setVisible(false);
    for (let i = animals; i < this.animals.length; i++) {
      this.animals[i].sprite.setVisible(false);
      this.animals[i].shadow.setVisible(false);
    }
  }
}
