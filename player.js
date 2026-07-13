// ===============================
// CREWMATE FACTORY
// (used for local player AND remote players)
// ===============================

function createCrewmate(color){

    const group = new THREE.Group();

    const bodyColor = new THREE.Color(color);
    const darkColor = bodyColor.clone().multiplyScalar(0.55);

    // BODY

    const body = new THREE.Mesh(

    new THREE.SphereGeometry(1,24,24),

    new THREE.MeshStandardMaterial({
    color:bodyColor,
    roughness:0.55,
    metalness:0.05
    })

    );

    body.scale.set(
    1,
    1.3,
    0.8
    );

    body.position.y = 0.7;

    group.add(body);

    // BACKPACK (opposite side from the visor)

    const backpack = new THREE.Mesh(

    new THREE.BoxGeometry(0.7, 0.9, 0.35),

    new THREE.MeshStandardMaterial({
    color:darkColor,
    roughness:0.6
    })

    );

    backpack.position.set(0, 0.75, 0.55);

    group.add(backpack);

    // VISOR

    const visor = new THREE.Mesh(

    new THREE.BoxGeometry(
    0.85,
    0.45,
    0.2
    ),

    new THREE.MeshStandardMaterial({
    color:0x8fe6ff,
    roughness:0.15,
    metalness:0.3,
    emissive:0x1a4a55,
    emissiveIntensity:0.4
    })

    );

    visor.position.set(
    0,
    1.0,
    -0.7
    );

    group.add(visor);

    // LEGS

    const legGeometry = new THREE.CylinderGeometry(0.22, 0.22, 0.5, 12);
    const legMaterial = new THREE.MeshStandardMaterial({ color:darkColor, roughness:0.7 });

    const legLeft = new THREE.Mesh(legGeometry, legMaterial);
    legLeft.position.set(-0.32, 0.05, 0.05);
    group.add(legLeft);

    const legRight = new THREE.Mesh(legGeometry, legMaterial);
    legRight.position.set(0.32, 0.05, 0.05);
    group.add(legRight);

    // Keep a handle to the body mesh so its color
    // can be updated later (e.g. once the server
    // assigns this player's real color)
    group.userData.bodyMesh = body;
    group.userData.backpackMesh = backpack;
    group.userData.legMaterial = legMaterial;

    return group;

}

// ===============================
// PLAYER (local, controlled by this client)
// ===============================

const player = createCrewmate(0xff2222);

scene.add(player);

player.position.set(
    0,
    0,
    -10
    );

// ===============================
// TASK OBJECTS (one per room, created
// once the server sends the map layout)
// ===============================

function createTaskMarker(x,z){

    const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(1,1,1),
        new THREE.MeshStandardMaterial({
            color:0x00ff00,
            emissive:0x0a4a0a,
            emissiveIntensity:0.5,
            roughness:0.4
        })
    );

    mesh.position.set(x,0.5,z);

    scene.add(mesh);

    return { mesh, position: mesh.position, completed:false };

}

let tasks = [];

// Called from network.js once the game actually starts,
// using the same layout every connected client received
function initTasks(layout){

    tasks = layout.slots.map(slot => createTaskMarker(slot.taskX, slot.taskZ));

}

// ===============================
// TASK DETECTION
// ===============================

let taskNearby = false;
let activeTask = null;

function checkTask(){

    // Nothing to check until the game has actually started
    // and the layout/tasks have been built
    if(!window.gameStarted) return;

    const button = document.getElementById("taskBtn");

    let nearest = null;
    let nearestDist = Infinity;

    for(const t of tasks){

        if(t.completed) continue;

        const distance = player.position.distanceTo(t.position);

        if(distance < 3 && distance < nearestDist){
            nearest = t;
            nearestDist = distance;
        }

    }

    if(nearest){
        taskNearby = true;
        activeTask = nearest;
        button.style.display = "block";
    }else{
        taskNearby = false;
        activeTask = null;
        button.style.display = "none";
    }

}
// ===============================
// VARIABLES
// ===============================

let moveX = 0;
let moveY = 0;

let yaw = 0;

const speed = 0.10;

const radius = 0.6;


// ===============================
// PLAYER UPDATE
// ===============================

function updatePlayer(){

const forwardX = Math.sin(yaw);
const forwardZ = Math.cos(yaw);

const rightX = Math.cos(yaw);
const rightZ = -Math.sin(yaw);


// Camera-relative movement

let dx =
forwardX*moveY -
rightX*moveX;

let dz =
forwardZ*moveY -
rightZ*moveX;


// Normalize so diagonal isn't faster

const len =
Math.sqrt(dx*dx + dz*dz);

if(len > 0){

dx /= len;
dz /= len;

}


const nx =
player.position.x +
dx * speed;

const nz =
player.position.z +
dz * speed;


if(!blocked(nx,player.position.z,radius))
player.position.x = nx;

if(!blocked(player.position.x,nz,radius))
player.position.z = nz;


// Smooth rotation

if(len > 0){

const target =
Math.atan2(-dx,-dz);

let diff =
target -
player.rotation.y;

diff =
Math.atan2(
Math.sin(diff),
Math.cos(diff)
);

player.rotation.y += diff * 0.15;

}


// Camera follow

// ===============================
// SMOOTH CAMERA FOLLOW
// ===============================

const targetX =
player.position.x -
Math.sin(yaw) * 6;

const targetY = 3;

const targetZ =
player.position.z -
Math.cos(yaw) * 6;

camera.position.lerp(

new THREE.Vector3(
targetX,
targetY,
targetZ
),

0.15

);

camera.lookAt(

player.position.x,
1,
player.position.z

);

}
document.getElementById("taskBtn").onclick = function(){

    if(!taskNearby || !activeTask) return;

    openTask();

};

const colors=[
"red",
"blue",
"yellow",
"purple"
];

let selectedWire=null;
let connected=0;

function shuffle(array){

for(let i=array.length-1;i>0;i--){

const j=Math.floor(Math.random()*(i+1));

[array[i],array[j]]=[array[j],array[i]];

}

}

function buildTask(){

connected=0;

selectedWire=null;

const right=document.getElementById("rightWires");

right.innerHTML="";

const random=[...colors];

shuffle(random);

random.forEach(color=>{

const div=document.createElement("div");

div.className="wire "+color;

div.dataset.color=color;

right.appendChild(div);

});


}