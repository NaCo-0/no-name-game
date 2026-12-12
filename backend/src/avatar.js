/**
 * avatar.js  —  player profile pictures.
 *
 * Stored in Players.avatar as ONE of:
 *   null                       -> the civilization crest (default)
 *   "emblem:<name>"            -> one of the ready-made emblems (the game has the images in public/ui/<name>.png)
 *   "data:image/...;base64,.." -> a photo the player uploaded (the game sends a 160x160 webp/jpeg, ~5-15 KB)
 *
 * The API never sends the photo inside JSON lists (chat, alliance...): it sends a short reference,
 *   "/api/avatar/<playerId>?v=<version>"   (cached by the browser forever; the version changes when the photo changes)
 * so a chat with 100 messages does not carry 100 images.
 */
import { Player } from './models.js';
import { httpError } from './httpError.js';

export const EMBLEMS = ['sultanate_crest', 'edo_crest', 'steppe_crest', 'persia_crest', 'rome_crest', 'frost_crest'];
export const AVATAR_MAX_BYTES = 40 * 1024; // decoded image size

const DATA_URL = /^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+/]+={0,2})$/;

// The file must really be the image type it claims (not an HTML page or a script in disguise).
function looksLike(type, b) {
  if (type === 'webp') return b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP';
  if (type === 'jpeg') return b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (type === 'png') return b.length > 8 && b.readUInt32BE(0) === 0x89504e47;
  return false;
}

/** Checks what the client sent. Returns the value to store (string) or null (= default crest). Throws httpError 400 otherwise. */
export function parseAvatar(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' || value.length > Math.ceil(AVATAR_MAX_BYTES * 1.4) + 64) throw httpError(400, 'avatar is too large', { code: 'avatar_too_large' });
  if (value.startsWith('emblem:')) {
    if (!EMBLEMS.includes(value.slice(7))) throw httpError(400, 'unknown emblem', { code: 'bad_avatar' });
    return value;
  }
  const m = DATA_URL.exec(value);
  if (!m) throw httpError(400, 'avatar must be an emblem or a webp/jpeg/png image', { code: 'bad_avatar' });
  const bytes = Buffer.from(m[2], 'base64');
  if (bytes.length > AVATAR_MAX_BYTES) throw httpError(400, 'avatar is too large (max 40 KB)', { code: 'avatar_too_large' });
  if (!looksLike(m[1], bytes)) throw httpError(400, 'the file is not a valid image', { code: 'bad_avatar' });
  return value;
}

/** What other code puts in JSON: null | "emblem:x" | "/api/avatar/<id>?v=<n>". */
export function avatarRef(p) {
  if (!p || !p.avatar) return null;
  if (p.avatar.startsWith('emblem:')) return EMBLEMS.includes(p.avatar.slice(7)) ? p.avatar : null; // an emblem that no longer exists -> default crest
  return `/api/avatar/${p.id}?v=${p.avatarVer ?? 0}`;
}

/** 'none' | 'emblem' | 'photo' (for the admin panel). */
export const avatarKind = (p) => (!p || !p.avatar ? 'none' : p.avatar.startsWith('emblem:') ? 'emblem' : 'photo');

/** { mime, buffer } of an uploaded photo, or null when the player has no photo. */
export function decodePhoto(stored) {
  const m = stored && DATA_URL.exec(stored);
  return m ? { mime: `image/${m[1]}`, buffer: Buffer.from(m[2], 'base64') } : null;
}

/** Map playerId -> avatar reference, for lists (chat, alliance members). */
export async function avatarRefs(ids) {
  const list = [...new Set(ids.filter((x) => Number.isInteger(x)))];
  if (!list.length) return new Map();
  const rows = await Player.findAll({ where: { id: list }, attributes: ['id', 'avatar', 'avatarVer'] });
  return new Map(rows.map((p) => [p.id, avatarRef(p)]));
}
