class StructureViewer {
constructor(canvas) {
this.canvas = canvas;
this.scene = null; this.camera = null; this.renderer = null; this.controls = null;
this.raycaster = new THREE.Raycaster();
this.mouse = new THREE.Vector2();
this.structureGroup = new THREE.Group();
this.blockMeshes = new Map();
this.instanceToBlock = new Map();
this.selectedPositions = new Set();
this.tool = 'select';
this.currentBlock = 'minecraft:stone';
this.isMouseDown = false; this.dragStart = null; this.isDragging = false;
this.lastTime = performance.now(); this.frameCount = 0; this.fps = 60;
this.showGrid = true; this.showAxes = true; this.wireframe = false;
this.gridHelper = null; this.axesHelper = null;
this.selectionHelpers = new Map();
this.textureCache = new Map();
this.materialCache = new Map();
this.geometry = null;
this.pendingTextures = 0; this.loadedTextures = 0;
this.callbacks = {};
this.init();
}

init() {
this.scene = new THREE.Scene();
this.scene.background = new THREE.Color(0x0f172a);
this.scene.fog = new THREE.Fog(0x0f172a, 80, 300);
const aspect = this.canvas.clientWidth / this.canvas.clientHeight;
this.camera = new THREE.PerspectiveCamera(50, aspect, 0.1, 1000);
this.camera.position.set(30, 30, 30);

this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true });
this.renderer.setSize(this.canvas.clientWidth, this.canvas.clientHeight, false);
this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

this.scene.add(new THREE.AmbientLight(0xffffff, 0.6));
const dl = new THREE.DirectionalLight(0xffffff, 0.9);
dl.position.set(40, 60, 30);
this.scene.add(dl);
const dl2 = new THREE.DirectionalLight(0x88aaff, 0.4);
dl2.position.set(-30, 20, -30);
this.scene.add(dl2);
const dl3 = new THREE.DirectionalLight(0xffddaa, 0.3);
dl3.position.set(0, -30, 0);
this.scene.add(dl3);

this.controls = new THREE.OrbitControls(this.camera, this.canvas);
this.controls.enableDamping = true;
this.controls.dampingFactor = 0.08;
this.controls.minDistance = 2;
this.controls.maxDistance = 300;
this.controls.target.set(0, 0, 0);

this.gridHelper = new THREE.GridHelper(60, 60, 0x0a7ea4, 0x1e293b);
this.gridHelper.material.opacity = 0.4;
this.gridHelper.material.transparent = true;
this.scene.add(this.gridHelper);

this.axesHelper = new THREE.AxesHelper(10);
this.scene.add(this.axesHelper);

this.scene.add(this.structureGroup);

this.geometry = new THREE.BoxGeometry(1, 1, 1);

this.canvas.addEventListener('mousedown', (e) => this.onMouseDown(e));
this.canvas.addEventListener('mouseup', (e) => this.onMouseUp(e));
this.canvas.addEventListener('mousemove', (e) => this.onMouseMove(e));
this.canvas.addEventListener('click', (e) => this.onClick(e));
this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

const ro = new ResizeObserver(() => this.onResize());
ro.observe(this.canvas);

window.addEventListener('keydown', (e) => {
if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
if (e.key === 'v' || e.key === 'V') this.setTool('select');
else if (e.key === 'd' || e.key === 'D') this.setTool('delete');
else if (e.key === 'p' || e.key === 'P') this.setTool('paint');
else if (e.key === 'Escape') this.clearSelection();
});

this.animate();
}

setCallbacks(cb) { Object.assign(this.callbacks, cb); }

onResize() {
const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
if (w === 0 || h === 0) return;
this.camera.aspect = w / h;
this.camera.updateProjectionMatrix();
this.renderer.setSize(w, h, false);
}

loadTexture(blockId) {
if (this.textureCache.has(blockId)) return this.textureCache.get(blockId);
const block = getBlock(blockId);
if (!block || !block.image) return null;
const cached = { texture: null, loading: true, color: block.color || '#7f7f7f' };
this.textureCache.set(blockId, cached);
this.pendingTextures++;
const img = new Image();
img.crossOrigin = 'anonymous';
img.onload = () => {
const canvas = document.createElement('canvas');
canvas.width = 16; canvas.height = 16;
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = false;
ctx.drawImage(img, 0, 0, 16, 16);
const tex = new THREE.CanvasTexture(canvas);
tex.magFilter = THREE.NearestFilter;
tex.minFilter = THREE.NearestFilter;
tex.generateMipmaps = false;
cached.texture = tex;
cached.loading = false;
this.loadedTextures++;
const mat = this.materialCache.get(blockId);
if (mat) { mat.map = tex; mat.needsUpdate = true; }
this.updateTextureStats();
};
img.onerror = () => { cached.loading = false; this.loadedTextures++; this.updateTextureStats(); };
img.src = block.image;
return cached;
}

updateTextureStats() {
const el = document.getElementById('stat-textures');
if (el) el.textContent = `${this.loadedTextures}/${this.pendingTextures}`;
}

getMaterialForBlock(blockId) {
if (this.materialCache.has(blockId)) return this.materialCache.get(blockId);
const block = getBlock(blockId);
const cached = this.loadTexture(blockId);
let material;
if (cached && cached.texture) {
material = new THREE.MeshLambertMaterial({
map: cached.texture,
transparent: !!(block && block.transparent),
opacity: block && block.transparent ? 0.9 : 1.0,
wireframe: this.wireframe,
side: THREE.FrontSide,
});
} else {
let color = 0x7f7f7f;
if (block && block.color) color = new THREE.Color(block.color);
material = new THREE.MeshLambertMaterial({
color: color,
transparent: !!(block && block.transparent),
opacity: block && block.transparent ? 0.9 : 1.0,
wireframe: this.wireframe,
});
}
this.materialCache.set(blockId, material);
return material;
}

loadStructure(structure) {
this.clearStructure();
this.selectedPositions.clear();
this.updateSelectionHelpers();
this.pendingTextures = 0; this.loadedTextures = 0;
this.updateTextureStats();

if (!structure || !structure.blocks || structure.blocks.length === 0) {
this.centerView();
if (this.callbacks.onSelectionChange) this.callbacks.onSelectionChange();
return;
}

const blocksByType = new Map();
for (const block of structure.blocks) {
if (!blocksByType.has(block.block)) blocksByType.set(block.block, []);
blocksByType.get(block.block).push(block);
}

const matrix = new THREE.Matrix4();
let instanceCounter = 0;

for (const [blockId, blocks] of blocksByType.entries()) {
const material = this.getMaterialForBlock(blockId);
const mesh = new THREE.InstancedMesh(this.geometry, material, blocks.length);
const localToGlobal = new Array(blocks.length);

blocks.forEach((b, i) => {
matrix.setPosition(b.x + 0.5, b.y + 0.5, b.z + 0.5);
mesh.setMatrixAt(i, matrix);
b._globalId = instanceCounter;
b._blockId = blockId;
b._localId = i;
this.instanceToBlock.set(instanceCounter, b);
localToGlobal[i] = instanceCounter;
instanceCounter++;
});

mesh.instanceMatrix.needsUpdate = true;
mesh.userData.blockId = blockId;
mesh.userData.localToGlobal = localToGlobal;
this.blockMeshes.set(blockId, mesh);
this.structureGroup.add(mesh);
}

this.centerView();
this.updateTextureStats();
if (this.callbacks.onStructureLoaded) this.callbacks.onStructureLoaded(structure);
if (this.callbacks.onSelectionChange) this.callbacks.onSelectionChange();
}

clearStructure() {
for (const mesh of this.blockMeshes.values()) {
this.structureGroup.remove(mesh);
if (mesh.material) mesh.material.dispose();
}
this.blockMeshes.clear();
this.instanceToBlock.clear();
for (const helper of this.selectionHelpers.values()) {
this.structureGroup.remove(helper);
helper.geometry.dispose();
helper.material.dispose();
}
this.selectionHelpers.clear();
}

centerView() {
const box = new THREE.Box3();
if (this.structureGroup.children.length > 0) {
box.setFromObject(this.structureGroup);
} else {
box.min.set(-5, 0, -5); box.max.set(5, 5, 5);
}
const center = box.getCenter(new THREE.Vector3());
const size = box.getSize(new THREE.Vector3());
const maxDim = Math.max(size.x, size.y, size.z, 1);
const dist = maxDim * 2 + 10;
this.controls.target.copy(center);
this.camera.position.set(center.x + dist, center.y + dist * 0.7, center.z + dist);
this.camera.lookAt(center);
this.controls.update();
}

getBlockAtMouse(event) {
const rect = this.canvas.getBoundingClientRect();
this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
this.raycaster.setFromCamera(this.mouse, this.camera);
const intersects = this.raycaster.intersectObjects(this.structureGroup.children, false);
if (intersects.length === 0) return null;
const hit = intersects[0];
const instanceId = hit.instanceId;
if (instanceId === undefined || instanceId === null) return null;

const mesh = hit.object;
if (!mesh.userData.localToGlobal) return null;
const globalId = mesh.userData.localToGlobal[instanceId];
if (globalId === undefined) return null;

const block = this.instanceToBlock.get(globalId);
if (!block) return null;
return { block, x: block.x, y: block.y, z: block.z, blockId: block.block, face: hit.face };
}

onMouseDown(e) {
if (e.button === 0) {
this.isMouseDown = true;
this.isDragging = false;
this.dragStart = { x: e.clientX, y: e.clientY };
}
}

onMouseUp(e) { this.isMouseDown = false; }

onMouseMove(e) {
if (this.isMouseDown && this.dragStart) {
const dx = e.clientX - this.dragStart.x;
const dy = e.clientY - this.dragStart.y;
if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
this.isDragging = true;
}
}
if (!this.isMouseDown) {
const hit = this.getBlockAtMouse(e);
if (this.callbacks.onBlockHover) this.callbacks.onBlockHover(hit);
}
}

onClick(e) {
if (e.button !== 0) return;
if (this.isDragging) {
this.isDragging = false;
this.dragStart = null;
return;
}
this.dragStart = null;
const hit = this.getBlockAtMouse(e);
if (!hit) {
if (this.tool === 'select' && !e.shiftKey) this.clearSelection();
return;
}
const key = `${hit.x},${hit.y},${hit.z}`;
switch (this.tool) {
case 'select':
if (e.shiftKey) {
if (this.selectedPositions.has(key)) this.selectedPositions.delete(key);
else this.selectedPositions.add(key);
} else {
this.selectedPositions.clear();
this.selectedPositions.add(key);
}
this.updateSelectionHelpers();
if (this.callbacks.onSelectionChange) this.callbacks.onSelectionChange();
break;
case 'delete':
this.deleteBlocks([hit.block]);
break;
case 'paint':
this.paintBlock(hit.block, this.currentBlock);
break;
}
}

clearSelection() {
if (this.selectedPositions.size === 0) return;
this.selectedPositions.clear();
this.updateSelectionHelpers();
if (this.callbacks.onSelectionChange) this.callbacks.onSelectionChange();
}

updateSelectionHelpers() {
for (const helper of this.selectionHelpers.values()) {
this.structureGroup.remove(helper);
helper.geometry.dispose();
helper.material.dispose();
}
this.selectionHelpers.clear();

if (this.selectedPositions.size === 0) return;
const edgeGeom = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.04, 1.04, 1.04));
const edgeMat = new THREE.LineBasicMaterial({ color: 0x0a7ea4, transparent: true, opacity: 1 });

for (const key of this.selectedPositions) {
const [x, y, z] = key.split(',').map(Number);
const helper = new THREE.LineSegments(edgeGeom, edgeMat);
helper.position.set(x + 0.5, y + 0.5, z + 0.5);
this.structureGroup.add(helper);
this.selectionHelpers.set(key, helper);
}
}

deleteBlocks(blocksToDelete) {
if (!blocksToDelete.length || !window.app || !window.app.structure) return;
const deleteIds = new Set();
blocksToDelete.forEach(b => deleteIds.add(b._globalId));
window.app.structure.blocks = window.app.structure.blocks.filter(b => !deleteIds.has(b._globalId));
this.loadStructure(window.app.structure);
this.clearSelection();
}

paintBlock(block, newBlockId) {
if (block.block === newBlockId) return;
if (window.app && window.app.structure) {
block.block = newBlockId;
this.loadStructure(window.app.structure);
}
}

setTool(tool) {
this.tool = tool;
this.canvas.style.cursor = tool === 'select' ? 'crosshair' : 'pointer';
}

setCurrentBlock(blockId) { this.currentBlock = blockId; }
toggleGrid() { this.showGrid = !this.showGrid; this.gridHelper.visible = this.showGrid; }
toggleAxes() { this.showAxes = !this.showAxes; this.axesHelper.visible = this.showAxes; }
toggleWireframe() {
this.wireframe = !this.wireframe;
this.materialCache.forEach(m => m.wireframe = this.wireframe);
}
resetView() { this.centerView(); }

animate() {
requestAnimationFrame(() => this.animate());
this.controls.update();
this.renderer.render(this.scene, this.camera);
this.frameCount++;
const now = performance.now();
if (now - this.lastTime >= 1000) {
this.fps = this.frameCount;
this.frameCount = 0;
this.lastTime = now;
const el = document.getElementById('stat-fps');
if (el) el.textContent = this.fps;
}
}

getSelectedBlocks() {
if (!window.app || !window.app.structure) return [];
return window.app.structure.blocks.filter(b =>
this.selectedPositions.has(`${b.x},${b.y},${b.z}`)
);
}
}
