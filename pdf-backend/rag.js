const MAX_CHUNK_CHARS = 1400;
const CHUNK_OVERLAP_CHARS = 220;
const TOP_K = 6;
const SESSION_TTL_MS = 60 * 60 * 1000;
const EMBEDDING_BATCH_SIZE = 64;

const EMBEDDING_MODEL =
  process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001";

const RAG_MODEL = "gemini-2.5-flash";

const RAG_FALLBACK_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
];

const EMBEDDING_TIMEOUT_MS = 45000;
const GENERATION_TIMEOUT_MS = 60000;

const crypto = require("crypto");

const sessions = new Map();

const GEMINI_API_BASE =
  process.env.GEMINI_API_BASE ||
  "https://generativelanguage.googleapis.com/v1beta";


function requireGeminiKey() {
  const key = String(
    process.env.GEMINI_API_KEY || "",
  ).trim();

  if (!key) {
    const error = new Error(
      "GEMINI_API_KEY is not configured on the server.",
    );

    error.code = "GEMINI_API_KEY_MISSING";

    throw error;
  }

  return key;
}


function normalizeWhitespace(text) {
  return String(text || "")
    .replace(/\u0000/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}


function chunkPageText(text, pageNumber) {
  const cleaned = normalizeWhitespace(text);

  if (!cleaned) {
    return [];
  }

  const chunks = [];

  let start = 0;

  while (start < cleaned.length) {
    let end = Math.min(
      start + MAX_CHUNK_CHARS,
      cleaned.length,
    );

    if (end < cleaned.length) {
      const boundaries = [
        cleaned.lastIndexOf("\n\n", end),
        cleaned.lastIndexOf(". ", end),
        cleaned.lastIndexOf(" ", end),
      ];

      const boundary = Math.max(
        ...boundaries,
      );

      if (
        boundary >
        start +
          Math.floor(
            MAX_CHUNK_CHARS * 0.55,
          )
      ) {
        end = boundary + 1;
      }
    }

    const chunkText = cleaned
      .slice(start, end)
      .trim();

    if (chunkText) {
      chunks.push({
        page: pageNumber,
        text: chunkText,
      });
    }

    if (end >= cleaned.length) {
      break;
    }

    start = Math.max(
      end - CHUNK_OVERLAP_CHARS,
      start + 1,
    );
  }

  return chunks;
}


function cosineSimilarity(a, b) {
  if (
    !Array.isArray(a) ||
    !Array.isArray(b) ||
    a.length !== b.length ||
    a.length === 0
  ) {
    return 0;
  }

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (
    let i = 0;
    i < a.length;
    i += 1
  ) {
    const av = Number(a[i]) || 0;
    const bv = Number(b[i]) || 0;

    dot += av * bv;
    normA += av * av;
    normB += bv * bv;
  }

  if (normA === 0 || normB === 0) {
    return 0;
  }

  return (
    dot /
    (Math.sqrt(normA) * Math.sqrt(normB))
  );
}


async function geminiRequest(
  endpoint,
  body,
  timeoutMs,
) {
  const apiKey = requireGeminiKey();

  const timeout =
    Number.isFinite(timeoutMs) &&
    timeoutMs > 0
      ? timeoutMs
      : 45000;

  const controller =
    new AbortController();

  const timer = setTimeout(() => {
    controller.abort();
  }, timeout);

  const url =
    `${GEMINI_API_BASE}/${endpoint}`;

  try {
    console.log(
      `[Gemini] POST ${url}`,
    );

    const response =
      await fetch(
        url,
        {
          method: "POST",

          headers: {
            "Content-Type":
              "application/json",
            "x-goog-api-key":
              apiKey,
          },

          body:
            JSON.stringify(body),

          signal:
            controller.signal,
        },
      );

    const rawText =
      await response.text();

    let payload = null;

    if (rawText) {
      try {
        payload =
          JSON.parse(rawText);
      } catch {
        payload = {
          raw: rawText,
        };
      }
    }

    if (!response.ok) {
      console.error(
        "[Gemini API Error]",
        {
          status:
            response.status,
          endpoint,
          payload,
        },
      );

      const error =
        new Error(
          payload?.error?.message ||
            payload?.error?.status ||
            `Gemini request failed with status ${response.status}.`,
        );

      error.status =
        response.status;

      error.payload =
        payload;

      throw error;
    }

    console.log(
      `[Gemini] ${response.status} OK`,
    );

    return payload;
  } catch (error) {
    if (
      error?.name ===
      "AbortError"
    ) {
      throw new Error(
        `Gemini request timed out after ${timeout} ms.`,
      );
    }

    throw error;
  } finally {
    clearTimeout(timer);
  }
}


/**
 * Creates document/query embeddings.
 *
 * Gemini Embedding 001 uses the REST request shape:
 *
 * POST /v1beta/models/{model}:batchEmbedContents
 *
 * with:
 *
 * {
 *   requests: [
 *     {
 *       model: "models/gemini-embedding-001",
 *       content: {
 *         parts: [{ text: "..." }]
 *       }
 *     }
 *   ]
 * }
 *
 * The newer taskType/outputDimensionality configuration is only
 * enabled when GEMINI_EMBEDDING_ADVANCED_CONFIG=true.
 */
async function createEmbeddings(
  texts,
  taskType,
  title = "",
) {
  if (
    !Array.isArray(texts) ||
    texts.length === 0
  ) {
    return [];
  }

  const embeddings = [];

  const advancedConfig =
    String(
      process.env.GEMINI_EMBEDDING_ADVANCED_CONFIG ||
        "",
    )
      .trim()
      .toLowerCase() === "true";

  for (
    let offset = 0;
    offset < texts.length;
    offset += EMBEDDING_BATCH_SIZE
  ) {
    const batch = texts.slice(
      offset,
      offset +
        EMBEDDING_BATCH_SIZE,
    );

    console.log(
      `[RAG] Embedding batch ${
        Math.floor(
          offset /
            EMBEDDING_BATCH_SIZE,
        ) + 1
      } (${batch.length} texts)`,
    );

    const requests =
      batch.map(
        (text) => {
          const request = {
            model:
              `models/${EMBEDDING_MODEL}`,

            content: {
              parts: [
                {
                  text: String(text),
                },
              ],
            },
          };

          /*
           * Do not enable this for gemini-embedding-001.
           * The current API documentation marks the older
           * taskType/outputDimensionality fields as unsupported
           * for embedding-001.
           */
          if (
            advancedConfig
          ) {
            request.embedContentConfig = {
              taskType,

              ...(taskType ===
                "RETRIEVAL_DOCUMENT" &&
              title
                ? {
                    title,
                  }
                : {}),
            };
          }

          return request;
        },
      );

    const payload =
      await geminiRequest(
        `models/${EMBEDDING_MODEL}:batchEmbedContents`,
        {
          requests,
        },
        EMBEDDING_TIMEOUT_MS,
      );

    const batchEmbeddings =
      Array.isArray(
        payload?.embeddings,
      )
        ? payload.embeddings.map(
            (item) =>
              item?.values,
          )
        : [];

    if (
      batchEmbeddings.length !==
      batch.length
    ) {
      throw new Error(
        `Gemini returned ${batchEmbeddings.length} embeddings for ${batch.length} inputs.`,
      );
    }

    const invalidIndex =
      batchEmbeddings.findIndex(
        (vector) =>
          !Array.isArray(vector) ||
          vector.length === 0,
      );

    if (
      invalidIndex !== -1
    ) {
      throw new Error(
        `Gemini returned an invalid embedding vector at index ${invalidIndex}.`,
      );
    }

    embeddings.push(
      ...batchEmbeddings,
    );
  }

  return embeddings;
}


function extractGeneratedText(
  payload,
) {
  const candidates =
    Array.isArray(
      payload?.candidates,
    )
      ? payload.candidates
      : [];

  for (
    const candidate of candidates
  ) {
    const parts =
      Array.isArray(
        candidate?.content?.parts,
      )
        ? candidate.content.parts
        : [];

    const text =
      parts
        .map((part) =>
          typeof part?.text ===
          "string"
            ? part.text
            : "",
        )
        .filter(Boolean)
        .join("\n")
        .trim();

    if (text) {
      return text;
    }
  }

  return "";
}


async function generateAnswer({
  question,
  context,
  history,
}) {
  const conversation = (
    Array.isArray(history)
      ? history
      : []
  )
    .slice(-6)
    .map((message) => {
      const role =
        message?.role === "assistant"
          ? "Assistant"
          : "User";

      const text = String(
        message?.text || "",
      ).slice(0, 2000);

      return `${role}: ${text}`;
    })
    .join("\n");

  const prompt = [
    "You are PDFVerse's document assistant.",

    "Answer ONLY from the retrieved PDF context.",

    "Do not use outside knowledge.",

    "Do not invent facts.",

    "If the answer is not supported by the context, say that the PDF does not provide enough information.",

    "Cite supporting pages using [Page N].",

    conversation
      ? `RECENT CONVERSATION:\n${conversation}`
      : "",

    `RETRIEVED PDF CONTEXT:\n${context}`,

    `USER QUESTION:\n${question}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  console.log(
    "[RAG] Sending answer request to Gemini...",
  );

  let payload;
  let lastError;

  for (let i = 0; i < RAG_FALLBACK_MODELS.length; i++) {
    const model = RAG_FALLBACK_MODELS[i];
    try {
      payload = await geminiRequest(
        `models/${model}:generateContent`,
        {
          contents: [
            {
              role: "user",
              parts: [{ text: prompt }],
            },
          ],
          generationConfig: {
            maxOutputTokens: 800,
          },
        },
        30000,
      );
      lastError = null;
      break;
    } catch (err) {
      lastError = err;
      const status = Number(err?.status || 0);
      const msg = String(err?.message || "").toLowerCase();
      const retryable =
        status === 503 ||
        status === 429 ||
        status === 404 ||
        msg.includes("high demand") ||
        msg.includes("unavailable") ||
        msg.includes("overloaded");

      if (!retryable || i === RAG_FALLBACK_MODELS.length - 1) {
        throw err;
      }

      console.warn(
        `[RAG] Model ${model} failed (${status || msg}); falling back to ${RAG_FALLBACK_MODELS[i + 1]}`,
      );
    }
  }

  if (lastError) {
    throw lastError;
  }

  console.log(
    "[RAG] Gemini generation response received.",
  );

  const answer =
    extractGeneratedText(
      payload,
    );

  if (!answer) {
    console.error(
      "[RAG] Empty Gemini response:",
      JSON.stringify(
        payload,
        null,
        2,
      ),
    );

    const blockReason =
      payload
        ?.promptFeedback
        ?.blockReason;

    throw new Error(
      blockReason
        ? `Gemini blocked the request: ${blockReason}.`
        : "Gemini returned an empty answer.",
    );
  }

  return answer;
}


function cleanupExpiredSessions() {
  const now = Date.now();

  for (
    const [fileId, session] of sessions.entries()
  ) {
    if (
      session.expiresAt <=
      now
    ) {
      sessions.delete(
        fileId,
      );
    }
  }
}


function createToken(fileId) {
  const secret =
    String(
      process.env.CHAT_PDF_TOKEN_SECRET ||
        process.env.GEMINI_API_KEY ||
        "",
    ).trim();

  if (!secret) {
    throw new Error(
      "CHAT_PDF_TOKEN_SECRET is not configured on the server.",
    );
  }

  return crypto
    .createHmac(
      "sha256",
      secret,
    )
    .update(fileId)
    .digest("hex");
}


function safeTokenEqual(
  actual,
  expected,
) {
  if (
    typeof actual !== "string" ||
    typeof expected !== "string" ||
    actual.length !==
      expected.length
  ) {
    return false;
  }

  try {
    return crypto.timingSafeEqual(
      Buffer.from(actual),
      Buffer.from(expected),
    );
  } catch {
    return false;
  }
}


async function indexDocument({
  fileId,
  filename,
  pages,
}) {
  cleanupExpiredSessions();

  const normalizedPages =
    Array.isArray(pages)
      ? pages.map((page) =>
          String(page || ""),
        )
      : [];

  const chunks =
    normalizedPages.flatMap(
      (pageText, index) =>
        chunkPageText(
          pageText,
          index + 1,
        ),
    );

  if (
    chunks.length ===
    0
  ) {
    throw new Error(
      "No extractable text was found in this PDF. Scanned PDFs may need OCR first.",
    );
  }

  console.log(
    `[RAG] Indexing ${filename}: ${normalizedPages.length} pages, ${chunks.length} chunks`,
  );

  const vectors =
    await createEmbeddings(
      chunks.map(
        (chunk) =>
          chunk.text,
      ),
      "RETRIEVAL_DOCUMENT",
      filename,
    );

  if (
    vectors.length !==
    chunks.length
  ) {
    throw new Error(
      "Embedding count does not match chunk count.",
    );
  }

  const now = Date.now();

  const session = {
    fileId,
    filename,
    pageCount:
      normalizedPages.length,

    chunks:
      chunks.map(
        (chunk, index) => ({
          page:
            chunk.page,

          text:
            chunk.text,

          embedding:
            vectors[index],
        }),
      ),

    createdAt: now,

    expiresAt:
      now + SESSION_TTL_MS,
  };

  sessions.set(
    fileId,
    session,
  );

  console.log(
    `[RAG] Indexed ${filename} successfully`,
  );

  return {
    fileId,

    fileToken:
      createToken(
        fileId,
      ),

    name:
      filename,

    mimeType:
      "application/pdf",

    pageCount:
      normalizedPages.length,

    chunkCount:
      chunks.length,

    embeddingModel:
      EMBEDDING_MODEL,

    generationModel:
      RAG_MODEL,

    expiresAt:
      session.expiresAt,
  };
}


function getSession(
  fileId,
  fileToken,
) {
  cleanupExpiredSessions();

  const session =
    sessions.get(
      fileId,
    );

  if (!session) {
    throw new Error(
      "This PDF session has expired. Please upload the PDF again.",
    );
  }

  const expected =
    createToken(fileId);

  if (
    !safeTokenEqual(
      fileToken,
      expected,
    )
  ) {
    throw new Error(
      "This PDF session is invalid or expired.",
    );
  }

  return session;
}


async function answerFromDocument({
  fileId,
  fileToken,
  question,
  history,
}) {
  console.log(
    `[RAG] Starting question: ${question}`,
  );

  const session =
    getSession(
      fileId,
      fileToken,
    );

  console.log(
    `[RAG] Session found: ${session.filename}`,
  );

  console.log(
    "[RAG] Creating question embedding...",
  );

  const [
    questionEmbedding,
  ] =
    await createEmbeddings(
      [question],
      "RETRIEVAL_QUERY",
    );

  console.log(
    "[RAG] Question embedding created.",
  );

  if (
    !Array.isArray(
      questionEmbedding,
    )
  ) {
    throw new Error(
      "Could not create a question embedding.",
    );
  }

  const ranked =
    session.chunks
      .map(
        (chunk) => ({
          page:
            chunk.page,

          text:
            chunk.text,

          score:
            cosineSimilarity(
              questionEmbedding,
              chunk.embedding,
            ),
        }),
      )
      .sort(
        (a, b) =>
          b.score - a.score,
      );

  const selected =
    ranked.slice(
      0,
      TOP_K,
    );

  if (
    selected.length ===
    0
  ) {
    throw new Error(
      "No relevant information was found in the PDF.",
    );
  }

  console.log(
    "[RAG] Retrieved pages:",
    selected.map(
      (item) =>
        `${item.page} (${item.score.toFixed(4)})`,
    ),
  );

  const context =
    selected
      .map(
        (item, index) =>
          `SOURCE ${index + 1} [Page ${item.page}]\n${item.text}`,
      )
      .join("\n\n");

  const answer =
    await generateAnswer({
      question,
      context,
      history,
    });

  return {
    answer,

    sources:
      selected.map(
        (item) => ({
          page:
            item.page,

          score:
            Number(
              item.score.toFixed(
                4,
              ),
            ),

          preview:
            item.text.slice(
              0,
              320,
            ),
        }),
      ),

    embeddingModel:
      EMBEDDING_MODEL,

    modelUsed:
      RAG_MODEL,
  };
}

async function generateWithFallback(prompt, options = {}) {
  const maxOutputTokens = Number(options.maxOutputTokens) || 2048;
  const timeoutMs = Number(options.timeoutMs) || GENERATION_TIMEOUT_MS;
  const responseMimeType = options.responseMimeType || undefined;
  const temperature =
    typeof options.temperature === "number" ? options.temperature : undefined;

  let payload;
  let lastError;

  const generationConfig = { maxOutputTokens };
  if (responseMimeType) generationConfig.responseMimeType = responseMimeType;
  if (temperature !== undefined) generationConfig.temperature = temperature;

  for (let i = 0; i < RAG_FALLBACK_MODELS.length; i++) {
    const model = RAG_FALLBACK_MODELS[i];
    try {
      payload = await geminiRequest(
        `models/${model}:generateContent`,
        {
          contents: [
            {
              role: "user",
              parts: [{ text: prompt }],
            },
          ],
          generationConfig,
        },
        timeoutMs,
      );
      lastError = null;
      return {
        text: extractGeneratedText(payload),
        modelUsed: model,
        payload,
      };
    } catch (err) {
      lastError = err;
      const status = Number(err?.status || 0);
      const msg = String(err?.message || "").toLowerCase();
      const retryable =
        status === 503 ||
        status === 429 ||
        status === 404 ||
        msg.includes("high demand") ||
        msg.includes("unavailable") ||
        msg.includes("overloaded");

      if (!retryable || i === RAG_FALLBACK_MODELS.length - 1) {
        throw err;
      }

      console.warn(
        `[AI] Model ${model} failed (${status || msg}); falling back to ${RAG_FALLBACK_MODELS[i + 1]}`,
      );
    }
  }

  throw lastError || new Error("Gemini request failed.");
}

function parseJsonResponse(rawText) {
  const cleaned = String(rawText || "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  return JSON.parse(cleaned);
}

async function summarizeText({
  text,
  mode = "summary",
  filename = "",
  language = "",
}) {
  const clipped = normalizeWhitespace(text).slice(0, 120000);
  if (!clipped) {
    throw new Error("No readable text found in the PDF to summarize.");
  }

  const langHint = language && language.toLowerCase() !== "auto"
    ? `Write the entire output in ${language}.`
    : "Write the output in the same language as the document.";

  if (mode === "flashcards") {
    const prompt = [
      "You are PDFVerse's study assistant.",
      "Create 8 to 14 high-value study flashcards strictly from the document text below.",
      "Do not invent facts outside the document.",
      langHint,
      'Return ONLY valid JSON matching this exact schema: { "deckTitle": "string", "flashcards": [ { "question": "string", "answer": "string", "topic": "string" } ] }',
      filename ? `DOCUMENT FILENAME: ${filename}` : "",
      `DOCUMENT TEXT:\n${clipped}`,
    ]
      .filter(Boolean)
      .join("\n\n");

    const res = await generateWithFallback(prompt, {
      maxOutputTokens: 3072,
      temperature: 0.3,
      responseMimeType: "application/json",
    });

    let parsed;
    try {
      parsed = parseJsonResponse(res.text);
    } catch {
      parsed = { deckTitle: filename || "Study Flashcards", flashcards: [] };
    }

    const flashcards = Array.isArray(parsed?.flashcards)
      ? parsed.flashcards
          .filter((c) => c && c.question && c.answer)
          .map((c) => ({
            question: String(c.question).trim(),
            answer: String(c.answer).trim(),
            topic: String(c.topic || "Key Concept").trim(),
          }))
      : [];

    return {
      mode,
      deckTitle: String(parsed?.deckTitle || filename || "Study Flashcards").trim(),
      flashcards,
      modelUsed: res.modelUsed,
    };
  }

  if (mode === "actions") {
    const prompt = [
      "You are PDFVerse's productivity assistant.",
      "Extract actionable items, tasks, deadlines, decisions, and next steps strictly from the document below.",
      "Do not invent items that are not supported by the text.",
      langHint,
      "Format cleanly in Markdown with these sections (omit a section only if nothing applies):",
      "## Executive Summary (2-3 sentences)",
      "## Action Items (bullet list; include owner/deadline if mentioned)",
      "## Key Decisions",
      "## Important Dates & Deadlines",
      "## Open Questions / Risks",
      filename ? `DOCUMENT FILENAME: ${filename}` : "",
      `DOCUMENT TEXT:\n${clipped}`,
    ]
      .filter(Boolean)
      .join("\n\n");

    const res = await generateWithFallback(prompt, {
      maxOutputTokens: 2048,
      temperature: 0.2,
    });

    return {
      mode,
      markdown: res.text,
      modelUsed: res.modelUsed,
    };
  }

  const prompt = [
    "You are PDFVerse's document summarizer.",
    "Summarize the document strictly from the text below without inventing facts.",
    langHint,
    "Format cleanly in Markdown with these sections:",
    "## TL;DR (2-3 concise sentences)",
    "## Key Takeaways (5-10 crisp bullet points)",
    "## Main Topics Covered (brief grouped bullets)",
    "## Notable Numbers, Dates & Names (if present)",
    filename ? `DOCUMENT FILENAME: ${filename}` : "",
    `DOCUMENT TEXT:\n${clipped}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const res = await generateWithFallback(prompt, {
    maxOutputTokens: 2048,
    temperature: 0.25,
  });

  return {
    mode: "summary",
    markdown: res.text,
    modelUsed: res.modelUsed,
  };
}

async function translateText({
  text,
  targetLanguage = "English",
  sourceLanguage = "Auto-detect",
}) {
  const cleaned = String(text || "").replace(/\u0000/g, "").trim();
  if (!cleaned) {
    return {
      translatedText: "",
      targetLanguage,
      sourceLanguage,
      modelUsed: RAG_MODEL,
    };
  }

  const clipped = cleaned.slice(0, 30000);
  const srcHint =
    sourceLanguage && sourceLanguage.toLowerCase() !== "auto-detect" && sourceLanguage.toLowerCase() !== "auto"
      ? `from ${sourceLanguage} `
      : "";

  const prompt = [
    `Translate the following document text ${srcHint}into ${targetLanguage}.`,
    "Rules:",
    "- Preserve paragraph breaks, line breaks, headings, bullet points, numbering, URLs, emails, and exact numbers/currencies.",
    "- Keep proper nouns and technical terms accurate.",
    "- Output ONLY the translated text. Do not add introductions, explanations, notes, or markdown code fences.",
    `TEXT:\n${clipped}`,
  ].join("\n");

  const res = await generateWithFallback(prompt, {
    maxOutputTokens: 4096,
    temperature: 0.15,
  });

  return {
    translatedText: String(res.text || "").trim(),
    targetLanguage,
    sourceLanguage,
    modelUsed: res.modelUsed,
  };
}

function sanitizeFilenameSlug(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\.pdf$/i, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

async function extractDocumentMetadata({ text, filename = "" }) {
  const clipped = normalizeWhitespace(text).slice(0, 40000);
  if (!clipped) {
    throw new Error("No readable text found in the PDF to analyze.");
  }

  const prompt = [
    "You are PDFVerse's document metadata & smart naming assistant.",
    "Analyze the document text and extract accurate metadata plus a clean, descriptive filename.",
    "Do not fabricate facts. If an author or date is not present, return an empty string.",
    "Return ONLY valid JSON with this exact schema:",
    JSON.stringify({
      suggestedFilename: "short-kebab-case-filename-without-extension",
      title: "Clean human-readable document title",
      author: "Author or organization name if stated, else empty string",
      subject: "One concise sentence describing the subject",
      keywords: ["keyword1", "keyword2", "keyword3", "keyword4", "keyword5"],
      documentType: "Invoice | Contract | Resume | Report | Research Paper | Presentation | Form | Manual | Letter | Receipt | Other",
      language: "Primary language name (e.g. English)",
      date: "YYYY-MM-DD or readable date found in document, else empty string",
      oneLineSummary: "One clear sentence summarizing the document",
    }),
    filename ? `CURRENT FILENAME: ${filename}` : "",
    `DOCUMENT TEXT:\n${clipped}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const res = await generateWithFallback(prompt, {
    maxOutputTokens: 1024,
    temperature: 0.2,
    responseMimeType: "application/json",
  });

  const parsed = parseJsonResponse(res.text);
  const suggestedFilename =
    sanitizeFilenameSlug(parsed?.suggestedFilename) ||
    sanitizeFilenameSlug(parsed?.title) ||
    sanitizeFilenameSlug(filename) ||
    "document";

  const keywords = Array.isArray(parsed?.keywords)
    ? parsed.keywords
        .map((k) => String(k || "").trim())
        .filter(Boolean)
        .slice(0, 12)
    : [];

  return {
    suggestedFilename,
    title: String(parsed?.title || "").trim(),
    author: String(parsed?.author || "").trim(),
    subject: String(parsed?.subject || "").trim(),
    keywords,
    documentType: String(parsed?.documentType || "Document").trim(),
    language: String(parsed?.language || "").trim(),
    date: String(parsed?.date || "").trim(),
    oneLineSummary: String(parsed?.oneLineSummary || "").trim(),
    modelUsed: res.modelUsed,
  };
}

module.exports = {
  indexDocument,
  answerFromDocument,
  summarizeText,
  translateText,
  extractDocumentMetadata,
};