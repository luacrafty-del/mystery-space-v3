// ===============================
// SPACE MYSTERY - MULTIPLAYER SERVER
// ===============================
//
// Serves the game's static files AND relays every
// player's position/rotation to every other connected
// player over a single WebSocket connection.
//
// Run with:  npm install   then   npm start

const http = require("http");
const fs = require("fs");
const path = require("path");
const WebSocket = require("ws");

const PORT = process.env.PORT || 8080;

const MIME = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".css": "text/css",
    ".json": "application/json"
};

// ===============================
// STATIC FILE SERVER
// ===============================

const server = http.createServer((req, res) => {

    let filePath = req.url === "/" ? "/index.html" : req.url;
    filePath = path.join(__dirname, decodeURIComponent(filePath.split("?")[0]));

    // Basic guard against escaping the game directory
    if(!filePath.startsWith(__dirname)){
        res.writeHead(403);
        res.end("Forbidden");
        return;
    }

    fs.readFile(filePath, (err, data) => {

        if(err){
            res.writeHead(404);
            res.end("Not found");
            return;
        }

        const ext = path.extname(filePath);
        res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
        res.end(data);

    });

});

// ===============================
// WEBSOCKET RELAY
// ===============================

const wss = new WebSocket.Server({ server });

const PLAYER_COLORS = [
    0xff2222, // red
    0x2266ff, // blue
    0xffe066, // yellow
    0x35c14d, // green
    0xff8cd9, // pink
    0xff8c1a, // orange
    0x1ae5e5, // cyan
    0x9b30ff  // purple
];

// ===============================
// MAP LAYOUT GENERATION
// ===============================
// Four fixed quadrant "slots" around a central corridor.
// Each new game randomly assigns a room theme, a door
// position, and a task spot to each slot, so every
// playthrough has a different-feeling facility while the
// underlying corridor/collision shape stays consistent.

const ROOM_THEMES = [
    { name:"Storage",    color:0x2f5d4f },
    { name:"Cafeteria",  color:0x5d4a2f },
    { name:"Electrical", color:0x2f4a5d },
    { name:"Admin",      color:0x5d2f3a },
    { name:"Reactor",    color:0x4a2f5d },
    { name:"Medbay",     color:0x2f5d5d }
];

function shuffleArray(arr){
    for(let i = arr.length - 1; i > 0; i--){
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

function generateLayout(){

    const chosenThemes = shuffleArray([...ROOM_THEMES]).slice(0, 4);
    const slotIds = ["topLeft", "topRight", "bottomLeft", "bottomRight"];

    const slots = slotIds.map((id, i) => {

        const theme = chosenThemes[i];
        const isTop = id.startsWith("top");
        const isLeft = id.endsWith("Left");

        // Door position along the shared corridor wall
        const doorMagnitude = 5 + Math.random() * 9; // 5..14
        const doorCenter = isTop ? doorMagnitude : -doorMagnitude;

        // Task marker somewhere well inside the room, away from walls
        const taskXMagnitude = 6 + Math.random() * 13; // 6..19
        const taskZMagnitude = 6 + Math.random() * 7;  // 6..13

        return {
            id,
            theme: theme.name,
            color: theme.color,
            doorCenter,
            taskX: isLeft ? -taskXMagnitude : taskXMagnitude,
            taskZ: isTop ? taskZMagnitude : -taskZMagnitude
        };

    });

    return { slots };

}

// ===============================
// LOBBY / GAME STATE
// ===============================

let hostId = null;
let gameStarted = false;
let currentLayout = null;

// id -> { ws, color, x, z, rotY }
const players = new Map();
let nextId = 1;

function pickColor(){

    const used = new Set([...players.values()].map(p => p.color));

    for(const c of PLAYER_COLORS){
        if(!used.has(c)) return c;
    }

    // Everyone's out of unique colors — just pick one at random
    return PLAYER_COLORS[Math.floor(Math.random() * PLAYER_COLORS.length)];

}

function broadcast(msg, exceptId){

    const data = JSON.stringify(msg);

    for(const [id, p] of players){
        if(id === exceptId) continue;
        if(p.ws.readyState === WebSocket.OPEN) p.ws.send(data);
    }

}

wss.on("connection", (ws) => {

    const id = nextId++;
    const color = pickColor();

    // Spread new spawns out a little so players don't
    // all land in exactly the same spot
    const spawnX = (Math.random() - 0.5) * 4;
    const spawnZ = -10 + (Math.random() - 0.5) * 4;

    players.set(id, { ws, color, x: spawnX, z: spawnZ, rotY: 0 });

    // First player to connect (or first remaining after a
    // host leaves) runs the lobby and can start the game
    if(hostId === null){
        hostId = id;
    }

    // Tell the new player who they are, and who's already here
    ws.send(JSON.stringify({
        type: "init",
        id: id,
        color: color,
        x: spawnX,
        z: spawnZ,
        hostId: hostId,
        gameStarted: gameStarted,
        layout: currentLayout,
        players: [...players.entries()]
            .filter(([pid]) => pid !== id)
            .map(([pid, p]) => ({ id: pid, color: p.color, x: p.x, z: p.z, rotY: p.rotY }))
    }));

    // Tell everyone else about the new player
    broadcast({
        type: "join",
        id: id,
        color: color,
        x: spawnX,
        z: spawnZ,
        rotY: 0
    }, id);

    console.log(`Player ${id} joined (${players.size} online)`);

    ws.on("message", (raw) => {

        let msg;
        try{
            msg = JSON.parse(raw);
        }catch(e){
            return;
        }

        if(msg.type === "move"){

            const p = players.get(id);
            if(!p) return;

            p.x = msg.x;
            p.z = msg.z;
            p.rotY = msg.rotY;

            broadcast({ type: "move", id: id, x: msg.x, z: msg.z, rotY: msg.rotY }, id);

        }

        if(msg.type === "start"){

            // Only the host can start, and only once
            if(id !== hostId || gameStarted) return;

            gameStarted = true;
            currentLayout = generateLayout();

            broadcast({ type: "gameStarted", layout: currentLayout });

        }

    });

    ws.on("close", () => {

        players.delete(id);
        broadcast({ type: "leave", id: id });

        if(id === hostId){

            const remainingIds = [...players.keys()];
            hostId = remainingIds.length ? remainingIds[0] : null;

            if(hostId !== null){
                broadcast({ type: "host", id: hostId });
            }else{
                // Everyone left — reset so the next connecting
                // player starts a fresh lobby/game
                gameStarted = false;
                currentLayout = null;
            }

        }

        console.log(`Player ${id} left (${players.size} online)`);

    });

});

server.listen(PORT, () => {
    console.log(`Space Mystery multiplayer server running at http://localhost:${PORT}`);
});
