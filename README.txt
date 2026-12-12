Hame-ye file-ha ro roo-ye proje copy kon (hamoon masir-ha; jaygozin file-haye ghabli mishan).
Agar file-haye server-et az nosekhe-ye ghabli jelo oftade, changes.patch hamin taghirat ro be sorat-e patch dare.

1) NIRU-HA AZ KOH RAD NEMISHAN
   runtime/MarchPath.js        (JADID) masir-yab: niru dor-e koh-ha mighare (server va bazi ke yek masir ro bebinan)
   backend/src/spawn.js        router az naghshe-ye baked; ghale/ordogah faghat dar lay-e biruni (shoa' >= 150)
   backend/src/world.js        zaman-e hamle = tool-e masir-e vaghe'i; agar rah nabood: 409 no_road
   backend/src/pvp.js         hamle be ghale: baresi-ye rah ghabl-az kharj-e niru
   backend/src/social/rally.js rally: baresi-ye rah dar sakht va dar harekat
   backend/test/marchpath.test.js (JADID) 5 test
   game.html                   niru-ha/ascout rooye masir-e dor-e koh harekat mikonan; zaman-e hamle dar sheet-e ordogah ham

2) ABR ROO-YE LAY-E DAKHELI
   runtime/FogLayer.js         (JADID) abr-ha (public/assets/clouds/cloud_0..2.png) rooye lay-e miani va markazi
   backend/src/social/season.js   LAYER_OPENS: lay-e miani rooz-e 15, halge-ye markazi rooz-e 23 (az taghvim)
   backend/src/social/conquest.js conquest.layers dar status
   game.html                   abr + ba lames-e abr hichi entekhab nemishe; vaghti gate baz she abr mire

3) POWER
   runtime/power.js            (JADID) formul: sakhteman (level) + niru (hamoon unitPower-e nabard)
   backend/src/economy.js      view() hala power ham mide
   game.html                   chip-e power zir-e nav-e bala + sheet-e joziyat
Bad az copy: backend ro restart kon, game ro ba Ctrl+Shift+R refresh kon. Nemishe lazem-e map ro dobare bake koni.
