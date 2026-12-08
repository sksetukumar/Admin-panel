// AI Smart Block — POST /api/ai-check
//
// Premium-only endpoint. The SafeShield app sends one candidate
// { domain, title, snippet } and gets back whether Gemini thinks the
// site should be blocked. Only those three fields are ever read;
// full browsing history is never sent here.
//
// The phone's Test AI cloud visual check sends an image instead:
// { image, imageHash? } (base64 JPEG/PNG, with or without a
// data:image/...;base64, prefix). When no valid domain is present
// but an image is, the same handler classifies the image with
// Gemini vision instead of rejecting the request with
// invalid_domain. POST /api/ai-vision is a thin alias of this
// handler for future app versions.
//
// Gemini key lookup order: Firestore aiSettings/global, then the
// server environment variable GEMINI_API_KEY. No key value is kept
// in code.
//
// Decisions are cached per domain (and per image hash) for 24 hours
// so a repeat check does not call Gemini again. Any Gemini failure
// returns a safe fallback ({ blocked: false, fallback: true }) so the
// app falls back to its local blocklist instead of leaving blocking
// open. Image data is never logged.

"use strict";

const crypto = require("crypto");
const { getAdminDb, verifyBearerToken } = require("./_lib/firebaseAdmin");

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const GEMINI_TIMEOUT_MS = 15000;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_CACHE_ENTRIES = 200;
const MAX_DOMAIN_LENGTH = 253;
const MAX_TEXT_LENGTH = 200;
const MAX_IMAGE_BASE64_LENGTH = 1000000;
const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";

const cache = new Map(); // domain or "img:<sha256>" -> { result, checkedAtMs }

const CATEGORIES = ["safe", "adult", "gambling", "violence", "malware", "phishing", "other"];

function fallbackResult() {
  return { blocked: false, category: "unknown", confidence: 0, fallback: true, cached: false };
}

function cleanText(value) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, MAX_TEXT_LENGTH);
}

function normalizeDomain(input) {
  if (typeof input !== "string") return "";
  let host = input.trim().toLowerCase();
  host = host.replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
  host = host.replace(/^www\./, "");
  host = host.split(/[\/?#@]/)[0];
  host = host.replace(/:\d+$/, "");
  host = host.replace(/^\[|\]$/g, "");
  host = host.replace(/\.$/, "");
  return host;
}

function isValidDomain(domain) {
  if (!domain || domain.length > MAX_DOMAIN_LENGTH) return false;
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(domain);
}

function expiryToMillis(value) {
  if (!value) return 0;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value.seconds === "number") return value.seconds * 1000;
  if (typeof value === "number") return value;
  return 0;
}

function isPremiumUser(userData) {
  const plan = (userData.plan || "").toString().toLowerCase();
  const status = (userData.subscriptionStatus || "").toString().toLowerCase();
  const expiryMs = expiryToMillis(userData.premiumUntil || userData.subscriptionExpiresAt);
  const isPlan = plan === "premium" || plan === "pro" || plan === "family";
  const isStatus = status === "active" || status === "trialing" || status === "premium";
  if (!isPlan && !isStatus) return false;
  if (expiryMs && expiryMs <= Date.now()) return false;
  return true;
}

function readCached(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.checkedAtMs > CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return entry.result;
}

function storeCached(key, result) {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    cache.delete(oldestKey);
  }
  cache.set(key, { result, checkedAtMs: Date.now() });
}

function extractImageBase64(value) {
  if (typeof value !== "string") return { base64: "", mimeType: "image/jpeg" };
  let text = value.trim();
  let mimeType = "image/jpeg";
  const match = text.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/i);
  if (match) {
    mimeType = match[1].toLowerCase();
    text = text.slice(match[0].length);
  }
  return { base64: text, mimeType };
}

function isValidImageBase64(base64) {
  if (!base64 || base64.length > MAX_IMAGE_BASE64_LENGTH) return false;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return false;
  try {
    return Buffer.from(base64, "base64").length > 0;
  } catch {
    return false;
  }
}

function sha256Hex(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  try {
    return req.body ? JSON.parse(req.body) : {};
  } catch {
    return {};
  }
}

async function readGeminiKey(db) {
  try {
    const snap = await db.collection("aiSettings").doc("global").get();
    const data = snap.exists ? snap.data() : null;
    const candidates = [
      data && data.geminiApiKey,
      data && data.apiKey,
      data && data.key,
      process.env.GEMINI_API_KEY,
    ];
    for (const candidate of candidates) {
      if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
    }
    return "";
  } catch (err) {
    console.error("ai-check: failed to read Gemini key:", err.message);
    return process.env.GEMINI_API_KEY || "";
  }
}

async function askGemini(apiKey, domain, title, snippet) {
  const prompt =
    "You are a content safety classifier for a family-protection app. " +
    "Decide whether this website must be blocked. Block it ONLY when it is clearly pornographic, gambling, violent, malware or phishing. " +
    "Educational, medical, news, shopping and everyday sites are SAFE and must never be blocked. " +
    "Answer with JSON only, no other text: " +
    '{"blocked": true or false, "category": "safe" | "adult" | "gambling" | "violence" | "malware" | "phishing" | "other", "confidence": 0.0 to 1.0}';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
  try {
    const res = await fetch(`${GEMINI_BASE_URL}/${GEMINI_MODEL}:generateContent?key=${apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: prompt + "\n\nDomain: " + domain + "\nTitle: " + title + "\nSnippet: " + snippet,
              },
            ],
          },
        ],
        generationConfig: { maxOutputTokens: 80, responseMimeType: "application/json" },
      }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
    const data = await res.json();
    const text =
      data &&
      data.candidates &&
      data.candidates[0] &&
      data.candidates[0].content &&
      data.candidates[0].content.parts &&
      data.candidates[0].content.parts[0] &&
      data.candidates[0].content.parts[0].text;
    if (!text) throw new Error("Gemini returned no text");
    const parsed = JSON.parse(text);
    const blocked = parsed.blocked === true;
    const category = CATEGORIES.includes(parsed.category) ? parsed.category : blocked ? "other" : "safe";
    let confidence = Number(parsed.confidence);
    if (!Number.isFinite(confidence)) confidence = blocked ? 0.5 : 0.9;
    confidence = Math.min(1, Math.max(0, confidence));
    return { blocked, category, confidence, fallback: false, cached: false };
  } finally {
    clearTimeout(timer);
  }
}

async function askGeminiVision(apiKey, base64, mimeType) {
  const prompt =
    "You are an image safety classifier for a family-protection app. " +
    "Decide whether this image must be blocked. Block it ONLY when it clearly shows explicit nudity or exposed genitalia. " +
    "Clothed people, selfies, portraits, everyday photos and videos stills are SAFE and must never be blocked. " +
    "Answer with JSON only, no other text: " +
    '{"blocked": true or false, "category": "safe" | "adult" | "other", "confidence": 0.0 to 1.0}';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
  try {
    const res = await fetch(`${GEMINI_BASE_URL}/${GEMINI_MODEL}:generateContent?key=${apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            parts: [{ text: prompt }, { inlineData: { mimeType, data: base64 } }],
          },
        ],
        generationConfig: { maxOutputTokens: 80, responseMimeType: "application/json" },
      }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
    const data = await res.json();
    const text =
      data &&
      data.candidates &&
      data.candidates[0] &&
      data.candidates[0].content &&
      data.candidates[0].content.parts &&
      data.candidates[0].content.parts[0] &&
      data.candidates[0].content.parts[0].text;
    if (!text) throw new Error("Gemini returned no text");
    const parsed = JSON.parse(text);
    const blocked = parsed.blocked === true;
    const category = blocked ? "adult" : "safe";
    let confidence = Number(parsed.confidence);
    if (!Number.isFinite(confidence)) confidence = blocked ? 0.5 : 0.9;
    confidence = Math.min(1, Math.max(0, confidence));
    return { blocked, category, confidence, fallback: false, cached: false };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "method_not_allowed" });
  }

  try {
    const decoded = await verifyBearerToken(req);
    if (!decoded || !decoded.uid) {
      return res.status(401).json({ ok: false, error: "unauthorized" });
    }

    const body = readBody(req);
    const domain = normalizeDomain(body.domain || body.url || "");
    const hasImage = typeof body.image === "string" && body.image.trim() !== "";

    if (isValidDomain(domain)) {
      // Domain flow, unchanged.
      const title = cleanText(body.title);
      const snippet = cleanText(body.snippet);

      const db = getAdminDb();
      const userSnap = await db.collection("users").doc(decoded.uid).get();
      if (!userSnap.exists || !isPremiumUser(userSnap.data())) {
        return res.status(403).json({ ok: false, error: "premium_required" });
      }

      const cached = readCached(domain);
      if (cached) {
        return res.status(200).json({ ...cached, cached: true });
      }

      const apiKey = await readGeminiKey(db);
      if (!apiKey) {
        return res.status(200).json(fallbackResult());
      }

      try {
        const result = await askGemini(apiKey, domain, title, snippet);
        storeCached(domain, result);
        return res.status(200).json(result);
      } catch (err) {
        console.error("ai-check: Gemini failed, safe fallback:", err.message);
        return res.status(200).json(fallbackResult());
      }
    }

    if (hasImage) {
      // Vision flow: image safety check, no valid domain.
      const { base64, mimeType } = extractImageBase64(body.image);
      if (!isValidImageBase64(base64)) {
        console.error("ai-check: rejected, keys=" + JSON.stringify(Object.keys(body)) + ", reason=invalid_image");
        return res.status(400).json({ ok: false, error: "invalid_image" });
      }

      const db = getAdminDb();
      const userSnap = await db.collection("users").doc(decoded.uid).get();
      if (!userSnap.exists || !isPremiumUser(userSnap.data())) {
        return res.status(403).json({ ok: false, error: "premium_required" });
      }

      const imageBytes = Buffer.from(base64, "base64");
      const cacheKey = "img:" + sha256Hex(imageBytes);
      const cached = readCached(cacheKey);
      if (cached) {
        return res.status(200).json({ ...cached, cached: true });
      }

      const apiKey = await readGeminiKey(db);
      if (!apiKey) {
        return res.status(200).json(fallbackResult());
      }

      try {
        const result = await askGeminiVision(apiKey, base64, mimeType);
        storeCached(cacheKey, result);
        return res.status(200).json(result);
      } catch (err) {
        console.error("ai-check: Gemini vision failed, safe fallback:", err.message);
        return res.status(200).json(fallbackResult());
      }
    }

    console.error("ai-check: rejected, keys=" + JSON.stringify(Object.keys(body)) + ", reason=invalid_domain");
    return res.status(400).json({ ok: false, error: "invalid_domain" });
  } catch (err) {
    console.error("ai-check: unexpected error, safe fallback:", err);
    return res.status(200).json(fallbackResult());
  }
};
