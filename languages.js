// Multilingual support
// Supported: en, hi, kn, ta, te, mr

export const SUPPORTED_LANGUAGES = {
  en: { name: 'English', native: 'English', flag: 'EN' },
  hi: { name: 'Hindi', native: 'हिंदी', flag: 'HI' },
  kn: { name: 'Kannada', native: 'ಕನ್ನಡ', flag: 'KN' },
  ta: { name: 'Tamil', native: 'தமிழ்', flag: 'TA' },
  te: { name: 'Telugu', native: 'తెలుగు', flag: 'TE' },
  mr: { name: 'Marathi', native: 'मराठी', flag: 'MR' }
};

// Language aliases
const LANGUAGE_ALIASES = {
  english: 'en',
  hindi: 'hi',
  हिंदी: 'hi',
  हिन्दी: 'hi',
  kannada: 'kn',
  ಕನ್ನಡ: 'kn',
  tamil: 'ta',
  தமிழ்: 'ta',
  telugu: 'te',
  తెలుగు: 'te',
  marathi: 'mr',
  मराठी: 'mr'
};

// Resolve language code or alias
export function resolveLanguageCode(input) {
  if (!input) return null;
  const lower = input.trim().toLowerCase();
  if (SUPPORTED_LANGUAGES[lower]) return lower;
  return LANGUAGE_ALIASES[lower] || LANGUAGE_ALIASES[input.trim()] || null;
}

// Detect language switch request
export function detectLanguageRequest(text) {
  if (!text) return null;

  const patterns = [
    /\bin\s+(hindi|kannada|tamil|telugu|marathi|english|हिंदी|हिन्दी|ಕನ್ನಡ|தமிழ்|తెలుగు|मराठी)\b/i,
    /\b(hindi|kannada|tamil|telugu|marathi|हिंदी|हिन्दी|ಕನ್ನಡ|தமிழ்|తెలుగు|मराठी)\s*(?:mein|me|lo|il|il|madhu)?\b/i
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) {
      const word = match[1] || match[2];
      const code = resolveLanguageCode(word);
      if (code) return { lang: code };
    }
  }

  return null;
}

// Get language display string
export function getLanguageDisplay(code) {
  const lang = SUPPORTED_LANGUAGES[code];
  if (!lang) return code;
  return `${lang.flag} ${lang.native} (${lang.name})`;
}

// LLM instruction for language
export function getLanguageInstruction(code) {
  const instructions = {
    en: 'Respond in clear, professional English.',
    hi: 'पूरी तरह हिंदी में जवाब दें। देवनागरी लिपि का उपयोग करें।',
    kn: 'ಕನ್ನಡ ಭಾಷೆಯಲ್ಲಿ ಉತ್ತರಿಸಿ। ಕನ್ನಡ ಲಿಪಿ ಬಳಸಿ।',
    ta: 'தமிழில் பதில் தருக. தமிழ் எழுத்துக்களை பயன்படுத்துக.',
    te: 'తెలుగులో సమాధానం ఇవ్వండి. తెలుగు లిపిని ఉపయోగించండి.',
    mr: 'मराठीत उत्तर द्या. देवनागरी लिपीचा वापर करा.'
  };
  return instructions[code] || instructions.en;
}

// UI messages
export const UI = {
  en: {
    processing: 'Processing your YouTube video, please wait...',
    fetchingTranscript: 'Fetching transcript...',
    generatingSummary: 'Generating summary...',
    noTranscript: 'No transcript available for this video. It may be disabled or the video may be private.',
    invalidUrl: 'Invalid YouTube URL. Please send a valid YouTube link.',
    noSession: 'No video loaded. Please send a YouTube link first.',
    cleared: 'Session cleared! Send a new YouTube link to start.',
    langSet: (lang) => `Language set to ${getLanguageDisplay(lang)}. Send a YouTube link to get a summary!`,
    langUnknown: (lang) => `Unknown language: "${lang}". Supported: en, hi, kn, ta, te, mr`,
    rateLimit: 'Too many requests. Please wait a moment and try again.',
    error: 'Something went wrong. Please try again.',
    start: `*Welcome to YouTube Summarizer Bot!*

I can help you understand any YouTube video quickly:
• Send a YouTube link → Get a structured summary
• Ask follow-up questions about the video
• Get summaries in Hindi, Kannada, Tamil, Telugu, Marathi

*Commands:*
/start - Welcome message
/help - Full command list
/language hi - Switch to Hindi (or kn, ta, te, mr)
/clear - Reset your session
/deepdive - Detailed analysis of last video
/actionpoints - Extract action items
/summary \`<url>\` - Summarize a specific video

Send a YouTube link to begin!`,
    help: `*Available Commands:*

*Video Analysis:*
• Send any YouTube URL → instant summary
• \`/summary <url>\` → force summary
• \`/deepdive\` → in-depth analysis
• \`/actionpoints\` → extract key actions

*Q&A:*
• Just type your question after loading a video!

*Languages:*
• \`/language en\` → English (default)  
• \`/language hi\` → Hindi (हिंदी)
• \`/language kn\` → Kannada (ಕನ್ನಡ)
• \`/language ta\` → Tamil (தமிழ்)
• \`/language te\` → Telugu (తెలుగు)
• \`/language mr\` → Marathi (मराठी)

*Session:*
• \`/clear\` → reset current session`
  }
};
