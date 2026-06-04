const API_BASE = 'https://api.anthropic.com/v1/messages';

class AIEngine {
constructor() {
this.model = 'claude-3-5-sonnet-20241022';
}

getSystemPrompt(size) {
const sizes = {
small: '200-600 blocks, 8-15 blocks in each dimension',
medium: '600-2000 blocks, 15-30 blocks in each dimension',
large: '2000-5000 blocks, 30-50 blocks in each dimension',
epic: '5000-12000 blocks, 50-100+ blocks in each dimension',
};
const blockList = getBlockList().slice(0, 250).join(', ');
return `You are LitematicAI, an expert Minecraft structure designer. Generate detailed, buildable Minecraft structures.

OUTPUT: Return ONLY a valid JSON object, no markdown, no explanation:
{
"name": "snake_case_name",
"description": "Brief description",
"size": {"x": width, "y": height, "z": depth},
"blocks": [{"x": int, "y": int, "z": int, "block": "minecraft:block_id"}]
}

RULES:
1. Use ONLY block IDs from: ${blockList}
2. Target ${sizes[size] || sizes.medium}
3. Coordinates start at 0,0,0. Y=0 is ground level.
4. Be DETAILED: walls, roof, floors, doors, windows, decorations.
5. The "size" must match the bounding box of all blocks.
6. Output valid JSON only, no markdown fences.`;
}

getModificationPrompt() {
return `You are LitematicAI, an expert Minecraft structure editor. Modify existing structures based on user requests.

OUTPUT: Valid JSON only, no markdown:
{
"name": "updated_name",
"description": "Updated description",
"size": {"x": width, "y": height, "z": depth},
"blocks": [{"x": int, "y": int, "z": int, "block": "minecraft:block_id"}]
}

RULES:
1. Use ONLY valid block IDs (minecraft:stone, minecraft:oak_planks, etc.)
2. Preserve parts not being modified.
3. Coordinates 0-based, "size" matches bounding box.
4. Return the COMPLETE updated structure.`;
}

async generate(prompt, size = 'medium', onProgress) {
if (!auth.isSignedIn()) {
if (onProgress) onProgress('Sign in to generate...');
await auth.signInWithGoogle();
return this.getDemoStructure(prompt);
}
if (!auth.hasCredits()) {
throw new Error('No credits remaining. Upgrade your plan.');
}
if (onProgress) onProgress('Connecting to Claude...');
const response = await this.callBackend('generate', this.getSystemPrompt(size), `Create a Minecraft structure: ${prompt}`);
if (onProgress) onProgress('Parsing structure...');
auth.useCredit();
return this.parseResponse(response);
}

async modify(currentStructure, request, selectedBlocks, onProgress) {
if (!auth.isSignedIn()) throw new Error('Sign in to use AI editing');
if (!auth.hasCredits()) throw new Error('No credits remaining. Upgrade your plan.');
let userMessage = `Current structure:\n${JSON.stringify(currentStructure)}\n\n`;
if (selectedBlocks && selectedBlocks.length > 0) {
userMessage += `Selected blocks (focus on these):\n${selectedBlocks.slice(0, 50).map(b => `(${b.x},${b.y},${b.z}) ${b.block}`).join('\n')}\n\n`;
}
userMessage += `Modification: ${request}\n\nReturn the complete updated structure.`;
if (onProgress) onProgress('Sending to Claude...');
const response = await this.callBackend('modify', this.getModificationPrompt(), userMessage);
if (onProgress) onProgress('Applying changes...');
auth.useCredit();
return this.parseResponse(response);
}

async callBackend(type, system, message) {
const userApiKey = auth.getApiKey();
if (!userApiKey) throw new Error('No API key assigned. Please contact support.');

try {
const response = await fetch(`${window.CONFIG.BACKEND_URL}/api/generate`, {
method: 'POST',
headers: {
'Content-Type': 'application/json',
'Authorization': `Bearer ${auth.token}`,
'X-API-Key': userApiKey,
},
body: JSON.stringify({
type: type,
model: this.model,
system: system,
message: message,
max_tokens: 16000,
}),
});
if (!response.ok) {
const err = await response.json().catch(() => ({}));
if (response.status === 401) {
throw new Error('Session expired. Please sign in again.');
}
if (response.status === 402) {
throw new Error('Subscription inactive. Please update your billing.');
}
if (response.status === 429) {
throw new Error('Rate limit exceeded. Please wait a moment.');
}
throw new Error(err.error || `Server error ${response.status}`);
}
const data = await response.json();
return data.text;
} catch (e) {
if (e.message.includes('fetch') || e.message.includes('NetworkError')) {
console.warn('Backend offline, using demo response');
return null;
}
throw e;
}
}

parseResponse(text) {
if (!text) return this.getDemoStructure('a small medieval cottage');
let json = text.trim();
if (json.startsWith('```')) {
json = json.replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '');
}
const match = json.match(/\{[\s\S]*\}/);
if (match) json = match[0];
let s;
try { s = JSON.parse(json); }
catch (e) { throw new Error('AI returned invalid JSON. Try again.'); }
if (!s.blocks || !Array.isArray(s.blocks)) throw new Error('Invalid response format.');
s.blocks = s.blocks
.filter(b => b && typeof b.x === 'number' && typeof b.y === 'number' && typeof b.z === 'number' && b.block)
.map(b => {
if (!getBlock(b.block)) {
const similar = Object.keys(BLOCKS).find(k => k.includes((b.block || '').split(':').pop()));
b.block = similar || 'minecraft:stone';
}
return b;
});
if (s.blocks.length > 0) {
let mx = 0, my = 0, mz = 0;
for (const b of s.blocks) {
if (b.x > mx) mx = b.x; if (b.y > my) my = b.y; if (b.z > mz) mz = b.z;
}
s.size = { x: mx + 1, y: my + 1, z: mz + 1 };
} else {
s.size = { x: 1, y: 1, z: 1 };
}
if (!s.name) s.name = 'generated_structure';
if (!s.description) s.description = '';
return s;
}

getDemoStructure(prompt) {
const lower = prompt.toLowerCase();
let s;
if (lower.includes('castle') || lower.includes('fortress')) s = this.demoCastle();
else if (lower.includes('tower')) s = this.demoTower();
else if (lower.includes('ship') || lower.includes('boat')) s = this.demoShip();
else s = this.demoHouse();
s.description = `[Demo] ${prompt.substring(0, 80)} - Sign in to generate with real AI.`;
return s;
}

getDemoModified(structure, request, selected) {
const newBlocks = structure.blocks.map(b => ({ ...b }));
if (selected && selected.length > 0) {
const sel = new Set(selected.map(s => `${s.x},${s.y},${s.z}`));
newBlocks.forEach(b => { if (sel.has(`${b.x},${b.y},${b.z}`)) b.block = 'minecraft:gold_block'; });
}
return { ...structure, description: `[Demo] ${request}`, blocks: newBlocks };
}

demoHouse() {
const blocks = [];
const W = 7, D = 7, H = 5;
for (let x = 0; x < W; x++) for (let z = 0; z < D; z++) blocks.push({ x, y: 0, z, block: 'minecraft:cobblestone' });
for (let y = 1; y < H; y++) for (let x = 0; x < W; x++) for (let z = 0; z < D; z++) {
if (x === 0 || x === W-1 || z === 0 || z === D-1) blocks.push({ x, y, z, block: 'minecraft:oak_planks' });
}
for (let y = H; y < H + 3; y++) {
const inset = y - H;
for (let x = inset; x < W - inset; x++) for (let z = inset; z < D - inset; z++) blocks.push({ x, y, z, block: 'minecraft:oak_stairs' });
}
return { name: 'demo_house', description: 'Demo cottage', size: { x: W, y: 8, z: D }, blocks };
}
demoCastle() {
const blocks = [];
const W = 11, D = 11, H = 6;
for (let x = 0; x < W; x++) for (let z = 0; z < D; z++) blocks.push({ x, y: 0, z, block: 'minecraft:stone_bricks' });
for (let y = 1; y < H; y++) for (let x = 0; x < W; x++) for (let z = 0; z < D; z++) {
if (x === 0 || x === W-1 || z === 0 || z === D-1) blocks.push({ x, y, z, block: 'minecraft:stone_bricks' });
}
return { name: 'demo_castle', description: 'Demo castle', size: { x: W, y: H+2, z: D }, blocks };
}
demoTower() {
const blocks = [];
const S = 5, H = 15;
for (let y = 0; y < H; y++) for (let x = 0; x < S; x++) for (let z = 0; z < S; z++) {
if (x === 0 || x === S-1 || z === 0 || z === S-1) blocks.push({ x, y, z, block: 'minecraft:stone_bricks' });
}
return { name: 'demo_tower', description: 'Demo tower', size: { x: S, y: H, z: S }, blocks };
}
demoShip() {
const blocks = [];
const L = 12, W = 5, H = 6;
for (let x = 0; x < L; x++) for (let z = 0; z < W; z++) blocks.push({ x, y: 0, z, block: 'minecraft:oak_planks' });
return { name: 'demo_ship', description: 'Demo ship', size: { x: L, y: 3, z: W }, blocks };
}
}
