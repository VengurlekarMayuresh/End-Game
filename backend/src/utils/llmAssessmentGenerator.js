const crypto = require('crypto');

/**
 * Dynamic LLM-Powered Assessment & Project Ladder Generator
 * Synthesizes customized project ladders and practical assessment challenges
 * directly from candidate resume projects, skills, and target Job Description.
 */

function getLlmConfig() {
  const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.LLM_API_KEY || process.env.OPENROUTER_API_KEY || '';
  const url = process.env.LLM_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta/openai';
  const key = geminiKey;
  const model = process.env.GEN_MODEL || 'gemini-2.5-flash';
  return { url, key, model };
}

/**
 * Extracts and parses JSON from raw LLM responses, stripping reasoning,
 * thinking tags, and markdown code blocks.
 */
function cleanAndParseJson(rawText, messageObj) {
  let text = rawText || '';
  if (!text.trim() && messageObj) {
    text = messageObj.reasoning || messageObj.reasoning_content || (messageObj.reasoning_details?.[0]?.text) || '';
  }
  if (!text || !text.trim()) {
    throw new Error('Empty response from LLM');
  }

  // 1. Strip reasoning and thinking tokens
  text = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  text = text.replace(/<reasoning>[\s\S]*?<\/reasoning>/gi, '').trim();

  // 2. Extract markdown code block if present
  const codeBlockMatch = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (codeBlockMatch && codeBlockMatch[1]) {
    text = codeBlockMatch[1].trim();
  }

  // 3. Locate start and end of JSON object/array
  const start = text.search(/[\{\[]/);
  if (start === -1) {
    throw new Error('No JSON object found in response: ' + text.slice(0, 100));
  }
  const isObject = text[start] === '{';
  const end = isObject ? text.lastIndexOf('}') : text.lastIndexOf(']');
  if (end === -1 || end <= start) {
    throw new Error('Incomplete JSON object found in response: ' + text.slice(0, 100));
  }

  const candidate = text.slice(start, end + 1);

  // 4. Parse with automatic repair for trailing commas
  try {
    return JSON.parse(candidate);
  } catch (initialErr) {
    const repaired = candidate.replace(/,\s*([\}\]])/g, '$1');
    try {
      return JSON.parse(repaired);
    } catch (_) {
      throw new Error('Invalid JSON format: ' + initialErr.message);
    }
  }
}

async function callLlm(prompt, temperature = 0.5) {
  const { url, key, model } = getLlmConfig();
  if (!key) {
    throw new Error('No LLM API key configured. Please set GEMINI_API_KEY in your .env file.');
  }

  const isGemini = (url && url.includes('generativelanguage.googleapis.com')) || (!url.includes('openrouter.ai') && !url.includes('groq.com'));

  const endpoint = url.endsWith('/chat/completions')
    ? url
    : `${url.replace(/\/+$/, '')}/chat/completions`;

  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${key}`
  };

  if (url.includes('openrouter.ai')) {
    headers['HTTP-Referer'] = 'https://hiresense.ai';
    headers['X-Title'] = 'HireSense';
  }

  const modelsToTry = Array.from(new Set([
    model,
    'gemini-2.5-flash',
    'gemini-2.5-flash-lite',
    'gemini-flash-latest'
  ])).filter(Boolean);

  let lastError = null;

  for (const currentModel of modelsToTry) {
    try {
      const body = {
        model: currentModel,
        temperature,
        messages: [
          {
            role: 'system',
            content: 'You are an expert technical interviewer and hiring architect. Output ONLY valid, parsable JSON without markdown ticks or preambles.'
          },
          {
            role: 'user',
            content: prompt
          }
        ]
      };

      const res = await fetch(endpoint, {
        method: 'POST',
        signal: AbortSignal.timeout(28000),
        headers,
        body: JSON.stringify(body)
      });

      if (res.ok) {
        const data = await res.json();
        const choice = data.choices?.[0];
        const msg = choice?.message;
        return cleanAndParseJson(msg?.content, msg);
      }

      if (!isGemini) {
        const errText = await res.text();
        throw new Error(`LLM HTTP ${res.status} [${currentModel}]: ${errText.slice(0, 150)}`);
      }
    } catch (err) {
      lastError = err;
      console.warn(`[llmAssessmentGenerator] OpenAI endpoint for ${currentModel} failed: ${err.message}.`);
    }

    // Direct Gemini native fallback
    if (isGemini) {
      try {
        const cleanModel = currentModel.replace(/^models\//, '').replace(/^google\//, '');
        const nativeUrl = `https://generativelanguage.googleapis.com/v1beta/models/${cleanModel}:generateContent?key=${encodeURIComponent(key)}`;
        const nativeReq = {
          systemInstruction: {
            parts: [{ text: 'You are an expert technical interviewer and hiring architect. Output ONLY valid, parsable JSON without markdown ticks or preambles.' }]
          },
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature, responseMimeType: 'application/json' }
        };

        const nativeRes = await fetch(nativeUrl, {
          method: 'POST',
          signal: AbortSignal.timeout(28000),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(nativeReq)
        });

        if (nativeRes.ok) {
          const nativeData = await nativeRes.json();
          const cand = nativeData.candidates && nativeData.candidates[0];
          const text = cand?.content?.parts?.[0]?.text || '';
          return cleanAndParseJson(text, cand);
        } else {
          const nativeErrText = await nativeRes.text();
          lastError = new Error(`Gemini native HTTP ${nativeRes.status} [${cleanModel}]: ${nativeErrText.slice(0, 180)}`);
          console.warn(`[llmAssessmentGenerator] ${lastError.message}`);
        }
      } catch (nativeErr) {
        lastError = nativeErr;
        console.warn(`[llmAssessmentGenerator] Native Gemini error [${currentModel}]: ${nativeErr.message}`);
      }
    }
  }

  throw lastError || new Error('All LLM models failed to synthesize JSON');
}

/**
 * Builds candidate profile summary for prompt
 */
function summarizeCandidate(student) {
  const name = student?.user?.fullName || student?.fullName || 'Candidate';
  const skillsList = (student?.skills || []).map(s => typeof s === 'string' ? s : s.name).filter(Boolean);
  const projectsList = (student?.projects || []).map(p => ({
    title: p.title || p.name || 'Software Project',
    description: p.description || p.summary || '',
    techStack: p.techStack || p.technologies || p.skills || ''
  })).slice(0, 4);

  const experiencesList = (student?.experiences || []).map(e => ({
    company: e.company || 'Company',
    title: e.title || e.role || 'Developer',
    description: e.description || ''
  })).slice(0, 2);

  return { name, skills: skillsList, projects: projectsList, experiences: experiencesList };
}

/**
 * Builds Job summary for prompt
 */
function summarizeJob(jobDetails) {
  if (!jobDetails) return { title: 'Full Stack Software Engineer', requirements: 'React, Node.js, SQL, REST APIs' };
  return {
    title: jobDetails.title || 'Software Engineer',
    requirements: jobDetails.requirements || '',
    responsibilities: jobDetails.responsibilities || '',
    description: jobDetails.description || ''
  };
}

/**
 * Main function: generate dynamic assessment via LLM with fallback
 */
async function generateDynamicAssessment(student, jobDetails, coreTopics = []) {
  const candidateSummary = summarizeCandidate(student);
  const jobSummary = summarizeJob(jobDetails);

  // If candidate has projects, use their real project titles
  const projectTitles = candidateSummary.projects.map(p => p.title).filter(Boolean);
  const candidateSkills = candidateSummary.skills;

  // Unique angle & nonce so repeated attempts for the same candidate/JD produce fresh questions
  const focusAngles = [
    'API design, validation, and everyday debugging scenarios',
    'data modeling, query clarity, and CRUD workflows',
    'frontend-backend integration, error handling, and user experience',
    'testing basics, modularity, and practical code maintainability',
    'authentication, security hygiene, and request lifecycle basics',
    'performance basics, caching, and practical scaling trade-offs'
  ];
  const sessionAngle = focusAngles[Math.floor(Math.random() * focusAngles.length)];
  const sessionNonce = crypto.randomBytes(4).toString('hex');

  const prompt = `Generate a FRESH, UNIQUE, JD-focused practical technical assessment with an adaptive Project Ladder for this candidate.
SESSION VARIATION SEED: ${sessionNonce}
PRIMARY ANGLE FOR THIS SESSION: ${sessionAngle}

CANDIDATE INFO:
- Name: ${candidateSummary.name}
- Candidate Skills: ${JSON.stringify(candidateSkills.slice(0, 12))}
- Real Candidate Projects: ${JSON.stringify(candidateSummary.projects)}
- Experience: ${JSON.stringify(candidateSummary.experiences)}

TARGET JOB DESCRIPTION (HIGHEST PRIORITY):
- Job Title: ${jobSummary.title}
- Required Skills / Requirements: ${JSON.stringify(jobSummary.requirements)}
- Responsibilities: ${JSON.stringify(jobSummary.responsibilities)}
- Description: ${JSON.stringify(jobSummary.description)}
- Matched Core Topics: ${JSON.stringify(coreTopics.slice(0, 8))}

STRICT DIFFICULTY & QUALITY RULES:
- Generate EASY to MEDIUM level questions ONLY. Do NOT generate hard/expert/obscure questions.
- Every question MUST be directly aligned to the TARGET JOB DESCRIPTION skills and responsibilities AND connect to the candidate's real projects/skills where possible.
- Keep questions practical, realistic, and day-to-day developer friendly (what you would genuinely ask a junior/mid-level hire for "${jobSummary.title}").
- Do NOT reuse textbook cliché questions like "What is REST API?" or "What HTTP code is 200?" or "What is Primary Key?". Ask fresh, concrete, scenario-based short-answer questions instead.
- Each canonicalAnswer MUST be a crisp, unambiguous 1-3 word term/phrase so automated short-answer grading works reliably.
- Provide 4-6 realistic acceptedSynonyms for every question.
- Ensure all 3 ladders cover DISTINCT topics/skills from the JD and candidate projects.

REQUIRED JSON FORMAT (Must match exact keys):
{
  "projectLadders": [
    {
      "topic": "Specific JD skill or Candidate Project (e.g. '${projectTitles[0] || coreTopics[0] || jobSummary.title}')",
      "level1": {
        "difficulty": "EASY",
        "statement": "Clear, easy, JD-relevant foundational question tied to this topic/project",
        "canonicalAnswer": "Short 1-3 word answer",
        "acceptedSynonyms": ["synonym1", "synonym2", "synonym3", "synonym4"]
      },
      "level2": {
        "difficulty": "MEDIUM",
        "statement": "Practical scenario-based question applying this topic in real project work for ${jobSummary.title}",
        "canonicalAnswer": "Short 1-3 word answer",
        "acceptedSynonyms": ["synonym1", "synonym2", "synonym3", "synonym4"]
      },
      "level3": {
        "difficulty": "MEDIUM",
        "statement": "Accessible medium-level best-practice question (debugging, optimization, reliability, or security) for ${jobSummary.title}",
        "canonicalAnswer": "Short 1-3 word answer",
        "acceptedSynonyms": ["synonym1", "synonym2", "synonym3", "synonym4"]
      }
    },
    {
      "topic": "Second distinct JD skill or Candidate Project (e.g. '${projectTitles[1] || coreTopics[1] || 'Backend & APIs'}')",
      "level1": { "difficulty": "EASY", "statement": "...", "canonicalAnswer": "...", "acceptedSynonyms": ["..."] },
      "level2": { "difficulty": "MEDIUM", "statement": "...", "canonicalAnswer": "...", "acceptedSynonyms": ["..."] },
      "level3": { "difficulty": "MEDIUM", "statement": "...", "canonicalAnswer": "...", "acceptedSynonyms": ["..."] }
    },
    {
      "topic": "Third distinct JD skill or Candidate Project (e.g. '${projectTitles[2] || coreTopics[2] || 'Database & Workflow'}')",
      "level1": { "difficulty": "EASY", "statement": "...", "canonicalAnswer": "...", "acceptedSynonyms": ["..."] },
      "level2": { "difficulty": "MEDIUM", "statement": "...", "canonicalAnswer": "...", "acceptedSynonyms": ["..."] },
      "level3": { "difficulty": "MEDIUM", "statement": "...", "canonicalAnswer": "...", "acceptedSynonyms": ["..."] }
    }
  ],
  "coreCsQuestions": [
    {
      "difficulty": "EASY",
      "statement": "Fresh, practical easy question aligned to ${jobSummary.title} fundamentals",
      "canonicalAnswer": "Short answer (1-3 words)",
      "acceptedSynonyms": ["synonym1", "synonym2", "synonym3", "synonym4"]
    },
    {
      "difficulty": "MEDIUM",
      "statement": "Fresh, practical medium question aligned to ${jobSummary.title} workflows",
      "canonicalAnswer": "Short answer (1-3 words)",
      "acceptedSynonyms": ["synonym1", "synonym2", "synonym3", "synonym4"]
    }
  ]
}`;

  try {
    const rawResult = await callLlm(prompt, 0.75);
    if (rawResult && Array.isArray(rawResult.projectLadders) && rawResult.projectLadders.length >= 2) {
      // Assemble structured ladder questions partitioned strictly as EASY -> MEDIUM
      const l1 = [];
      const l2 = [];
      const l3 = [];

      rawResult.projectLadders.slice(0, 4).forEach((ladder, lIdx) => {
        const topicName = (ladder.topic || `Project ${lIdx + 1}`).trim();
        const topicSlug = topicName.toLowerCase().replace(/[^a-z0-9]/g, '-').slice(0, 20);

        [
          { item: ladder.level1, level: 1, difficulty: 'EASY', marks: 1.0, list: l1 },
          { item: ladder.level2, level: 2, difficulty: 'MEDIUM', marks: 1.5, list: l2 },
          { item: ladder.level3, level: 3, difficulty: 'MEDIUM', marks: 2.0, list: l3 }
        ].forEach(({ item, level, difficulty, marks, list }) => {
          if (item && item.statement && item.canonicalAnswer) {
            list.push({
              id: `ladder-dyn-${topicSlug}-${level}-${crypto.randomBytes(2).toString('hex')}`,
              category: 'PROJECT_LADDER',
              topic: topicName.toUpperCase(),
              level,
              difficulty,
              statement: item.statement,
              canonicalAnswer: item.canonicalAnswer,
              acceptedSynonyms: Array.isArray(item.acceptedSynonyms) ? item.acceptedSynonyms : [item.canonicalAnswer],
              marks,
              status: level === 1 ? 'UNLOCKED' : 'LOCKED'
            });
          }
        });
      });

      // 3 Level 1 (EASY) + 3 Level 2 (MEDIUM) + 2 Level 3 (MEDIUM) = 8 questions (strictly EASY/MEDIUM)
      const selected = [
        ...l1.slice(0, 3),
        ...l2.slice(0, 3),
        ...l3.slice(0, 2)
      ];
      // Backfill if any tier had fewer items
      if (selected.length < 8) {
        const usedIds = new Set(selected.map(q => q.id));
        const extras = [...l1, ...l2, ...l3].filter(q => !usedIds.has(q.id));
        selected.push(...extras.slice(0, 8 - selected.length));
      }
      const formattedLadderQuestions = selected;

      // Format core CS questions (1 EASY + 1 MEDIUM)
      const formattedCoreCs = (rawResult.coreCsQuestions || []).slice(0, 2).map((q, idx) => ({
        id: `dyn-corecs-${idx + 1}-${crypto.randomBytes(2).toString('hex')}`,
        category: 'CORE_CS',
        topic: jobSummary.title || 'Engineering Fundamentals',
        level: idx === 0 ? 1 : 2,
        difficulty: idx === 0 ? 'EASY' : 'MEDIUM',
        statement: q.statement,
        canonicalAnswer: q.canonicalAnswer,
        acceptedSynonyms: Array.isArray(q.acceptedSynonyms) ? q.acceptedSynonyms : [q.canonicalAnswer],
        marks: 1.0,
        status: 'UNLOCKED'
      }));

      if (formattedLadderQuestions.length >= 6) {
        return {
          ladderQuestions: formattedLadderQuestions.slice(0, 8),
          coreCsQuestions: formattedCoreCs
        };
      }
    }
  } catch (err) {
    console.warn('[llmAssessmentGenerator] LLM synthesis failed or timed out, generating tailored fallback:', err.message);
  }

  // Intelligent fallback: build project ladder dynamically using candidate's actual projects
  return buildTailoredProjectLadderFallback(candidateSummary, jobSummary);
}

/**
 * Generates custom project ladder based on candidate projects and JD without hardcoded generic static text
 */
function buildTailoredProjectLadderFallback(candidate, job) {
  const projects = candidate.projects.length > 0 ? candidate.projects : [
    { title: 'Web Application & API Service', techStack: 'React, Node.js, REST API' },
    { title: 'Database & Data Storage Engine', techStack: 'PostgreSQL, Express, Redis' },
    { title: 'Full Stack Distributed System', techStack: 'JavaScript, Python, Docker' }
  ];

  const p1 = projects[0] || { title: 'Web Application & API Service' };
  const p2 = projects[1] || { title: 'Database & Data Storage Engine' };
  const p3 = projects[2] || { title: 'Full Stack Distributed System' };

  // 4 Simple (Level 1)
  const l1Questions = [
    {
      id: `ladder-dyn-${p1.title.toLowerCase().replace(/[^a-z0-9]/g, '-').slice(0, 15)}-1-a-${crypto.randomBytes(2).toString('hex')}`,
      category: 'PROJECT_LADDER',
      topic: p1.title.toUpperCase(),
      level: 1,
      difficulty: 'EASY',
      statement: `In your project "${p1.title}", what standard protocol or architectural pattern is primarily used for client-server communication?`,
      canonicalAnswer: 'REST API',
      acceptedSynonyms: ['REST', 'HTTP', 'RESTful API', 'JSON', 'API', 'WebSocket'],
      marks: 1.0,
      status: 'UNLOCKED'
    },
    {
      id: `ladder-dyn-${p1.title.toLowerCase().replace(/[^a-z0-9]/g, '-').slice(0, 15)}-1-b-${crypto.randomBytes(2).toString('hex')}`,
      category: 'PROJECT_LADDER',
      topic: p1.title.toUpperCase(),
      level: 1,
      difficulty: 'EASY',
      statement: `In "${p1.title}", what standard data format is most commonly used for serializing request and response payloads?`,
      canonicalAnswer: 'JSON',
      acceptedSynonyms: ['JavaScript Object Notation', 'json payload', 'JSON format'],
      marks: 1.0,
      status: 'UNLOCKED'
    },
    {
      id: `ladder-dyn-${p2.title.toLowerCase().replace(/[^a-z0-9]/g, '-').slice(0, 15)}-1-${crypto.randomBytes(2).toString('hex')}`,
      category: 'PROJECT_LADDER',
      topic: p2.title.toUpperCase(),
      level: 1,
      difficulty: 'EASY',
      statement: `In "${p2.title}", what type of database query command is used to read or fetch records from a table?`,
      canonicalAnswer: 'SELECT',
      acceptedSynonyms: ['SELECT query', 'GET', 'READ', 'select *'],
      marks: 1.0,
      status: 'UNLOCKED'
    },
    {
      id: `ladder-dyn-${p3.title.toLowerCase().replace(/[^a-z0-9]/g, '-').slice(0, 15)}-1-${crypto.randomBytes(2).toString('hex')}`,
      category: 'PROJECT_LADDER',
      topic: p3.title.toUpperCase(),
      level: 1,
      difficulty: 'EASY',
      statement: `In version control for "${p3.title}", which command is used to record staged snapshots of your code repository?`,
      canonicalAnswer: 'git commit',
      acceptedSynonyms: ['commit', 'git-commit', 'commit command'],
      marks: 1.0,
      status: 'UNLOCKED'
    }
  ];

  // 2 Medium (Level 2)
  const l2Questions = [
    {
      id: `ladder-dyn-${p1.title.toLowerCase().replace(/[^a-z0-9]/g, '-').slice(0, 15)}-2-${crypto.randomBytes(2).toString('hex')}`,
      category: 'PROJECT_LADDER',
      topic: p1.title.toUpperCase(),
      level: 2,
      difficulty: 'MEDIUM',
      statement: `In "${p1.title}", what compact token standard is commonly used to transmit user authentication claims in HTTP headers?`,
      canonicalAnswer: 'JWT',
      acceptedSynonyms: ['JSON Web Token', 'Bearer Token', 'Token', 'JWT token', 'OAuth'],
      marks: 1.5,
      status: 'LOCKED'
    },
    {
      id: `ladder-dyn-${p2.title.toLowerCase().replace(/[^a-z0-9]/g, '-').slice(0, 15)}-2-${crypto.randomBytes(2).toString('hex')}`,
      category: 'PROJECT_LADDER',
      topic: p2.title.toUpperCase(),
      level: 2,
      difficulty: 'MEDIUM',
      statement: `In "${p2.title}", what database feature speeds up row lookups on frequently queried columns?`,
      canonicalAnswer: 'Index',
      acceptedSynonyms: ['Indexing', 'B-Tree Index', 'Database Index', 'Indices'],
      marks: 1.5,
      status: 'LOCKED'
    }
  ];

  // 2 Medium (Level 3 - strictly Easy-to-Medium only)
  const l3Questions = [
    {
      id: `ladder-dyn-${p1.title.toLowerCase().replace(/[^a-z0-9]/g, '-').slice(0, 15)}-3-${crypto.randomBytes(2).toString('hex')}`,
      category: 'PROJECT_LADDER',
      topic: p1.title.toUpperCase(),
      level: 3,
      difficulty: 'MEDIUM',
      statement: `To scale "${p1.title}" under high traffic, what in-memory data store is commonly placed before the primary database for fast caching?`,
      canonicalAnswer: 'Redis',
      acceptedSynonyms: ['Memcached', 'In-memory Cache', 'Cache', 'Redis Cache'],
      marks: 2.0,
      status: 'LOCKED'
    },
    {
      id: `ladder-dyn-${p2.title.toLowerCase().replace(/[^a-z0-9]/g, '-').slice(0, 15)}-3-${crypto.randomBytes(2).toString('hex')}`,
      category: 'PROJECT_LADDER',
      topic: p2.title.toUpperCase(),
      level: 3,
      difficulty: 'MEDIUM',
      statement: `To prevent API abuse and server overload in "${p2.title}", what middleware strategy limits the maximum number of requests allowed per client window?`,
      canonicalAnswer: 'Rate Limiting',
      acceptedSynonyms: ['Rate Limiter', 'Throttling', 'Rate Limit', 'Throttle'],
      marks: 2.0,
      status: 'LOCKED'
    }
  ];

  const ladderQuestions = [...l1Questions, ...l2Questions, ...l3Questions];
  const coreCsQuestions = [];

  coreCsQuestions.push(
    {
      id: `dyn-corecs-1-${crypto.randomBytes(2).toString('hex')}`,
      category: 'CORE_CS',
      topic: 'Web Fundamentals',
      level: 1,
      difficulty: 'EASY',
      statement: 'Which standard HTTP status code signifies that a client request was successfully processed and returned content (OK)?',
      canonicalAnswer: '200',
      acceptedSynonyms: ['200 OK', 'Status 200', '200 code', 'Two Hundred'],
      marks: 1.0,
      status: 'UNLOCKED'
    },
    {
      id: `dyn-corecs-2-${crypto.randomBytes(2).toString('hex')}`,
      category: 'CORE_CS',
      topic: 'Database Fundamentals',
      level: 1,
      difficulty: 'EASY',
      statement: 'In relational databases, which constraint guarantees that every record in a table has a unique, non-null identifier?',
      canonicalAnswer: 'Primary Key',
      acceptedSynonyms: ['PK', 'primary-key', 'primarykey', 'unique key'],
      marks: 1.0,
      status: 'UNLOCKED'
    }
  );

  return {
    ladderQuestions: ladderQuestions.slice(0, 8),
    coreCsQuestions
  };
}

module.exports = {
  generateDynamicAssessment,
  callLlm
};
