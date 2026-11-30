const {
  getAdminDb,
  sanitizeDocId,
  verifyBearerToken
} = require("../_lib/firebaseAdmin");

const OWNER_ADMIN_EMAIL = "setukumershaha6@gmail.com";

function tsToIso(ts) {
  if (!ts) return null;
  if (typeof ts.toDate === "function") return ts.toDate().toISOString();
  if (typeof ts.seconds === "number") return new Date(ts.seconds * 1000).toISOString();
  return null;
}

function tsToMillis(ts) {
  if (!ts) return 0;
  if (typeof ts.toMillis === "function") return ts.toMillis();
  if (typeof ts.seconds === "number") return ts.seconds * 1000;
  return 0;
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ ok: false, error: "METHOD_NOT_ALLOWED" });
  }

  try {
    const rawInvoiceId = String(req.query.invoice_id || req.query.checkout || "").trim();
    const rawOrderId = String(req.query.order_id || "").trim();

    if (!rawInvoiceId && !rawOrderId) {
      return res.status(400).json({ ok: false, error: "MISSING_ORDER_REFERENCE" });
    }

    // Optional Firebase Auth verification (enforced strictly when Authorization header is provided)
    let caller = null;
    if (req.headers.authorization) {
      try {
        caller = await verifyBearerToken(req);
      } catch {
        return res.status(401).json({ ok: false, error: "INVALID_AUTH_TOKEN" });
      }
    }

    const db = getAdminDb();
    let orderData = null;

    if (rawInvoiceId) {
      const snap = await db.collection("paymentOrders").doc(sanitizeDocId(rawInvoiceId)).get();
      if (snap.exists) {
        orderData = snap.data();
      }
    }

    if (!orderData && rawOrderId) {
      const qs = await db
        .collection("paymentOrders")
        .where("orderId", "==", rawOrderId.slice(0, 80))
        .limit(1)
        .get();
      if (!qs.empty) {
        orderData = qs.docs[0].data();
      }
    }

    if (!orderData) {
      return res.status(404).json({ ok: false, error: "ORDER_NOT_FOUND" });
    }

    if (caller) {
      const isAdmin =
        caller.email &&
        caller.email.toLowerCase() === OWNER_ADMIN_EMAIL &&
        caller.email_verified === true;
      if (!isAdmin && orderData.userId !== caller.uid) {
        return res.status(403).json({ ok: false, error: "FORBIDDEN" });
      }
    }

    // Return non-PII verified receipt summary
    return res.status(200).json({
      ok: true,
      orderId: orderData.orderId || "",
      invoiceId: orderData.invoiceId || "",
      invoiceCode: orderData.invoiceCode || "",
      status: orderData.status || "PENDING",
      planId: orderData.planId || "MONTH_30",
      durationDays: Number(orderData.durationDays) || 30,
      amountBdt: Number(orderData.paidAmount || orderData.amountBdt) || 0,
      currency: orderData.currency || "BDT",
      provider: orderData.provider || null,
      trxId: orderData.trxId || null,
      paidAtIso: tsToIso(orderData.paidAt),
      paidAtMs: tsToMillis(orderData.paidAt),
      createdAtIso: tsToIso(orderData.createdAt)
    });
  } catch (err) {
    console.error("order-status error:", err);
    return res.status(500).json({ ok: false, error: "INTERNAL_ERROR" });
  }
};
