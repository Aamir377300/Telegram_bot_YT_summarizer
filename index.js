// Main Telegram Bot Entry Point
// YouTube Summarizer with Groq AI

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

// Environment validation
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

// Rate limiting (10 requests per minute per user)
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

// Bot initialization
const bot = new Bot(TELEGRAM_BOT_TOKEN);

// Command handlers
bot.command('start', handleStart);
bot.command('help', handleHelp);
bot.command('clear', handleClear);
bot.command('deepdive', handleDeepdive);
bot.command('actionpoints', handleActionPoints);

bot.command('language', async (ctx) => {
  await handleLanguage(ctx);
});

// /summary command
bot.command('summary', async (ctx) => {
  const url = ctx.match?.trim();
  if (!url) {
    await ctx.reply('Please provide a YouTube URL:\n`/summary https://youtube.com/watch?v=...`', {
      parse_mode: 'Markdown'
    });
    return;
  }
  await processYouTubeUrl(ctx, url);
});

// Main message handler
bot.on('message:text', async (ctx) => {
  const userId = ctx.from?.id;
  const text = ctx.message.text?.trim();

  if (!text) return;

  if (!checkRateLimit(userId)) {
    await ctx.reply('Too many requests. Please wait a moment and try again.');
    return;
  }

  // Check for language switch request
  const langMatch = detectLanguageRequest(text);
  if (langMatch) {
    setUserLanguage(userId, langMatch.lang);
    const existingSession = getSession(userId);

    // Re-summarize current video in new language if available
    if (existingSession?.transcript) {
      await ctx.reply(
        `Language set to ${getLanguageDisplay(langMatch.lang)}!\n\n*Re-summarizing the current video in ${getLanguageDisplay(langMatch.lang)}...*`,
        { parse_mode: 'Markdown' }
      );
      try {
        const newSummary = await summarizeVideo(existingSession.videoId, existingSession.transcript, langMatch.lang);
        setSession(userId, { ...existingSession, summary: newSummary });
        const langDisplay = ` _(${getLanguageDisplay(langMatch.lang)})_`;
        await sendLongMessage(ctx, `*VIDEO SUMMARY*${langDisplay}\n\n` + newSummary);
        await ctx.reply(
          '─────────────────\n*Ask a question* about this video — just type it!\n`/deepdive` — detailed analysis\n`/actionpoints` — extract action items\n`/clear` — start fresh',
          { parse_mode: 'Markdown' }
        );
      } catch (err) {
        console.error('[Language Re-summarize] Error:', err.message);
        await ctx.reply('Could not re-summarize in the selected language. Please try again.');
      }
    } else {
      // No active session
      await ctx.reply(
        `Language set to ${getLanguageDisplay(langMatch.lang)}!\n\nSend a YouTube link to get a summary in this language.`,
        { parse_mode: 'Markdown' }
      );
    }
    return;
  }

  // Check for YouTube URL
  if (isYouTubeUrl(text)) {
    const urlMatch = text.match(/https?:\/\/(?:www\.)?(?:youtube\.com|youtu\.be)\S+/);
    const url = urlMatch ? urlMatch[0] : text;
    await processYouTubeUrl(ctx, url);
    return;
  }

  // Q&A mode
  if (isValidQuestion(text)) {
    const session = getSession(userId);
    if (!session?.transcript) {
      await ctx.reply(
        "*No video loaded yet!*\n\nSend a YouTube link first, then ask your question.",
        { parse_mode: 'Markdown' }
      );
      return;
    }

    await ctx.replyWithChatAction('typing');

    try {
      const language = getUserLanguage(userId);
      const answer = await answerQuestion(text, session.transcript, session.summary, language);
      await sendLongMessage(ctx, answer);
    } catch (err) {
      console.error('[Q&A] Error:', err.message);
      await ctx.reply('Could not answer your question. Please try again.');
    }
    return;
  }

  // Fallback
  await ctx.reply(
    "I didn't understand that.\n\nSend a *YouTube URL* to summarize a video\nOr ask a *question* about the last video you sent\n\n/help — see all commands",
    { parse_mode: 'Markdown' }
  );
});

// Process YouTube URL
async function processYouTubeUrl(ctx, url) {
  const userId = ctx.from?.id;

  const videoId = extractVideoId(url);
  if (!videoId) {
    await ctx.reply(
      '*Invalid YouTube URL*\n\nPlease send a valid YouTube link like:\n`https://youtube.com/watch?v=dQw4w9WgXcQ`\nor\n`https://youtu.be/dQw4w9WgXcQ`',
      { parse_mode: 'Markdown' }
    );
    return;
  }

  const language = getUserLanguage(userId);

  const processingMsg = await ctx.reply('*Processing your YouTube video...*\n\nFetching transcript...', {
    parse_mode: 'Markdown'
  });

  let transcript;
  let transcriptText;

  // Fetch transcript
  try {
    const result = await fetchTranscript(videoId);
    transcript = result.items;
    transcriptText = result.text;
    const cacheNote = result.fromCache ? ' _(cached)_' : '';
    console.log(`[Transcript] videoId=${videoId} len=${transcriptText.length} cached=${result.fromCache}`);

    try {
      await ctx.api.editMessageText(
        ctx.chat.id,
        processingMsg.message_id,
        `*Processing your YouTube video...*\n\nTranscript fetched${cacheNote}\nGenerating summary...`,
        { parse_mode: 'Markdown' }
      );
    } catch (_) {}

  } catch (err) {
    console.error('[Transcript] Error:', err.message);
    const isUnavailable = err.message?.includes('TRANSCRIPT_UNAVAILABLE') ||
      err.message?.includes('Could not get') ||
      err.message?.includes('disabled') ||
      err.message?.includes('unavailable');

    try {
      await ctx.api.deleteMessage(ctx.chat.id, processingMsg.message_id);
    } catch (_) {}

    if (isUnavailable) {
      await ctx.reply(
        '*No transcript available* for this video.\n\nThis can happen when:\n• Transcripts are disabled by the uploader\n• The video is private or age-restricted\n• The video is a live stream\n\nTry a different video!',
        { parse_mode: 'Markdown' }
      );
    } else {
      await ctx.reply(`Could not fetch transcript: ${err.message}\n\nPlease try again or use a different video.`);
    }
    return;
  }

  // Generate summary
  let summary;
  try {
    summary = await summarizeVideo(videoId, transcriptText, language);
    console.log(`[Summary] videoId=${videoId} lang=${language} len=${summary.length}`);
  } catch (err) {
    console.error('[Summary] Error:', err.message);
    try {
      await ctx.api.deleteMessage(ctx.chat.id, processingMsg.message_id);
    } catch (_) {}
    await ctx.reply('Could not generate summary. Please try again.');
    return;
  }

  // Store session
  setSession(userId, {
    videoId,
    transcript: transcriptText,
    summary,
    url
  });

  // Send summary
  try {
    await ctx.api.deleteMessage(ctx.chat.id, processingMsg.message_id);
  } catch (_) {}

  const langDisplay = getUserLanguage(userId) !== 'en' ? ` _(${getLanguageDisplay(getUserLanguage(userId))})_` : '';
  const header = `*VIDEO SUMMARY*${langDisplay}\n\n`;

  await sendLongMessage(ctx, header + summary);

  await ctx.reply(
    '─────────────────\n*Ask a question* about this video — just type it!\n`/deepdive` — detailed analysis\n`/actionpoints` — extract action items\n`/language hi` — get summary in Hindi (or kn, ta, te, mr)\n`/clear` — start fresh',
    { parse_mode: 'Markdown' }
  );
}

// Error handling
bot.catch((err) => {
  const ctx = err.ctx;
  console.error(`[Bot Error] Update ${ctx.update.update_id}:`, err.error);

  ctx.reply('An unexpected error occurred. Please try again.')
    .catch(e => console.error('[Bot] Failed to send error message:', e.message));
});

// Startup
console.log('YouTube Summarizer Bot starting...');
console.log('Connecting to Telegram...');

bot.start({
  onStart: (botInfo) => {
    console.log(`Bot started! Username: @${botInfo.username}`);
    console.log(`Link: https://t.me/${botInfo.username}`);
    console.log('─────────────────────────────────────────');
    console.log('Features active:');
    console.log('  - YouTube transcript extraction');
    console.log('  - AI summarization via Groq (llama-3.3-70b-versatile)');
    console.log('  - Context-aware Q&A');
    console.log('  - Multi-language: EN, HI, KN, TA, TE, MR');
    console.log('  - Smart caching (transcript 1h, summary 30m, session 15m)');
    console.log('  - Rate limiting (10 req/min per user)');
    console.log('─────────────────────────────────────────');
  }
});

// Graceful shutdown
process.once('SIGINT', () => {
  console.log('\nShutting down bot...');
  bot.stop();
});
process.once('SIGTERM', () => {
  console.log('\nShutting down bot...');
  bot.stop();
});
