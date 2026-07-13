// ===============================
// MAP
// ===============================
// Facility layout: a plus-shaped central corridor with
// four room "slots" around it. Which theme/color goes in
// each slot, where its doorway sits, and where its task
// spawns are all decided by the server (see server.js
// generateLayout) so every game looks different, but
// every connected player sees the SAME layout.

const walls = [];

const OUTER_X = 22;
const OUTER_Z = 16;

// Fixed geometry per slot — only the door position and
// room color/theme change between games, not the shape.
const SLOT_GEOMETRY = {
    topLeft:     { wallX:-3, zMin: 3, zMax: OUTER_Z, centerX:-12.5, centerZ: 9.5 },
    topRight:    { wallX: 3, zMin: 3, zMax: OUTER_Z, centerX: 12.5, centerZ: 9.5 },
    bottomLeft:  { wallX:-3, zMin:-OUTER_Z, zMax:-3, centerX:-12.5, centerZ:-9.5 },
    bottomRight: { wallX: 3, zMin:-OUTER_Z, zMax:-3, centerX: 12.5, centerZ:-9.5 }
};

const ROOM_W = 19;
const ROOM_D = 13;
const WALL_HEIGHT = 4;
const CEILING_Y = WALL_HEIGHT + 0.3;

// ===============================
// CREATE WALL
// ===============================

function createWall(x, z, w, d){

    const wall = new THREE.Mesh(
        new THREE.BoxGeometry(w, WALL_HEIGHT, d),
        new THREE.MeshStandardMaterial({
            color: 0x3a3f4a,
            roughness: 0.85
        })
    );

    wall.position.set(x, WALL_HEIGHT / 2, z);

    scene.add(wall);

    walls.push({
        minX: x - w / 2,
        maxX: x + w / 2,
        minZ: z - d / 2,
        maxZ: z + d / 2
    });

}

// ===============================
// FLOOR PATCH (visual only)
// ===============================

function paintFloor(x, z, w, d, color){

    const patch = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.02, d),
        new THREE.MeshStandardMaterial({ color, roughness: 0.9 })
    );

    patch.position.set(x, -0.89, z);

    scene.add(patch);

}

// ===============================
// CEILING LIGHT (visual panel + real light)
// ===============================

function addCeilingLight(x, z, intensity){

    const panel = new THREE.Mesh(
        new THREE.BoxGeometry(3, 0.15, 3),
        new THREE.MeshStandardMaterial({
            color: 0xfff6dd,
            emissive: 0xfff6dd,
            emissiveIntensity: 1.4,
            roughness: 0.6
        })
    );

    panel.position.set(x, CEILING_Y - 0.2, z);

    scene.add(panel);

    const light = new THREE.PointLight(0xfff2cf, intensity, 22, 2);
    light.position.set(x, CEILING_Y - 0.6, z);

    scene.add(light);

}

// ===============================
// BUILD MAP FROM SERVER LAYOUT
// ===============================

function buildMap(layout){

    // FLOOR

    const floor = new THREE.Mesh(
        new THREE.BoxGeometry(OUTER_X * 2, 0.2, OUTER_Z * 2),
        new THREE.MeshStandardMaterial({ color: 0x4b4f57, roughness: 0.95 })
    );

    floor.position.y = -1;

    scene.add(floor);

    // ROOF (keeps the facility from feeling like an open box;
    // ceiling lights below keep it from reading as "dark")

    const roof = new THREE.Mesh(
        new THREE.BoxGeometry(OUTER_X * 2, 0.3, OUTER_Z * 2),
        new THREE.MeshStandardMaterial({ color: 0x9aa3b0, roughness: 0.8 })
    );

    roof.position.y = CEILING_Y;

    scene.add(roof);

    // CORRIDOR FLOOR + LIGHT

    paintFloor(0, 0, 6, OUTER_Z * 2, 0x62697a);
    paintFloor(0, 0, OUTER_X * 2, 6, 0x62697a);

    addCeilingLight(0, 0, 1.6);
    addCeilingLight(0, OUTER_Z * 0.55, 1.3);
    addCeilingLight(0, -OUTER_Z * 0.55, 1.3);

    // OUTER WALLS

    createWall(0, OUTER_Z, OUTER_X * 2, 0.5);
    createWall(0, -OUTER_Z, OUTER_X * 2, 0.5);
    createWall(-OUTER_X, 0, 0.5, OUTER_Z * 2);
    createWall(OUTER_X, 0, 0.5, OUTER_Z * 2);

    // ROOMS: color, doorway, and ceiling light per slot

    for(const slot of layout.slots){

        const geo = SLOT_GEOMETRY[slot.id];

        paintFloor(geo.centerX, geo.centerZ, ROOM_W, ROOM_D, slot.color);
        addCeilingLight(geo.centerX, geo.centerZ, 1.7);

        // Divider wall with a doorway gap centered on doorCenter
        const doorHalf = 2;
        const gapStart = slot.doorCenter - doorHalf;
        const gapEnd = slot.doorCenter + doorHalf;

        if(gapStart > geo.zMin){
            createWall(geo.wallX, (geo.zMin + gapStart) / 2, 0.5, gapStart - geo.zMin);
        }

        if(gapEnd < geo.zMax){
            createWall(geo.wallX, (gapEnd + geo.zMax) / 2, 0.5, geo.zMax - gapEnd);
        }

    }

}

// ===============================
// COLLISION
// ===============================

function blocked(x, z, radius){

    for(const wall of walls){

        if(
            x + radius > wall.minX &&
            x - radius < wall.maxX &&
            z + radius > wall.minZ &&
            z - radius < wall.maxZ
        ){
            return true;
        }

    }

    return false;

}
