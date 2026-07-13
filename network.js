// ===============================
// MULTIPLAYER NETWORKING
// ===============================

// Palette the server assigns colors from (kept in sync
// with server.js so remote players render correctly
// even before their "join" message color is applied)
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

let ws = null;
let myId = null;
let hostId = null;
let isGameStarted = false;

// id -> { group: THREE.Group, target:{x,z,rotY} }
const remotePlayers = {};

// ===============================
// CONNECT
// ===============================

let reconnectAttempt = 0;
let reconnectTimer = null;

function connectToServer(){

    showConnectOverlay(
        reconnectAttempt === 0
            ? "Connecting to server..."
            : "Reconnecting..."
    );

    const protocol = (location.protocol === "https:") ? "wss" : "ws";

    ws = new WebSocket(protocol + "://" + location.host);

    // If the server is asleep (free hosting tiers do this) the
    // handshake can take a while — let the player know rather
    // than leaving them staring at a static spinner.
    const slowHint = setTimeout(()=>{
        if(ws && ws.readyState === WebSocket.CONNECTING){
            setConnectText("Still connecting \u2014 the server may be waking up, this can take up to a minute...");
        }
    }, 6000);

    ws.onopen = function(){
        clearTimeout(slowHint);
        reconnectAttempt = 0;
        setConnectText("Connected!");
        hideConnectOverlay();
        updatePlayerCount();
    };

    ws.onmessage = function(event){
        let msg;
        try{
            msg = JSON.parse(event.data);
        }catch(e){
            return;
        }
        handleServerMessage(msg);
    };

    ws.onclose = function(){

        clearTimeout(slowHint);

        // Drop everyone we knew about; we'll get a fresh
        // roster from the server once we reconnect
        for(const id in remotePlayers){
            removeRemotePlayer(id);
        }

        reconnectAttempt++;

        // Gentle backoff so a sleeping/restarting server
        // doesn't get hammered with retries, capped at 10s
        const delay = Math.min(2000 + reconnectAttempt * 1000, 10000);

        showConnectOverlay(
            "Disconnected \u2014 reconnecting in " + Math.round(delay/1000) + "s..."
        );

        clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(connectToServer, delay);

    };

    ws.onerror = function(){
        // onclose will fire right after; nothing else to do here
    };

}

// ===============================
// CONNECTING OVERLAY HELPERS
// ===============================

function showConnectOverlay(text){
    const overlay = document.getElementById("connectOverlay");
    if(overlay) overlay.classList.remove("hidden");
    setConnectText(text);
}

function hideConnectOverlay(){
    const overlay = document.getElementById("connectOverlay");
    if(overlay) overlay.classList.add("hidden");
}

function setConnectText(text){
    const el = document.getElementById("connectText");
    if(el) el.textContent = text;
}

// ===============================
// HANDLE INCOMING MESSAGES
// ===============================

function handleServerMessage(msg){

    switch(msg.type){

        case "init":

            myId = msg.id;
            hostId = msg.hostId;
            isGameStarted = msg.gameStarted;

            if(player.userData.bodyMesh){
                const assigned = new THREE.Color(msg.color);
                const dark = assigned.clone().multiplyScalar(0.55);
                player.userData.bodyMesh.material.color.copy(assigned);
                if(player.userData.backpackMesh) player.userData.backpackMesh.material.color.copy(dark);
                if(player.userData.legMaterial) player.userData.legMaterial.color.copy(dark);
            }

            player.position.x = msg.x;
            player.position.z = msg.z;

            msg.players.forEach(p=>{
                addRemotePlayer(p.id, p.color, p.x, p.z, p.rotY);
            });

            updatePlayerCount();

            if(isGameStarted && msg.layout){
                // Joining an already-running game — skip the
                // lobby and drop straight into the built map
                startGame(msg.layout);
            }else{
                showLobby();
            }

            break;

        case "gameStarted":

            startGame(msg.layout);

            break;

        case "host":

            hostId = msg.id;
            updateLobbyUI();

            break;

        case "join":

            addRemotePlayer(msg.id, msg.color, msg.x, msg.z, msg.rotY);
            updatePlayerCount();
            updateLobbyUI();

            break;

        case "move":

            updateRemotePlayer(msg.id, msg.x, msg.z, msg.rotY);

            break;

        case "leave":

            removeRemotePlayer(msg.id);
            updatePlayerCount();
            updateLobbyUI();

            break;

    }

}

// ===============================
// REMOTE PLAYER MANAGEMENT
// ===============================

function addRemotePlayer(id, color, x, z, rotY){

    if(remotePlayers[id]) return;

    const group = createCrewmate(color);

    group.position.set(x, 0, z);
    group.rotation.y = rotY || 0;

    scene.add(group);

    remotePlayers[id] = {
        group: group,
        target: { x:x, z:z, rotY: rotY || 0 }
    };

}

function updateRemotePlayer(id, x, z, rotY){

    const rp = remotePlayers[id];
    if(!rp) return;

    rp.target.x = x;
    rp.target.z = z;
    rp.target.rotY = rotY;

}

function removeRemotePlayer(id){

    const rp = remotePlayers[id];
    if(!rp) return;

    scene.remove(rp.group);
    delete remotePlayers[id];

}

// Smoothly interpolate every remote player toward
// its latest reported position (called every frame)
function updateRemotePlayers(){

    for(const id in remotePlayers){

        const rp = remotePlayers[id];

        rp.group.position.x += (rp.target.x - rp.group.position.x) * 0.2;
        rp.group.position.z += (rp.target.z - rp.group.position.z) * 0.2;

        let diff = rp.target.rotY - rp.group.rotation.y;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));

        rp.group.rotation.y += diff * 0.2;

    }

}

// ===============================
// BROADCAST LOCAL POSITION
// ===============================

let lastSent = { x:null, z:null, rotY:null };
let lastSendTime = 0;

// Called every frame; only actually sends a message a
// few times a second, and only if something moved
function sendPositionUpdate(){

    if(!ws || ws.readyState !== WebSocket.OPEN) return;

    const now = performance.now();
    if(now - lastSendTime < 50) return; // ~20 updates/sec max

    const x = player.position.x;
    const z = player.position.z;
    const rotY = player.rotation.y;

    const moved =
        lastSent.x === null ||
        Math.abs(x - lastSent.x) > 0.01 ||
        Math.abs(z - lastSent.z) > 0.01 ||
        Math.abs(rotY - lastSent.rotY) > 0.01;

    if(!moved) return;

    lastSent = { x:x, z:z, rotY:rotY };
    lastSendTime = now;

    ws.send(JSON.stringify({ type:"move", x:x, z:z, rotY:rotY }));

}

// ===============================
// LOBBY
// ===============================

function showLobby(){

    hideConnectOverlay();

    const overlay = document.getElementById("lobbyOverlay");
    if(overlay) overlay.classList.remove("hidden");

    updateLobbyUI();

}

function hideLobby(){
    const overlay = document.getElementById("lobbyOverlay");
    if(overlay) overlay.classList.add("hidden");
}

function updateLobbyUI(){

    const countEl = document.getElementById("lobbyPlayerCount");
    const startBtn = document.getElementById("startGameBtn");
    const waitingEl = document.getElementById("lobbyWaitingText");

    const count = Object.keys(remotePlayers).length + 1;

    if(countEl){
        countEl.textContent = count + " player" + (count === 1 ? "" : "s") + " in lobby";
    }

    const amHost = myId !== null && myId === hostId;

    if(startBtn) startBtn.style.display = amHost ? "block" : "none";
    if(waitingEl) waitingEl.style.display = amHost ? "none" : "block";

}

// Builds this session's map/tasks from the layout the
// server generated, then unlocks movement for everyone
function startGame(layout){

    hideConnectOverlay();
    hideLobby();

    if(!window.gameStarted){
        buildMap(layout);
        if(typeof initTasks === "function") initTasks(layout);
    }

    isGameStarted = true;
    window.gameStarted = true;

}

document.addEventListener("DOMContentLoaded", ()=>{
    const startBtn = document.getElementById("startGameBtn");
    if(startBtn){
        startBtn.addEventListener("click", ()=>{
            if(ws && ws.readyState === WebSocket.OPEN){
                ws.send(JSON.stringify({ type:"start" }));
            }
        });
    }
});

// ===============================
// UI STATUS
// ===============================

function setStatus(text){
    const el = document.getElementById("hud");
    if(el) el.textContent = text;
}

function updatePlayerCount(){
    const el = document.getElementById("hud");
    if(!el) return;
    const count = Object.keys(remotePlayers).length + 1;
    el.textContent = "Online: " + count + " player" + (count === 1 ? "" : "s");
}

// ===============================
// GO
// ===============================

connectToServer();
