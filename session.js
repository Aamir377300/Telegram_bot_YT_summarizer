/**
 * session.js — Per-user session management
 * Stores: videoId, transcript (chunked), summary, language preference
 * TTL: 15 minutes (auto-cleaned by node-cache)
 */

import NodeCache from 'node-cache';

// 15-minute TTL per session, cleanup every 2 minutes
const sessionStore = new NodeCache({ stdTTL: 900, checkperiod: 120 });

/**
 * Save or update user session
 * @param {string|number} userId
 * @param {object} data
 */
export function setSession(userId, data) {
  const key = `session_${userId}`;
  const existing = sessionStore.get(key) || {};
  sessionStore.set(key, { ...existing, ...data, updatedAt: Date.now() });
}

/**
 * Retrieve user session
 * @param {string|number} userId
 * @returns {object|null}
 */
export function getSession(userId) {
  return sessionStore.get(`session_${userId}`) || null;
}

/**
 * Clear user session
 * @param {string|number} userId
 */
export function clearSession(userId) {
  sessionStore.del(`session_${userId}`);
}

/**
 * Get user's preferred language, default 'en'
 * @param {string|number} userId
 * @returns {string}
 */
export function getUserLanguage(userId) {
  const session = getSession(userId);
  return session?.language || 'en';
}

/**
 * Set user's preferred language
 * @param {string|number} userId
 * @param {string} lang
 */
export function setUserLanguage(userId, lang) {
  setSession(userId, { language: lang });
}

/**
 * Get stats for monitoring
 */
export function getSessionStats() {
  return {
    activeSessions: sessionStore.keys().length,
    keys: sessionStore.keys()
  };
}
