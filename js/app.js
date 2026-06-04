const ai = new AIEngine();
let viewer;
let currentStructure = null;

document.addEventListener('DOMContentLoaded', () => {
const canvas = document.getElementById('viewer');
viewer = new StructureViewer(canvas);
viewer.setCallbacks({
onSelectionChange: updateSelectionInfo,
onBlockHover: updateBlockHover,
onStructureLoaded: updateStats,
});
setupPrompt();
setupWorkspace();
setupAIPanel();
updateToolInfo();
buildBlockPalette();
updateAuthUI();

auth.onAuthChange(() => {
updateAuthUI();
});

// If returning from successful checkout, sync with backend
const params = new URLSearchParams(window.location.search);
if (params.get('checkout') === 'success') {
showToast('Subscription activated! Welcome 🎉', 'success');
setTimeout(() => {
const newUrl = window.location.pathname;
window.history.replaceState({}, '', newUrl);
}, 2000);
}
});

function updateAuthUI() {
const container = document.querySelector('.topbar-right');
if (!container) return;
const plan = auth.getPlan();

if (auth.isSignedIn()) {
container.innerHTML = `
<a href="pricing.html" class="credits-badge" title="${plan.name} plan · ${auth.user.email}">
<span id="credits-count">${auth.getCreditsRemaining() === Infinity ? '∞' : auth.getCreditsRemaining()}</span>
<span class="credits-sep">/</span>
<span id="credits-max">${plan.generations === -1 ? '' : plan.generations}</span>
</a>
${auth.user.plan !== 'free' ? `<button class="btn btn-ghost" id="billing-btn" title="Manage subscription">${plan.name}</button>` : `<a href="pricing.html" class="btn btn-ghost">Upgrade</a>`}
<button class="btn btn-primary" id="export-btn" disabled>
<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>
Export
</button>
<button class="user-btn" id="user-btn" title="${auth.user.email}">
${auth.user.picture
? `<img src="${auth.user.picture}" alt="" referrerpolicy="no-referrer">`
: `<span class="user-avatar">${(auth.user.name || auth.user.email || '?').charAt(0).toUpperCase()}</span>`
}
</button>
`;
const userBtn = document.getElementById('user-btn');
if (userBtn) {
userBtn.addEventListener('click', showUserMenu);
}
const exportBtn = document.getElementById('export-btn');
if (exportBtn) exportBtn.addEventListener('click', exportStructure);
const billingBtn = document.getElementById('billing-btn');
if (billingBtn) billingBtn.addEventListener('click', () => auth.openBillingPortal());
} else {
container.innerHTML = `
<button class="btn btn-ghost" id="signin-btn">
<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg>
Sign in with Google
</button>
<button class="btn btn-primary" id="export-btn" disabled>
<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>
Export
</button>
`;
const signinBtn = document.getElementById('signin-btn');
if (signinBtn) {
signinBtn.addEventListener('click', async () => {
signinBtn.disabled = true;
try {
await auth.signInWithGoogle();
showToast('Welcome! You can now generate structures.', 'success');
} catch (e) {
showToast('Sign in cancelled or failed: ' + e.message, 'error');
} finally {
signinBtn.disabled = false;
}
});
}
const exportBtn = document.getElementById('export-btn');
if (exportBtn) exportBtn.addEventListener('click', exportStructure);
}
}

function showUserMenu() {
const existing = document.getElementById('user-dropdown');
if (existing) { existing.remove(); return; }
const plan = auth.getPlan();
const remaining = auth.getCreditsRemaining();
const dropdown = document.createElement('div');
dropdown.id = 'user-dropdown';
dropdown.className = 'user-dropdown';
dropdown.innerHTML = `
<div class="user-dropdown-head">
<div class="user-dropdown-name">${auth.user.name || auth.user.email}</div>
<div class="user-dropdown-email">${auth.user.email}</div>
</div>
<div class="user-dropdown-row">
<span>Plan</span>
<strong>${plan.name}</strong>
</div>
<div class="user-dropdown-row">
<span>Credits</span>
<strong>${remaining === Infinity ? 'Unlimited' : remaining + ' / ' + plan.generations}</strong>
</div>
${auth.user.apiKey ? `
<div class="user-dropdown-row">
<span>API key</span>
<button class="api-key-copy" data-key="${auth.user.apiKey}">Copy</button>
</div>
` : ''}
${auth.user.plan !== 'free' ? `<button class="user-dropdown-btn" id="manage-billing">Manage subscription</button>` : `<a href="pricing.html" class="user-dropdown-btn primary">Upgrade plan</a>`}
<button class="user-dropdown-btn danger" id="signout-btn">Sign out</button>
`;
document.body.appendChild(dropdown);

const btn = document.getElementById('user-btn');
const rect = btn.getBoundingClientRect();
dropdown.style.top = (rect.bottom + 8) + 'px';
dropdown.style.right = (window.innerWidth - rect.right) + 'px';

setTimeout(() => {
document.addEventListener('click', closeMenu);
}, 10);

dropdown.querySelector('.api-key-copy')?.addEventListener('click', (e) => {
navigator.clipboard.writeText(e.target.dataset.key);
e.target.textContent = 'Copied!';
setTimeout(() => { e.target.textContent = 'Copy'; }, 1500);
});
const manageBtn = dropdown.querySelector('#manage-billing');
if (manageBtn) manageBtn.addEventListener('click', () => auth.openBillingPortal());
dropdown.querySelector('#signout-btn').addEventListener('click', () => {
auth.signOut();
closeMenu();
showToast('Signed out', 'info');
});

function closeMenu() {
dropdown.remove();
document.removeEventListener('click', closeMenu);
}
}

function setupPrompt() {
document.querySelectorAll('.example-btn').forEach(btn => {
btn.addEventListener('click', () => {
const input = document.getElementById('prompt-input');
if (input) { input.value = btn.dataset.prompt; input.focus(); }
});
});
const genBtn = document.getElementById('generate-btn');
if (genBtn) genBtn.addEventListener('click', generateStructure);
const input = document.getElementById('prompt-input');
if (input) {
input.addEventListener('keydown', (e) => {
if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); generateStructure(); }
});
}
}

async function generateStructure() {
const promptEl = document.getElementById('prompt-input');
const prompt = promptEl ? promptEl.value.trim() : '';
if (!prompt) { showToast('Please describe your structure first', 'error'); return; }

if (!auth.isSignedIn()) {
showToast('Sign in to generate structures', 'info');
try { await auth.signInWithGoogle(); } catch (e) { return; }
}
if (!auth.hasCredits()) {
showToast('No credits remaining. Upgrade your plan.', 'error');
window.location.href = 'pricing.html';
return;
}

const btn = document.getElementById('generate-btn');
btn.disabled = true;
showLoading('Generating...', 'Claude is placing blocks');
try {
const size = document.getElementById('size-select').value;
const structure = await ai.generate(prompt, size, (msg) => {
const subEl = document.getElementById('loading-sub');
if (subEl) subEl.textContent = msg;
animateProgress();
});
currentStructure = structure;
setTimeout(() => {
hideLoading();
showStructure(structure);
updateAuthUI();
}, 300);
} catch (e) {
hideLoading();
showToast('Generation failed: ' + e.message, 'error');
console.error(e);
} finally {
btn.disabled = false;
}
}

function animateProgress() {
const bar = document.getElementById('loading-bar');
if (bar) {
bar.style.width = '40%';
setTimeout(() => bar.style.width = '75%', 600);
setTimeout(() => bar.style.width = '95%', 1500);
}
}

function showStructure(structure) {
const empty = document.getElementById('viewer-empty');
if (empty) empty.classList.add('hidden');
const exportBtn = document.getElementById('export-btn');
if (exportBtn) exportBtn.disabled = false;
const nameEl = document.getElementById('structure-name');
if (nameEl) nameEl.value = structure.name;
viewer.loadStructure(structure);
updateStats();
updateAIMessages(structure);
setTimeout(() => viewer.onResize(), 100);
}

function updateAIMessages(structure) {
const messages = document.getElementById('ai-messages');
if (!messages) return;
messages.innerHTML = '';
addAIMessage('system', `<strong>Generated "${structure.name}"</strong> — ${structure.blocks.length.toLocaleString()} blocks. Tell me what to change!`);
}

function setupWorkspace() {
document.querySelectorAll('.tool-btn').forEach(btn => {
btn.addEventListener('click', () => {
document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
btn.classList.add('active');
const tool = btn.dataset.tool;
viewer.setTool(tool);
const statTool = document.getElementById('stat-tool');
if (statTool) statTool.textContent = tool.charAt(0).toUpperCase() + tool.slice(1);
updateToolInfo();
});
});
const resetView = document.getElementById('reset-view');
if (resetView) resetView.addEventListener('click', () => viewer.resetView());
const toggleGrid = document.getElementById('toggle-grid');
if (toggleGrid) toggleGrid.addEventListener('click', function() { viewer.toggleGrid(); this.classList.toggle('active'); });
const toggleAxes = document.getElementById('toggle-axes');
if (toggleAxes) toggleAxes.addEventListener('click', function() { viewer.toggleAxes(); this.classList.toggle('active'); });
const toggleWireframe = document.getElementById('toggle-wireframe');
if (toggleWireframe) toggleWireframe.addEventListener('click', function() { viewer.toggleWireframe(); this.classList.toggle('active'); });
const cats = document.getElementById('block-categories');
if (cats) cats.addEventListener('click', (e) => {
if (e.target.classList.contains('cat-btn')) {
document.querySelectorAll('.cat-btn').forEach(b => b.classList.remove('active'));
e.target.classList.add('active');
buildBlockPalette(e.target.dataset.cat);
}
});
const search = document.getElementById('block-search');
if (search) search.addEventListener('input', (e) => buildBlockPalette(null, e.target.value));
}

function buildBlockPalette(category = 'all', search = '') {
const list = document.getElementById('blocks-list');
if (!list) return;
list.innerHTML = '';
let blocks = Object.entries(BLOCKS);
if (category && category !== 'all') blocks = blocks.filter(([id, b]) => b.category === category);
if (search) {
const q = search.toLowerCase();
blocks = blocks.filter(([id, b]) => id.toLowerCase().includes(q) || b.name.toLowerCase().includes(q));
}
if (blocks.length === 0) {
list.innerHTML = '<div style="grid-column:1/-1;padding:20px;text-align:center;font-size:11px;color:var(--text-dim)">No blocks found</div>';
return;
}
const maxShow = 200;
blocks.slice(0, maxShow).forEach(([id, block]) => {
const item = document.createElement('div');
item.className = 'block-item';
item.title = `${block.name}\nID: ${id}`;
item.dataset.blockId = id;
if (id === viewer.currentBlock) item.classList.add('active');

const img = document.createElement('img');
img.alt = block.name;
img.loading = 'lazy';
img.crossOrigin = 'anonymous';
img.referrerPolicy = 'no-referrer';
img.style.background = block.color || '#888';

const sources = [
block.image,
`https://minecraft.wiki/w/images/${id.replace('minecraft:', '')}.png`,
];
let sourceIdx = 0;
const tryLoad = () => {
if (sourceIdx >= sources.length) {
img.style.display = 'none';
const fb = document.createElement('div');
fb.className = 'block-fallback';
fb.style.background = block.color || '#888';
fb.textContent = block.name.charAt(0);
item.appendChild(fb);
return;
}
img.src = sources[sourceIdx];
};
img.onerror = () => { sourceIdx++; tryLoad(); };
tryLoad();
item.appendChild(img);

item.addEventListener('click', () => {
document.querySelectorAll('.block-item').forEach(b => b.classList.remove('active'));
item.classList.add('active');
viewer.setCurrentBlock(id);
if (viewer.tool === 'select') {
const paintBtn = document.querySelector('[data-tool="paint"]');
if (paintBtn) paintBtn.click();
}
});
list.appendChild(item);
});
if (blocks.length > maxShow) {
const note = document.createElement('div');
note.style.cssText = 'grid-column:1/-1;padding:8px;text-align:center;font-size:11px;color:var(--text-dim)';
note.textContent = `+${blocks.length - maxShow} more — use search`;
list.appendChild(note);
}
}

function updateToolInfo() {
const tool = viewer.tool;
const info = {
select: { icon: '◰', text: 'Select: click blocks. Shift+click to multi-select. Esc to clear.' },
delete: { icon: '✕', text: 'Delete: click blocks to remove them.' },
paint: { icon: '▣', text: 'Paint: click blocks to replace with the selected palette block.' },
}[tool];
const iconEl = document.querySelector('#tool-info .hud-icon');
const textEl = document.querySelector('#tool-info span:last-child');
if (iconEl) iconEl.textContent = info.icon;
if (textEl) textEl.textContent = info.text;
}

function updateSelectionInfo() {
const count = viewer.selectedPositions.size;
const info = document.getElementById('selection-info');
const text = document.getElementById('selection-text');
const stat = document.getElementById('stat-selected');
if (count === 0) {
if (text) text.textContent = 'No selection';
if (info) info.classList.remove('has-selection');
} else {
if (text) text.textContent = `${count} block${count !== 1 ? 's' : ''} selected`;
if (info) info.classList.add('has-selection');
}
if (stat) stat.textContent = count;
}

function updateBlockHover(hit) {
const info = document.getElementById('viewer-info');
if (hit) {
const block = getBlock(hit.blockId);
if (info) info.innerHTML = `<strong style="color:var(--primary-cyan)">${block?.name || hit.blockId}</strong> at <strong>${hit.x}, ${hit.y}, ${hit.z}</strong>`;
} else {
if (info) info.innerHTML = 'Drag to orbit · Scroll to zoom · Click to select';
}
}

function updateStats() {
if (!currentStructure) return;
const blocksEl = document.getElementById('stat-blocks');
const sizeEl = document.getElementById('stat-size');
if (blocksEl) blocksEl.textContent = currentStructure.blocks.length.toLocaleString();
if (sizeEl) sizeEl.textContent = `${currentStructure.size.x} × ${currentStructure.size.y} × ${currentStructure.size.z}`;
}

function setupAIPanel() {
const sendBtn = document.getElementById('ai-send-btn');
const input = document.getElementById('ai-input');
if (sendBtn) sendBtn.addEventListener('click', () => sendAIMessage());
if (input) {
input.addEventListener('keydown', (e) => {
if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendAIMessage(); }
});
}
document.querySelectorAll('.quick-btn').forEach(btn => {
btn.addEventListener('click', () => { sendAIMessage(btn.dataset.prompt); });
});
const clearBtn = document.getElementById('ai-clear-btn');
if (clearBtn) clearBtn.addEventListener('click', () => {
if (currentStructure) updateAIMessages(currentStructure);
else {
const messages = document.getElementById('ai-messages');
if (messages) messages.innerHTML = '';
}
});
}

async function sendAIMessage(presetText) {
const input = document.getElementById('ai-input');
const text = presetText || (input ? input.value.trim() : '');
if (!text) return;
if (!presetText && input) input.value = '';
if (!currentStructure) { addAIMessage('system', 'Generate a structure first!'); return; }
if (!auth.isSignedIn()) { addAIMessage('system', 'Sign in to use AI editing.'); return; }
if (!auth.hasCredits()) {
addAIMessage('system', '⚠️ No credits left. <a href="pricing.html">Upgrade →</a>');
return;
}
addAIMessage('user', text);
const sendBtn = document.getElementById('ai-send-btn');
if (sendBtn) sendBtn.disabled = true;
const typingEl = addTypingIndicator();
try {
const selected = viewer.getSelectedBlocks();
const newStructure = await ai.modify(currentStructure, text, selected, (msg) => {
const typing = typingEl.querySelector('.typing');
if (typing) typing.outerHTML = `<em style="color:var(--text-dim)">${msg}...</em>`;
});
typingEl.remove();
currentStructure = newStructure;
const nameEl = document.getElementById('structure-name');
if (nameEl) nameEl.value = newStructure.name;
viewer.loadStructure(newStructure);
updateStats();
addAIMessage('system',
`✅ Updated! <strong>${newStructure.blocks.length.toLocaleString()}</strong> blocks, ` +
`size <strong>${newStructure.size.x}×${newStructure.size.y}×${newStructure.size.z}</strong>`
);
updateAuthUI();
} catch (e) {
typingEl.remove();
addAIMessage('system', `❌ Error: ${e.message}`);
} finally {
if (sendBtn) sendBtn.disabled = false;
}
}

function addAIMessage(type, content) {
const messages = document.getElementById('ai-messages');
if (!messages) return;
const msg = document.createElement('div');
msg.className = 'ai-msg ' + type;
msg.innerHTML = content;
messages.appendChild(msg);
messages.scrollTop = messages.scrollHeight;
}

function addTypingIndicator() {
const messages = document.getElementById('ai-messages');
if (!messages) return null;
const msg = document.createElement('div');
msg.className = 'ai-msg system';
msg.innerHTML = '<div class="typing"><span></span><span></span><span></span></div>';
messages.appendChild(msg);
messages.scrollTop = messages.scrollHeight;
return msg;
}

function exportStructure() {
if (!currentStructure) return;
const nameEl = document.getElementById('structure-name');
if (nameEl) currentStructure.name = nameEl.value || currentStructure.name;
try {
downloadLitematic(currentStructure);
showToast('Exported! Drop it in your Minecraft saves folder.', 'success');
} catch (e) {
showToast('Export failed: ' + e.message, 'error');
console.error(e);
}
}

function showLoading(text, subtext) {
const overlay = document.getElementById('loading-overlay');
if (overlay) overlay.style.display = 'flex';
const textEl = document.getElementById('loading-text');
const subEl = document.getElementById('loading-sub');
if (textEl) textEl.textContent = text;
if (subEl) subEl.textContent = subtext || '';
const bar = document.getElementById('loading-bar');
if (bar) bar.style.width = '15%';
}
function hideLoading() {
const overlay = document.getElementById('loading-overlay');
if (overlay) overlay.style.display = 'none';
}

function showToast(message, type = 'info') {
const container = document.getElementById('toast-container');
if (!container) return;
const toast = document.createElement('div');
toast.className = 'toast ' + type;
toast.innerHTML = message;
container.appendChild(toast);
setTimeout(() => {
toast.style.opacity = '0';
toast.style.transform = 'translateX(20px)';
toast.style.transition = 'all 0.2s';
setTimeout(() => toast.remove(), 200);
}, 4000);
}

window.app = { get structure() { return currentStructure; } };
