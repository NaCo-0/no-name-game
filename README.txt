Hame-ye file-ha ro roo-ye proje copy kon (hamoon masir-ha; jaygozin file-haye ghabli mishan).

BAZI + SERVER (pack-e avatar)
  game.html                          profile sheet, avatar az server, payam-e live; FIX: dokme-ye UI roo-ye qal'e dige map ro nemibare be shahr; faghat 6 neshan-e tamaddon
  src/api.js                         api.setAvatar()
  runtime/ui/SocialUI.js             avatar-e a'za-ye ettehad
  backend/src/avatar.js              (JADID) validation + URL-e avatar
  backend/src/models.js              sotun-haye avatar, avatarVer, avatarBlocked (migration khodkar)
  backend/src/routes/game.js         PUT /api/game/avatar, GET /api/avatar/:id, avatar dar /auth/me va chat
  backend/src/social/alliance.js     avatar dar list-e a'za
  backend/test/avatar.test.js        (JADID) 8 test

PANEL-E ADMIN (jadid)
  backend/src/routes/admin.js        avatar dar list/jozeiyat-e bazikon, GET /avatars, DELETE /players/:id/avatar[?block=1], POST /players/:id/avatar-block
  admin-panel/src/ui.jsx             komponent-e Avatar
  admin-panel/src/lib.js             nam-e farsi-ye action-ha dar gozaresh
  admin-panel/src/api.js             payam-e khata
  admin-panel/src/App.jsx            menu + route-e "aks-haye profile"
  admin-panel/src/pages/Players.jsx        avatar dar list + filter "faghat daraye aks"
  admin-panel/src/pages/PlayerDetail.jsx   avatar, hazf, masdud kardan-e taghir-e aks
  admin-panel/src/pages/Avatars.jsx  (JADID) gallery-ye hame-ye aks-ha
  admin-panel/public/emblems/*.png   (JADID) 6 neshan-e tamaddon-ha baraye namayesh dar panel

Bad az copy:
  1) backend ro restart kon (sotun-haye jadid khodkar be database ezafe mishan, chizi pak nemishe).
  2) panel ro dobare build kon:   cd admin-panel ; npm run build     (ya ba npm run dev)
  3) game ro ba Ctrl+Shift+R refresh kon.
