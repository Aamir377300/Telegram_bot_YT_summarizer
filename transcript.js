/**
 * transcript.js — YouTube transcript extraction using yt-dlp
 * Uses yt-dlp (v2026+) subprocess to download VTT subtitles
 * Cache: 1-hour TTL for transcripts
 * 
 * yt-dlp handles all YouTube authentication automatically (JS challenge solving)
 */

import { execFile } from 'child_process';
import { promisify } from 'util';
import { readFile, unlink, mkdtemp } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import NodeCache from 'node-cache';

const execFileAsync = promisify(execFile);

// 1-hour transcript cache
const transcriptCache = new NodeCache({ stdTTL: 3600, checkperiod: 600 });

// Path to yt-dlp
const YTDLP_BINARY = process.env.YTDLP_PATH || '/opt/homebrew/bin/yt-dlp';

/**
 * Extract YouTube video ID from any URL format
 */
export function extractVideoId(url) {
  if (!url || typeof url !== 'string') return null;
  url = url.trim();
  const patterns = [
    /(?:youtube\.com\/watch\?(?:.*&)?v=)([a-zA-Z0-9_-]{11})/,
    /(?:youtu\.be\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/v\/)([a-zA-Z0-9_-]{11})/,
    /^([a-zA-Z0-9_-]{11})$/
  ];
  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match) return match[1];
  }
  return null;
}

/**
 * Check if a string looks like a YouTube URL
 */
export function isYouTubeUrl(text) {
  if (!text) return false;
  return /(?:youtube\.com|youtu\.be)/i.test(text);
}

/**
 * Format timestamp seconds → MM:SS or HH:MM:SS
 */
export function formatTimestamp(seconds) {
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return `${m}:${String(sec).padStart(2, '0')}`;
}

/**
 * Parse VTT timestamp (HH:MM:SS.mmm) → seconds
 */
function parseVttTimestamp(ts) {
  if (!ts) return 0;
  const parts = ts.trim().split(':');
  let secs = 0;
  if (parts.length === 3) {
    secs = parseInt(parts[0]) * 3600 + parseInt(parts[1]) * 60 + parseFloat(parts[2]);
  } else if (parts.length === 2) {
    secs = parseInt(parts[0]) * 60 + parseFloat(parts[1]);
  }
  return Math.floor(secs);
}

/**
 * Parse WebVTT content into transcript items
 * Handles YouTube-style auto-captions with word-timing tags (<00:00:01.000>)
 */
function parseVTT(vttContent) {
  const items = [];
  const seen = new Set(); // dedup overlapping segments

  const blocks = vttContent.split(/\n\n+/);
  for (const block of blocks) {
    const lines = block.trim().split('\n');
    // Find timestamp line
    const tsLineIdx = lines.findIndex(l => l.includes('-->'));
    if (tsLineIdx === -1) continue;

    const tsParts = lines[tsLineIdx].split('-->');
    const startSecs = parseVttTimestamp(tsParts[0]);

    // Join all text lines after the timestamp
    const textLines = lines.slice(tsLineIdx + 1);
    let text = textLines.join(' ')
      .replace(/<[^>]+>/g, '')   // Remove HTML/timing tags like <c>, <00:00:01>
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&#39;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, ' ')
      .trim();

    // Skip empty lines and music/applause-only cues
    if (!text || text === ' ' || /^\[[\w\s]+\]$/.test(text)) continue;

    // Dedup: skip if we've seen this exact text near this timestamp
    const key = `${startSecs}:${text.toLowerCase().substring(0, 30)}`;
    if (seen.has(key)) continue;
    seen.add(key);

    items.push({ text, timestamp: startSecs, duration: 5 });
  }

  // Merge very similar consecutive lines (YouTube duplicates captions for word-timing)
  const merged = [];
  for (const item of items) {
    const last = merged[merged.length - 1];
    if (last && Math.abs(item.timestamp - last.timestamp) < 2 &&
      (item.text.startsWith(last.text) || last.text.startsWith(item.text))) {
      // Keep the longer one
      if (item.text.length > last.text.length) merged[merged.length - 1] = item;
    } else {
      merged.push(item);
    }
  }

  return merged;
}

/**
 * Download transcript using yt-dlp subprocess
 * @param {string} videoId
 * @returns {Promise<Array>} transcript items
 */
async function downloadTranscript(videoId) {
  const tmpDir = await mkdtemp(join(tmpdir(), 'yt_'));
  const outputTemplate = join(tmpDir, `%(id)s`);
  const url = `https://www.youtube.com/watch?v=${videoId}`;

  try {
    // Try auto-generated subtitles first (more widely available)
    await execFileAsync(YTDLP_BINARY, [
      '--no-update',
      '--write-auto-sub',
      '--write-sub',
      '--sub-lang', 'en',
      '--sub-format', 'vtt',
      '--skip-download',
      '--quiet',
      '-o', outputTemplate,
      url
    ], { timeout: 60000 });

    // Find the downloaded VTT file
    const { readdir } = await import('fs/promises');
    const files = await readdir(tmpDir);
    const vttFile = files.find(f => f.endsWith('.vtt'));

    if (!vttFile) {
      throw new Error('TRANSCRIPT_UNAVAILABLE');
    }

    const vttContent = await readFile(join(tmpDir, vttFile), 'utf-8');
    const items = parseVTT(vttContent);

    // Cleanup tmp file
    await unlink(join(tmpDir, vttFile)).catch(() => {});
    const { rmdir } = await import('fs/promises');
    await rmdir(tmpDir).catch(() => {});

    if (items.length === 0) throw new Error('TRANSCRIPT_UNAVAILABLE');
    return items;

  } catch (err) {
    // Cleanup tmp dir
    try {
      const { readdir, rmdir } = await import('fs/promises');
      const files = await readdir(tmpDir);
      for (const f of files) await unlink(join(tmpDir, f)).catch(() => {});
      await rmdir(tmpDir).catch(() => {});
    } catch (_) { /* ignore */ }

    if (err.message?.includes('TRANSCRIPT_UNAVAILABLE') ||
      err.message?.includes('no subtitles') ||
      err.message?.includes('There are no subtitles')) {
      throw new Error('TRANSCRIPT_UNAVAILABLE');
    }
    if (err.message?.includes('Private video') || err.message?.includes('private')) {
      throw new Error('TRANSCRIPT_UNAVAILABLE');
    }
    throw err;
  }
}

/**
 * Fetch and cache YouTube transcript
 * @param {string} videoId
 * @returns {Promise<{ items, text, duration, fromCache }>}
 */
export async function fetchTranscript(videoId) {
  // Check cache
  const cached = transcriptCache.get(videoId);
  if (cached) return { ...cached, fromCache: true };

  const items = await downloadTranscript(videoId);

  // Build full text with timestamp markers every ~60 seconds
  let fullText = '';
  let lastMarkerTime = -60;
  for (const item of items) {
    if (item.timestamp - lastMarkerTime >= 60) {
      fullText += `\n[${formatTimestamp(item.timestamp)}] `;
      lastMarkerTime = item.timestamp;
    }
    fullText += item.text + ' ';
  }
  fullText = fullText.trim();

  const result = {
    items,
    text: fullText,
    duration: items[items.length - 1]?.timestamp || 0
  };

  transcriptCache.set(videoId, result);
  return { ...result, fromCache: false };
}

/**
 * Truncate transcript text to fit LLM context window
 * @param {string} text
 * @param {number} maxChars
 */
export function getTranscriptForLLM(text, maxChars = 12000) {
  if (!text) return '';
  if (text.length <= maxChars) return text;
  const headChars = Math.floor(maxChars * 0.65);
  const tailChars = Math.floor(maxChars * 0.25);
  return `${text.slice(0, headChars)}\n\n[...transcript truncated...]\n\n${text.slice(-tailChars)}`;
}
