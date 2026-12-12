import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { boot } from './helpers.js';

let t, root, mod, view;
before(async () => {
  t = await boot();
  root = await t.adminToken('root', 'RootPass123');
  mod = await t.adminToken('mod', 'ModPass1234');
  view = await t.adminToken('watcher', 'WatchPass123');
});
after(async () => { await t.close(); });

const api = (method, path, token, body) => t.call(method, path, { token, body });
// Smallest thing that starts like a real webp / jpeg / png (the server checks the first bytes).
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x20, 0, 0, 0]), Buffer.from('WEBPVP8 '), Buffer.alloc(24, 7)]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40, 3)]);
const url = (mime, buf) => `data:image/${mime};base64,${buf.toString('base64')}`;

test('a new account has no picture; /auth/me and login show it', async () => {
  const p = await t.player('AvaNew');
  const me = await api('GET', '/api/auth/me', p.token);
  assert.equal(me.json.user.avatar, null);
});

test('emblem: saved, shown in /auth/me, chat and alliance; unknown emblem is refused', async () => {
  const p = await t.player('AvaEmblem');
  const r = await api('PUT', '/api/game/avatar', p.token, { avatar: 'emblem:rome_crest' });
  assert.equal(r.status, 200);
  assert.equal(r.json.avatar, 'emblem:rome_crest');
  assert.equal((await api('GET', '/api/auth/me', p.token)).json.user.avatar, 'emblem:rome_crest');
  assert.equal((await api('PUT', '/api/game/avatar', p.token, { avatar: 'emblem:../../etc' })).status, 400);
  assert.equal((await api('PUT', '/api/game/avatar', p.token, { avatar: 'emblem:top_wood' })).status, 400); // resources are not avatars

  await api('POST', '/api/game/chat', p.token, { channel: 'global', text: 'hello avatar' });
  const chat = await api('GET', '/api/game/chat?channel=global&limit=50', p.token);
  const mine = chat.json.messages.filter((m) => m.playerId === p.id).pop();
  assert.equal(mine.avatar, 'emblem:rome_crest');

  const made = await api('POST', '/api/alliance', p.token, { name: 'AvaAlliance', tag: 'AVA' });
  assert.equal(made.json.alliance.members[0].avatar, 'emblem:rome_crest');
});

test('photo: stored, served as an image with a long cache, version changes with every upload', async () => {
  const p = await t.player('AvaPhoto');
  const a = await api('PUT', '/api/game/avatar', p.token, { avatar: url('webp', WEBP) });
  assert.equal(a.status, 200);
  assert.match(a.json.avatar, new RegExp(`^/api/avatar/${p.id}\\?v=\\d+$`));

  const img = await fetch(t.base + a.json.avatar); // public: an <img> tag has no token
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('content-type'), 'image/webp');
  assert.match(img.headers.get('cache-control'), /immutable/);
  assert.deepEqual(Buffer.from(await img.arrayBuffer()), WEBP);

  const b = await api('PUT', '/api/game/avatar', p.token, { avatar: url('jpeg', JPEG) });
  assert.notEqual(b.json.avatar, a.json.avatar);           // new ?v= -> browsers fetch the new picture
  const img2 = await fetch(t.base + b.json.avatar);
  assert.equal(img2.headers.get('content-type'), 'image/jpeg');

  // other people see the reference in chat
  await api('POST', '/api/game/chat', p.token, { channel: 'global', text: 'my face' });
  const chat = await api('GET', '/api/game/chat?channel=global&limit=50', p.token);
  assert.equal(chat.json.messages.filter((m) => m.playerId === p.id).pop().avatar, b.json.avatar);
});

test('bad pictures are refused; null goes back to the crest', async () => {
  const p = await t.player('AvaBad');
  const put = (avatar) => api('PUT', '/api/game/avatar', p.token, { avatar });
  assert.equal((await put('data:text/html;base64,PHNjcmlwdD4=')).status, 400);                 // not an image type
  assert.equal((await put(url('png', Buffer.from('<script>alert(1)</script>')))).status, 400); // claims png, is not
  assert.equal((await put(url('webp', Buffer.concat([WEBP, Buffer.alloc(41 * 1024)])))).status, 400); // over 40 KB
  assert.equal((await put('https://evil.example/x.png')).status, 400);                         // no outside links
  assert.equal((await put(12345)).status, 400);
  assert.equal((await api('GET', '/api/auth/me', p.token)).json.user.avatar, null);           // nothing was saved

  await put(url('webp', WEBP));
  const cleared = await put(null);
  assert.equal(cleared.status, 200);
  assert.equal(cleared.json.avatar, null);
  assert.equal((await fetch(`${t.base}/api/avatar/${p.id}`)).status, 404);
});

test('you must be logged in to change the picture', async () => {
  assert.equal((await api('PUT', '/api/game/avatar', undefined, { avatar: null })).status, 401);
  assert.equal((await fetch(`${t.base}/api/avatar/999999`)).status, 404);
});

const A = (method, path, token, body) => t.call(method, `/api/admin${path}`, { token, body });

test('admin: sees every player\'s picture (kind + reference) and the gallery lists only photos', async () => {
  const photo = await t.player('AdmPhoto');
  const emblem = await t.player('AdmEmblem');
  const none = await t.player('AdmNone');
  await api('PUT', '/api/game/avatar', photo.token, { avatar: url('webp', WEBP) });
  await api('PUT', '/api/game/avatar', emblem.token, { avatar: 'emblem:frost_crest' });

  const list = await A('GET', '/players?q=Adm', view);
  const by = Object.fromEntries(list.json.items.map((x) => [x.username, x]));
  assert.equal(by.AdmPhoto.avatarKind, 'photo');
  assert.match(by.AdmPhoto.avatar, /^\/api\/avatar\/\d+\?v=\d+$/);
  assert.equal(by.AdmEmblem.avatarKind, 'emblem');
  assert.equal(by.AdmNone.avatarKind, 'none');
  assert.ok(!JSON.stringify(list.json).includes('base64'));   // the picture bytes never travel in lists

  const only = await A('GET', '/players?q=Adm&photo=1', view);
  assert.deepEqual(only.json.items.map((x) => x.username), ['AdmPhoto']);

  const gallery = await A('GET', '/avatars?q=Adm', view);
  assert.equal(gallery.status, 200);
  assert.deepEqual(gallery.json.items.map((x) => x.username), ['AdmPhoto']);   // emblems/none are not in the gallery
  assert.equal((await A('GET', '/avatars', undefined)).status, 401);
  void none;
});

test('admin: moderator removes a picture (audited); a viewer cannot; removing twice is refused', async () => {
  const p = await t.player('AdmRemove');
  await api('PUT', '/api/game/avatar', p.token, { avatar: url('jpeg', JPEG) });
  assert.equal((await A('DELETE', `/players/${p.id}/avatar`, view)).status, 403);
  assert.ok((await api('GET', '/api/auth/me', p.token)).json.user.avatar);

  const r = await A('DELETE', `/players/${p.id}/avatar`, mod);
  assert.equal(r.status, 200);
  assert.equal(r.json.player.avatar, null);
  assert.equal(r.json.player.avatarBlocked, false);
  assert.equal((await api('GET', '/api/auth/me', p.token)).json.user.avatar, null);
  assert.equal((await fetch(`${t.base}/api/avatar/${p.id}`)).status, 404);
  assert.equal((await A('DELETE', `/players/${p.id}/avatar`, mod)).status, 409);

  const log = await A('GET', `/audit?targetType=player&targetId=${p.id}`, view);
  assert.ok(log.json.items.some((x) => x.action === 'player.avatar_remove'));
  assert.ok(!JSON.stringify(log.json).includes('base64'));    // the picture itself is not copied into the log
  // not blocked: the player may set a new one
  assert.equal((await api('PUT', '/api/game/avatar', p.token, { avatar: 'emblem:rome_crest' })).status, 200);
});

test('admin: remove + block stops the player from setting a new picture until unblocked', async () => {
  const p = await t.player('AdmBlock');
  await api('PUT', '/api/game/avatar', p.token, { avatar: url('png', Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(30, 1)])) });
  const r = await A('DELETE', `/players/${p.id}/avatar?block=1`, mod);
  assert.equal(r.json.player.avatarBlocked, true);

  const tryNew = await api('PUT', '/api/game/avatar', p.token, { avatar: 'emblem:rome_crest' });
  assert.equal(tryNew.status, 403);
  assert.equal(tryNew.json.error, 'avatar_blocked');

  assert.equal((await A('POST', `/players/${p.id}/avatar-block`, view, { blocked: false })).status, 403);
  assert.equal((await A('POST', `/players/${p.id}/avatar-block`, mod, { blocked: false })).status, 200);
  assert.equal((await api('PUT', '/api/game/avatar', p.token, { avatar: 'emblem:rome_crest' })).status, 200);

  await A('POST', `/players/${p.id}/avatar-block`, mod, { blocked: true });   // can also block without removing
  assert.equal((await api('PUT', '/api/game/avatar', p.token, { avatar: null })).status, 403);
  const log = await A('GET', `/audit?targetType=player&targetId=${p.id}`, view);
  const acts = log.json.items.map((x) => x.action);
  assert.ok(acts.includes('player.avatar_remove') && acts.includes('player.avatar_unblock') && acts.includes('player.avatar_block'));
});
