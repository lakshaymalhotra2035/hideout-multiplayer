const express = require("express");
const http = require("http");
const { WebSocketServer } = require("ws");
const crypto = require("crypto");

const app = express();
app.use(express.static("public"));
app.get("/health", (_, res) => res.json({ ok: true }));
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

const rooms = new Map();
const MAX_PLAYERS = 8;
const MIN_PLAYERS = 2;
const MAPS = ["warehouse", "haunted", "school", "cybercity"];

function code() { return Math.random().toString(36).slice(2, 6).toUpperCase(); }
function send(ws, type, data={}) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ type, ...data }));
}
function broadcast(room, type, data={}) {
  const msg = JSON.stringify({ type, ...data });
  for (const p of room.players.values()) if (p.ws.readyState === p.ws.OPEN) p.ws.send(msg);
}
function publicPlayers(room) {
  return [...room.players.values()].map(p => ({
    id:p.id, name:p.name, x:p.x, z:p.z, yaw:p.yaw,
    role:p.role, found:p.found, ready:p.ready
  }));
}
function state(room) {
  return { code:room.code, phase:room.phase, timer:room.timer, seekerId:room.seekerId,
    players:publicPlayers(room), hostId:room.hostId, map:room.map };
}
function newRoom() {
  let c; do { c=code(); } while (rooms.has(c));
  const r={code:c, players:new Map(), phase:"lobby", timer:0, seekerId:null, interval:null, hostId:null, map:"warehouse", lastPositionsBroadcast:0};
  rooms.set(c,r); return r;
}
function endRound(room, message) {
  room.phase="ended"; clearInterval(room.interval); room.interval=null;
  broadcast(room,"roundEnd",{message, players:publicPlayers(room), phase:room.phase});
}
function startRound(room, requestedMap) {
  if (room.players.size < MIN_PLAYERS) return;
  const arr=[...room.players.values()];
  const seeker=arr[Math.floor(Math.random()*arr.length)];
  room.seekerId=seeker.id;
  room.map=MAPS.includes(requestedMap)?requestedMap:room.map;
  room.phase="hiding"; room.timer=20;
  for (const p of arr) {
    p.role=p.id===seeker.id?"seeker":"hider"; p.found=false; p.ready=false;
    p.x=(Math.random()-.5)*24; p.z=(Math.random()-.5)*24; p.yaw=0;
  }
  broadcast(room,"state",state(room));
  clearInterval(room.interval);
  room.interval=setInterval(()=>{
    if (room.phase==="hiding" && room.timer<=1) {
      room.phase="seeking"; room.timer=120; broadcast(room,"state",state(room)); return;
    }
    if (room.phase==="seeking" && [...room.players.values()].filter(p=>p.role==="hider"&&!p.found).length===0) {
      endRound(room,"The seeker found everyone! The seeker wins."); return;
    }
    if (room.timer>0) room.timer--;
    if (room.phase==="seeking" && room.timer===0) { endRound(room,"Time is up! The remaining hiders win."); return; }
    broadcast(room,"tick",{phase:room.phase,timer:room.timer,players:publicPlayers(room),map:room.map});
  },1000);
}
wss.on("connection", ws=>{
  let room=null, player=null;
  ws.on("message", raw=>{
    let m; try { m=JSON.parse(raw); } catch { return; }
    if (m.type==="create" || m.type==="join") {
      if (room) return;
      if (m.type==="create") room=newRoom();
      else room=rooms.get(String(m.code||"").toUpperCase());
      if (!room) return send(ws,"error",{message:"Room not found. Check the code."});
      if (room.phase!=="lobby" && room.phase!=="ended") return send(ws,"error",{message:"That round is already in progress."});
      if (room.players.size>=MAX_PLAYERS) return send(ws,"error",{message:"Room is full (8 players maximum)."});
      player={id:crypto.randomUUID(),name:String(m.name||"Player").replace(/[<>]/g,"").slice(0,16),x:0,z:0,yaw:0,role:"",found:false,ready:false,ws};
      room.players.set(player.id,player); if (!room.hostId) room.hostId=player.id;
      send(ws,"joined",{id:player.id,code:room.code,hostId:room.hostId});
      broadcast(room,"state",state(room)); return;
    }
    if (!room||!player) return;
    if (m.type==="start" && player.id===room.hostId) {
      if (room.phase==="lobby"||room.phase==="ended") startRound(room,m.map);
    } else if (m.type==="move" && room.phase!=="lobby" && room.phase!=="ended" && !player.found) {
      const x=Number(m.x),z=Number(m.z),yaw=Number(m.yaw);
      if ([x,z,yaw].every(Number.isFinite) && Math.abs(x)<=34 && Math.abs(z)<=34) {
        player.x=x; player.z=z; player.yaw=yaw;
        if (room.phase==="seeking" && player.role==="seeker") {
          for (const h of room.players.values()) {
            if (h.role==="hider"&&!h.found && Math.hypot(h.x-player.x,h.z-player.z)<1.8) {
              h.found=true; broadcast(room,"found",{id:h.id,name:h.name});
            }
          }
        }
        const now=Date.now();
        if (now-room.lastPositionsBroadcast>=80) {
          room.lastPositionsBroadcast=now;
          broadcast(room,"positions",{players:publicPlayers(room)});
        }
      }
    } else if (m.type==="restart" && player.id===room.hostId) {
      clearInterval(room.interval); room.interval=null;
      room.phase="lobby"; room.timer=0; room.seekerId=null;
      for (const p of room.players.values()) { p.role=""; p.found=false; p.x=0; p.z=0; }
      broadcast(room,"state",state(room));
    }
  });
  ws.on("close",()=>{
    if (!room||!player) return;
    room.players.delete(player.id);
    if (room.hostId===player.id) room.hostId=room.players.keys().next().value||null;
    if (room.players.size===0) { clearInterval(room.interval); rooms.delete(room.code); }
    else {
      if (room.seekerId===player.id && room.phase==="seeking") endRound(room,"The seeker disconnected. Round ended.");
      else {
        if (room.phase==="seeking" && [...room.players.values()].filter(p=>p.role==="hider"&&!p.found).length===0) endRound(room,"The seeker found everyone! The seeker wins.");
        else broadcast(room,"state",state(room));
      }
    }
  });
});
const PORT=process.env.PORT||3000;
server.listen(PORT,()=>console.log(`HIDEOUT running on http://localhost:${PORT}`));
