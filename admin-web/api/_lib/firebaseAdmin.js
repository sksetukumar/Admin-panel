const admin = require("firebase-admin");
const { getFirestore } = require("firebase-admin/firestore");

const FIRESTORE_DATABASE_ID =
  "ai-studio-android-safeguar-46913a55-1209-40cf-a321-dd1ab5c73d2c";
const DEFAULT_PAYMENT_NUMBER = "01790673089";
const DEFAULT_TAKAFLOW_BASE_URL =
  "https://ais-pre-oduz5kmhhggnjbdcpjb6ob-91964660166.asia-southeast1.run.app";

const PLAN_CATALOG = {
  WEEK_7: { planId: "WEEK_7", durationDays: 7, defaultPrice: 50, label: "7 Days Pro" },
  MONTH_30: { planId: "MONTH_30", durationDays: 30, defaultPrice: 100, label: "30 Days Pro" },
  HALF_YEAR_180: { planId: "HALF_YEAR_180", durationDays: 180, defaultPrice: 500, label: "6 Months Pro" },
  YEAR_365: { planId: "YEAR_365", durationDays: 365, defaultPrice: 900, label: "1 Year Pro" }
};

const SUPPORTED_PROVIDERS = new Set(["bkash", "nagad", "rocket", "upay", "cellfin"]);

function parseServiceAccount() {
  const raw = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || "").trim();
  if (!raw) {
    throw new Error("Server misconfiguration: FIREBASE_SERVICE_ACCOUNT_JSON is not set.");
  }
  try {
    return JSON.parse(raw);
  } catch {
    // Also support Base64-encoded JSON for easier Vercel env variable setup
    const decoded = Buffer.from(raw, "base64").toString("utf8");
    return JSON.parse(decoded);
  }
}

function getFirebaseAdminApp() {
  if (admin.apps.length > 0) {
    return admin.apps[0];
  }
  const serviceAccount = parseServiceAccount();
  return admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}

function getAdminAuth() {
  return getFirebaseAdminApp().auth();
}

function getAdminDb() {
  return getFirestore(getFirebaseAdminApp(), FIRESTORE_DATABASE_ID);
}

function getValidatedTakaFlowBaseUrl() {
  const raw = (process.env.TAKAFLOW_BASE_URL || DEFAULT_TAKAFLOW_BASE_URL).trim().replace(/\/+$/, "");
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("Server misconfiguration: TAKAFLOW_BASE_URL is invalid.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("Server misconfiguration: TAKAFLOW_BASE_URL must use HTTPS.");
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host.startsWith("10.") ||
    host.startsWith("192.168.") ||
    host.startsWith("169.254.")
  ) {
    throw new Error("Server misconfiguration: TAKAFLOW_BASE_URL host is not permitted.");
  }
  return parsed.origin;
}

function resolvePublicBaseUrl(req) {
  const configured = (process.env.APP_PUBLIC_BASE_URL || "").trim().replace(/\/+$/, "");
  if (configured) {
    const parsed = new URL(configured);
    if (parsed.protocol === "https:") {
      return parsed.origin;
    }
  }
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").trim();
  if (!host || !/^[a-zA-Z0-9.-]+(?::\d+)?$/.test(host)) {
    throw new Error("Unable to determine public backend host.");
  }
  const proto = String(req.headers["x-forwarded-proto"] || "https").split(",")[0].trim();
  return `${proto === "http" ? "http" : "https"}://${host}`;
}

function getAuthoritativePlanPrice(planId, appConfig) {
  const entry = PLAN_CATALOG[planId];
  if (!entry) return null;
  const cfg = appConfig || {};
  let amount = entry.defaultPrice;
  if (planId === "WEEK_7" && Number.isInteger(cfg.priceWeek7)) amount = cfg.priceWeek7;
  if (planId === "MONTH_30" && Number.isInteger(cfg.priceMonth30)) amount = cfg.priceMonth30;
  if (planId === "HALF_YEAR_180" && Number.isInteger(cfg.priceHalfYear180)) amount = cfg.priceHalfYear180;
  if (planId === "YEAR_365" && Number.isInteger(cfg.priceYear365)) amount = cfg.priceYear365;
  amount = Math.min(50000, Math.max(1, Number(amount) || entry.defaultPrice));
  return {
    ...entry,
    amountBdt: amount,
    paymentNumber:
      typeof cfg.paymentNumber === "string" && /^01[3-9][0-9]{8}$/.test(cfg.paymentNumber)
        ? cfg.paymentNumber
        : DEFAULT_PAYMENT_NUMBER
  };
}

function sanitizeDocId(raw) {
  return String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 120);
}

async function verifyBearerToken(req) {
  const header = String(req.headers.authorization || "");
  if (!header.startsWith("Bearer ")) return null;
  const idToken = header.slice(7).trim();
  if (!idToken || idToken.length > 4096) return null;
  return getAdminAuth().verifyIdToken(idToken);
}

module.exports = {
  admin,
  FIRESTORE_DATABASE_ID,
  PLAN_CATALOG,
  SUPPORTED_PROVIDERS,
  getAdminAuth,
  getAdminDb,
  getValidatedTakaFlowBaseUrl,
  resolvePublicBaseUrl,
  getAuthoritativePlanPrice,
  sanitizeDocId,
  verifyBearerToken
};
