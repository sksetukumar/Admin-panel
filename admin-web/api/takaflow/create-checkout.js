const crypto = require("crypto");
const { FieldValue } = require("firebase-admin/firestore");
const {
  getAdminDb,
  getAuthoritativePlanPrice,
  getValidatedTakaFlowBaseUrl,
  resolvePublicBaseUrl,
  sanitizeDocId,
  verifyBearerToken
} = require("../_lib/firebaseAdmin");

function parseJsonBody(req) {
  if (!req.body) return {};
  if (typeof req.body === "object") return req.body;
  try {
    return JSON.parse(String(req.body));
  } catch {
    return {};
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "METHOD_NOT_ALLOWED" });
  }

  try {
    // 1. Authenticate caller via Firebase Auth ID Token
    let decodedUser;
    let authError = null;
    try {
      decodedUser = await verifyBearerToken(req);
    } catch (err) {
      authError = err;
      decodedUser = null;
    }
    if (!decodedUser || !decodedUser.uid) {
      console.error("create-checkout UNAUTHORIZED:", authError ? authError.message : "missing or invalid bearer token");
      return res.status(401).json({ ok: false, error: "UNAUTHORIZED" });
    }

    // 2. Validate backend TakaFlow secrets (strictly server-side env vars)
    const merchantId = (process.env.TAKAFLOW_MERCHANT_ID || "").trim();
    const apiKey = (process.env.TAKAFLOW_API_KEY || "").trim();
    if (!merchantId || !apiKey) {
      console.error("create-checkout GATEWAY_NOT_CONFIGURED:", {
        merchantIdPresent: Boolean(merchantId),
        apiKeyPresent: Boolean(apiKey)
      });
      return res.status(500).json({
        ok: false,
        error: "GATEWAY_NOT_CONFIGURED",
        message: "TakaFlow backend credentials are not configured on the server."
      });
    }

    const gatewayBaseUrl = getValidatedTakaFlowBaseUrl();
    const publicBaseUrl = resolvePublicBaseUrl(req);

    // 3. Validate requested planId against authoritative server-side pricing
    const body = parseJsonBody(req);
    const planId = String(body.planId || "").trim().toUpperCase();
    const db = getAdminDb();

    const cfgSnap = await db.collection("appConfig").doc("global").get();
    const appConfig = cfgSnap.exists ? cfgSnap.data() : {};
    const plan = getAuthoritativePlanPrice(planId, appConfig);
    if (!plan) {
      console.error("create-checkout INVALID_PLAN_ID:", { planId });
      return res.status(400).json({ ok: false, error: "INVALID_PLAN_ID" });
    }

    // 4. Resolve customer identity strictly from verified Firebase Auth token + user profile
    const userSnap = await db.collection("users").doc(decodedUser.uid).get();
    const userProfile = userSnap.exists ? userSnap.data() : {};
    const customerName = String(
      userProfile.displayName ||
        decodedUser.name ||
        (decodedUser.email ? decodedUser.email.split("@")[0] : "") ||
        "SafeShield User"
    )
      .trim()
      .slice(0, 100);
    const customerEmail = String(
      decodedUser.email || userProfile.email || `${decodedUser.uid}@safeshield.app`
    )
      .trim()
      .slice(0, 150);

    const orderSuffix = crypto.randomBytes(4).toString("hex").toUpperCase();
    const orderId = `SS_${Date.now()}_${orderSuffix}`;
    const redirectUrl = `${publicBaseUrl}/payment-success?order_id=${encodeURIComponent(orderId)}`;
    const webhookUrl = `${publicBaseUrl}/api/takaflow-webhook`;

    // 5. Call TakaFlow Checkout Create API (server-to-server)
    const checkoutPayload = {
      title: `SafeShield ${plan.label} (#${orderSuffix})`,
      customer_name: customerName,
      customer_email: customerEmail,
      amount: plan.amountBdt,
      redirect_url: redirectUrl,
      webhook_url: webhookUrl
    };

    const GATEWAY_TIMEOUT_MS = 15_000;
    const gatewayController = new AbortController();
    const gatewayTimeout = setTimeout(() => gatewayController.abort(), GATEWAY_TIMEOUT_MS);
    let gatewayResponse;
    try {
      gatewayResponse = await fetch(`${gatewayBaseUrl}/api/v1/checkout/create`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-MERCHANT-ID": merchantId,
          "X-API-KEY": apiKey
        },
        body: JSON.stringify(checkoutPayload),
        signal: gatewayController.signal
      });
    } catch (err) {
      if (err && err.name === "AbortError") {
        console.error("create-checkout GATEWAY_TIMEOUT:", {
          gatewayBaseUrl,
          timeoutMs: GATEWAY_TIMEOUT_MS,
          orderId
        });
        return res.status(502).json({
          ok: false,
          error: "GATEWAY_CHECKOUT_FAILED",
          message: `TakaFlow gateway request timed out after ${GATEWAY_TIMEOUT_MS}ms.`
        });
      }
      console.error("create-checkout GATEWAY_CHECKOUT_FAILED:", {
        gatewayBaseUrl,
        orderId,
        message: err && err.message ? err.message : String(err)
      });
      return res.status(502).json({
        ok: false,
        error: "GATEWAY_CHECKOUT_FAILED",
        message: `Unable to reach the TakaFlow gateway (${err && err.message ? err.message : String(err)}).`
      });
    } finally {
      clearTimeout(gatewayTimeout);
    }

    const responseText = await gatewayResponse.text();
    let gatewayData = {};
    try {
      gatewayData = responseText ? JSON.parse(responseText) : {};
    } catch {
      gatewayData = {};
    }

    if (!gatewayResponse.ok) {
      console.error("create-checkout GATEWAY_CHECKOUT_FAILED:", {
        gatewayStatus: gatewayResponse.status,
        gatewayBaseUrl,
        orderId,
        gatewayResponse: String(responseText || "").slice(0, 500)
      });
      return res.status(502).json({
        ok: false,
        error: "GATEWAY_CHECKOUT_FAILED",
        message: gatewayData.message || gatewayData.error || "Unable to create TakaFlow checkout."
      });
    }

    const payloadRoot = gatewayData.data && typeof gatewayData.data === "object" ? gatewayData.data : gatewayData;
    const rawInvoiceId = String(
      payloadRoot.invoice_id || payloadRoot.invoiceId || payloadRoot.id || ""
    ).trim();
    const invoiceCode = String(
      payloadRoot.invoice_code || payloadRoot.invoiceCode || `INV-${orderSuffix}`
    ).trim();

    if (!rawInvoiceId) {
      console.error("create-checkout GATEWAY_INVALID_RESPONSE:", {
        gatewayStatus: gatewayResponse.status,
        orderId,
        gatewayResponse: String(responseText || "").slice(0, 500)
      });
      return res.status(502).json({
        ok: false,
        error: "GATEWAY_INVALID_RESPONSE",
        message: "TakaFlow did not return an invoice_id."
      });
    }

    let paymentUrl = String(
      payloadRoot.payment_url || payloadRoot.paymentUrl || ""
    ).trim();
    if (!paymentUrl) {
      paymentUrl = `${gatewayBaseUrl}/?checkout=${encodeURIComponent(rawInvoiceId)}`;
    }
    // Validate returned payment_url scheme strictly
    let parsedPaymentUrl;
    try {
      parsedPaymentUrl = new URL(paymentUrl);
    } catch {
      console.error("create-checkout INVALID_PAYMENT_URL:", { orderId, invoiceId: rawInvoiceId });
      return res.status(502).json({ ok: false, error: "INVALID_PAYMENT_URL" });
    }
    if (parsedPaymentUrl.protocol !== "https:") {
      console.error("create-checkout INSECURE_PAYMENT_URL:", {
        orderId,
        invoiceId: rawInvoiceId,
        paymentUrl: String(paymentUrl).slice(0, 200)
      });
      return res.status(502).json({ ok: false, error: "INSECURE_PAYMENT_URL" });
    }

    // 6. Save authoritative pending order in Firestore paymentOrders/{invoiceDocId}
    const invoiceDocId = sanitizeDocId(rawInvoiceId);
    await db.collection("paymentOrders").doc(invoiceDocId).set({
      orderId,
      invoiceId: rawInvoiceId,
      invoiceDocId,
      invoiceCode,
      userId: decodedUser.uid,
      userName: customerName,
      userEmail: customerEmail,
      planId: plan.planId,
      durationDays: plan.durationDays,
      amountBdt: plan.amountBdt,
      currency: "BDT",
      receiverNumber: plan.paymentNumber,
      status: "PENDING",
      paymentUrl: parsedPaymentUrl.toString(),
      provider: null,
      trxId: null,
      paidAmount: null,
      paidAt: null,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    });

    return res.status(200).json({
      ok: true,
      orderId,
      invoiceId: rawInvoiceId,
      invoiceCode,
      planId: plan.planId,
      durationDays: plan.durationDays,
      amountBdt: plan.amountBdt,
      currency: "BDT",
      paymentUrl: parsedPaymentUrl.toString()
    });
  } catch (err) {
    console.error("create-checkout error:", err);
    return res.status(500).json({
      ok: false,
      error: "INTERNAL_ERROR",
      message: "Failed to initialize TakaFlow checkout."
    });
  }
};
