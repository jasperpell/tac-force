import { Vector2 } from './Vector2';
import type { LineSegment } from './Raycaster';

export type Room = {
  x: number;
  y: number;
  w: number;
  h: number;
  centerX: number;
  centerY: number;
};

export type SmallCabinetData = {
  x: number;
  y: number;
  w: number;
  h: number;
  wallSide?: number;
};

export type LargeCabinetData = {
  x: number;
  y: number;
  w: number;
  h: number;
  wallSide: number;
};

export type PlayBounds = {
  x: number;
  y: number;
  w: number;
  h: number;
};

export type MapData = {
  segments: LineSegment[];
  width: number;
  height: number;
  rooms: Room[];
  spawnRoom: Room;
  playBounds: PlayBounds;
  smallCabinets: SmallCabinetData[];
  largeCabinets: LargeCabinetData[];
};

export class MapGenerator {
  static generate(width: number, height: number, tileSize: number): MapData {
    let segmentIdCounter = 0;
    const generateId = () => `seg_${segmentIdCounter++}`;

    const segments: LineSegment[] = [];
    const smallCabinets: SmallCabinetData[] = [];
    const largeCabinets: LargeCabinetData[] = [];
    
    // 1. Footprint Boundary
    const padding = 2;
    const houseX = padding;
    const houseY = padding;
    const houseW = width - padding * 2;
    const houseH = height - padding * 2;

    const doorSegments: { x1: number; y1: number; x2: number; y2: number }[] = [];
    const windowSegments: { x1: number; y1: number; x2: number; y2: number }[] = [];

    const SPAWN_SIZE = 4;
    // 0=top, 1=right, 2=bottom, 3=left — spawn anywhere along the chosen edge
    const spawnEdge = Math.floor(Math.random() * 4);
    let spawnX: number;
    let spawnY: number;
    switch (spawnEdge) {
      case 1: { // right
        const offset = Math.floor(Math.random() * (houseH - SPAWN_SIZE + 1));
        spawnX = houseX + houseW - SPAWN_SIZE;
        spawnY = houseY + offset;
        break;
      }
      case 2: { // bottom
        const offset = Math.floor(Math.random() * (houseW - SPAWN_SIZE + 1));
        spawnX = houseX + offset;
        spawnY = houseY + houseH - SPAWN_SIZE;
        break;
      }
      case 3: { // left
        const offset = Math.floor(Math.random() * (houseH - SPAWN_SIZE + 1));
        spawnX = houseX;
        spawnY = houseY + offset;
        break;
      }
      default: { // top
        const offset = Math.floor(Math.random() * (houseW - SPAWN_SIZE + 1));
        spawnX = houseX + offset;
        spawnY = houseY;
        break;
      }
    }

    const isSpawnRoomTile = (tx: number, ty: number) =>
      tx >= spawnX && tx <= spawnX + SPAWN_SIZE && ty >= spawnY && ty < spawnY + SPAWN_SIZE;

    const addSegment = (x1: number, y1: number, x2: number, y2: number, isDoor = false, isBreakable = false, isWindow = false, reverseHinge = false) => {
      const id = generateId();
      segments.push({
        p1: new Vector2(reverseHinge ? x2 * tileSize : x1 * tileSize, reverseHinge ? y2 * tileSize : y1 * tileSize),
        p2: new Vector2(reverseHinge ? x1 * tileSize : x2 * tileSize, reverseHinge ? y1 * tileSize : y2 * tileSize),
        id,
        doorId: isDoor ? id : undefined,
        isDoor,
        isBreakable,
        isWindow,
        hasHandle: isDoor
      });
    };

    const sliceWall = (isVertical: boolean, fixed: number, start: number, end: number, forceDoor = false) => {
      const length = end - start;
      if (length <= 0) return;
      const doorIndex = Math.floor(Math.random() * length) + start;
      const isDoubleDoor = length >= 2 && Math.random() < 0.25 && !forceDoor;
      
      let doorIndex2 = -1;
      if (isDoubleDoor) {
         if (doorIndex < end - 1) {
             doorIndex2 = doorIndex + 1;
         } else if (doorIndex > start) {
             doorIndex2 = doorIndex - 1;
         }
      }

      let previousWasWindow = false;
      for (let i = start; i < end; i++) {
        const isDoorway = i === doorIndex || i === doorIndex2;
        let isBreakable = true;
        let isWindow = false;

        if (isDoorway) {
          doorSegments.push(
            isVertical
              ? { x1: fixed, y1: i, x2: fixed, y2: i + 1 }
              : { x1: i, y1: fixed, x2: i + 1, y2: fixed }
          );
        }
        
        if (isDoorway && !forceDoor && !isDoubleDoor && Math.random() > 0.5) {
          // Doorless doorway (skip segment)
          previousWasWindow = false;
          continue;
        }

        const isSpawnRoomSegment = isVertical
          ? isSpawnRoomTile(fixed, i)
          : (fixed >= spawnY && fixed <= spawnY + SPAWN_SIZE && i >= spawnX && i < spawnX + SPAWN_SIZE);

        // Randomly spawn windows instead of breakable walls
        const windowChance = previousWasWindow ? 0.6 : 0.15;
        if (!isDoorway && !isSpawnRoomSegment && Math.random() < windowChance) {
          isWindow = true;
          isBreakable = false;
          windowSegments.push(
            isVertical
              ? { x1: fixed, y1: i, x2: fixed, y2: i + 1 }
              : { x1: i, y1: fixed, x2: i + 1, y2: fixed }
          );
        }

        previousWasWindow = isWindow;

        const isDoor = isDoorway;
        let reverseHinge = false;
        if (isDoubleDoor && isDoor) {
            if (i === Math.max(doorIndex, doorIndex2)) {
                reverseHinge = true;
            }
        }

        if (isVertical) {
          addSegment(fixed, i, fixed, i + 1, isDoor, isBreakable, isWindow, reverseHinge);
        } else {
          addSegment(i, fixed, i + 1, fixed, isDoor, isBreakable, isWindow, reverseHinge);
        }
      }
    };

    for (let x = houseX; x < houseX + houseW; x++) {
      addSegment(x, houseY, x + 1, houseY);
      addSegment(x, houseY + houseH, x + 1, houseY + houseH);
    }
    for (let y = houseY; y < houseY + houseH; y++) {
      addSegment(houseX, y, houseX, y + 1);
      addSegment(houseX + houseW, y, houseX + houseW, y + 1);
    }

    const roomsToSplit: Room[] = [];
    const finalRooms: Room[] = [];

    const queueRoom = (x: number, y: number, w: number, h: number) => {
      if (w <= 0 || h <= 0) return;
      roomsToSplit.push({
        x, y, w, h,
        centerX: x + w / 2,
        centerY: y + h / 2,
      });
    };

    const spawnRoom: Room = {
      x: spawnX, y: spawnY, w: SPAWN_SIZE, h: SPAWN_SIZE,
      centerX: spawnX + SPAWN_SIZE / 2, centerY: spawnY + SPAWN_SIZE / 2,
    };
    finalRooms.push(spawnRoom);

    // Pre-carve spawn room on a random edge, branching inward
    switch (spawnEdge) {
      case 1: { // right edge — branch left
        const splitX = spawnX;
        sliceWall(true, splitX, spawnY, spawnY + SPAWN_SIZE, true);
        if (spawnY > houseY) {
          sliceWall(false, spawnY, spawnX, houseX + houseW, true);
          queueRoom(spawnX, houseY, SPAWN_SIZE, spawnY - houseY);
        }
        if (spawnY + SPAWN_SIZE < houseY + houseH) {
          sliceWall(false, spawnY + SPAWN_SIZE, spawnX, houseX + houseW, true);
          queueRoom(spawnX, spawnY + SPAWN_SIZE, SPAWN_SIZE, houseY + houseH - spawnY - SPAWN_SIZE);
        }
        queueRoom(houseX, houseY, houseW - SPAWN_SIZE, houseH);
        break;
      }
      case 2: { // bottom edge — branch up
        const splitY = spawnY;
        sliceWall(false, splitY, spawnX, spawnX + SPAWN_SIZE, true);
        if (spawnX > houseX) {
          sliceWall(true, spawnX, houseY, houseY + houseH, true);
          queueRoom(houseX, houseY, spawnX - houseX, houseH);
        }
        if (spawnX + SPAWN_SIZE < houseX + houseW) {
          sliceWall(true, spawnX + SPAWN_SIZE, houseY, houseY + houseH, true);
          queueRoom(spawnX + SPAWN_SIZE, houseY, houseX + houseW - spawnX - SPAWN_SIZE, houseH);
        }
        queueRoom(spawnX, houseY, SPAWN_SIZE, houseH - SPAWN_SIZE);
        break;
      }
      case 3: { // left edge — branch right
        const splitX = spawnX + SPAWN_SIZE;
        sliceWall(true, splitX, spawnY, spawnY + SPAWN_SIZE, true);
        if (spawnY > houseY) {
          sliceWall(false, spawnY, houseX, splitX, true);
          queueRoom(houseX, houseY, splitX - houseX, spawnY - houseY);
        }
        if (spawnY + SPAWN_SIZE < houseY + houseH) {
          sliceWall(false, spawnY + SPAWN_SIZE, houseX, splitX, true);
          queueRoom(houseX, spawnY + SPAWN_SIZE, splitX - houseX, houseY + houseH - spawnY - SPAWN_SIZE);
        }
        queueRoom(splitX, houseY, houseW - SPAWN_SIZE, houseH);
        break;
      }
      default: { // top edge — branch down
        const splitY = spawnY + SPAWN_SIZE;
        sliceWall(false, splitY, spawnX, spawnX + SPAWN_SIZE, true);
        if (spawnX > houseX) {
          sliceWall(true, spawnX, houseY, houseY + houseH, true);
          queueRoom(houseX, houseY, spawnX - houseX, houseH);
        }
        if (spawnX + SPAWN_SIZE < houseX + houseW) {
          sliceWall(true, spawnX + SPAWN_SIZE, houseY, houseY + houseH, true);
          queueRoom(spawnX + SPAWN_SIZE, houseY, houseX + houseW - spawnX - SPAWN_SIZE, houseH);
        }
        queueRoom(spawnX, splitY, SPAWN_SIZE, houseH - SPAWN_SIZE);
        break;
      }
    }
    
    const minRoomSize = 4; // mathematical width/height minimum

    // 2. Recursive Slicing
    while (roomsToSplit.length > 0) {
      const room = roomsToSplit.pop()!;
      
      let canSplitH = room.h >= minRoomSize * 2;
      let canSplitV = room.w >= minRoomSize * 2;

      if (!canSplitH && !canSplitV) {
        finalRooms.push(room);
        continue;
      }

      let splitH = false;
      if (canSplitH && canSplitV) {
        if (room.w > room.h * 1.25) splitH = false;
        else if (room.h > room.w * 1.25) splitH = true;
        else splitH = Math.random() > 0.5;
      } else if (canSplitH) {
        splitH = true;
      }

      if (splitH) {
        // Horizontal wall (splits Y axis, runs left to right)
        const minSplitY = room.y + minRoomSize;
        const maxSplitY = room.y + room.h - minRoomSize;
        const splitY = Math.floor(Math.random() * (maxSplitY - minSplitY + 1)) + minSplitY;

        sliceWall(false, splitY, room.x, room.x + room.w);

        roomsToSplit.push({
          x: room.x, y: room.y, w: room.w, h: splitY - room.y,
          centerX: room.x + Math.floor(room.w / 2),
          centerY: room.y + Math.floor((splitY - room.y) / 2)
        });
        roomsToSplit.push({
          x: room.x, y: splitY, w: room.w, h: room.y + room.h - splitY,
          centerX: room.x + Math.floor(room.w / 2),
          centerY: splitY + Math.floor((room.y + room.h - splitY) / 2)
        });
      } else {
        // Vertical wall (splits X axis)
        const minSplitX = room.x + minRoomSize;
        const maxSplitX = room.x + room.w - minRoomSize;
        const splitX = Math.floor(Math.random() * (maxSplitX - minSplitX + 1)) + minSplitX;

        sliceWall(true, splitX, room.y, room.y + room.h);

        roomsToSplit.push({
          x: room.x, y: room.y, w: splitX - room.x, h: room.h,
          centerX: room.x + Math.floor((splitX - room.x) / 2),
          centerY: room.y + Math.floor(room.h / 2)
        });
        roomsToSplit.push({
          x: splitX, y: room.y, w: room.x + room.w - splitX, h: room.h,
          centerX: splitX + Math.floor((room.x + room.w - splitX) / 2),
          centerY: room.y + Math.floor(room.h / 2)
        });
      }
    }

    // 3. Add random walls and cabinets for cover inside rooms
    for (const room of finalRooms) {
      // Don't clutter the spawn room
      if (room.x === spawnRoom.x && room.y === spawnRoom.y && room.w === SPAWN_SIZE && room.h === SPAWN_SIZE) continue;
      
      if (room.w >= 4 && room.h >= 4) {
        // Add 1 to 3 random walls or cabinets
        const numObjects = Math.floor(Math.random() * 3) + 1;
        for (let i = 0; i < numObjects; i++) {
          const rand = Math.random();
          
          if (rand < 0.6) {
            // Cabinet (Small or Large)
            const isLarge = rand >= 0.3;
            
            for (let attempt = 0; attempt < 30; attempt++) {
              const wallSide = Math.floor(Math.random() * 4); // 0: Top, 1: Right, 2: Bottom, 3: Left
              const isHorizontal = (wallSide === 0 || wallSide === 2);
              const is2x1 = isLarge || Math.random() > 0.5;
              
              let wTiles = 0.5;
              let hTiles = 0.5;
              if (is2x1) {
                if (isHorizontal) { wTiles = 1; hTiles = 0.5; }
                else { wTiles = 0.5; hTiles = 1; }
              }
              
              let rx = room.x;
              let ry = room.y;
              
              if (wallSide === 0) { // Top
                rx = room.x + 1 + Math.random() * Math.max(0, room.w - 2 - wTiles);
                ry = room.y;
              } else if (wallSide === 1) { // Right
                rx = room.x + room.w - wTiles;
                ry = room.y + 1 + Math.random() * Math.max(0, room.h - 2 - hTiles);
              } else if (wallSide === 2) { // Bottom
                rx = room.x + 1 + Math.random() * Math.max(0, room.w - 2 - wTiles);
                ry = room.y + room.h - hTiles;
              } else { // Left
                rx = room.x;
                ry = room.y + 1 + Math.random() * Math.max(0, room.h - 2 - hTiles);
              }

              const cabMinX = rx;
              const cabMaxX = rx + wTiles;
              const cabMinY = ry;
              const cabMaxY = ry + hTiles;
              const eps = 1e-6;

              // Cabinets should never spawn in front of doors (both small and large)
              let overlapsDoor = false;
              for (const seg of doorSegments) {
                const sMinX = Math.min(seg.x1, seg.x2);
                const sMaxX = Math.max(seg.x1, seg.x2);
                const sMinY = Math.min(seg.y1, seg.y2);
                const sMaxY = Math.max(seg.y1, seg.y2);

                if (seg.x1 === seg.x2) { // Vertical segment
                  if (cabMinX <= seg.x1 + eps && cabMaxX >= seg.x1 - eps) {
                    if (Math.max(cabMinY, sMinY) < Math.min(cabMaxY, sMaxY) - eps) {
                      overlapsDoor = true;
                      break;
                    }
                  }
                } else if (seg.y1 === seg.y2) { // Horizontal segment
                  if (cabMinY <= seg.y1 + eps && cabMaxY >= seg.y1 - eps) {
                    if (Math.max(cabMinX, sMinX) < Math.min(cabMaxX, sMaxX) - eps) {
                      overlapsDoor = true;
                      break;
                    }
                  }
                }
              }
              if (overlapsDoor) continue;

              // Tall cabinets (Large cabinets) should never spawn in front of windows
              if (isLarge) {
                let overlapsWindow = false;
                for (const seg of windowSegments) {
                  const sMinX = Math.min(seg.x1, seg.x2);
                  const sMaxX = Math.max(seg.x1, seg.x2);
                  const sMinY = Math.min(seg.y1, seg.y2);
                  const sMaxY = Math.max(seg.y1, seg.y2);

                  if (seg.x1 === seg.x2) { // Vertical segment
                    if (cabMinX <= seg.x1 + eps && cabMaxX >= seg.x1 - eps) {
                      if (Math.max(cabMinY, sMinY) < Math.min(cabMaxY, sMaxY) - eps) {
                        overlapsWindow = true;
                        break;
                      }
                    }
                  } else if (seg.y1 === seg.y2) { // Horizontal segment
                    if (cabMinY <= seg.y1 + eps && cabMaxY >= seg.y1 - eps) {
                      if (Math.max(cabMinX, sMinX) < Math.min(cabMaxX, sMaxX) - eps) {
                        overlapsWindow = true;
                        break;
                      }
                    }
                  }
                }
                if (overlapsWindow) continue;
              }

              // Prevent spawning on top of existing cabinets in the room
              let overlapsExistingCabinet = false;
              for (const existing of [...smallCabinets, ...largeCabinets]) {
                const exMinX = existing.x / tileSize;
                const exMaxX = (existing.x + existing.w) / tileSize;
                const exMinY = existing.y / tileSize;
                const exMaxY = (existing.y + existing.h) / tileSize;

                if (Math.max(cabMinX, exMinX) < Math.min(cabMaxX, exMaxX) - eps &&
                    Math.max(cabMinY, exMinY) < Math.min(cabMaxY, exMaxY) - eps) {
                  overlapsExistingCabinet = true;
                  break;
                }
              }
              if (overlapsExistingCabinet) continue;

              if (isLarge) {
                largeCabinets.push({
                  x: rx * tileSize,
                  y: ry * tileSize,
                  w: wTiles * tileSize,
                  h: hTiles * tileSize,
                  wallSide: wallSide
                });
              } else {
                smallCabinets.push({
                  x: rx * tileSize,
                  y: ry * tileSize,
                  w: wTiles * tileSize,
                  h: hTiles * tileSize,
                  wallSide: wallSide
                });
              }
              break;
            }
          } else {
            // Wall cover attached to edges
            const wallSide = Math.floor(Math.random() * 4);
            if (wallSide === 0) {
              // Top wall, extend down
              const rx = room.x + 1 + Math.floor(Math.random() * (room.w - 2));
              addSegment(rx, room.y, rx, room.y + 1, false, true);
            } else if (wallSide === 1) {
              // Right wall, extend left
              const ry = room.y + 1 + Math.floor(Math.random() * (room.h - 2));
              addSegment(room.x + room.w - 1, ry, room.x + room.w, ry, false, true);
            } else if (wallSide === 2) {
              // Bottom wall, extend up
              const rx = room.x + 1 + Math.floor(Math.random() * (room.w - 2));
              addSegment(rx, room.y + room.h - 1, rx, room.y + room.h, false, true);
            } else {
              // Left wall, extend right
              const ry = room.y + 1 + Math.floor(Math.random() * (room.h - 2));
              addSegment(room.x, ry, room.x + 1, ry, false, true);
            }
          }
        }
      }
    }

    return {
      segments,
      width,
      height,
      rooms: finalRooms,
      spawnRoom,
      playBounds: { x: houseX, y: houseY, w: houseW, h: houseH },
      smallCabinets,
      largeCabinets,
    };
  }
}

