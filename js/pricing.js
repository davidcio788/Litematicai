function renderCards(period = 'monthly') {
const grid = document.getElementById('cards-grid');
if (!grid) return;
grid.innerHTML = '';
const order = ['free', 'pro', 'studio'];
for (const id of order) {
const plan = PLANS[id];
if (!plan) continue;
const isYearly = period === 'yearly';
const price = plan.price === 0 ? 0 : (isYearly ? plan.price * 12 * 0.8 : plan.price);
const priceLabel = plan.price === 0 ? 'Free' : `$${Math.round(price)}`;
const periodLabel = plan.price === 0 ? '' : (isYearly ? '/year' : '/month');
const isCurrent = auth.isSignedIn() && auth.user.plan === id;
const card = document.createElement('div');
card.className = 'pricing-card' + (plan.popular ? ' popular' : '');
card.innerHTML = `
${plan.popular ? '<div class="popular-badge">Most Popular</div>' : ''}
<div class="plan-name">${plan.name}</div>
<div class="plan-price">
<span class="amount">${priceLabel}</span>
<span class="period">${periodLabel}</span>
</div>
<div class="plan-tag">${
plan.generations === -1 ? 'Unlimited generations'
: plan.period === 'day' ? `${plan.generations} generations per day`
: `${plan.generations} generations per month`
}</div>
<ul class="plan-features">${plan.features.map(f => `<li>${f}</li>`).join('')}</ul>
<button class="btn ${plan.popular ? 'btn-primary' : 'btn-secondary'} plan-cta" data-plan="${id}" ${isCurrent ? 'disabled' : ''}>
${isCurrent ? '✓ Current Plan' : (id === 'free' ? 'Get Started' : 'Subscribe')}
</button>
`;
grid.appendChild(card);
}
grid.querySelectorAll('.plan-cta').forEach(btn => {
btn.addEventListener('click', (e) => handleCheckout(btn.dataset.plan, e));
});
}

async function handleCheckout(planId, e) {
const plan = PLANS[planId];
if (!plan) return;

// If signing up for free, just sign in
if (planId === 'free') {
if (!auth.isSignedIn()) {
await auth.signInWithGoogle();
}
auth.user.plan = 'free';
auth.user.subscriptionStatus = 'inactive';
if (!auth.user.apiKey) auth.user.apiKey = auth.generateApiKey();
auth.save();
auth.notifyChange();
showToast('Welcome! Your free plan is active.');
setTimeout(() => window.location.href = 'workspace.html', 800);
return;
}

if (!auth.isSignedIn()) {
showToast('Please sign in first', 'info');
await auth.signInWithGoogle();
return;
}

const btn = e.target;
const original = btn.textContent;
btn.textContent = 'Redirecting to checkout...';
btn.disabled = true;

try {
const result = await auth.checkout(planId);
if (result.success) {
if (result.redirecting) {
// Stripe redirect - user goes to checkout
// Nothing to do here
} else {
// Demo simulation succeeded
btn.textContent = '✓ Subscribed!';
showToast(`Welcome to ${plan.name}! Your API key has been assigned.`);
setTimeout(() => window.location.href = 'workspace.html', 1000);
}
}
} catch (e) {
btn.textContent = original;
btn.disabled = false;
showToast('Checkout failed: ' + e.message);
}
}

function showToast(message, type = 'info') {
const t = document.createElement('div');
t.style.cssText = 'position:fixed;top:80px;right:20px;background:white;border:1px solid var(--border);border-left:3px solid var(--primary);padding:12px 16px;border-radius:8px;box-shadow:0 8px 24px rgba(10,126,164,0.15);z-index:1000;font-size:14px;max-width:320px;';
t.textContent = message;
document.body.appendChild(t);
setTimeout(() => t.remove(), 4000);
}

document.querySelectorAll('.toggle-btn').forEach(btn => {
btn.addEventListener('click', () => {
document.querySelectorAll('.toggle-btn').forEach(b => b.classList.remove('active'));
btn.classList.add('active');
renderCards(btn.dataset.period);
});
});

// Handle return from Stripe checkout
const urlParams = new URLSearchParams(window.location.search);
if (urlParams.get('checkout') === 'success') {
// Refresh user data from backend to get the new API key
auth.checkout(urlParams.get('plan') || 'pro').then(() => {
showToast('Payment successful! Your plan is now active.');
setTimeout(() => window.location.href = 'workspace.html', 1500);
});
} else if (urlParams.get('checkout') === 'cancelled') {
showToast('Checkout cancelled. No charges made.');
}

renderCards('monthly');
