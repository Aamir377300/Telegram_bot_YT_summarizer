/**
 * index.js — Main Telegram Bot Entry Point
 * YouTube Summarizer & Q&A Bot using Groq + grammy
 *
 * Flow:
 *   1. User sends YouTube URL → fetch transcript → generate summary
 *   2. User sends question → Q&A using transcript context
 *   3. /language <code> → switch language
 *   4. /deepdive, /actionpoints → advanced commands
 */

import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: resolve(__dirname, '../.env') });
import { Bot, session } from 'grammy';
import { extractVideoId, isYouTubeUrl, fetchTranscript } from './transcript.js';
import { summarizeVideo } from './summarizer.js';
import { answerQuestion, isValidQuestion } from './qa.js';
import { detectLanguageRequest, getLanguageDisplay } from './languages.js';
import {
  getSession,
  setSession,
  clearSession,
  getUserLanguage,
  setUserLanguage,
  getSessionStats
} from './session.js';
import {
  handleStart,
  handleHelp,
  handleLanguage,
  handleClear,
  handleDeepdive,
  handleActionPoints,
  sendLongMessage
} from './commands.js';

// ─── Env Validation ──────────────────────────────────────────────────────────
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const GROQ_API_KEY = process.env.GROQ_API_KEY;

if (!TELEGRAM_BOT_TOKEN) {
  console.error('❌ TELEGRAM_BOT_TOKEN is not set in .env');
  process.exit(1);
}
if (!GROQ_API_KEY) {
  console.error('❌ GROQ_API_KEY is not set in .env');
  process.exit(1);
}

// ─── Rate Limiting ────────────────────────────────────────────────────────────
const userRequests = new Map();
const RATE_LIMIT_WINDOW = 60 * 1000; // 1 minute
const RATE_LIMIT_MAX = 10;

function checkRateLimit(userId) {
  const now = Date.now();
  const history = userRequests.get(userId) || [];
  const recent = history.filter(t => now - t < RATE_LIMIT_WINDOW);
  if (recent.length >= RATE_LIMIT_MAX) return false;
  recent.push(now);
  userRequests.set(userId, recent);
  return true;
}

// ─── Bot Initialization ───────────────────────────────────────────────────────
const bot = new Bot(TELEGRAM_BOT_TOKEN);

// ─── Command Handlers ─────────────────────────────────────────────────────────
bot.command('start', handleStart);
bot.command('help', handleHelp);
bot.command('clear', handleClear);
bot.command('deepdive', handleDeepdive);
bot.command('actionpoints', handleActionPoints);

bot.command('language', async (ctx) => {
  await handleLanguage(ctx);
});

// /summary <url> command
bot.command('summary', async (ctx) => {
  const url = ctx.match?.trim();
  if (!url) {
    await ctx.reply('Please provide a YouTube URL:\n`/summary https://youtube.com/watch?v=...`', {
      parse_mode: 'Markdown'
    });
    return;
  }
  // Process the url as if the user sent it as a message
  await processYouTubeUrl(ctx, url);
});

// ─── Main Message Handler ─────────────────────────────────────────────────────
bot.on('message:text', async (ctx) => {
  const userId = ctx.from?.id;
  const text = ctx.message.text?.trim();

  if (!text) return;

  // Rate limiting
  if (!checkRateLimit(userId)) {
    await ctx.reply('⚠️ Too many requests. Please wait a moment and try again.');
    return;
  }

  // ── Check for language switch request in natural language ─────────────────
  const langMatch = detectLanguageRequest(text);
  if (langMatch) {
    setUserLanguage(userId, langMatch.lang);
    await ctx.reply(
      `✅ Language set to ${getLanguageDisplay(langMatch.lang)}!\n\nSend a YouTube link to get a summary in this language.`,
      { parse_mode: 'Markdown' }
    );
    return;
  }

  // ── Check if message contains a YouTube URL ───────────────────────────────
  if (isYouTubeUrl(text)) {
    // Extract URL from message (in case there's extra text)
    const urlMatch = text.match(/https?:\/\/(?:www\.)?(?:youtube\.com|youtu\.be)\S+/);
    const url = urlMatch ? urlMatch[0] : text;
    await processYouTubeUrl(ctx, url);
    return;
  }

  // ── Q&A mode: answer question using active session ─────────────────────────
  if (isValidQuestion(text)) {
    const session = getSession(userId);
    if (!session?.transcript) {
      await ctx.reply(
        "ℹ️ *No video loaded yet!*\n\nSend a YouTube link first, then ask your question.",
        { parse_mode: 'Markdown' }
      );
      return;
    }

    // Show "typing..." indicator
    await ctx.replyWithChatAction('typing');

    try {
      const language = getUserLanguage(userId);
      const answer = await answerQuestion(text, session.transcript, session.summary, language);
      await sendLongMessage(ctx, answer);
    } catch (err) {
      console.error('[Q&A] Error:', err.message);
      await ctx.reply('❌ Could not answer your question. Please try again.');
    }
    return;
  }

  // Fallback
  await ctx.reply(
    "I didn't understand that.\n\n📺 Send a *YouTube URL* to summarize a video\n💬 Or ask a *question* about the last video you sent\n\n/help — see all commands",
    { parse_mode: 'Markdown' }
  );
});

// ─── YouTube Processing Function ──────────────────────────────────────────────
/**
 * Core pipeline: URL → transcript → summary → store session
 * @param {object} ctx grammy context
 * @param {string} url YouTube URL
 */
async function processYouTubeUrl(ctx, url) {
  const userId = ctx.from?.id;

  // Extract video ID
  const videoId = extractVideoId(url);
  if (!videoId) {
    await ctx.reply(
      '❌ *Invalid YouTube URL*\n\nPlease send a valid YouTube link like:\n`https://youtube.com/watch?v=dQw4w9WgXcQ`\nor\n`https://youtu.be/dQw4w9WgXcQ`',
      { parse_mode: 'Markdown' }
    );
    return;
  }

  const language = getUserLanguage(userId);

  // Send initial "processing" message
  const processingMsg = await ctx.reply('⏳ *Processing your YouTube video...*\n\n📝 Fetching transcript...', {
    parse_mode: 'Markdown'
  });

  let transcript;
  let transcriptText;

  // Step 1: Fetch transcript
  try {
    const result = await fetchTranscript(videoId);
    transcript = result.items;
    transcriptText = result.text;
    const cacheNote = result.fromCache ? ' _(cached)_' : '';
    console.log(`[Transcript] videoId=${videoId} len=${transcriptText.length} cached=${result.fromCache}`);

    // Update message
    try {
      await ctx.api.editMessageText(
        ctx.chat.id,
        processingMsg.message_id,
        `⏳ *Processing your YouTube video...*\n\n✅ Transcript fetched${cacheNote}\n🧠 Generating summary...`,
        { parse_mode: 'Markdown' }
      );
    } catch (_) { /* ignore edit failures */ }

  } catch (err) {
    console.error('[Transcript] Error:', err.message);
    const isUnavailable = err.message?.includes('TRANSCRIPT_UNAVAILABLE') ||
      err.message?.includes('Could not get') ||
      err.message?.includes('disabled') ||
      err.message?.includes('unavailable');

    try {
      await ctx.api.deleteMessage(ctx.chat.id, processingMsg.message_id);
    } catch (_) { /* ignore */ }

    if (isUnavailable) {
      await ctx.reply(
        '❌ *No transcript available* for this video.\n\nThis can happen when:\n• Transcripts are disabled by the uploader\n• The video is private or age-restricted\n• The video is a live stream\n\nTry a different video!',
        { parse_mode: 'Markdown' }
      );
    } else {
      await ctx.reply(`❌ Could not fetch transcript: ${err.message}\n\nPlease try again or use a different video.`);
    }
    return;
  }

  // Step 2: Generate summary
  let summary;
  try {
    summary = await summarizeVideo(videoId, transcriptText, language);
    console.log(`[Summary] videoId=${videoId} lang=${language} len=${summary.length}`);
  } catch (err) {
    console.error('[Summary] Error:', err.message);
    try {
      await ctx.api.deleteMessage(ctx.chat.id, processingMsg.message_id);
    } catch (_) { /* ignore */ }
    await ctx.reply('❌ Could not generate summary. Please try again.');
    return;
  }

  // Step 3: Store session
  setSession(userId, {
    videoId,
    transcript: transcriptText,
    summary,
    url
  });

  // Step 4: Delete processing message and send summary
  try {
    await ctx.api.deleteMessage(ctx.chat.id, processingMsg.message_id);
  } catch (_) { /* ignore */ }

  // Build header
  const langDisplay = getUserLanguage(userId) !== 'en' ? ` _(${getLanguageDisplay(getUserLanguage(userId))})_` : '';
  const header = `🎥 *VIDEO SUMMARY*${langDisplay}\n\n`;

  await sendLongMessage(ctx, header + summary);

  // Footer with hints
  await ctx.reply(
    '─────────────────\n💬 *Ask a question* about this video — just type it!\n🔍 `/deepdive` — detailed analysis\n✅ `/actionpoints` — extract action items\n🌐 `/language hi` — get summary in Hindi (or kn, ta, te, mr)\n🗑️ `/clear` — start fresh',
    { parse_mode: 'Markdown' }
  );
}

// ─── Error Handling ───────────────────────────────────────────────────────────
bot.catch((err) => {
  const ctx = err.ctx;
  console.error(`[Bot Error] Update ${ctx.update.update_id}:`, err.error);

  // Try to notify user
  ctx.reply('❌ An unexpected error occurred. Please try again.')
    .catch(e => console.error('[Bot] Failed to send error message:', e.message));
});

// ─── Startup ──────────────────────────────────────────────────────────────────
console.log('🚀 YouTube Summarizer Bot starting...');
console.log('📡 Connecting to Telegram...');

bot.start({
  onStart: (botInfo) => {
    console.log(`✅ Bot started! Username: @${botInfo.username}`);
    console.log(`🔗 Link: https://t.me/${botInfo.username}`);
    console.log('─────────────────────────────────────────');
    console.log('Features active:');
    console.log('  ✅ YouTube transcript extraction');
    console.log('  ✅ AI summarization via Groq (llama-3.3-70b-versatile)');
    console.log('  ✅ Context-aware Q&A');
    console.log('  ✅ Multi-language: EN, HI, KN, TA, TE, MR');
    console.log('  ✅ Smart caching (transcript 1h, summary 30m, session 15m)');
    console.log('  ✅ Rate limiting (10 req/min per user)');
    console.log('─────────────────────────────────────────');
  }
});

// Graceful shutdown
process.once('SIGINT', () => {
  console.log('\n🛑 Shutting down bot...');
  bot.stop();
});
process.once('SIGTERM', () => {
  console.log('\n🛑 Shutting down bot...');
  bot.stop();
});
