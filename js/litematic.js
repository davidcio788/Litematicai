function calculateBounds(blocks) {
if (blocks.length === 0) return { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 };
let minX = Infinity, minY = Infinity, minZ = Infinity;
let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
for (const b of blocks) {
if (b.x < minX) minX = b.x; if (b.y < minY) minY = b.y; if (b.z < minZ) minZ = b.z;
if (b.x > maxX) maxX = b.x; if (b.y > maxY) maxY = b.y; if (b.z > maxZ) maxZ = b.z;
}
return { minX, minY, minZ, maxX, maxY, maxZ };
}

function packBlockStates(blocks, bounds, size, blockToIndex) {
const posToIdx = new Map();
for (const b of blocks) {
const key = `${b.x - bounds.minX},${b.y - bounds.minY},${b.z - bounds.minZ}`;
posToIdx.set(key, blockToIndex.get(b.block));
}

const paletteSize = blockToIndex.size;
const bitsPerBlock = Math.max(2, Math.ceil(Math.log2(Math.max(2, paletteSize))));
const mask = (1n << BigInt(bitsPerBlock)) - 1n;

const totalBlocks = size.x * size.y * size.z;
const longCount = Math.max(1, Math.ceil((totalBlocks * bitsPerBlock) / 64));
const longs = new Array(longCount).fill(0n);

let index = 0;
for (let y = 0; y < size.y; y++) {
for (let z = 0; z < size.z; z++) {
for (let x = 0; x < size.x; x++) {
const key = `${x},${y},${z}`;
const idx = posToIdx.has(key) ? posToIdx.get(key) : 0;
const value = BigInt(idx) & mask;
const bitOffset = index * bitsPerBlock;
const longIdx = Math.floor(bitOffset / 64);
const bitInLong = bitOffset % 64;
longs[longIdx] |= value << BigInt(bitInLong);
index++;
}
}
}
return longs;
}

function generateLitematic(structure) {
const nbt = new NBTWriter();
const bounds = calculateBounds(structure.blocks);
const size = {
x: Math.max(1, bounds.maxX - bounds.minX + 1),
y: Math.max(1, bounds.maxY - bounds.minY + 1),
z: Math.max(1, bounds.maxZ - bounds.minZ + 1),
};

const paletteSet = [];
const blockToIndex = new Map();
for (const b of structure.blocks) {
if (!blockToIndex.has(b.block)) {
const idx = paletteSet.length;
paletteSet.push(b.block);
blockToIndex.set(b.block, idx);
}
}

nbt.writeByte(NBTWriter.TAG_Compound);
nbt.writeShort(0);

nbt.writeIntTag('Version', 7);
nbt.writeIntTag('SubVersion', 1);
nbt.writeStringTag('MinecraftDataVersion', '3465');
nbt.writeStringTag('Author', 'LitematicAI');
nbt.writeStringTag('Name', (structure.name || 'Generated Structure').substring(0, 256));
nbt.writeStringTag('Description', (structure.description || 'Generated with LitematicAI.net').substring(0, 256));
nbt.writeLongTag('TimeCreated', BigInt(Date.now()));
nbt.writeLongTag('TimeModified', BigInt(Date.now()));
nbt.writeIntTag('TotalBlocks', structure.blocks.length);
nbt.writeIntTag('TotalVolume', size.x * size.y * size.z);
nbt.writeIntArrayTag('EnclosingSize', [size.x, size.y, size.z]);

nbt.beginList('Regions', NBTWriter.TAG_Compound, 1);

nbt.writeByte(NBTWriter.TAG_Compound);
nbt.writeShort(0);

nbt.writeStringTag('Name', 'Region');
nbt.writeIntArrayTag('Position', [bounds.minX, bounds.minY, bounds.minZ]);
nbt.writeIntArrayTag('Size', [size.x, size.y, size.z]);

nbt.beginList('BlockStatePalette', NBTWriter.TAG_Compound, paletteSet.length);
for (const blockId of paletteSet) {
nbt.writeByte(NBTWriter.TAG_Compound);
nbt.writeShort(0);
nbt.writeStringTag('Name', blockId);
nbt.beginCompound('Properties');
nbt.endCompound();
nbt.endCompound();
}

const blockStates = packBlockStates(structure.blocks, bounds, size, blockToIndex);
nbt.writeLongArrayTag('BlockStates', blockStates);

nbt.beginList('TileEntities', NBTWriter.TAG_Compound, 0);
nbt.beginList('PendingBlockTicks', NBTWriter.TAG_Compound, 0);
nbt.beginList('PendingFluidTicks', NBTWriter.TAG_Compound, 0);

nbt.endCompound();
nbt.endCompound();

const raw = nbt.toBuffer();
return pako.gzip(raw);
}

function downloadLitematic(structure) {
const data = generateLitematic(structure);
const blob = new Blob([data], { type: 'application/octet-stream' });
const url = URL.createObjectURL(blob);
const a = document.createElement('a');
a.href = url;
const safeName = (structure.name || 'structure')
.toLowerCase()
.replace(/[^a-z0-9_-]/g, '_')
.substring(0, 64) || 'structure';
a.download = `${safeName}.litematic`;
document.body.appendChild(a);
a.click();
document.body.removeChild(a);
setTimeout(() => URL.revokeObjectURL(url), 1000);
}
