const { getAdminDb, verifyBearerToken } = require("./_lib/firebaseAdmin");
const OWNER_ADMIN_EMAIL = "setukumershaha6@gmail.com";

const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 200;
const MAX_DOMAIN_LENGTH = 253;
const MAX_TEXT_LENGTH = 200;
const GEMINI_TIMEOUT_MS = 15000;

const domainDecisionCache = new Map();

function isValidDomain(domain) {
  return typeof domain === "string" && domain.length >= 1 && domain.length <= MAX_DOMAIN_LENGTH && /^[a-zA-Z0-9.-]+$/.test(domain);
}

function toNumber(value, fallback) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function normalizeDomain(raw) {
  let s = String(raw || "").trim().toLowerCase();
  if (s.startsWith("http://")) s = s.slice(7);
  if (s.startsWith("https://")) s = s.slice(8);
  if (s.startsWith("www.")) s = s.slice(4);
  const slashIndex = s.indexOf("/");
  if (slashIndex !== -1) s = s.slice(0, slashIndex);
  const atIndex = s.indexOf("@");
  if (atIndex !== -1) s = s.slice(atIndex + 1);
  const colonIndex = s.indexOf(":");
  if (colonIndex !== -1) s = s.slice(0, colonIndex);
  if (s.startsWith("[") && s.endsWith("]")) s = s.slice(1, -1);
  if (s.endsWith(".")) s = s.slice(0, -1);
  s = s.replace(/[^a-zA-Z0-9.-]/g, "");
  if (!isValidDomain(s)) return "";
  if (s.endsWith(".internal")) return "";
  return s;
}

function sanitizeText(raw, maxLen) {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[\u0000-\u001F\u007F]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function getCachedDecision(domain) {
  const entry = domainDecisionCache.get(domain);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > CACHE_TTL_MS) {
    domainDecisionCache.delete(domain);
    return null;
  }
  return entry;
}

function setCachedDecision(domain, decision, reason) {
  if (domainDecisionCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = domainDecisionCache.keys().next().value;
    if (oldestKey) domainDecisionCache.delete(oldestKey);
  }
  domainDecisionCache.set(domain, {
    decision,
    reason,
    cachedAt: Date.now()
  });
}

function tsToMillis(ts) {
  if (!ts) return 0;
  if (typeof ts.toMillis === "function") return ts.toMillis();
  if (typeof ts.seconds === "number") return ts.seconds * 1000;
  if (typeof ts === "number") return ts;
  return 0;
}

async function resolveAiConfig(db) {
  let firestoreKey = "";
  let enabled = true;
  let model = (process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim();
  try {
    const snap = await db.doc("aiSettings/global").get();
    if (snap.exists) {
      const data = snap.data() || {};

      if (typeof data.enabled === "boolean") {
        enabled = data.enabled;
      }
      if (typeof data.geminiApiKey === "string" && data.geminiApiKey.trim()) {
        firestoreKey = data.geminiApiKey.trim();
      } else if (typeof data.apiKey === "string" && data.apiKey.trim()) {
        firestoreKey = data.apiKey.trim();
      }
      if (typeof data.model === "string" && /^[a-zA-Z0-9._-]{3,80}$/.test(data.model.trim())) {
        model = data.model.trim();
      }
    }
  } catch (err) {
    console.error("ai-check: unable to read aiSettings/global from Firestore:", err?.message || err);
  }

  const envKey = (process.env.GEMINI_API_KEY || "").trim();
  const apiKey = firestoreKey || envKey;
  const keySource = firestoreKey ? "firestore" : envKey ? "env" : "none";

  return { enabled, apiKey, model, keySource };
}

function parseGeminiClassification(rawText) {
  const cleaned = String(rawText || "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  let parsed = null;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        parsed = JSON.parse(match[0]);
      } catch {
        parsed = null;
      }
    }
  }

  if (!parsed || typeof parsed !== "object") {
    return null;
  }

  const rawDecision = String(parsed.decision || parsed.action || "").trim().toLowerCase();
  if (rawDecision !== "block" && rawDecision !== "allow") {
    return null;
  }

  const reason = sanitizeText(
    typeof parsed.reason === "string" ? parsed.reason : "",
    140
  );

  return {
    decision: rawDecision,
    reason: reason || (rawDecision === "block" ? "Adult or explicit 18+ site detected by AI" : "Safe general website")
  };
}

async function callGemini(apiKey, model, domain, title, snippet) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const body = {
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `You are a SafeGuard Shield website safety classifier for a parental control app. Decide whether a website domain is an adult or explicit 18+ website or a safe general website. Respond with JSON only, in this exact form: {"decision": "block" or "allow", "reason": "short plain-language reason"}. Use "block" only when the website is clearly an adult, pornographic, or explicit sexual 18+ site. Otherwise use "allow". Be conservative: if the site is unclear, unknown, or a general website, use "allow".\n\nWebsite domain: ${domain}\nWebsite title: ${title || "Unknown"}\nWebsite description/snippet: ${snippet || "Not provided"}`
          }
        ]
      }
    ],
    generationConfig: {
      temperature: 0.1,
      maxOutputTokens: 80,
      responseMimeType: "application/json"
    }
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },
      body: JSON.stringify(body),
      signal: controller.signal
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`Gemini request failed with status ${response.status}${detail ? `: ${detail.slice(0, 200)}` : ""}`);
    }

    const data = await response.json();
    const candidate = data?.candidates?.[0];
    const parts = candidate?.content?.parts || [];
    return parts.map((part) => (typeof part?.text === "string" ? part.text : "")).join("");
  } finally {
    clearTimeout(timeoutId);
  }
}

function isExpiredPremium(userData, nowMs) {
  const end = userData ? userData.premiumEnd : null;
  const endMs = tsToMillis(end);
  if (!endMs) return false;
  if (userData && userData.premiumStatus && userData.premiumStatus !== "active") return true;
  return endMs < nowMs;
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "method_not_allowed" });
  }

  let decoded;
  try {
    decoded = await verifyBearerToken(req);
  } catch (err) {
    return res.status(401).json({ ok: false, error: "unauthorized", message: err?.message || "Invalid Firebase token" });
  }

  const db = getAdminDb();
  const now = Date.now();
  const body = req.body || {};
  const domain = normalizeDomain(body.domain || body.url);
  const title = sanitizeText(body.title || "", MAX_TEXT_LENGTH);
  const snippet = sanitizeText(body.snippet || body.description || "", MAX_TEXT_LENGTH);

  if (!domain) {
    return res.status(400).json({ ok: false, error: "invalid_domain" });
  }

  let userSnap;
  try {
    userSnap = await db.doc(`users/${decoded.uid}`).get();
  } catch (err) {
    console.error("ai-check user read failed:", err?.message || err);
    return res.status(500).json({ ok: false, error: "internal_error" });
  }

  const userData = userSnap.exists ? userSnap.data() || {} : null;
  if (!userData || !userData.isPremium || isExpiredPremium(userData, now)) {
    return res.status(403).json({ ok: false, error: "premium_required" });
  }

  if (userData.email && userData.email !== OWNER_ADMIN_EMAIL && userData.role !== "admin") {
    return res.status(403).json({ ok: false, error: "forbidden" });
  }

  const cached = getCachedDecision(domain);
  if (cached) {
    return res.status(200).json({
      ok: true,
      decision: cached.decision,
      reason: cached.reason,
      cached: true,
      fallback: false
    });
  }

  try {
    const aiConfig = await resolveAiConfig(db);
    const aiSource = aiConfig.keySource;

    if (!aiConfig.enabled) {
      const allow = { decision: "allow", reason: "AI Smart Block is disabled; using local filter.", cached: false, fallback: true, fallbackReason: "AI_DISABLED" };
      setCachedDecision(domain, allow.decision, allow.reason);
      return res.status(200).json({ ok: true, ...allow });
    }

    if (!aiConfig.apiKey) {
      const allow = { decision: "allow", reason: "AI Smart Block is not configured; using local filter.", cached: false, fallback: true, fallbackReason: "NO_API_KEY" };
      setCachedDecision(domain, allow.decision, allow.reason);
      return res.status(200).json({ ok: true, ...allow });
    }

    let rawText = "";
    try {
      rawText = await callGemini(aiConfig.apiKey, aiConfig.model, domain, title, snippet);
    } catch (err) {
      console.error("ai-check Gemini request failed:", err?.message || err);
      const allow = { decision: "allow", reason: "AI check unavailable; using local filter.", cached: false, fallback: true, fallbackReason: "GEMINI_ERROR" };
      setCachedDecision(domain, allow.decision, allow.reason);
      return res.status(200).json({ ok: true, ...allow });
    }

    const classification = parseGeminiClassification(rawText);
    if (!classification) {
      const allow = { decision: "allow", reason: "AI check unavailable; using local filter.", cached: false, fallback: true, fallbackReason: "PARSE_ERROR" };
      setCachedDecision(domain, allow.decision, allow.reason);
      return res.status(200).json({ ok: true, ...allow });
    }

    setCachedDecision(domain, classification.decision, classification.reason);

    return res.status(200).json({
      ok: true,
      decision: classification.decision,
      reason: classification.reason,
      cached: false,
      fallback: false
    });
  } catch (err) {
    console.error("ai-check error:", err?.message || err);
    return res.status(200).json({
      ok: true,
      decision: "allow",
      reason: "AI check unavailable; using local filter.",
      cached: false,
      fallback: true,
      fallbackReason: "INTERNAL_FALLBACK"
    });
  }
};
