/**
 * qa.js — Context-aware Q&A engine
 * Answers questions grounded strictly in the video transcript
 * No hallucination: if answer not in transcript, says so explicitly
 */

import Groq from 'groq-sdk';
import { getLanguageInstruction } from './languages.js';
import { getTranscriptForLLM } from './transcript.js';

const MODEL = 'llama-3.3-70b-versatile';

function getGroqClient() {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error('GROQ_API_KEY is not set in environment variables');
  return new Groq({ apiKey });
}

/**
 * Answer a question about the video using transcript as ground truth
 * @param {string} question User's question
 * @param {string} transcriptText Full transcript text
 * @param {string} existingSummary Existing summary for extra context
 * @param {string} language Language code
 * @returns {Promise<string>} Answer
 */
export async function answerQuestion(question, transcriptText, existingSummary, language = 'en') {
  const groq = getGroqClient();
  const langInstruction = getLanguageInstruction(language);
  const safeTranscript = getTranscriptForLLM(transcriptText, 10000);

  const systemPrompt = `You are a precise Q&A assistant for YouTube video content. ${langInstruction}

CRITICAL RULES:
1. Answer ONLY based on information present in the provided transcript
2. If the answer is NOT in the transcript, respond EXACTLY with: "❌ This topic is not covered in the video."
3. Include relevant timestamps (e.g., "At 2:30, the speaker says...") when available
4. Be concise and direct
5. Do NOT make up, infer, or add external knowledge
6. Quote the transcript when helpful`;

  const userPrompt = `VIDEO TRANSCRIPT:
${safeTranscript}

SUMMARY (for context):
${existingSummary || 'Not available'}

USER QUESTION: ${question}

Answer the question based ONLY on the transcript above.`;

  const response = await groq.chat.completions.create({
    model: MODEL,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ],
    temperature: 0.1, // Very low temperature for factual accuracy
    max_tokens: 800
  });

  const answer = response.choices[0]?.message?.content?.trim();
  if (!answer) return '❌ Could not generate an answer. Please try again.';

  return `💡 *Answer:*\n\n${answer}`;
}

/**
 * Validate that a question is a genuine question and not a YouTube URL
 * @param {string} text
 * @returns {boolean}
 */
export function isValidQuestion(text) {
  if (!text || text.trim().length < 3) return false;
  if (/(?:youtube\.com|youtu\.be)/i.test(text)) return false;
  return true;
}
