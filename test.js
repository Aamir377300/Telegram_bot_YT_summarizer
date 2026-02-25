/**
 * test.js — Automated tests for YouTube Summarizer Bot
 * Tests all core functionality without needing a live Telegram connection
 *
 * Run: node test.js
 */

import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: resolve(__dirname, '../.env') });
import { extractVideoId, isYouTubeUrl, formatTimestamp } from './transcript.js';
import { detectLanguageRequest, resolveLanguageCode, SUPPORTED_LANGUAGES } from './languages.js';
import { setSession, getSession, clearSession, getUserLanguage, setUserLanguage } from './session.js';
import { isValidQuestion } from './qa.js';

// ─── Test runner ─────────────────────────────────────────────────────────────
let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    const result = fn();
    if (result instanceof Promise) {
      return result.then(() => {
        console.log(`  ✅ ${name}`);
        passed++;
      }).catch(err => {
        console.log(`  ❌ ${name}: ${err.message}`);
        failed++;
      });
    }
    console.log(`  ✅ ${name}`);
    passed++;
  } catch (err) {
    console.log(`  ❌ ${name}: ${err.message}`);
    failed++;
  }
}

function assert(condition, msg) {
  if (!condition) throw new Error(msg || 'Assertion failed');
}

function assertEqual(a, b, msg) {
  if (a !== b) throw new Error(msg || `Expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
}

// ─── Test Suite 1: URL Extraction ─────────────────────────────────────────────
async function testUrlExtraction() {
  console.log('\n📌 TEST SUITE 1: URL Extraction');

  test('Standard youtube.com URL', () => {
    assertEqual(extractVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  });

  test('Short youtu.be URL', () => {
    assertEqual(extractVideoId('https://youtu.be/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  });

  test('URL without www', () => {
    assertEqual(extractVideoId('https://youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  });

  test('URL with additional query params', () => {
    assertEqual(extractVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=120s&list=PL123'), 'dQw4w9WgXcQ');
  });

  test('Embed URL', () => {
    assertEqual(extractVideoId('https://www.youtube.com/embed/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  });

  test('Shorts URL', () => {
    assertEqual(extractVideoId('https://www.youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  });

  test('Raw video ID', () => {
    assertEqual(extractVideoId('dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  });

  test('Invalid URL returns null', () => {
    assertEqual(extractVideoId('https://invalid.com'), null);
    assertEqual(extractVideoId('not a url'), null);
    assertEqual(extractVideoId(''), null);
    assertEqual(extractVideoId(null), null);
  });

  test('isYouTubeUrl detection', () => {
    assert(isYouTubeUrl('https://youtube.com/watch?v=abc'));
    assert(isYouTubeUrl('check this out: https://youtu.be/xyz'));
    assert(!isYouTubeUrl('https://google.com'));
    assert(!isYouTubeUrl(''));
  });
}

// ─── Test Suite 2: Timestamp Formatting ──────────────────────────────────────
async function testTimestamps() {
  console.log('\n⏱️  TEST SUITE 2: Timestamp Formatting');

  test('Seconds under 1 minute', () => {
    assertEqual(formatTimestamp(45), '0:45');
  });

  test('Exactly 1 minute', () => {
    assertEqual(formatTimestamp(60), '1:00');
  });

  test('Minutes and seconds', () => {
    assertEqual(formatTimestamp(125), '2:05');
  });

  test('Hour format', () => {
    assertEqual(formatTimestamp(3666), '1:01:06');
  });

  test('Zero', () => {
    assertEqual(formatTimestamp(0), '0:00');
  });
}

// ─── Test Suite 3: Language Support ──────────────────────────────────────────
async function testLanguageSupport() {
  console.log('\n🌐 TEST SUITE 3: Language Support');

  test('Resolve known language codes', () => {
    assertEqual(resolveLanguageCode('en'), 'en');
    assertEqual(resolveLanguageCode('hi'), 'hi');
    assertEqual(resolveLanguageCode('kn'), 'kn');
    assertEqual(resolveLanguageCode('ta'), 'ta');
    assertEqual(resolveLanguageCode('te'), 'te');
    assertEqual(resolveLanguageCode('mr'), 'mr');
  });

  test('Resolve language by name', () => {
    assertEqual(resolveLanguageCode('Hindi'), 'hi');
    assertEqual(resolveLanguageCode('hindi'), 'hi');
    assertEqual(resolveLanguageCode('Kannada'), 'kn');
    assertEqual(resolveLanguageCode('Tamil'), 'ta');
    assertEqual(resolveLanguageCode('Telugu'), 'te');
    assertEqual(resolveLanguageCode('Marathi'), 'mr');
  });

  test('Detect language in natural text', () => {
    const result = detectLanguageRequest('Summarize in Hindi');
    assert(result !== null, 'Should detect Hindi request');
    assertEqual(result.lang, 'hi');
  });

  test('Detect Kannada request', () => {
    const result = detectLanguageRequest('Please explain in Kannada');
    assert(result !== null, 'Should detect Kannada request');
    assertEqual(result.lang, 'kn');
  });

  test('No language detected for normal questions', () => {
    const result = detectLanguageRequest('What is the main topic?');
    assertEqual(result, null);
  });

  test('Unknown language code returns null', () => {
    assertEqual(resolveLanguageCode('xyz'), null);
    assertEqual(resolveLanguageCode(''), null);
    assertEqual(resolveLanguageCode(null), null);
  });

  test('All 6 languages are supported', () => {
    const codes = Object.keys(SUPPORTED_LANGUAGES);
    assert(codes.includes('en'));
    assert(codes.includes('hi'));
    assert(codes.includes('kn'));
    assert(codes.includes('ta'));
    assert(codes.includes('te'));
    assert(codes.includes('mr'));
    assertEqual(codes.length, 6);
  });
}

// ─── Test Suite 4: Session Management ────────────────────────────────────────
async function testSessionManager() {
  console.log('\n💾 TEST SUITE 4: Session Management');

  test('Store and retrieve session', () => {
    const userId = 'test_user_1';
    setSession(userId, { videoId: 'abc123', transcript: 'Hello world', summary: 'A summary' });
    const session = getSession(userId);
    assert(session !== null, 'Session should exist');
    assertEqual(session.videoId, 'abc123');
    assertEqual(session.transcript, 'Hello world');
  });

  test('Update session (merge fields)', () => {
    const userId = 'test_user_1';
    setSession(userId, { language: 'hi' });
    const session = getSession(userId);
    assertEqual(session.videoId, 'abc123'); // Previous data preserved
    assertEqual(session.language, 'hi');    // New data added
  });

  test('Clear session', () => {
    const userId = 'test_user_1';
    clearSession(userId);
    const session = getSession(userId);
    assertEqual(session, null);
  });

  test('Default language is English', () => {
    const userId = 'test_user_no_lang';
    assertEqual(getUserLanguage(userId), 'en');
  });

  test('Set and get language', () => {
    const userId = 'test_user_lang';
    setUserLanguage(userId, 'hi');
    assertEqual(getUserLanguage(userId), 'hi');
    setUserLanguage(userId, 'kn');
    assertEqual(getUserLanguage(userId), 'kn');
  });

  test('No session returns null', () => {
    assertEqual(getSession('nonexistent_user_xyz'), null);
  });
}

// ─── Test Suite 5: Groq API Connectivity ─────────────────────────────────────
async function testGroqConnectivity() {
  console.log('\n🤖 TEST SUITE 5: Groq API Connectivity');

  await test('Groq API key is configured', () => {
    assert(process.env.GROQ_API_KEY, 'GROQ_API_KEY must be set in .env');
    assert(process.env.GROQ_API_KEY.startsWith('gsk_'), 'GROQ_API_KEY should start with gsk_');
  });

  await test('Groq API responds correctly', async () => {
    const { default: Groq } = await import('groq-sdk');
    const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
    const response = await groq.chat.completions.create({
      model: 'llama-3.3-70b-versatile',
      messages: [{ role: 'user', content: 'Reply with exactly: "GROQ_TEST_OK"' }],
      temperature: 0,
      max_tokens: 20
    });
    const content = response.choices[0]?.message?.content || '';
    assert(content.includes('GROQ_TEST_OK'), `Expected GROQ_TEST_OK, got: "${content}"`);
  });
}

// ─── Test Suite 6: Transcript Fetching ───────────────────────────────────────
async function testTranscriptFetch() {
  console.log('\n📝 TEST SUITE 6: Transcript Fetching (Live)');

  // Using a well-known TED Talk with transcripts always available
  const TEST_VIDEO_ID = 'arj7oStGLkU'; // TED talk: How to speak so that people want to listen

  await test('Fetch real YouTube transcript', async () => {
    const { fetchTranscript } = await import('./transcript.js');
    const result = await fetchTranscript(TEST_VIDEO_ID);
    assert(result.items && result.items.length > 0, 'Should have transcript items');
    assert(result.text && result.text.length > 100, 'Should have non-empty transcript text');
    assert(typeof result.duration === 'number', 'Should have duration');
    console.log(`     → Got ${result.items.length} transcript segments, ${result.text.length} chars`);
  });

  await test('Second fetch hits cache', async () => {
    const { fetchTranscript } = await import('./transcript.js');
    const result = await fetchTranscript(TEST_VIDEO_ID);
    assert(result.fromCache === true, 'Second fetch should be from cache');
  });

  await test('Invalid video ID throws error', async () => {
    const { fetchTranscript } = await import('./transcript.js');
    try {
      await fetchTranscript('INVALIDVIDEOID1');
      assert(false, 'Should have thrown an error');
    } catch (err) {
      assert(err instanceof Error, 'Should throw an Error');
    }
  });
}

// ─── Test Suite 7: Summary Generation (Groq) ─────────────────────────────────
async function testSummaryGeneration() {
  console.log('\n📋 TEST SUITE 7: Summary Generation (Groq)');

  const sampleTranscript = `[0:00] Welcome to this video about machine learning.
[0:30] Today we'll cover neural networks and deep learning.
[1:00] Neural networks are inspired by the human brain.
[1:30] Deep learning uses multiple layers to process data.
[2:00] Applications include image recognition and natural language processing.
[2:30] Convolutional networks are great for images.
[3:00] GPT and BERT are examples of NLP models.
[3:30] Training requires large datasets and GPU compute.
[4:00] Transfer learning lets you use pre-trained models.
[4:30] In conclusion, deep learning is transforming many industries.`;

  await test('English summary has required sections', async () => {
    const { summarizeVideo } = await import('./summarizer.js');
    const summary = await summarizeVideo('test_vid_en', sampleTranscript, 'en');
    assert(summary.length > 100, 'Summary should be non-empty');
    // Check for key structural elements
    const hasOverview = summary.includes('OVERVIEW') || summary.includes('Overview') || summary.includes('overview');
    const hasPoints = summary.includes('KEY POINTS') || summary.includes('Key Points') || summary.includes('key points') || summary.includes('•');
    assert(hasOverview || hasPoints, 'Summary should have structured content');
    console.log(`     → Generated ${summary.length} char summary`);
  });

  await test('Hindi summary is generated', async () => {
    const { summarizeVideo } = await import('./summarizer.js');
    const summary = await summarizeVideo('test_vid_hi', sampleTranscript, 'hi');
    assert(summary.length > 50, 'Hindi summary should be non-empty');
    // Check for Devanagari script
    const hasDevanagari = /[\u0900-\u097F]/.test(summary);
    assert(hasDevanagari, 'Hindi summary should contain Devanagari script');
    console.log(`     → Hindi summary: ${summary.length} chars`);
  });
}

// ─── Test Suite 8: Q&A Engine ────────────────────────────────────────────────
async function testQAEngine() {
  console.log('\n💬 TEST SUITE 8: Q&A Engine');

  const sampleTranscript = `[0:00] The product costs $99 per month.
[0:30] The free trial lasts for 14 days.
[1:00] We offer discounts for annual subscriptions.
[1:30] Customer support is available 24/7.
[2:00] The product integrates with Slack and Notion.`;

  await test('Answers question found in transcript', async () => {
    const { answerQuestion } = await import('./qa.js');
    const answer = await answerQuestion('How much does the product cost?', sampleTranscript, '', 'en');
    assert(answer.includes('99') || answer.toLowerCase().includes('cost'), 'Should mention pricing');
    console.log(`     → Answer (${answer.length} chars) contains pricing info`);
  });

  await test('Handles topic not in transcript', async () => {
    const { answerQuestion } = await import('./qa.js');
    const answer = await answerQuestion('What is the CEO\'s name?', sampleTranscript, '', 'en');
    const notCovered = answer.toLowerCase().includes('not cover') ||
      answer.toLowerCase().includes('not mention') ||
      answer.toLowerCase().includes('not found') ||
      answer.toLowerCase().includes('not in') ||
      answer.includes('❌');
    assert(notCovered, `Should indicate topic not covered. Got: "${answer.substring(0, 100)}"`);
  });

  test('isValidQuestion works correctly', () => {
    assert(!isValidQuestion(''));
    assert(!isValidQuestion('ab'));
    assert(!isValidQuestion('https://youtube.com/watch?v=abc'));
    assert(isValidQuestion('What is the main topic?'));
    assert(isValidQuestion('Explain the pricing model'));
  });
}

// ─── Main Test Runner ─────────────────────────────────────────────────────────
async function runAllTests() {
  console.log('════════════════════════════════════════════');
  console.log('🧪 YouTube Summarizer Bot — Test Suite');
  console.log('════════════════════════════════════════════');

  // Check env
  if (!process.env.GROQ_API_KEY) {
    console.log('\n⚠️  WARNING: GROQ_API_KEY not set. API tests will fail.');
    console.log('   Make sure .env file is present with GROQ_API_KEY\n');
  }

  // Run sync tests first
  await testUrlExtraction();
  await testTimestamps();
  await testLanguageSupport();
  await testSessionManager();

  // Run async/live tests
  await testGroqConnectivity();
  await testTranscriptFetch();
  await testSummaryGeneration();
  await testQAEngine();

  // Summary
  console.log('\n════════════════════════════════════════════');
  console.log(`📊 Results: ${passed} passed, ${failed} failed`);
  if (failed === 0) {
    console.log('🎉 All tests passed! Bot is ready to run.');
    console.log('\n▶️  Start the bot: node index.js');
  } else {
    console.log(`⚠️  ${failed} test(s) failed. Check errors above.`);
  }
  console.log('════════════════════════════════════════════\n');

  process.exit(failed > 0 ? 1 : 0);
}

runAllTests().catch(err => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
