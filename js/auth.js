const PLANS = {
free: {
id: 'free', name: 'Free', price: 0, priceLabel: 'Free',
generations: 3, period: 'day',
stripePriceId: null,
features: [
'3 generations per day',
'All block types',
'3D blueprint viewer',
'Export .litematic files',
'Community Discord access',
],
cta: 'Current Plan', popular: false,
},
pro: {
id: 'pro', name: 'Pro', price: 12, priceLabel: '$12',
period: 'month', generations: 200,
stripePriceId: 'price_1QProPlanMonthly123',
features: [
'200 generations per month',
'Priority generation queue',
'All block types',
'Unlimited edits',
'Save & organize structures',
'Higher detail level allowed',
'Pro Discord role & channel',
'Cloud structure library',
],
cta: 'Subscribe', popular: true,
},
studio: {
id: 'studio', name: 'Studio', price: 29, priceLabel: '$29',
period: 'month', generations: -1,
stripePriceId: 'price_1QStudioPlanMonthly123',
features: [
'Unlimited generations',
'Fastest priority queue',
'All block types + beta',
'Unlimited edits',
'Cloud structure library',
'Team sharing (5 seats)',
'Bulk export (.litematic, .schem, .nbt)',
'Custom Discord channel',
'Direct dev support',
'API access',
],
cta: 'Subscribe', popular: false,
},
};

// ============================================
// CONFIG - Replace with your real keys
// ============================================
const CONFIG = {
GOOGLE_CLIENT_ID: '225762686368-p726jvj5s0jf53soo3fk61sucmgv9bbg.apps.googleusercontent.com',
STRIPE_PUBLISHABLE_KEY: 'pk_test_51TejBN20B9xNFKbfatueACcFVHACzyAGw6fo64RngmG8vOrRwp4EqvGC2LVm9jSF5crfkoqw9ilbRhQQrQFKZ5hK008duriTi1',
API_BASE: 'https://litematicai.onrender.com',
BACKEND_URL: 'https://litematicai.onrender.com',
};

class Auth {
constructor() {
this.user = this.loadUser();
this.token = localStorage.getItem('litematicai_token') || null;
this.listeners = [];
}

loadUser() {
const saved = localStorage.getItem('litematicai_user');
if (saved) return JSON.parse(saved);
return {
id: 'guest_' + Math.random().toString(36).slice(2, 10),
email: null,
name: null,
picture: null,
plan: 'free',
creditsUsedThisCycle: 0,
creditsResetDate: this.getNextResetDate(),
stripeCustomerId: null,
stripeSubscriptionId: null,
apiKey: null,
subscriptionStatus: 'inactive',
currentPeriodEnd: null,
createdAt: Date.now(),
};
}

save() { localStorage.setItem('litematicai_user', JSON.stringify(this.user)); }
saveToken(token) { this.token = token; if (token) localStorage.setItem('litematicai_token', token); else localStorage.removeItem('litematicai_token'); }

getNextResetDate() {
const d = new Date();
d.setMonth(d.getMonth() + 1);
d.setDate(1); d.setHours(0, 0, 0, 0);
return d.toISOString();
}

onAuthChange(callback) { this.listeners.push(callback); }
notifyChange() { this.listeners.forEach(cb => cb(this.user)); }

isSignedIn() { return !!this.user.email && !!this.token; }

getPlan() { return PLANS[this.user.plan] || PLANS.free; }

// ============================================
// GOOGLE SIGN-IN (real OAuth flow)
// ============================================
async signInWithGoogle() {
// Load Google Identity Services script if not loaded
if (!window.google || !window.google.accounts) {
await this.loadGoogleScript();
}

return new Promise((resolve, reject) => {
try {
const client = window.google.accounts.oauth2.initTokenClient({
client_id: CONFIG.GOOGLE_CLIENT_ID,
scope: 'email profile openid',
callback: async (response) => {
if (response.error) {
reject(new Error(response.error));
return;
}
try {
const userInfo = await this.fetchGoogleUserInfo(response.access_token);
const result = await this.signInToBackend(response.access_token, userInfo);
if (result.success) {
resolve(this.user);
} else {
reject(new Error(result.error || 'Sign in failed'));
}
} catch (e) {
reject(e);
}
},
error_callback: (err) => reject(new Error(err.message || 'Google sign-in cancelled')),
});
client.requestAccessToken();
} catch (e) {
reject(e);
}
});
}

loadGoogleScript() {
return new Promise((resolve, reject) => {
if (document.getElementById('google-gis-script')) {
resolve();
return;
}
const script = document.createElement('script');
script.id = 'google-gis-script';
script.src = 'https://accounts.google.com/gsi/client';
script.async = true;
script.defer = true;
script.onload = () => resolve();
script.onerror = () => reject(new Error('Failed to load Google Identity Services'));
document.head.appendChild(script);
});
}

async fetchGoogleUserInfo(accessToken) {
const response = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
headers: { Authorization: `Bearer ${accessToken}` }
});
if (!response.ok) throw new Error('Failed to get Google user info');
return response.json();
}

async signInToBackend(googleAccessToken, googleUser) {
// Send the Google access token to your backend
// Backend verifies it with Google, creates/updates user in DB,
// returns a session JWT + user data + auto-generated API key
try {
const response = await fetch(`${CONFIG.BACKEND_URL}/api/auth/google`, {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify({
googleAccessToken: googleAccessToken,
googleUser: googleUser,
}),
});
if (!response.ok) {
// Backend offline or error - fall back to local-only mode
console.warn('Backend unavailable, using local auth mode');
return this.signInLocally(googleUser);
}
const data = await response.json();
this.user = {
id: data.user.id,
email: data.user.email,
name: data.user.name,
picture: data.user.picture,
plan: data.user.plan || 'free',
creditsUsedThisCycle: data.user.creditsUsedThisCycle || 0,
creditsResetDate: data.user.creditsResetDate || this.getNextResetDate(),
stripeCustomerId: data.user.stripeCustomerId || null,
stripeSubscriptionId: data.user.stripeSubscriptionId || null,
apiKey: data.user.apiKey,
subscriptionStatus: data.user.subscriptionStatus || 'inactive',
currentPeriodEnd: data.user.currentPeriodEnd || null,
createdAt: data.user.createdAt || Date.now(),
};
this.saveToken(data.token);
this.save();
this.notifyChange();
return { success: true };
} catch (e) {
console.warn('Backend error, using local auth:', e);
return this.signInLocally(googleUser);
}
}

// Local-only sign-in (for demo / when backend is offline)
signInLocally(googleUser) {
this.user = {
...this.user,
id: 'google_' + googleUser.sub,
email: googleUser.email,
name: googleUser.name,
picture: googleUser.picture,
plan: this.user.plan || 'free',
apiKey: this.user.apiKey || this.generateApiKey(),
};
this.saveToken('local_' + Math.random().toString(36).slice(2, 32));
this.save();
this.notifyChange();
return { success: true };
}

signOut() {
this.user = {
id: 'guest_' + Math.random().toString(36).slice(2, 10),
email: null,
name: null,
picture: null,
plan: 'free',
creditsUsedThisCycle: 0,
creditsResetDate: this.getNextResetDate(),
stripeCustomerId: null,
stripeSubscriptionId: null,
apiKey: null,
subscriptionStatus: 'inactive',
currentPeriodEnd: null,
createdAt: Date.now(),
};
this.saveToken(null);
this.save();
this.notifyChange();

// Optionally call backend to invalidate session
fetch(`${CONFIG.BACKEND_URL}/api/auth/signout`, {
method: 'POST',
headers: {
'Content-Type': 'application/json',
'Authorization': `Bearer ${this.token}`,
},
}).catch(() => {});
}

generateApiKey() {
const prefix = this.user.plan === 'studio' ? 'lm-studio' : this.user.plan === 'pro' ? 'lm-pro' : 'lm-free';
const random = Array.from(crypto.getRandomValues(new Uint8Array(24)))
.map(b => b.toString(16).padStart(2, '0')).join('');
return `${prefix}-${random.slice(0, 32)}`;
}

getCreditsRemaining() {
const plan = this.getPlan();
if (plan.generations === -1) return Infinity;
if (new Date() >= new Date(this.user.creditsResetDate)) {
this.user.creditsUsedThisCycle = 0;
this.user.creditsResetDate = this.getNextResetDate();
this.save();
}
return Math.max(0, plan.generations - this.user.creditsUsedThisCycle);
}

useCredit() {
this.user.creditsUsedThisCycle++;
this.save();
this.notifyChange();
}

hasCredits() { return this.getCreditsRemaining() > 0; }

// ============================================
// STRIPE CHECKOUT
// ============================================
async checkout(planId) {
const plan = PLANS[planId];
if (!plan) return { success: false, error: 'Invalid plan' };

if (planId === 'free') {
this.user.plan = 'free';
this.user.creditsUsedThisCycle = 0;
this.user.creditsResetDate = this.getNextResetDate();
this.user.subscriptionStatus = 'inactive';
this.user.stripeSubscriptionId = null;
if (!this.user.apiKey) this.user.apiKey = this.generateApiKey();
this.save();
this.notifyChange();
return { success: true };
}

if (!this.isSignedIn()) {
await this.signInWithGoogle();
}

try {
// Create Stripe Checkout Session via backend
const response = await fetch(`${CONFIG.BACKEND_URL}/api/stripe/create-checkout`, {
method: 'POST',
headers: {
'Content-Type': 'application/json',
'Authorization': `Bearer ${this.token}`,
},
body: JSON.stringify({
priceId: plan.stripePriceId,
planId: planId,
successUrl: window.location.origin + '/workspace.html?checkout=success',
cancelUrl: window.location.origin + '/pricing.html?checkout=cancelled',
}),
});

if (!response.ok) {
const err = await response.json().catch(() => ({}));
// Fallback: simulate for demo
if (response.status === 404 || response.status >= 500) {
console.warn('Stripe backend unavailable, simulating purchase for demo');
return this.simulatePurchase(planId);
}
throw new Error(err.error || 'Checkout failed');
}

const { url, sessionId } = await response.json();

// Load Stripe.js if not loaded
if (!window.Stripe) {
await this.loadStripeScript();
}

// Redirect to Stripe Checkout
const stripe = window.Stripe(pk_test_51TejBN20B9xNFKbfatueACcFVHACzyAGw6fo64RngmG8vOrRwp4EqvGC2LVm9jSF5crfkoqw9ilbRhQQrQFKZ5hK008duriTi1);
const { error } = await stripe.redirectToCheckout({ sessionId });
if (error) throw new Error(error.message);

return { success: true, redirecting: true };
} catch (e) {
console.error('Stripe checkout error:', e);
// Demo fallback
return this.simulatePurchase(planId);
}
}

loadStripeScript() {
return new Promise((resolve, reject) => {
if (document.getElementById('stripe-js-script')) {
resolve();
return;
}
const script = document.createElement('script');
script.id = 'stripe-js-script';
script.src = 'https://js.stripe.com/v3/';
script.onload = () => resolve();
script.onerror = () => reject(new Error('Failed to load Stripe.js'));
document.head.appendChild(script);
});
}

simulatePurchase(planId) {
return new Promise((resolve) => {
setTimeout(() => {
this.user.plan = planId;
this.user.stripeCustomerId = 'cus_demo_' + Math.random().toString(36).slice(2, 10);
this.user.stripeSubscriptionId = 'sub_demo_' + Math.random().toString(36).slice(2, 10);
this.user.creditsUsedThisCycle = 0;
this.user.creditsResetDate = this.getNextResetDate();
this.user.subscriptionStatus = 'active';
this.user.currentPeriodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
this.user.apiKey = this.generateApiKey();
this.save();
this.notifyChange();
resolve({ success: true, plan: this.getPlan() });
}, 1200);
});
}

// ============================================
// STRIPE CUSTOMER PORTAL (manage subscription)
// ============================================
async openBillingPortal() {
if (!this.isSignedIn()) {
await this.signInWithGoogle();
return;
}
try {
const response = await fetch(`${CONFIG.BACKEND_URL}/api/stripe/create-portal`, {
method: 'POST',
headers: {
'Content-Type': 'application/json',
'Authorization': `Bearer ${this.token}`,
},
});
if (!response.ok) throw new Error('Portal unavailable');
const { url } = await response.json();
window.location.href = url;
} catch (e) {
const choice = confirm('Billing portal would open here.\n\nIn demo mode, you can:\n- Click OK to "cancel" your subscription (downgrade to free)\n- Click Cancel to keep current plan');
if (choice) {
this.user.plan = 'free';
this.user.subscriptionStatus = 'cancelled';
this.user.stripeSubscriptionId = null;
this.user.creditsUsedThisCycle = 0;
this.user.creditsResetDate = this.getNextResetDate();
this.save();
this.notifyChange();
}
}
}

getApiKey() { return this.user.apiKey; }
}

const auth = new Auth();
window.auth = auth;
window.CONFIG = CONFIG;
