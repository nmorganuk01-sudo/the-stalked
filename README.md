# The Stalked

Multiplayer VR hide-and-seek horror. It runs in a headset's browser (WebXR), so there is nothing to install on the headset.

## Start it

1. Install Node.js 18 or newer from https://nodejs.org on a computer.
2. Double-click `start.bat` (Windows) or run `sh start.sh` (Mac or Linux). The first start downloads three small packages.
3. The window prints two addresses:
   - `http://localhost:3000` for that computer
   - `https://<your computer's address>:3443` for headsets and other computers on the same Wi-Fi
4. In the headset, open the browser and type the **https** address. It warns about the certificate the first time: choose Advanced, then Proceed.
5. Press **Enter the forest** and allow the microphone.

If the headset can't connect, let Node.js through the computer's firewall on private networks.

A round needs at least 2 players. To try it alone, open two browser windows on one computer: `http://localhost:3000` and `http://localhost:3000/?p=2`.

## Controls

| | VR | Mouse and keyboard (for testing) |
|---|---|---|
| Move | Left stick | W A S D |
| Run | Survivors: swing your arms, faster swings run faster. Monsters, or anyone in seated mode: click left stick | Shift |
| Turn | Right stick | Mouse |
| Crouch | Really crouch, or B / click right stick | C |
| Jump | A | Space |
| Climb | Grip the trunk and pull, hand over hand | Hold E up, Q down, Space to drop |
| Attack (monster) | Swing your arm, or trigger | Click |
| Shapeshift (Wendigo) | Y | T |
| Pause | X (Y also works unless you are the Wendigo) | P or Esc |
| Make a noise without a mic | | V |
| Mute your mic | Pause menu | M |

Only thick trees with stubs on the trunk can be climbed. You can stay up for about 45 seconds before your grip goes. The Stalker reaches 3.7 m up and the Reaper 4.4 m. The Wendigo climbs after you.

## How it plays now

- **Fog.** Survivors see 5 m. Monsters see 4 m. Change `FOG` in `shared/world.js`.
- **Losing limbs.** The first two hits each tear off a limb and the third kills. The monster takes an arm by default, or a leg if it looks down. With an arm gone you can't climb. One leg slows you to 60%, none to 33%. You bleed, and the trail can be followed. After a hit you get 2.5 seconds before the next one can land. Change `HITS` in `shared/world.js`.
- **The Wendigo** can take the look and name of a survivor. Changing takes 2.6 seconds and it can't move or attack while it does. In disguise it runs at human speed and can't attack. It has to wait 4 seconds between changes.
- **Speeds.** Survivors top out at 4.7 m/s. Stalker 5.3, Wendigo 5.5, Reaper 6.1.
- The bodies hanging from trees and lying in the forest are scenery. They are in the same place for everyone.

Anyone who owned the Crawler or the Wraith now owns the Wendigo or the Reaper.

## Dread Coins

| | DC |
|---|---|
| Daily reward | 100 |
| Finishing a round | 25 |
| Surviving | +150 |
| Each catch, as the monster | +75 |
| Catching everyone | +100 |

The amounts are in `PAY` at the top of `server.js`. Monster prices and speeds are in `shared/world.js`.

## Put it online

Upload the folder to any host that runs Node.js and supports WebSockets. The host sets `PORT` and adds https itself.

| Setting | Default | What it does |
|---|---|---|
| `DATA_DIR` | `data` | Where accounts and coins are saved. Use a disk that survives restarts |
| `ROUND_SECS` | 600 | Round length |
| `HIDE_SECS` | 30 | Hiding time |
| `MAX_PLAYERS` | 10 | Players per lobby |
| `ICE_SERVERS` | public STUN | JSON list of WebRTC servers. Add a TURN server, or voice will fail for some home networks |

Accounts are tied to the browser that created them. There is no password login yet, so clearing browser data loses the account.

Voice connects players directly to each other, so they can learn each other's IP addresses. Players can mute each other in the lobby, but there is no reporting, banning or chat moderation. Add those before opening public lobbies to strangers.

## Files

- `server.js` lobbies, matchmaking, round rules, voice detection, coins, anti-cheat
- `shared/world.js` forest layout and collisions, used by the server and every player
- `public/main.js` movement, VR input, menus, networking
- `public/forest.js` trees, textures, cabins, caves
- `public/avatars.js` survivors and monsters
- `public/models/` body shapes and skin textures
- `public/gore.js` blood, guts, torn limbs and the bodies in the forest
- `public/audio.js`, `public/voice.js`, `public/ui.js` sound, proximity voice, menu panels
- `test/smoke.js` rule tests, run with `npm test`

## Credits

The bodies are built from the MakeHuman base mesh, released under CC0 (public domain).
