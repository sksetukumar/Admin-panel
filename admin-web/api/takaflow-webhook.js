const crypto = require("crypto");
const { FieldValue, Timestamp } = require("firebase-admin/firestore");
const {
  SUPPORTED_PROVIDERS,
  getAdminDb,
  sanitizeDocId
} = require("./_lib/firebaseAdmin");

const DAY_MS = 86_400_000;

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    if (typeof req.rawBody === "string") return resolve(req.rawBody);
    if (Buffer.isBuffer(req.rawBody)) return resolve(req.rawBody.toString("utf8"));
    if (req.body && typeof req.body === "string") return resolve(req.body);
    if (req.body && typeof req.body === "object") return resolve(JSON.stringify(req.body));

    let chunks = "";
    req.on("data", (chunk) => {
      chunks += chunk.toString("utf8");
      if (chunks.length > 512_000) {
        reject(new Error("Payload too large"));
      }
    });
    req.on("end", () => resolve(chunks));
    req.on("error", reject);
  });
}

function timingSafeEqualsStr(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyWebhookSecret(req, rawBody, expectedSecret) {
  if (!expectedSecret) return false;

  const directSecretHeaders = [
    req.headers["x-webhook-secret"],
    req.headers["x-takaflow-secret"],
    req.headers["x-takaflow-webhook-secret"]
  ];
  for (const val of directSecretHeaders) {
    if (typeof val === "string" && timingSafeEqualsStr(val.trim(), expectedSecret)) {
      return true;
    }
  }

  const authHeader = String(req.headers.authorization || "").trim();
  if (authHeader.startsWith("Bearer ")) {
    if (timingSafeEqualsStr(authHeader.slice(7).trim(), expectedSecret)) {
      return true;
    }
  }

  const sigHeaders = [
    req.headers["x-takaflow-signature"],
    req.headers["x-webhook-signature"],
    req.headers["x-signature"]
  ];
  const expectedHmacHex = crypto
    .createHmac("sha256", expectedSecret)
    .update(rawBody, "utf8")
    .digest("hex");

  for (const rawSig of sigHeaders) {
    if (typeof rawSig !== "string" || !rawSig.trim()) continue;
    const candidate = rawSig.trim();
    if (timingSafeEqualsStr(candidate, expectedSecret)) return true;
    const normalizedHex = candidate.replace(/^sha256=/i, "").toLowerCase();
    if (timingSafeEqualsStr(normalizedHex, expectedHmacHex)) return true;
  }

  return false;
}

function tsToMillis(ts) {
  if (!ts) return 0;
  if (typeof ts.toMillis === "function") return ts.toMillis();
  if (typeof ts.seconds === "number") return ts.seconds * 1000;
  if (typeof ts === "number") return ts;
  return 0;
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "METHOD_NOT_ALLOWED" });
  }

  try {
    const webhookSecret = (process.env.TAKAFLOW_WEBHOOK_SECRET || "").trim();
    if (!webhookSecret) {
      console.error("takaflow-webhook WEBHOOK_SECRET_NOT_CONFIGURED");
      return res.status(500).json({ ok: false, error: "WEBHOOK_SECRET_NOT_CONFIGURED" });
    }

    const rawBody = await readRawBody(req);
    if (!verifyWebhookSecret(req, rawBody, webhookSecret)) {
      console.error("takaflow-webhook INVALID_WEBHOOK_SECRET:", {
        hasSecretHeader: Boolean(
          req.headers["x-webhook-secret"] ||
            req.headers["x-takaflow-secret"] ||
            req.headers["x-takaflow-webhook-secret"] ||
            req.headers.authorization
        ),
        hasSignatureHeader: Boolean(
          req.headers["x-takaflow-signature"] ||
            req.headers["x-webhook-signature"] ||
            req.headers["x-signature"]
        ),
        rawBodyLength: rawBody.length
      });
      return res.status(401).json({ ok: false, error: "INVALID_WEBHOOK_SECRET" });
    }

    let payload;
    try {
      payload =
        req.body && typeof req.body === "object"
          ? req.body
          : JSON.parse(rawBody || "{}");
    } catch {
      console.error("takaflow-webhook INVALID_JSON:", {
        rawBodyLength: rawBody.length,
        rawBody: String(rawBody || "").slice(0, 200)
      });
      return res.status(400).json({ ok: false, error: "INVALID_JSON" });
    }

    const eventName = String(payload.event || "").trim().toLowerCase();
    const status = String(payload.status || "").trim().toLowerCase();
    if (eventName !== "payment.completed" || status !== "completed") {
      return res.status(200).json({ ok: true, ignored: true, event: eventName, status });
    }

    const rawInvoiceId = String(payload.invoice_id || "").trim();
    const invoiceCode = String(payload.invoice_code || "").trim().slice(0, 60);
    const provider = String(payload.provider || "").trim().toLowerCase();
    const trxId = String(payload.trx_id || "").trim().toUpperCase();
    const currency = String(payload.currency || "").trim().toUpperCase();
    const paidAmount = Number(payload.amount);

    if (!rawInvoiceId || !trxId || !Number.isFinite(paidAmount) || paidAmount <= 0) {
      console.error("takaflow-webhook MISSING_REQUIRED_FIELDS:", {
        invoiceId: rawInvoiceId,
        trxId,
        paidAmount,
        provider
      });
      return res.status(400).json({ ok: false, error: "MISSING_REQUIRED_FIELDS" });
    }
    if (currency && currency !== "BDT") {
      console.error("takaflow-webhook UNSUPPORTED_CURRENCY:", { currency, invoiceId: rawInvoiceId });
      return res.status(400).json({ ok: false, error: "UNSUPPORTED_CURRENCY" });
    }
    if (!SUPPORTED_PROVIDERS.has(provider)) {
      console.error("takaflow-webhook UNSUPPORTED_PROVIDER:", { provider, invoiceId: rawInvoiceId });
      return res.status(400).json({ ok: false, error: "UNSUPPORTED_PROVIDER" });
    }

    const db = getAdminDb();
    const invoiceDocId = sanitizeDocId(rawInvoiceId);
    const trxDocId = sanitizeDocId(`${provider}_${trxId}`);
    const orderRef = db.collection("paymentOrders").doc(invoiceDocId);
    const trxRef = db.collection("usedTransactions").doc(trxDocId);

    const outcome = await db.runTransaction(async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) {
        return { code: 404, body: { ok: false, error: "ORDER_NOT_FOUND" } };
      }

      const order = orderSnap.data();
      if (order.status === "PAID") {
        return {
          code: 200,
          body: { ok: true, alreadyProcessed: true, invoiceId: rawInvoiceId }
        };
      }

      const expectedAmount = Number(order.amountBdt) || 0;
      if (paidAmount < expectedAmount) {
        return {
          code: 400,
          body: {
            ok: false,
            error: "AMOUNT_MISMATCH",
            expected: expectedAmount,
            received: paidAmount
          }
        };
      }

      const trxSnap = await tx.get(trxRef);
      if (trxSnap.exists) {
        const claimedBy = trxSnap.data()?.invoiceDocId;
        if (claimedBy && claimedBy !== invoiceDocId) {
          return {
            code: 409,
            body: { ok: false, error: "DUPLICATE_TRANSACTION_ID" }
          };
        }
      }

      const userRef = db.collection("users").doc(order.userId);
      const userSnap = await tx.get(userRef);
      const existingExpiryMs = userSnap.exists ? tsToMillis(userSnap.data().premiumExpiresAt) : 0;
      const baseMs = Math.max(Date.now(), existingExpiryMs);
      const durationDays = Math.min(3650, Math.max(1, Number(order.durationDays) || 30));
      const newExpiryMs = baseMs + durationDays * DAY_MS;

      // 1. Lock TrxID against replay
      tx.set(trxRef, {
        trxId,
        provider,
        invoiceId: rawInvoiceId,
        invoiceDocId,
        userId: order.userId,
        amountBdt: paidAmount,
        createdAt: FieldValue.serverTimestamp()
      });

      // 2. Mark paymentOrders/{invoiceDocId} as PAID
      tx.update(orderRef, {
        status: "PAID",
        invoiceCode: invoiceCode || order.invoiceCode || "",
        provider,
        trxId,
        paidAmount,
        currency: "BDT",
        paidAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      });

      // 3. Mirror approved record into paymentRequests for Admin Panel + User History parity
      const payReqId = sanitizeDocId(`tf_${invoiceDocId}`);
      const payReqRef = db.collection("paymentRequests").doc(payReqId);
      tx.set(payReqRef, {
        userId: order.userId,
        userName: order.userName || "SafeShield User",
        userEmail: order.userEmail || null,
        planId: order.planId,
        durationDays,
        amountBdt: Math.round(paidAmount),
        method: provider.toUpperCase(),
        receiverNumber: order.receiverNumber || "01790673089",
        senderNumber: "01700000000",
        transactionId: trxId.slice(0, 30),
        status: "APPROVED",
        reviewNote: `Auto-verified via TakaFlow (${invoiceCode || rawInvoiceId})`,
        createdAt: order.createdAt || FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      });

      // 4. Activate / extend Pro on users/{userId}
      if (userSnap.exists) {
        tx.update(userRef, {
          premiumPlanId: order.planId,
          premiumExpiresAt: Timestamp.fromMillis(newExpiryMs),
          updatedAt: FieldValue.serverTimestamp()
        });
      } else {
        tx.set(userRef, {
          userId: order.userId,
          displayName: order.userName || "SafeShield User",
          email: order.userEmail || null,
          premiumPlanId: order.planId,
          premiumExpiresAt: Timestamp.fromMillis(newExpiryMs),
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp()
        });
      }

      return {
        code: 200,
        body: {
          ok: true,
          status: "PAID",
          invoiceId: rawInvoiceId,
          invoiceCode: invoiceCode || order.invoiceCode || "",
          provider,
          trxId,
          amountBdt: paidAmount,
          premiumExpiresAtMs: newExpiryMs
        }
      };
    });

    if (outcome.code >= 400) {
      console.error("takaflow-webhook rejected:", {
        code: outcome.code,
        error: outcome.body.error,
        invoiceId: rawInvoiceId,
        provider,
        trxId,
        expected: outcome.body.expected,
        received: outcome.body.received
      });
    }

    return res.status(outcome.code).json(outcome.body);
  } catch (err) {
    console.error("takaflow-webhook error:", err);
    return res.status(500).json({ ok: false, error: "WEBHOOK_PROCESSING_FAILED" });
  }
};

module.exports.config = { api: { bodyParser: false } };
