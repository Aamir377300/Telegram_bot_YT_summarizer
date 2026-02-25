/**
 * summarizer.js — Groq-powered YouTube video summarization
 * Model: llama-3.3-70b-versatile (fast, multilingual, free tier)
 * Cache: 30-minute summary cache per (videoId + language)
 */

import Groq from 'groq-sdk';
import NodeCache from 'node-cache';
import { getLanguageInstruction } from './languages.js';
import { getTranscriptForLLM } from './transcript.js';

const summaryCache = new NodeCache({ stdTTL: 1800, checkperiod: 300 });

const MODEL = 'llama-3.3-70b-versatile';

function getGroqClient() {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error('GROQ_API_KEY is not set in environment variables');
  return new Groq({ apiKey });
}

/**
 * Generate a structured video summary using Groq
 * @param {string} videoId
 * @param {string} transcriptText
 * @param {string} language Language code ('en', 'hi', 'kn', ...)
 * @returns {Promise<string>} Formatted summary text
 */
export async function summarizeVideo(videoId, transcriptText, language = 'en') {
  const cacheKey = `summary_${videoId}_${language}`;

  // Check summary cache
  const cached = summaryCache.get(cacheKey);
  if (cached) return cached;

  const groq = getGroqClient();
  const langInstruction = getLanguageInstruction(language);
  const safeTranscript = getTranscriptForLLM(transcriptText, 12000);

  const systemPrompt = `You are an expert YouTube video analyst. ${langInstruction}
Your task is to create structured, insightful summaries that help users quickly understand video content.
Always ground your analysis strictly in the provided transcript. Never fabricate information.`;

  const userPrompt = `Analyze this YouTube video transcript and provide a comprehensive structured summary.

TRANSCRIPT:
${safeTranscript}

Provide your response in EXACTLY this format (translated to the requested language):

🎥 *VIDEO OVERVIEW*
[2-3 clear sentences about what this video covers]

📌 *KEY POINTS*
• [Timestamp MM:SS] Point 1
• [Timestamp MM:SS] Point 2
• [Timestamp MM:SS] Point 3
• [Timestamp MM:SS] Point 4
• [Timestamp MM:SS] Point 5

⏱ *IMPORTANT TIMESTAMPS*
• MM:SS — [What happens here]
• MM:SS — [What happens here]
• MM:SS — [What happens here]

🧠 *CORE TAKEAWAY*
[1-2 sentences capturing the most important insight]

Keep it concise, structured, and use real timestamps from the transcript.`;

  const response = await groq.chat.completions.create({
    model: MODEL,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ],
    temperature: 0.3,
    max_tokens: 1024
  });

  const summary = response.choices[0]?.message?.content?.trim() || '❌ Could not generate summary.';

  // Cache the result
  summaryCache.set(cacheKey, summary);

  return summary;
}

/**
 * Generate a deep-dive analysis of the video
 * @param {string} transcriptText
 * @param {string} existingSummary
 * @param {string} language
 * @returns {Promise<string>}
 */
export async function deepDiveAnalysis(transcriptText, existingSummary, language = 'en') {
  const groq = getGroqClient();
  const langInstruction = getLanguageInstruction(language);
  const safeTranscript = getTranscriptForLLM(transcriptText, 10000);

  const systemPrompt = `You are a thorough content analyst. ${langInstruction}
Provide deep, nuanced analysis grounded only in the transcript content.`;

  const userPrompt = `Based on this video transcript, provide a deep-dive analysis:

TRANSCRIPT:
${safeTranscript}

EXISTING SUMMARY:
${existingSummary}

Provide:

🔍 *DEEP DIVE ANALYSIS*

📚 *Main Themes & Concepts*
[Identify 3-5 core themes with explanation]

💡 *Key Insights*
[5+ insights with supporting context from the video]

🔗 *Connections & Implications*
[How the ideas connect and what they mean for the viewer]

⚠️ *Critical Points to Note*
[Important caveats, disclaimers, or nuances mentioned]

📊 *Evidence & Examples Used*
[Data, stories, or examples the speaker provides]`;

  const response = await groq.chat.completions.create({
    model: MODEL,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ],
    temperature: 0.4,
    max_tokens: 1500
  });

  return response.choices[0]?.message?.content?.trim() || '❌ Could not generate deep-dive analysis.';
}

/**
 * Extract action points from the video
 * @param {string} transcriptText
 * @param {string} language
 * @returns {Promise<string>}
 */
export async function extractActionPoints(transcriptText, language = 'en') {
  const groq = getGroqClient();
  const langInstruction = getLanguageInstruction(language);
  const safeTranscript = getTranscriptForLLM(transcriptText, 10000);

  const systemPrompt = `You are an expert at extracting actionable insights. ${langInstruction}
Only extract actions explicitly mentioned or strongly implied in the transcript.`;

  const userPrompt = `Extract practical action points from this video transcript:

TRANSCRIPT:
${safeTranscript}

Format your response as:

✅ *ACTION POINTS*

🎯 *Immediate Actions (Do Today)*
1. [Action] — Why: [reason from video]
2. [Action] — Why: [reason from video]

📅 *Short-term Actions (This Week)*
1. [Action]
2. [Action]

🚀 *Long-term Goals*
1. [Action]

📝 *Key Resources Mentioned*
• [tools, books, links mentioned in video]

If the video is not instructional/actionable, say so clearly.`;

  const response = await groq.chat.completions.create({
    model: MODEL,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ],
    temperature: 0.3,
    max_tokens: 1024
  });

  return response.choices[0]?.message?.content?.trim() || '❌ Could not extract action points.';
}
