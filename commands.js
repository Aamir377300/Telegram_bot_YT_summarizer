/**
 * commands.js — Telegram command handlers
 * Handlers for /start, /help, /summary, /language, /clear, /deepdive, /actionpoints
 */

import { getSession, setSession, clearSession, setUserLanguage, getUserLanguage } from './session.js';
import { resolveLanguageCode, getLanguageDisplay, SUPPORTED_LANGUAGES, UI } from './languages.js';
import { summarizeVideo, deepDiveAnalysis, extractActionPoints } from './summarizer.js';
import { deepDiveAnalysis as _deepDive } from './summarizer.js';

/**
 * /start command
 */
export async function handleStart(ctx) {
  await ctx.reply(UI.en.start, { parse_mode: 'Markdown' });
}

/**
 * /help command
 */
export async function handleHelp(ctx) {
  await ctx.reply(UI.en.help, { parse_mode: 'Markdown' });
}

/**
 * /language <code> command
 * Sets the user's preferred language
 */
export async function handleLanguage(ctx) {
  const userId = ctx.from?.id;
  const args = ctx.match?.trim(); // text after /language

  if (!args) {
    const langList = Object.entries(SUPPORTED_LANGUAGES)
      .map(([code, info]) => `• \`${code}\` — ${info.flag} ${info.native} (${info.name})`)
      .join('\n');
    await ctx.reply(`*Available Languages:*\n\n${langList}\n\nUsage: /language hi`, { parse_mode: 'Markdown' });
    return;
  }

  const code = resolveLanguageCode(args);
  if (!code) {
    await ctx.reply(UI.en.langUnknown(args), { parse_mode: 'Markdown' });
    return;
  }

  setUserLanguage(userId, code);
  await ctx.reply(UI.en.langSet(code), { parse_mode: 'Markdown' });
}

/**
 * /clear command
 * Resets user session context
 */
export async function handleClear(ctx) {
  clearSession(ctx.from?.id);
  await ctx.reply(UI.en.cleared, { parse_mode: 'Markdown' });
}

/**
 * /summary <url> command
 * Processes a YouTube URL directly from a command
 */
export async function handleSummaryCommand(ctx) {
  const url = ctx.match?.trim();
  if (!url) {
    await ctx.reply('Please provide a YouTube URL:\n`/summary https://youtube.com/watch?v=...`', { parse_mode: 'Markdown' });
    return;
  }
  // Delegate to the URL handler which is imported in index.js
  // We call it with the URL embedded in the message text
  ctx._overrideUrl = url;
  return url; // Return URL to be handled by index.js
}

/**
 * /deepdive command
 * Detailed analysis of the last loaded video
 */
export async function handleDeepdive(ctx) {
  const userId = ctx.from?.id;
  const session = getSession(userId);

  if (!session?.transcript) {
    await ctx.reply(UI.en.noSession, { parse_mode: 'Markdown' });
    return;
  }

  await ctx.reply('🔍 *Generating deep-dive analysis...*', { parse_mode: 'Markdown' });

  try {
    const language = getUserLanguage(userId);
    const analysis = await deepDiveAnalysis(session.transcript, session.summary, language);
    await sendLongMessage(ctx, analysis);
  } catch (err) {
    console.error('[deepdive] Error:', err.message);
    await ctx.reply(UI.en.error);
  }
}

/**
 * /actionpoints command
 * Extract action items from last loaded video
 */
export async function handleActionPoints(ctx) {
  const userId = ctx.from?.id;
  const session = getSession(userId);

  if (!session?.transcript) {
    await ctx.reply(UI.en.noSession, { parse_mode: 'Markdown' });
    return;
  }

  await ctx.reply('✅ *Extracting action points...*', { parse_mode: 'Markdown' });

  try {
    const language = getUserLanguage(userId);
    const actions = await extractActionPoints(session.transcript, language);
    await sendLongMessage(ctx, actions);
  } catch (err) {
    console.error('[actionpoints] Error:', err.message);
    await ctx.reply(UI.en.error);
  }
}

/**
 * Send a long message by splitting it into chunks
 * Telegram max message length: 4096 characters
 * @param {object} ctx
 * @param {string} text
 */
export async function sendLongMessage(ctx, text) {
  const MAX_LEN = 4000;
  if (text.length <= MAX_LEN) {
    await ctx.reply(text, { parse_mode: 'Markdown' });
    return;
  }

  // Split on double newlines (paragraph boundaries)
  const parts = [];
  let current = '';
  const paragraphs = text.split('\n\n');

  for (const para of paragraphs) {
    if ((current + para + '\n\n').length > MAX_LEN) {
      if (current) parts.push(current.trim());
      current = para + '\n\n';
    } else {
      current += para + '\n\n';
    }
  }
  if (current.trim()) parts.push(current.trim());

  for (const part of parts) {
    await ctx.reply(part, { parse_mode: 'Markdown' });
    // Small delay to avoid flooding
    await new Promise(r => setTimeout(r, 300));
  }
}
