// Per-user session management
// TTL: 15 minutes

import NodeCache from 'node-cache';

const sessionStore = new NodeCache({ stdTTL: 900, checkperiod: 120 });

// Save or update session
export function setSession(userId, data) {
  const key = `session_${userId}`;
  const existing = sessionStore.get(key) || {};
  sessionStore.set(key, { ...existing, ...data, updatedAt: Date.now() });
}

// Retrieve session
export function getSession(userId) {
  return sessionStore.get(`session_${userId}`) || null;
}

// Clear session
export function clearSession(userId) {
  sessionStore.del(`session_${userId}`);
}

// Get user language preference
export function getUserLanguage(userId) {
  const session = getSession(userId);
  return session?.language || 'en';
}

// Set user language preference
export function setUserLanguage(userId, lang) {
  setSession(userId, { language: lang });
}

// Get session stats
export function getSessionStats() {
  return {
    activeSessions: sessionStore.keys().length,
    keys: sessionStore.keys()
  };
}
