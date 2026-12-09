# HIDEOUT — Multiplayer Hide & Seek (Enhanced Prototype)

## New in this build
- Four selectable arenas: Warehouse, Haunted Manor, Abandoned School, Neon District.
- More detailed low-poly 3D characters built from articulated parts.
- Procedural walk/run animation and idle motion.
- Original procedural synth ambience and generated sound effects using Web Audio (no external music files).
- Spectator mode: when a hider is found, they are removed from play and spectate the seeker. This intentionally avoids revealing the locations of other hidden players.
- Server-controlled round phase, map selection, proximity tagging and room state.

## Run locally
1. Install Node.js 18+.
2. Extract this ZIP.
3. In this folder run:
   ```bash
   npm install
   npm start
   ```
4. Open http://localhost:3000.
5. Create a room and share the four-character code. Other players connect to the same server URL.

## Controls
- WASD / arrow keys: move
- Shift: sprint
- Click the game: capture mouse
- Mouse: camera look
- Found players automatically enter spectator mode and follow the seeker.
- Music starts only after the user clicks the Music button because browsers require a user gesture for audio.

## Multiplayer across devices
For same-Wi-Fi testing, open the host computer's LAN IP and port 3000 on other devices (allow Node.js through the firewall).
For internet play, deploy this Node.js app to a host that supports persistent WebSocket connections and use the HTTPS URL.

## Prototype limitations / next polish
Characters are custom procedural low-poly models, not motion-captured or imported production assets. The music and sound effects are synthesized at runtime. Spectators follow the seeker only for fair play. For a public competition, add stronger server-authoritative movement/collision, reconnect handling, rate limits, and mobile touch controls.
