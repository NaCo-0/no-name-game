/**
 * CityGlyphs
 * ----------
 * Flat, minimal "city" symbols for the round map icons (see MapIcons.js), one per civilization.
 * Drawn on a 128x128 canvas inside the 47px-radius body circle centred at (64,64).
 * White shapes with a soft drop shadow; details are cut out in the badge colour.
 */

const roof = (ctx, cx, w, y0, h) => {
  const l = cx - w / 2, r = cx + w / 2;
  ctx.beginPath();
  ctx.moveTo(l, y0 + h * 0.55);
  ctx.quadraticCurveTo(l + w * 0.1, y0 + h * 0.55, l + w * 0.2, y0);
  ctx.lineTo(r - w * 0.2, y0);
  ctx.quadraticCurveTo(r - w * 0.1, y0 + h * 0.55, r, y0 + h * 0.55);
  ctx.lineTo(r - w * 0.12, y0 + h);
  ctx.lineTo(l + w * 0.12, y0 + h);
  ctx.closePath();
  ctx.fill();
};

const arch = (ctx, x, yBottom, w, yTop) => {          // door/window arch, x = left edge
  const r = w / 2;
  ctx.beginPath();
  ctx.moveTo(x, yBottom); ctx.lineTo(x, yTop + r);
  ctx.arc(x + r, yTop + r, r, Math.PI, 0);
  ctx.lineTo(x + w, yBottom);
  ctx.closePath(); ctx.fill();
};

/** @returns {boolean} true if a glyph exists for this civilization id */
export function drawCityGlyph(ctx, civId, bg) {
  const white = (fn) => {
    ctx.save();
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#ffffff';
    ctx.shadowColor = 'rgba(0,0,0,0.28)'; ctx.shadowOffsetY = 2.5; ctx.shadowBlur = 0;
    fn(); ctx.restore();
  };
  const cut = (fn) => { ctx.save(); ctx.fillStyle = bg; ctx.strokeStyle = bg; fn(); ctx.restore(); };

  switch (civId) {
    case 'persia': {   // columned palace (Apadana)
      white(() => {
        ctx.fillRect(42, 36, 44, 8);
        ctx.fillRect(32, 44, 64, 8);
        for (const x of [36, 52, 68, 84]) ctx.fillRect(x, 52, 8, 34);
        ctx.fillRect(30, 86, 68, 6);
        ctx.fillRect(34, 92, 60, 5);
      });
      cut(() => { ctx.fillRect(56, 38.5, 16, 3); });
      return true;
    }
    case 'mongol': {   // yurt with a flag
      white(() => {
        ctx.beginPath(); ctx.ellipse(64, 70, 32, 26, 0, Math.PI, 0); ctx.fill();
        ctx.fillRect(32, 70, 64, 22);
        ctx.fillRect(59, 39, 10, 6);
        ctx.fillRect(63, 29, 2.5, 11);
        ctx.beginPath(); ctx.moveTo(65.5, 29); ctx.lineTo(77, 33.5); ctx.lineTo(65.5, 38); ctx.closePath(); ctx.fill();
      });
      cut(() => {
        ctx.fillRect(32, 68.5, 64, 3);
        ctx.fillRect(32, 76.5, 64, 2);
        arch(ctx, 57, 92, 14, 78);
      });
      return true;
    }
    case 'arab': {     // onion dome, minarets and a crescent
      white(() => {
        ctx.fillRect(38, 72, 52, 22);
        ctx.beginPath();
        ctx.moveTo(43, 72); ctx.bezierCurveTo(34, 60, 54, 52, 64, 38);
        ctx.bezierCurveTo(74, 52, 94, 60, 85, 72); ctx.closePath(); ctx.fill();
        ctx.fillRect(62.5, 31, 3, 8);
        ctx.beginPath(); ctx.arc(64, 26, 6, 0, Math.PI * 2); ctx.fill();
        for (const x of [30, 90]) {
          ctx.fillRect(x, 62, 8, 32);
          ctx.beginPath(); ctx.moveTo(x - 1, 62); ctx.lineTo(x + 9, 62); ctx.lineTo(x + 4, 51); ctx.closePath(); ctx.fill();
        }
      });
      cut(() => {
        ctx.beginPath(); ctx.arc(66.2, 24.8, 5, 0, Math.PI * 2); ctx.fill();   // crescent bite
        arch(ctx, 58, 94, 12, 80);
        arch(ctx, 32.5, 78, 3.5, 70); arch(ctx, 92.5, 78, 3.5, 70);
      });
      return true;
    }
    case 'japan': {    // three-tier castle keep
      white(() => {
        roof(ctx, 64, 76, 70, 14);          // lowest roof
        roof(ctx, 64, 60, 52, 12);
        roof(ctx, 64, 44, 36, 10);
        ctx.fillRect(62, 29, 4, 8);         // finial
        ctx.fillRect(42, 84, 44, 6);        // bodies
        ctx.fillRect(47, 64, 34, 6);
        ctx.fillRect(52, 46, 24, 6);
        ctx.beginPath(); ctx.moveTo(38, 97); ctx.lineTo(90, 97); ctx.lineTo(86, 90); ctx.lineTo(42, 90); ctx.closePath(); ctx.fill();
      });
      cut(() => {
        for (const x of [50, 62, 74]) ctx.fillRect(x, 85.5, 4, 3);
        for (const x of [54, 62, 70]) ctx.fillRect(x, 65.5, 4, 3);
        for (const x of [58, 66]) ctx.fillRect(x, 47.5, 4, 3);
      });
      return true;
    }
    case 'rome': {     // triumphal arch
      white(() => {
        ctx.fillRect(58, 38, 12, 8);
        ctx.fillRect(38, 46, 52, 10);
        ctx.fillRect(32, 56, 64, 38);
      });
      cut(() => {
        ctx.fillRect(52, 49, 24, 3.5);
        arch(ctx, 53, 94, 22, 70);
        arch(ctx, 37.5, 94, 9, 76);
        arch(ctx, 81.5, 94, 9, 76);
      });
      return true;
    }
    case 'viking': {   // longhouse with dragon-head gables
      white(() => {
        ctx.beginPath(); ctx.moveTo(29, 79); ctx.lineTo(64, 47); ctx.lineTo(99, 79); ctx.closePath(); ctx.fill();
        ctx.fillRect(41, 79, 46, 16);
        ctx.lineCap = 'round'; ctx.lineWidth = 4.5;
        ctx.beginPath(); ctx.moveTo(64, 50); ctx.lineTo(52, 36); ctx.moveTo(64, 50); ctx.lineTo(76, 36); ctx.stroke();
        ctx.beginPath(); ctx.arc(51, 34.5, 3.6, 0, Math.PI * 2); ctx.arc(77, 34.5, 3.6, 0, Math.PI * 2); ctx.fill();
      });
      cut(() => {
        ctx.fillRect(41, 79, 46, 2.5);
        arch(ctx, 58.5, 95, 11, 83);
        ctx.lineCap = 'round'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(53, 71); ctx.lineTo(75, 71); ctx.stroke();
      });
      return true;
    }
    default: return false;
  }
}
