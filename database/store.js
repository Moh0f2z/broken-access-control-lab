'use strict';

/**
 * In-memory data store for the lab.
 *
 * Every record is fictional. The store is created fresh for each application
 * instance, which keeps tests isolated and makes the lab safe to reset by
 * simply restarting the process.
 *
 * User IDs are intentionally chosen so that the examples used throughout the
 * lessons match real records:
 *   Alice   = 10 (regular user)
 *   Bob     = 9  (regular user)
 *   Charlie = 1  (administrator)
 */
function createStore() {
  const users = [
    { id: 1, username: 'charlie', name: 'Charlie Admin', role: 'admin', email: 'charlie@example.test', phone: '+1-555-0101', department: 'IT' },
    { id: 2, username: 'ivan', name: 'Ivan User', role: 'user', email: 'ivan@example.test', phone: '+1-555-0102', department: 'Sales' },
    { id: 3, username: 'judy', name: 'Judy User', role: 'user', email: 'judy@example.test', phone: '+1-555-0103', department: 'Support' },
    { id: 4, username: 'dana', name: 'Dana User', role: 'user', email: 'dana@example.test', phone: '+1-555-0104', department: 'Finance' },
    { id: 5, username: 'eve', name: 'Eve User', role: 'user', email: 'eve@example.test', phone: '+1-555-0105', department: 'Marketing' },
    { id: 6, username: 'frank', name: 'Frank User', role: 'user', email: 'frank@example.test', phone: '+1-555-0106', department: 'Engineering' },
    { id: 7, username: 'grace', name: 'Grace User', role: 'user', email: 'grace@example.test', phone: '+1-555-0107', department: 'Engineering' },
    { id: 8, username: 'heidi', name: 'Heidi User', role: 'user', email: 'heidi@example.test', phone: '+1-555-0108', department: 'HR' },
    { id: 9, username: 'bob', name: 'Bob User', role: 'user', email: 'bob@example.test', phone: '+1-555-0109', department: 'Sales' },
    { id: 10, username: 'alice', name: 'Alice User', role: 'user', email: 'alice@example.test', phone: '+1-555-0110', department: 'Engineering' }
  ];

  const messages = [
    { id: 1, ownerId: 10, from: 'charlie', subject: 'Welcome', body: 'Alice, your onboarding is complete.' },
    { id: 2, ownerId: 10, from: 'bob', subject: 'Project kickoff', body: 'Can we move the kickoff to Friday?' },
    { id: 3, ownerId: 9, from: 'alice', subject: 'Re: Project kickoff', body: 'Friday works for me.' },
    { id: 4, ownerId: 9, from: 'dana', subject: 'Invoice question', body: 'Please review the attached invoice.' },
    { id: 5, ownerId: 4, from: 'charlie', subject: 'Budget', body: 'Finance review is scheduled.' },
    { id: 6, ownerId: 5, from: 'grace', subject: 'Campaign', body: 'The Q3 campaign draft is ready.' }
  ];

  const projects = [
    { id: 5, ownerId: 9, name: 'Bob private project', budgetCents: 500000, confidential: true },
    { id: 6, ownerId: 10, name: 'Alice project', budgetCents: 250000, confidential: false },
    { id: 7, ownerId: 4, name: 'Finance migration', budgetCents: 900000, confidential: true }
  ];

  const documents = [
    { id: 7, ownerId: 10, title: 'Alice draft', status: 'draft', classification: 'internal' },
    { id: 8, ownerId: 9, title: 'Bob contract', status: 'pending', classification: 'confidential' },
    { id: 9, ownerId: 1, title: 'Admin runbook', status: 'approved', classification: 'restricted' }
  ];

  const orders = [
    { id: 100, ownerId: 10, status: 'created', totalCents: 4900, items: [{ sku: 'LAB-1', qty: 1, unitCents: 4900 }] },
    { id: 101, ownerId: 9, status: 'paid', totalCents: 9900, items: [{ sku: 'LAB-2', qty: 1, unitCents: 9900 }] },
    { id: 102, ownerId: 10, status: 'paid', totalCents: 19900, items: [{ sku: 'LAB-3', qty: 2, unitCents: 9950 }] }
  ];

  const wallets = [
    { userId: 10, balanceCents: 10000 },
    { userId: 9, balanceCents: 5000 },
    { userId: 4, balanceCents: 7500 }
  ];

  const adminSettings = {
    maintenanceMode: false,
    signupEnabled: true,
    auditRetentionDays: 365,
    featureFlags: { betaBilling: false, newAdminConsole: true }
  };

  const catalog = {
    'LAB-1': { name: 'Lab widget', priceCents: 4900 },
    'LAB-2': { name: 'Lab gadget', priceCents: 9900 },
    'LAB-3': { name: 'Lab bundle', priceCents: 9950 }
  };

  return {
    users,
    messages,
    projects,
    documents,
    orders,
    wallets,
    adminSettings,
    catalog,
    exportsByUser: {},
    audit: []
  };
}

function findUser(store, id) {
  return store.users.find((u) => u.id === Number(id));
}

function findUserByUsername(store, username) {
  return store.users.find((u) => u.username === String(username).toLowerCase());
}

function findMessage(store, id) {
  return store.messages.find((m) => m.id === Number(id));
}

function findProject(store, id) {
  return store.projects.find((p) => p.id === Number(id));
}

function findDocument(store, id) {
  return store.documents.find((d) => d.id === Number(id));
}

function findOrder(store, id) {
  return store.orders.find((o) => o.id === Number(id));
}

function findWallet(store, userId) {
  return store.wallets.find((w) => w.userId === Number(userId));
}

function publicUser(user) {
  if (!user) return null;
  return { id: user.id, username: user.username, name: user.name, role: user.role };
}

function privateUser(user) {
  if (!user) return null;
  return { ...user };
}

function recordAudit(store, actorId, action, target) {
  store.audit.push({
    at: new Date().toISOString(),
    actorId: actorId ?? null,
    action,
    target: target ?? null
  });
}

module.exports = {
  createStore,
  findUser,
  findUserByUsername,
  findMessage,
  findProject,
  findDocument,
  findOrder,
  findWallet,
  publicUser,
  privateUser,
  recordAudit
};
