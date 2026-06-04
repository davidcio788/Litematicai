const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const Stripe = require('stripe');
const Anthropic = require('@anthropic-ai/sdk');
const Database = require('better-sqlite3');
const crypto = require('crypto');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.raw({ type: 'application/json', limit: '10mb' }));

// ============================================
// CONFIG - PUT YOUR REAL KEYS HERE
// ============================================
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || 'PASTE_YOUR_GOOGLE_CLIENT_ID_HERE.apps.googleusercontent.com';
const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || 'sk_test_YOUR_STRIPE_SECRET';
const STRIPE_PUBLISHABLE_KEY = process.env.STRIPE_PUBLISHABLE_KEY || 'pk_test_YOUR_STRIPE_PUBLISHABLE';
const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || '';
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || 'sk-ant-api03-YOUR_KEY';
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
const PORT = process.env.PORT || 3000;

const stripe = new Stripe(STRIPE_SECRET_KEY);
const googleClient = new OAuth2Client(GOOGLE_CLIENT_ID);
const anthropic = new Anthropic({ apiKey: ANTHROPIC_API_KEY });

// ============================================
// DATABASE (SQLite, no setup needed)
// ============================================
const db = new Database(path.join(__dirname, 'litematicai.db'));
db.exec(`
CREATE TABLE IF NOT EXISTS users (
id TEXT PRIMARY KEY,
email TEXT UNIQUE NOT NULL,
name TEXT,
picture TEXT,
plan TEXT DEFAULT 'free',
credits_used_this_cycle INT DEFAULT 0,
credits_reset_date TEXT,
stripe_customer_id TEXT,
stripe_subscription_id TEXT,
api_key TEXT UNIQUE,
subscription_status TEXT DEFAULT 'inactive',
current_period_end TEXT,
created_at TEXT DEFAULT (datetime('now'))
);
`);

function generateApiKey(plan) {
const prefix = plan === 'studio' ? 'lm-studio' : plan === 'pro' ? 'lm-pro' : 'lm-free';
return prefix + '-' + crypto.randomBytes(16).toString('hex');
}

function signJwt(user) {
return jwt.sign({ userId: user.id, email: user.email }, JWT_SECRET, { expiresIn: '30d' });
}

function authMiddleware(req, res, next) {
const auth = req.headers.authorization;
if (!auth) return res.status(401).json({ error: 'No token' });
try {
const decoded = jwt.verify(auth.replace('Bearer ', ''), JWT_SECRET);
req.userId = decoded.userId;
next();
} catch (e) {
res.status(401).json({ error: 'Invalid token' });
}
}

const findUser = (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id);
const findUserByEmail = (email) => db.prepare('SELECT * FROM users WHERE email = ?').get(email);
const insertUser = db.prepare(`
INSERT INTO users (id, email, name, picture, api_key, credits_reset_date)
VALUES (?, ?, ?, ?, ?, ?)
`);
const updateUser = (id, fields) => {
const sets = Object.keys(fields).map(k => `${k} = ?`).join(', ');
const vals = Object.values(fields);
db.prepare(`UPDATE users SET ${sets} WHERE id = ?`).run(...vals, id);
};

// ============================================
// AUTH ENDPOINTS
// ============================================
app.post('/api/auth/google', async (req, res) => {
try {
const { googleAccessToken, googleUser } = req.body;

let payload;
try {
// Verify with Google
const ticket = await googleClient.verifyIdToken({
idToken: googleAccessToken,
audience: GOOGLE_CLIENT_ID,
});
payload = ticket.getPayload();
} catch (e) {
// Dev fallback: trust the user info sent from frontend
console.warn('Google token verify failed, using frontend data:', e.message);
payload = googleUser;
}

if (!payload?.email) return res.status(400).json({ error: 'No email' });

let user = findUserByEmail(payload.email);

if (!user) {
const id = 'user_' + crypto.randomBytes(8).toString('hex');
const apiKey = generateApiKey('free');
const resetDate = new Date();
resetDate.setMonth(resetDate.getMonth() + 1);
resetDate.setDate(1);
insertUser.run(id, payload.email, payload.name, payload.picture, apiKey, resetDate.toISOString());
user = findUser(id);
}

const token = signJwt(user);
res.json({
token,
user: {
id: user.id, email: user.email, name: user.name, picture: user.picture,
plan: user.plan, apiKey: user.api_key,
creditsUsedThisCycle: user.credits_used_this_cycle,
creditsResetDate: user.credits_reset_date,
stripeCustomerId: user.stripe_customer_id,
stripeSubscriptionId: user.stripe_subscription_id,
subscriptionStatus: user.subscription_status,
currentPeriodEnd: user.current_period_end,
createdAt: user.created_at,
},
});
} catch (e) {
console.error('Auth error:', e);
res.status(500).json({ error: e.message });
}
});

app.post('/api/auth/signout', authMiddleware, (req, res) => res.json({ success: true }));

app.get('/api/auth/me', authMiddleware, (req, res) => {
const user = findUser(req.userId);
if (!user) return res.status(404).json({ error: 'Not found' });
res.json({
user: {
id: user.id, email: user.email, name: user.name, picture: user.picture,
plan: user.plan, apiKey: user.api_key,
creditsUsedThisCycle: user.credits_used_this_cycle,
creditsResetDate: user.credits_reset_date,
stripeCustomerId: user.stripe_customer_id,
stripeSubscriptionId: user.stripe_subscription_id,
subscriptionStatus: user.subscription_status,
currentPeriodEnd: user.current_period_end,
createdAt: user.created_at,
},
});
});

// ============================================
// STRIPE
// ============================================
app.post('/api/stripe/create-checkout', authMiddleware, async (req, res) => {
try {
const { priceId, planId, successUrl, cancelUrl } = req.body;
let user = findUser(req.userId);

let customerId = user.stripe_customer_id;
if (!customerId) {
const customer = await stripe.customers.create({
email: user.email,
name: user.name,
metadata: { userId: user.id },
});
customerId = customer.id;
updateUser(req.userId, { stripe_customer_id: customerId });
}

const session = await stripe.checkout.sessions.create({
customer: customerId,
mode: 'subscription',
line_items: [{ price: priceId, quantity: 1 }],
success_url: successUrl,
cancel_url: cancelUrl,
metadata: { userId: req.userId, planId },
subscription_data: { metadata: { userId: req.userId, planId } },
});

res.json({ url: session.url, sessionId: session.id });
} catch (e) {
console.error('Stripe error:', e);
res.status(500).json({ error: e.message });
}
});

app.post('/api/stripe/create-portal', authMiddleware, async (req, res) => {
try {
const user = findUser(req.userId);
if (!user.stripe_customer_id) return res.status(400).json({ error: 'No subscription' });
const session = await stripe.billingPortal.sessions.create({
customer: user.stripe_customer_id,
return_url: successUrl,
});
res.json({ url: session.url });
} catch (e) {
res.status(500).json({ error: e.message });
}
});

app.post('/api/stripe/webhook', (req, res) => {
const sig = req.headers['stripe-signature'];
let event;
try {
event = stripe.webhooks.constructEvent(req.body, sig, STRIPE_WEBHOOK_SECRET);
} catch (e) {
return res.status(400).send(`Webhook Error: ${e.message}`);
}

if (event.type === 'checkout.session.completed' || event.type.startsWith('customer.subscription')) {
const sub = event.data.object;
const userId = sub.metadata?.userId;
const planId = sub.metadata?.planId;
if (userId && planId) {
const newKey = generateApiKey(planId);
const resetDate = new Date(sub.current_period_end * 1000);
updateUser(userId, {
plan: planId,
stripe_subscription_id: sub.id,
subscription_status: sub.status,
current_period_end: new Date(sub.current_period_end * 1000).toISOString(),
credits_used_this_cycle: 0,
credits_reset_date: resetDate.toISOString(),
api_key: newKey,
});
console.log(`Updated user ${userId} to plan ${planId}`);
}
}

if (event.type === 'customer.subscription.deleted') {
const sub = event.data.object;
const userId = sub.metadata?.userId;
if (userId) {
updateUser(userId, {
plan: 'free',
subscription_status: 'cancelled',
stripe_subscription_id: null,
credits_used_this_cycle: 0,
});
}
}

res.json({ received: true });
});

// ============================================
// AI GENERATION PROXY
// ============================================
app.post('/api/generate', authMiddleware, async (req, res) => {
try {
const apiKey = req.headers['x-api-key'];
const user = findUser(req.userId);
if (!user) return res.status(401).json({ error: 'User not found' });
if (apiKey !== user.api_key) return res.status(401).json({ error: 'Invalid API key' });

const planLimits = { free: 3, pro: 200, studio: -1 };
const limit = planLimits[user.plan] || 3;
if (limit !== -1 && user.credits_used_this_cycle >= limit) {
return res.status(429).json({ error: 'No credits remaining' });
}

const { type, model, system, message, max_tokens } = req.body;

const response = await anthropic.messages.create({
model: model || 'claude-3-5-sonnet-20241022',
max_tokens: max_tokens || 16000,
system: system,
messages: [{ role: 'user', content: message }],
});

updateUser(req.userId, { credits_used_this_cycle: user.credits_used_this_cycle + 1 });

res.json({ text: response.content[0].text });
} catch (e) {
console.error('Generate error:', e);
res.status(500).json({ error: e.message });
}
});

app.get('/', (req, res) => res.json({ status: 'LitematicAI backend running' }));

app.listen(PORT, () => console.log(`LitematicAI API running on http://localhost:${PORT}`));
