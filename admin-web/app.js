import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import {
  collection,
  doc,
  getDoc,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

import {
  FIREBASE_CONFIG,
  FIRESTORE_DATABASE_ID,
  OWNER_ADMIN_EMAIL
} from "./firebase-config.js";

// ===== FIREBASE INITIALIZATION =====
const app = initializeApp(FIREBASE_CONFIG);
const auth = getAuth(app);
const db = getFirestore(app, FIRESTORE_DATABASE_ID);

const DAY_MS = 86_400_000;
const BD_PHONE_REGEX = /^01[3-9][0-9]{8}$/;

const DEFAULT_CONFIG = {
  maintenanceMode: false,
  maintenanceMessage: "",
  announcementText: "",
  paymentNumber: "01790673089",
  paymentBackendUrl: "https://adminpanel-seven-weld.vercel.app",
  priceWeek7: 50,
  priceMonth30: 100,
  priceHalfYear180: 500,
  priceYear365: 900,
  forceVidMateBlock: false,
  globalBlockedDomains: [],
  updatedAt: null
};

// ===== I18N DICTIONARY (BN / EN) =====
const STRINGS = {
  bn: {
    brandTitle: "SafeShield Admin",
    brandSubtitle: "আলাদা ওয়েব কন্ট্রোল প্যানেল",
    checkingSession: "সেশন যাচাই করা হচ্ছে...",
    signInDesc: "পেমেন্ট অনুমোদন, ইউজার একাউন্ট কন্ট্রোল এবং অ্যাপের লাইভ সেটিংস পরিচালনা করতে আপনার অনুমোদিত Google একাউন্ট দিয়ে সাইন ইন করুন।",
    signInGoogle: "Google দিয়ে সাইন ইন করুন",
    accessDeniedTitle: "প্রবেশাধিকার নেই",
    accessDeniedDesc: "এই ওয়েব এডমিন প্যানেলটি শুধুমাত্র অনুমোদিত এডমিন ইমেইলের জন্য সংরক্ষিত। অনুগ্রহ করে সঠিক এডমিন একাউন্ট দিয়ে পুনরায় সাইন ইন করুন।",
    signOutAndSwitch: "সাইন আউট করে অন্য একাউন্ট দিন",
    zeroTrustNote: "Firebase Zero-Trust Rules দ্বারা সুরক্ষিত",
    adminConsole: "এডমিন কনসোল",
    tabOverview: "ওভারভিউ",
    tabPayments: "পেমেন্ট",
    tabUsers: "ইউজার",
    tabControls: "অ্যাপ কন্ট্রোল",
    signOut: "সাইন আউট",
    liveConnected: "লাইভ সিঙ্ক",
    maintActivePill: "মেইনটেন্যান্স চালু",
    kpiTotalUsers: "মোট ইউজার",
    kpiRegistered: "রেজিস্টার্ড একাউন্ট",
    kpiActivePro: "সক্রিয় প্রো",
    kpiActiveProSub: "চলমান সাবস্ক্রিপশন",
    kpiPendingPayments: "পেন্ডিং পেমেন্ট",
    kpiPendingSub: "যাচাইয়ের অপেক্ষায় →",
    kpiSuspended: "সাসপেন্ডেড",
    kpiSuspendedSub: "ব্লকড একাউন্ট",
    kpiTotalRevenue: "অনুমোদিত আয়",
    kpiTotalRevenueSub: "মোট অনুমোদিত পেমেন্ট",
    quickControlsTitle: "দ্রুত অ্যাপ কন্ট্রোল",
    quickControlsDesc: "এক ক্লিকে মেইনটেন্যান্স মোড বা লাইভ নোটিশ পাঠান",
    appOnline: "অ্যাপ চালু আছে",
    appMaintenance: "মেইনটেন্যান্স মোড",
    maintenanceSwitchLabel: "মেইনটেন্যান্স মোড (Kill Switch)",
    maintenanceSwitchHint: "চালু করলে সব ইউজারের অ্যাপ সাময়িকভাবে লক হয়ে যাবে",
    quickNoticeLabel: "লাইভ নোটিশ ব্যানার (সকল ইউজারের হোমে দেখাবে)",
    publish: "পাবলিশ",
    clear: "মুছুন",
    recentPendingTitle: "পেন্ডিং পেমেন্ট রিকোয়েস্ট",
    recentPendingDesc: "সাম্প্রতিক যাচাই বাকি থাকা পেমেন্টসমূহ",
    viewAll: "সব দেখুন →",
    filterPending: "পেন্ডিং",
    filterApproved: "অনুমোদিত",
    filterRejected: "বাতিল",
    filterAll: "সব",
    filterPro: "প্রো",
    filterFree: "ফ্রি",
    filterSuspended: "সাসপেন্ড",
    ctrlSystemTitle: "সিস্টেম স্ট্যাটাস ও ঘোষণা",
    ctrlSystemDesc: "সব ইউজারের অ্যাপে রিয়েল-টাইমে কার্যকর হবে",
    maintenanceMsgLabel: "মেইনটেন্যান্স বার্তা (সর্বোচ্চ ৩০০ অক্ষর)",
    announcementLabel: "গ্লোবাল নোটিশ ব্যানার (খালি রাখলে দেখাবে না)",
    ctrlPricingTitle: "পেমেন্ট নাম্বার ও প্যাকেজ মূল্য",
    ctrlPricingDesc: "অ্যাপের প্রিমিয়াম পেজে সাথে সাথে আপডেট হবে",
    paymentNumberLabel: "বিকাশ / নগদ পেমেন্ট নাম্বার (১১ ডিজিট)",
    paymentNumberHint: "ফরম্যাট: 01 দিয়ে শুরু ১১ সংখ্যার বাংলাদেশি মোবাইল নাম্বার",
    paymentBackendUrlLabel: "TakaFlow অটো পেমেন্ট ব্যাকএন্ড URL (HTTPS)",
    paymentBackendUrlHint: "আপনার ডিপ্লয় করা Vercel সাইটের লিংক — এখান থেকেই অটো পেমেন্ট ও ওয়েবহুক চলবে",
    planWeek7Label: "৭ দিন (৳)",
    planMonth30Label: "৩০ দিন (৳)",
    planHalf180Label: "১৮০ দিন (৳)",
    planYear365Label: "৩৬৫ দিন (৳)",
    ctrlProtectionTitle: "রিমোট সুরক্ষা ও গ্লোবাল ব্লক লিস্ট",
    ctrlProtectionDesc: "সকল ইউজারের ডিভাইসে স্থায়ী ফ্যামিলি DNS এবং গ্লোবাল ব্লক ডোমেইন পরিচালনা করুন",
    permanentDnsLabel: "Private DNS (family.adguard-dns.com)",
    permanentDnsHint: "VPN ছাড়া সিস্টেম Private DNS — আনইনস্টল লক অন থাকলে ফোনের সেটিংসেও Private DNS লক থাকে",
    permanentOnBadge: "স্থায়ী চালু",
    globalDomainsLabel: "গ্লোবাল অতিরিক্ত ব্লকড ডোমেইন / কীওয়ার্ড",
    addDomain: "+ যোগ করুন",
    saveAllSettings: "সব সেটিংস সেভ করুন",
    modalGrantProTitle: "প্রো মেম্বারশিপ দিন / বাড়ান",
    customDaysLabel: "কাস্টম দিন (১ - ৩৬৫০)",
    cancel: "বাতিল",
    confirmGrant: "প্রো চালু করুন",
    modalSuspendTitle: "একাউন্ট সাসপেন্ড করুন",
    suspendReasonLabel: "সাসপেন্ড করার কারণ (ইউজার স্ক্রিনে দেখবে)",
    confirmSuspend: "সাসপেন্ড করুন",
    modalRejectTitle: "পেমেন্ট বাতিল করুন",
    rejectNoteLabel: "বাতিলের কারণ / নোট (সর্বোচ্চ ২০০ অক্ষর)",
    confirmReject: "বাতিল নিশ্চিত করুন",
    approve: "অনুমোদন",
    reject: "বাতিল",
    copy: "কপি",
    copied: "কপি হয়েছে",
    grantPro: "প্রো দিন / বাড়ান",
    revokePro: "প্রো বাতিল",
    suspend: "সাসপেন্ড",
    restore: "চালু করুন",
    resetLock: "লক রিসেট",
    noPendingPayments: "কোনো পেন্ডিং পেমেন্ট নেই।",
    noPaymentsFound: "কোনো পেমেন্ট রিকোয়েস্ট পাওয়া যায়নি।",
    noUsersFound: "কোনো ইউজার পাওয়া যায়নি।",
    noDomainsYet: "এখনো কোনো গ্লোবাল ডোমেইন যোগ করা হয়নি।",
    statusPending: "পেন্ডিং",
    statusApproved: "অনুমোদিত",
    statusRejected: "বাতিল",
    statusActive: "সক্রিয়",
    statusSuspended: "সাসপেন্ডেড",
    statusPro: "প্রো",
    statusFree: "ফ্রি",
    savedSuccess: "সফলভাবে সেভ হয়েছে।",
    approvedSuccess: "পেমেন্ট অনুমোদিত এবং ইউজার প্রো চালু হয়েছে।",
    rejectedSuccess: "পেমেন্ট বাতিল করা হয়েছে।",
    proGrantedSuccess: "প্রো মেম্বারশিপ আপডেট হয়েছে।",
    proRevokedSuccess: "প্রো মেম্বারশিপ বাতিল করা হয়েছে।",
    userSuspendedSuccess: "ইউজার একাউন্ট সাসপেন্ড করা হয়েছে।",
    userRestoredSuccess: "ইউজার একাউন্ট পুনরায় চালু করা হয়েছে।",
    lockResetSuccess: "আনইনস্টল লক রিসেট সংকেত পাঠানো হয়েছে।",
    invalidPhone: "সঠিক ১১ সংখ্যার বাংলাদেশি মোবাইল নাম্বার দিন (যেমন: 01790673089)।",
    invalidPrice: "সব প্যাকেজের মূল্য ১ থেকে ৫০,০০০ টাকার মধ্যে হতে হবে।",
    invalidDays: "দিনের সংখ্যা ১ থেকে ৩৬৫০ এর মধ্যে দিন।",
    maxDomainsReached: "সর্বোচ্চ ১০০টি গ্লোবাল ডোমেইন যোগ করা যাবে।",
    lastUpdated: "সর্বশেষ আপডেট:", aiSettingsTitle: "AI Smart Block (Gemini API)", aiSettingsDesc: "প্রিমিয়াম ইউজারদের অজানা ওয়েবসাইট যাচাইয়ের জন্য সার্ভার-সাইড Gemini কী সেট করুন (অ্যাপ APK-তে কখনো থাকে না)", aiKeyStatusFirestore: "Firestore কী সেট করা আছে", aiKeyStatusEnvFallback: "সার্ভার Env ফলব্যাক", aiEnabledLabel: "AI Smart Block ব্যবহার চালু রাখুন", aiEnabledHint: "বন্ধ রাখলে অথবা কোটা শেষ হলে অ্যাপ নিরাপদে লোকাল ব্লকলিস্ট + কীওয়ার্ড ফিল্টারে চলবে", aiApiKeyLabel: "Gemini API Key (Firestore aiSettings/global)", aiApiKeyHint: "এই কী শুধুমাত্র অ্যাডমিন ও Vercel সার্ভার পড়তে পারে — সাধারণ ইউজার বা APK কখনো এটি দেখতে পারে না", aiModelLabel: "Gemini মডেল", saveAiSettings: "AI সেটিংস সেভ করুন", aiSavedSuccess: "AI Smart Block সেটিংস সেভ হয়েছে।", showKey: "দেখুন", hideKey: "লুকান",
  },
  en: {
    brandTitle: "SafeShield Admin",
    brandSubtitle: "Standalone Web Control Panel",
    checkingSession: "Checking session...",
    signInDesc: "Sign in with your authorized Google admin account to approve payments, manage users, and push live app controls.",
    signInGoogle: "Sign in with Google",
    accessDeniedTitle: "Access Denied",
    accessDeniedDesc: "This Web Admin Panel is restricted exclusively to the verified owner email. Please sign out and use the authorized account.",
    signOutAndSwitch: "Sign out & switch account",
    zeroTrustNote: "Protected by Firebase Zero-Trust Rules",
    adminConsole: "Admin Console",
    tabOverview: "Overview",
    tabPayments: "Payments",
    tabUsers: "Users",
    tabControls: "App Controls",
    signOut: "Sign out",
    liveConnected: "Live Sync",
    maintActivePill: "Maintenance ON",
    kpiTotalUsers: "Total Users",
    kpiRegistered: "Registered accounts",
    kpiActivePro: "Active Pro",
    kpiActiveProSub: "Active subscriptions",
    kpiPendingPayments: "Pending Payments",
    kpiPendingSub: "Awaiting review →",
    kpiSuspended: "Suspended",
    kpiSuspendedSub: "Blocked accounts",
    kpiTotalRevenue: "Approved Revenue",
    kpiTotalRevenueSub: "Total approved BDT",
    quickControlsTitle: "Quick App Controls",
    quickControlsDesc: "Toggle Maintenance Mode or broadcast a live notice in one click",
    appOnline: "App Online",
    appMaintenance: "Maintenance Mode",
    maintenanceSwitchLabel: "Maintenance Mode (Kill Switch)",
    maintenanceSwitchHint: "Temporarily locks the app for all users with your custom message",
    quickNoticeLabel: "Live Notice Banner (shown on all users' Dashboard)",
    publish: "Publish",
    clear: "Clear",
    recentPendingTitle: "Pending Payment Requests",
    recentPendingDesc: "Latest payments waiting for verification",
    viewAll: "View all →",
    filterPending: "Pending",
    filterApproved: "Approved",
    filterRejected: "Rejected",
    filterAll: "All",
    filterPro: "Pro",
    filterFree: "Free",
    filterSuspended: "Suspended",
    ctrlSystemTitle: "System Status & Broadcast",
    ctrlSystemDesc: "Takes effect in real time across all user devices",
    maintenanceMsgLabel: "Maintenance Message (max 300 chars)",
    announcementLabel: "Global Notice Banner (leave empty to hide)",
    ctrlPricingTitle: "Payment Number & Package Prices",
    ctrlPricingDesc: "Updates immediately inside the Android app Premium screen",
    paymentNumberLabel: "bKash / Nagad Payment Number (11 digits)",
    paymentNumberHint: "Format: 11-digit Bangladeshi mobile number starting with 01",
    paymentBackendUrlLabel: "TakaFlow Auto-Payment Backend URL (HTTPS)",
    paymentBackendUrlHint: "Your deployed Vercel site origin hosting /api/takaflow/* and /api/takaflow-webhook",
    planWeek7Label: "7 Days (BDT)",
    planMonth30Label: "30 Days (BDT)",
    planHalf180Label: "180 Days (BDT)",
    planYear365Label: "365 Days (BDT)",
    ctrlProtectionTitle: "Remote Protection & Global Blocklist",
    ctrlProtectionDesc: "Permanent Family DNS protection plus global extra blocked domains across all devices",
    permanentDnsLabel: "Private DNS (family.adguard-dns.com)",
    permanentDnsHint: "No-VPN system Private DNS — locked inside Android Settings whenever Uninstall Protection is active",
    permanentOnBadge: "Always ON",
    globalDomainsLabel: "Global Extra Blocked Domains / Keywords",
    addDomain: "+ Add",
    saveAllSettings: "Save All Settings",
    modalGrantProTitle: "Grant / Extend Pro",
    customDaysLabel: "Custom Days (1 - 3650)",
    cancel: "Cancel",
    confirmGrant: "Activate Pro",
    modalSuspendTitle: "Suspend Account",
    suspendReasonLabel: "Reason for suspension (shown on user screen)",
    confirmSuspend: "Suspend User",
    modalRejectTitle: "Reject Payment",
    rejectNoteLabel: "Rejection note (max 200 chars)",
    confirmReject: "Confirm Reject",
    approve: "Approve",
    reject: "Reject",
    copy: "Copy",
    copied: "Copied",
    grantPro: "Grant / Extend Pro",
    revokePro: "Revoke Pro",
    suspend: "Suspend",
    restore: "Restore",
    resetLock: "Reset Lock",
    noPendingPayments: "No pending payments right now.",
    noPaymentsFound: "No payment requests matched your filter.",
    noUsersFound: "No users matched your filter.",
    noDomainsYet: "No global blocked domains added yet.",
    statusPending: "Pending",
    statusApproved: "Approved",
    statusRejected: "Rejected",
    statusActive: "Active",
    statusSuspended: "Suspended",
    statusPro: "Pro",
    statusFree: "Free",
    savedSuccess: "Settings saved successfully.",
    approvedSuccess: "Payment approved and Pro activated for user.",
    rejectedSuccess: "Payment request rejected.",
    proGrantedSuccess: "Pro subscription updated.",
    proRevokedSuccess: "Pro subscription revoked.",
    userSuspendedSuccess: "User account suspended.",
    userRestoredSuccess: "User account restored.",
    lockResetSuccess: "Uninstall lock reset signal sent.",
    invalidPhone: "Enter a valid 11-digit Bangladeshi mobile number (e.g. 01790673089).",
    invalidPrice: "All package prices must be integers between 1 and 50,000 BDT.",
    invalidDays: "Duration must be between 1 and 3650 days.",
    maxDomainsReached: "You can add up to 100 global domains.",
    lastUpdated: "Last updated:", aiSettingsTitle: "AI Smart Block (Gemini API)", aiSettingsDesc: "Configure the server-side Gemini API key for Premium unknown-site checks (never bundled in the APK)", aiKeyStatusFirestore: "Saved in Firestore", aiKeyStatusEnvFallback: "Server Env Fallback", aiEnabledLabel: "Enable AI Smart Block Backend", aiEnabledHint: "If disabled or over quota, the app safely falls back to local blocklist + keyword checks", aiApiKeyLabel: "Gemini API Key (Firestore aiSettings/global)", aiApiKeyHint: "Readable only by Admin and Vercel backend — never exposed to regular users or the APK.", aiModelLabel: "Gemini Model", saveAiSettings: "Save AI Settings", aiSavedSuccess: "AI Smart Block settings saved.", showKey: "Show", hideKey: "Hide",
  }
};

// ===== APPLICATION STATE =====
const state = {
  lang: localStorage.getItem("safeshield_admin_lang") || "bn",
  activeTab: "overview",
  paymentFilter: "PENDING",
  paymentSearch: "",
  userFilter: "ALL",
  userSearch: "",
  users: [],
  payments: [],
  config: { ...DEFAULT_CONFIG },
  draftDomains: [],
  configDirty: false, aiSettings: { enabled: true, geminiApiKey: "", model: "gemini-2.5-flash", updatedAt: null }, aiSettingsDirty: false,
  unsubscribers: [],
  activeModalUser: null,
  activeModalPayment: null,
  pendingConfirmAction: null
};

function t(key) {
  return STRINGS[state.lang]?.[key] ?? STRINGS.en[key] ?? key;
}

// ===== SAFE DOM HELPERS =====
const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function showToast(message, isError = false) {
  const container = $("toast-container");
  const toast = el("div", isError ? "toast toast-error" : "toast", message);
  container.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 3400);
}

function tsToMillis(ts) {
  if (!ts) return 0;
  if (typeof ts.toMillis === "function") return ts.toMillis();
  if (typeof ts.seconds === "number") return ts.seconds * 1000;
  if (typeof ts === "number") return ts;
  return 0;
}

function formatDateTime(ts) {
  const ms = tsToMillis(ts);
  if (!ms) return "—";
  try {
    return new Intl.DateTimeFormat(state.lang === "bn" ? "bn-BD" : "en-GB", {
      dateStyle: "medium",
      timeStyle: "short"
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString();
  }
}

function formatDateOnly(ms) {
  if (!ms) return "—";
  try {
    return new Intl.DateTimeFormat(state.lang === "bn" ? "bn-BD" : "en-GB", {
      dateStyle: "medium"
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleDateString();
  }
}

function isUserPro(user) {
  return Boolean(user.premiumPlanId) && tsToMillis(user.premiumExpiresAt) > Date.now();
}

function planLabel(planId) {
  const bn = state.lang === "bn";
  switch (planId) {
    case "WEEK_7": return bn ? "৭ দিন (WEEK_7)" : "7 Days (WEEK_7)";
    case "MONTH_30": return bn ? "৩০ দিন (MONTH_30)" : "30 Days (MONTH_30)";
    case "HALF_YEAR_180": return bn ? "১৮০ দিন (HALF_YEAR_180)" : "180 Days (HALF_YEAR_180)";
    case "YEAR_365": return bn ? "৩৬৫ দিন (YEAR_365)" : "365 Days (YEAR_365)";
    default: return planId || "—";
  }
}

function closestPlanIdForDays(days) {
  if (days <= 14) return "WEEK_7";
  if (days <= 90) return "MONTH_30";
  if (days <= 270) return "HALF_YEAR_180";
  return "YEAR_365";
}

// ===== I18N RENDER =====
function applyLanguage() {
  document.documentElement.lang = state.lang;
  const toggleLabel = state.lang === "bn" ? "EN" : "বাংলা";
  $("btn-lang-auth").textContent = toggleLabel;
  $("btn-lang-main").textContent = toggleLabel;

  document.querySelectorAll("[data-i18n]").forEach((node) => {
    const key = node.getAttribute("data-i18n");
    if (key) node.textContent = t(key);
  });

  // Refresh dynamic page title & views
  updatePageTitle();
  renderAll();
}

function toggleLanguage() {
  state.lang = state.lang === "bn" ? "en" : "bn";
  localStorage.setItem("safeshield_admin_lang", state.lang);
  applyLanguage();
}

function updatePageTitle() {
  const map = {
    overview: "tabOverview",
    payments: "tabPayments",
    users: "tabUsers",
    controls: "tabControls"
  };
  $("page-title").textContent = t(map[state.activeTab] || "tabOverview");
}

// ===== NAVIGATION =====
function switchTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll(".nav-item, .mobile-tab").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === tab);
  });
  ["overview", "payments", "users", "controls"].forEach((name) => {
    $(`section-${name}`).classList.toggle("hidden", name !== tab);
  });
  updatePageTitle();
}

// ===== AUTHENTICATION =====
function setAuthView(view) {
  $("auth-loading").classList.toggle("hidden", view !== "loading");
  $("auth-signin").classList.toggle("hidden", view !== "signin");
  $("auth-denied").classList.toggle("hidden", view !== "denied");
}

function formatAuthError(err) {
  const code = err?.code || "";
  if (code === "auth/unauthorized-domain") {
    const host = window.location.hostname || "your-site.github.io";
    return state.lang === "bn"
      ? `এই ডোমেইনটি (${host}) Firebase-এ অনুমোদিত নয়। Firebase Console → Authentication → Settings → Authorized domains-এ গিয়ে "${host}" যোগ করুন, তারপর আবার চেষ্টা করুন।`
      : `Domain "${host}" is not authorized in Firebase. Add "${host}" under Firebase Console → Authentication → Settings → Authorized domains, then retry.`;
  }
  return err?.message || "Sign-in failed.";
}

async function handleGoogleSignIn() {
  const btn = $("btn-google-signin");
  const errEl = $("auth-error");
  errEl.classList.add("hidden");
  btn.disabled = true;

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });

  try {
    await signInWithPopup(auth, provider);
  } catch (err) {
    if (err?.code === "auth/popup-blocked" || err?.code === "auth/cancelled-popup-request") {
      try {
        await signInWithRedirect(auth, provider);
        return;
      } catch (redirectErr) {
        errEl.textContent = formatAuthError(redirectErr);
        errEl.classList.remove("hidden");
      }
    } else if (err?.code !== "auth/popup-closed-by-user") {
      errEl.textContent = formatAuthError(err);
      errEl.classList.remove("hidden");
    }
  } finally {
    btn.disabled = false;
  }
}

getRedirectResult(auth).catch((err) => {
  const errEl = $("auth-error");
  if (errEl && err?.code) {
    errEl.textContent = formatAuthError(err);
    errEl.classList.remove("hidden");
  }
});

async function handleSignOut() {
  stopRealtimeListeners();
  await signOut(auth);
}

function renderAdminIdentity(user) {
  $("admin-name").textContent = user.displayName || "Owner Admin";
  $("admin-email").textContent = user.email || "";
  const avatar = $("admin-avatar");
  avatar.textContent = "";
  if (user.photoURL) {
    const img = document.createElement("img");
    img.src = user.photoURL;
    img.alt = "Admin";
    img.referrerPolicy = "no-referrer";
    avatar.appendChild(img);
  } else {
    avatar.textContent = (user.displayName || user.email || "A").charAt(0).toUpperCase();
  }
}

onAuthStateChanged(auth, (user) => {
  if (!user) {
    stopRealtimeListeners();
    $("admin-app").classList.add("hidden");
    $("auth-gate").classList.remove("hidden");
    setAuthView("signin");
    return;
  }

  const email = (user.email || "").toLowerCase();
  if (email !== OWNER_ADMIN_EMAIL.toLowerCase() || !user.emailVerified) {
    stopRealtimeListeners();
    $("admin-app").classList.add("hidden");
    $("auth-gate").classList.remove("hidden");
    $("denied-email-info").textContent = `Signed in as: ${user.email || "Unknown"}`;
    setAuthView("denied");
    return;
  }

  // Verified owner admin!
  renderAdminIdentity(user);
  $("auth-gate").classList.add("hidden");
  $("admin-app").classList.remove("hidden");
  startRealtimeListeners();
});

// ===== REAL-TIME FIRESTORE LISTENERS =====
function stopRealtimeListeners() {
  state.unsubscribers.forEach((unsub) => {
    try { unsub(); } catch { /* ignore */ }
  });
  state.unsubscribers = [];
  state.users = [];
  state.payments = [];
  state.config = { ...DEFAULT_CONFIG };
  state.draftDomains = [];
  state.configDirty = false; state.aiSettings = { enabled: true, geminiApiKey: "", model: "gemini-2.5-flash", updatedAt: null }; state.aiSettingsDirty = false;
}

function startRealtimeListeners() {
  stopRealtimeListeners();

  // 1. /users collection
  const usersQ = query(collection(db, "users"), limit(500));
  const unsubUsers = onSnapshot(
    usersQ,
    (snap) => {
      state.users = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => tsToMillis(b.updatedAt || b.createdAt) - tsToMillis(a.updatedAt || a.createdAt));
      renderOverview();
      renderUsers();
    },
    (err) => {
      console.error("Users listener error:", err);
      showToast(`Users sync error: ${err.message}`, true);
    }
  );

  // 2. /paymentRequests collection
  const payQ = query(collection(db, "paymentRequests"), limit(500));
  const unsubPayments = onSnapshot(
    payQ,
    (snap) => {
      state.payments = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => tsToMillis(b.createdAt) - tsToMillis(a.createdAt));
      renderOverview();
      renderPayments();
    },
    (err) => {
      console.error("Payments listener error:", err);
      showToast(`Payments sync error: ${err.message}`, true);
    }
  );

  // 3. /appConfig/global document
  const cfgRef = doc(db, "appConfig", "global");
  const unsubConfig = onSnapshot(
    cfgRef,
    (snap) => {
      const data = snap.exists() ? snap.data() : {};
      state.config = {
        ...DEFAULT_CONFIG,
        ...data,
        globalBlockedDomains: Array.isArray(data.globalBlockedDomains)
          ? data.globalBlockedDomains.map(String)
          : []
      };
      syncConfigToUI(!state.configDirty);
      renderOverview();
    },
    (err) => {
      console.error("Config listener error:", err);
      showToast(`AppConfig sync error: ${err.message}`, true);
    }
  );

  // 4. aiSettings/global document (admin-only Gemini API key & AI Smart Block config) const aiRef = doc(db, "aiSettings", "global"); const unsubAiSettings = onSnapshot(aiRef, (snap) => { const data = snap.exists() ? snap.data() : {}; state.aiSettings = { enabled: typeof data.enabled === "boolean" ? data.enabled : true, geminiApiKey: typeof data.geminiApiKey === "string" ? data.geminiApiKey : "", model: typeof data.model === "string" && data.model.trim() ? data.model.trim() : "gemini-2.5-flash", updatedAt: data.updatedAt || null }; syncAiSettingsToUI(!state.aiSettingsDirty); }, (err) => { console.error("AI Settings listener error:", err); }); state.unsubscribers.push(unsubUsers, unsubPayments, unsubConfig, unsubAiSettings);
}

// ===== RENDER ALL =====
function renderAll() {
  renderOverview();
  renderPayments();
  renderUsers();
  renderDomainChips(); syncAiSettingsToUI(false);
}

// ===== OVERVIEW RENDER =====
function renderOverview() {
  const totalUsers = state.users.length;
  const activePro = state.users.filter(isUserPro).length;
  const suspended = state.users.filter((u) => u.accountStatus === "SUSPENDED").length;
  const pendingPayments = state.payments.filter((p) => p.status === "PENDING");
  const approvedRevenue = state.payments
    .filter((p) => p.status === "APPROVED")
    .reduce((sum, p) => sum + (Number(p.amountBdt) || 0), 0);

  $("kpi-total-users").textContent = String(totalUsers);
  $("kpi-active-pro").textContent = String(activePro);
  $("kpi-pending-payments").textContent = String(pendingPayments.length);
  $("kpi-suspended-users").textContent = String(suspended);
  $("kpi-total-revenue").textContent = `৳${approvedRevenue.toLocaleString()}`;

  // Badges on nav items
  const pendingCount = pendingPayments.length;
  ["badge-pending-sidebar", "badge-pending-mobile"].forEach((id) => {
    const badge = $(id);
    badge.textContent = String(pendingCount);
    badge.classList.toggle("hidden", pendingCount === 0);
  });

  // Live App Status pill & badge
  const maint = Boolean(state.config.maintenanceMode);
  const pill = $("live-status-pill");
  pill.classList.toggle("status-maint", maint);
  $("live-status-text").textContent = maint ? t("maintActivePill") : t("liveConnected");

  const stateBadge = $("overview-app-state-badge");
  stateBadge.textContent = maint ? t("appMaintenance") : t("appOnline");
  stateBadge.className = maint ? "badge badge-danger" : "badge badge-success";

  $("quick-maintenance-toggle").checked = maint;
  if (document.activeElement !== $("quick-announcement-input")) {
    $("quick-announcement-input").value = state.config.announcementText || "";
  }

  // Mini pending list
  const list = $("overview-pending-list");
  list.textContent = "";
  const preview = pendingPayments.slice(0, 4);
  if (preview.length === 0) {
    list.appendChild(el("div", "empty-state", t("noPendingPayments")));
    return;
  }

  preview.forEach((pay) => {
    const row = el("div", "item-card");
    const top = el("div", "item-top");
    const left = el("div");
    left.appendChild(el("div", "item-title", `${pay.userName || "User"} • ৳${pay.amountBdt || 0}`));
    left.appendChild(
      el(
        "div",
        "item-sub mono",
        `${pay.method || ""} • TrxID: ${pay.transactionId || ""} • ${pay.senderNumber || ""}`
      )
    );

    const actions = el("div", "actions-row");
    const approveBtn = el("button", "btn btn-emerald btn-sm", t("approve"));
    approveBtn.type = "button";
    approveBtn.addEventListener("click", () => approvePaymentRequest(pay, approveBtn));

    const rejectBtn = el("button", "btn btn-outline btn-sm", t("reject"));
    rejectBtn.type = "button";
    rejectBtn.addEventListener("click", () => openRejectModal(pay));

    actions.append(approveBtn, rejectBtn);
    top.append(left, actions);
    row.appendChild(top);
    list.appendChild(row);
  });
}

// ===== PAYMENTS RENDER =====
function renderPayments() {
  const counts = {
    PENDING: state.payments.filter((p) => p.status === "PENDING").length,
    APPROVED: state.payments.filter((p) => p.status === "APPROVED").length,
    REJECTED: state.payments.filter((p) => p.status === "REJECTED").length,
    ALL: state.payments.length
  };
  $("count-pay-pending").textContent = String(counts.PENDING);
  $("count-pay-approved").textContent = String(counts.APPROVED);
  $("count-pay-rejected").textContent = String(counts.REJECTED);
  $("count-pay-all").textContent = String(counts.ALL);

  const q = state.paymentSearch.trim().toLowerCase();
  const filtered = state.payments.filter((p) => {
    if (state.paymentFilter !== "ALL" && p.status !== state.paymentFilter) return false;
    if (!q) return true;
    const hay = [
      p.transactionId,
      p.senderNumber,
      p.receiverNumber,
      p.userName,
      p.userEmail,
      p.planId,
      p.method
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  });

  const container = $("payments-list");
  container.textContent = "";

  if (filtered.length === 0) {
    container.appendChild(el("div", "empty-state", t("noPaymentsFound")));
    return;
  }

  filtered.forEach((pay) => {
    const card = el("article", "item-card");

    const top = el("div", "item-top");
    const ident = el("div");
    ident.appendChild(el("div", "item-title", pay.userName || "Unknown User"));
    ident.appendChild(el("div", "item-sub", `${pay.userEmail || "—"} • UID: ${pay.userId || ""}`));

    const badges = el("div", "badges-row");
    const methodBadge = el(
      "span",
      pay.method === "BKASH" ? "badge badge-bkash" : "badge badge-nagad",
      pay.method || "PAY"
    );
    const amountBadge = el("span", "badge badge-neutral mono", `৳${pay.amountBdt || 0}`);
    const statusBadgeClass =
      pay.status === "APPROVED"
        ? "badge badge-success"
        : pay.status === "REJECTED"
        ? "badge badge-danger"
        : "badge badge-warning";
    const statusText =
      pay.status === "APPROVED"
        ? t("statusApproved")
        : pay.status === "REJECTED"
        ? t("statusRejected")
        : t("statusPending");
    const statusBadge = el("span", statusBadgeClass, statusText);
    badges.append(methodBadge, amountBadge, statusBadge);

    top.append(ident, badges);
    card.appendChild(top);

    // Metadata grid
    const meta = el("div", "meta-grid");
    meta.append(
      buildMetaCell("TrxID", pay.transactionId || "—", true, pay.transactionId),
      buildMetaCell(state.lang === "bn" ? "প্যাকেজ" : "Plan", planLabel(pay.planId)),
      buildMetaCell(state.lang === "bn" ? "প্রেরক নাম্বার" : "Sender", pay.senderNumber || "—", true),
      buildMetaCell(state.lang === "bn" ? "প্রাপক নাম্বার" : "Receiver", pay.receiverNumber || "—", true),
      buildMetaCell(state.lang === "bn" ? "সময়" : "Submitted", formatDateTime(pay.createdAt))
    );
    if (pay.reviewNote) {
      meta.appendChild(
        buildMetaCell(state.lang === "bn" ? "রিভিউ নোট" : "Review Note", pay.reviewNote)
      );
    }
    card.appendChild(meta);

    if (pay.status === "PENDING") {
      const actions = el("div", "actions-row");
      const approveBtn = el("button", "btn btn-emerald btn-sm", t("approve"));
      approveBtn.type = "button";
      approveBtn.addEventListener("click", () => approvePaymentRequest(pay, approveBtn));

      const rejectBtn = el("button", "btn btn-danger btn-sm", t("reject"));
      rejectBtn.type = "button";
      rejectBtn.addEventListener("click", () => openRejectModal(pay));

      actions.append(approveBtn, rejectBtn);
      card.appendChild(actions);
    }

    container.appendChild(card);
  });
}

function buildMetaCell(label, value, isMono = false, copyValue = null) {
  const cell = el("div");
  cell.appendChild(el("div", "meta-cell-label", label));
  const valRow = el("div", isMono ? "meta-cell-value mono" : "meta-cell-value");
  valRow.appendChild(el("span", "", value));
  if (copyValue) {
    const copyBtn = el("button", "copy-btn", t("copy"));
    copyBtn.type = "button";
    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(String(copyValue));
        showToast(`${t("copied")}: ${copyValue}`);
      } catch {
        showToast("Copy failed", true);
      }
    });
    valRow.appendChild(copyBtn);
  }
  cell.appendChild(valRow);
  return cell;
}

// ===== USERS RENDER =====
function renderUsers() {
  const counts = {
    ALL: state.users.length,
    PRO: state.users.filter(isUserPro).length,
    FREE: state.users.filter((u) => !isUserPro(u)).length,
    SUSPENDED: state.users.filter((u) => u.accountStatus === "SUSPENDED").length
  };
  $("count-usr-all").textContent = String(counts.ALL);
  $("count-usr-pro").textContent = String(counts.PRO);
  $("count-usr-free").textContent = String(counts.FREE);
  $("count-usr-suspended").textContent = String(counts.SUSPENDED);

  const q = state.userSearch.trim().toLowerCase();
  const filtered = state.users.filter((u) => {
    const pro = isUserPro(u);
    const suspended = u.accountStatus === "SUSPENDED";
    if (state.userFilter === "PRO" && !pro) return false;
    if (state.userFilter === "FREE" && pro) return false;
    if (state.userFilter === "SUSPENDED" && !suspended) return false;
    if (!q) return true;
    const hay = [u.displayName, u.email, u.userId, u.id, u.adminNote]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  });

  const container = $("users-list");
  container.textContent = "";

  if (filtered.length === 0) {
    container.appendChild(el("div", "empty-state", t("noUsersFound")));
    return;
  }

  filtered.forEach((user) => {
    const pro = isUserPro(user);
    const suspended = user.accountStatus === "SUSPENDED";
    const expiryMs = tsToMillis(user.premiumExpiresAt);
    const daysLeft = pro ? Math.max(1, Math.ceil((expiryMs - Date.now()) / DAY_MS)) : 0;

    const card = el("article", "item-card");

    const top = el("div", "item-top");
    const ident = el("div", "item-identity");
    const avatar = el("div", "user-avatar");
    if (user.photoUrl) {
      const img = document.createElement("img");
      img.src = user.photoUrl;
      img.alt = user.displayName || "User";
      img.referrerPolicy = "no-referrer";
      avatar.appendChild(img);
    } else {
      avatar.textContent = (user.displayName || user.email || "U").charAt(0).toUpperCase();
    }

    const nameBlock = el("div");
    nameBlock.appendChild(el("div", "item-title", user.displayName || "SafeShield User"));
    nameBlock.appendChild(el("div", "item-sub", `${user.email || "—"} • UID: ${user.id}`));
    ident.append(avatar, nameBlock);

    const badges = el("div", "badges-row");
    badges.appendChild(
      el("span", pro ? "badge badge-warning" : "badge badge-neutral", pro ? t("statusPro") : t("statusFree"))
    );
    badges.appendChild(
      el(
        "span",
        suspended ? "badge badge-danger" : "badge badge-success",
        suspended ? t("statusSuspended") : t("statusActive")
      )
    );
    top.append(ident, badges);
    card.appendChild(top);

    const meta = el("div", "meta-grid");
    const planText = pro
      ? `${planLabel(user.premiumPlanId)} • ${formatDateOnly(expiryMs)} (${daysLeft}d)`
      : t("statusFree");
    meta.append(
      buildMetaCell(state.lang === "bn" ? "সাবস্ক্রিপশন" : "Subscription", planText),
      buildMetaCell(
        state.lang === "bn" ? "আনইনস্টল লক রিসেট" : "Lock Reset Ver",
        `v${Number(user.lockResetVersion) || 0}`,
        true
      ),
      buildMetaCell(state.lang === "bn" ? "যোগদান" : "Joined", formatDateTime(user.createdAt))
    );
    if (suspended && user.suspendReason) {
      meta.appendChild(
        buildMetaCell(state.lang === "bn" ? "সাসপেন্ডের কারণ" : "Suspend Reason", user.suspendReason)
      );
    }
    card.appendChild(meta);

    // Actions bar
    const actions = el("div", "actions-row");

    const grantBtn = el("button", "btn btn-primary btn-sm", t("grantPro"));
    grantBtn.type = "button";
    grantBtn.addEventListener("click", () => openGrantProModal(user));
    actions.appendChild(grantBtn);

    if (pro) {
      const revokeBtn = el("button", "btn btn-outline btn-sm", t("revokePro"));
      revokeBtn.type = "button";
      revokeBtn.addEventListener("click", () => confirmRevokePro(user));
      actions.appendChild(revokeBtn);
    }

    if (suspended) {
      const restoreBtn = el("button", "btn btn-emerald btn-sm", t("restore"));
      restoreBtn.type = "button";
      restoreBtn.addEventListener("click", () => restoreUserAccount(user, restoreBtn));
      actions.appendChild(restoreBtn);
    } else {
      const suspendBtn = el("button", "btn btn-danger btn-sm", t("suspend"));
      suspendBtn.type = "button";
      suspendBtn.addEventListener("click", () => openSuspendModal(user));
      actions.appendChild(suspendBtn);
    }

    const resetLockBtn = el("button", "btn btn-outline btn-sm", t("resetLock"));
    resetLockBtn.type = "button";
    resetLockBtn.addEventListener("click", () => confirmResetUninstallLock(user));
    actions.appendChild(resetLockBtn);

    card.appendChild(actions);
    container.appendChild(card);
  });
}

// ===== APP CONFIG SYNC & RENDER =====
function syncConfigToUI(overwriteInputs = true) {
  const cfg = state.config;
  if (overwriteInputs) {
    $("cfg-maintenance-mode").checked = Boolean(cfg.maintenanceMode);
    $("cfg-maintenance-msg").value = cfg.maintenanceMessage || "";
    $("cfg-announcement-text").value = cfg.announcementText || "";
    $("cfg-payment-number").value = cfg.paymentNumber || "01790673089";
    $("cfg-payment-backend-url").value = cfg.paymentBackendUrl || DEFAULT_CONFIG.paymentBackendUrl;
    $("cfg-price-week7").value = String(cfg.priceWeek7 ?? 50);
    $("cfg-price-month30").value = String(cfg.priceMonth30 ?? 100);
    $("cfg-price-half180").value = String(cfg.priceHalfYear180 ?? 500);
    $("cfg-price-year365").value = String(cfg.priceYear365 ?? 900);
    state.draftDomains = [...(cfg.globalBlockedDomains || [])];
    updateCharCounters();
    renderDomainChips();
  }
  $("cfg-last-updated").textContent = cfg.updatedAt
    ? `${t("lastUpdated")} ${formatDateTime(cfg.updatedAt)}`
    : "";
}

function updateCharCounters() {
  $("count-maint-msg").textContent = String($("cfg-maintenance-msg").value.length);
  $("count-ann-msg").textContent = String($("cfg-announcement-text").value.length);
}

function renderDomainChips() {
  const list = $("domains-chip-list");
  list.textContent = "";
  $("count-domains").textContent = String(state.draftDomains.length);

  if (state.draftDomains.length === 0) {
    list.appendChild(el("span", "field-hint", t("noDomainsYet")));
    return;
  }

  state.draftDomains.forEach((domain, idx) => {
    const chip = el("span", "domain-chip");
    chip.appendChild(el("span", "", domain));
    const rm = el("button", "", "×");
    rm.type = "button";
    rm.setAttribute("aria-label", `Remove ${domain}`);
    rm.addEventListener("click", () => {
      state.draftDomains.splice(idx, 1);
      state.configDirty = true;
      renderDomainChips();
    });
    chip.appendChild(rm);
    list.appendChild(chip);
  });
}

function addDraftDomain() {
  const input = $("cfg-domain-input");
  const raw = input.value.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  if (raw.length < 2 || raw.length > 120) {
    showToast(state.lang === "bn" ? "সঠিক ডোমেইন বা কীওয়ার্ড লিখুন।" : "Enter a valid domain or keyword.", true);
    return;
  }
  if (state.draftDomains.length >= 100) {
    showToast(t("maxDomainsReached"), true);
    return;
  }
  if (!state.draftDomains.includes(raw)) {
    state.draftDomains.push(raw);
    state.configDirty = true;
    renderDomainChips();
  }
  input.value = "";
}

// ===== FIRESTORE WRITE ACTIONS (100% STRICT RULES PARITY) =====
async function writeAppConfig(overrides = {}) {
  const payload = {
    maintenanceMode: Boolean(overrides.maintenanceMode ?? state.config.maintenanceMode),
    maintenanceMessage: String(overrides.maintenanceMessage ?? state.config.maintenanceMessage ?? "").trim().slice(0, 300),
    announcementText: String(overrides.announcementText ?? state.config.announcementText ?? "").trim().slice(0, 300),
    paymentNumber: String(overrides.paymentNumber ?? state.config.paymentNumber ?? "01790673089").trim(),
    paymentBackendUrl: String(overrides.paymentBackendUrl ?? state.config.paymentBackendUrl ?? DEFAULT_CONFIG.paymentBackendUrl)
      .trim()
      .replace(/\/+$/, "")
      .slice(0, 300),
    priceWeek7: parseInt(overrides.priceWeek7 ?? state.config.priceWeek7 ?? 50, 10),
    priceMonth30: parseInt(overrides.priceMonth30 ?? state.config.priceMonth30 ?? 100, 10),
    priceHalfYear180: parseInt(overrides.priceHalfYear180 ?? state.config.priceHalfYear180 ?? 500, 10),
    priceYear365: parseInt(overrides.priceYear365 ?? state.config.priceYear365 ?? 900, 10),
    forceVidMateBlock: false,
    globalBlockedDomains: (overrides.globalBlockedDomains ?? state.config.globalBlockedDomains ?? [])
      .map((d) => String(d).trim().toLowerCase())
      .filter((d) => d.length >= 2 && d.length <= 120)
      .slice(0, 100),
    updatedAt: serverTimestamp()
  };

  if (!BD_PHONE_REGEX.test(payload.paymentNumber)) {
    throw new Error(t("invalidPhone"));
  }
  if (payload.paymentBackendUrl && !/^https:\/\/[A-Za-z0-9._~:/?#[\]@!$&'()*+,;=%-]+$/.test(payload.paymentBackendUrl)) {
    throw new Error(state.lang === "bn" ? "সঠিক https:// ব্যাকএন্ড URL দিন।" : "Enter a valid https:// backend URL.");
  }
  const prices = [payload.priceWeek7, payload.priceMonth30, payload.priceHalfYear180, payload.priceYear365];
  if (prices.some((p) => !Number.isInteger(p) || p < 1 || p > 50000)) {
    throw new Error(t("invalidPrice"));
  }

  await setDoc(doc(db, "appConfig", "global"), payload);
  state.configDirty = false;
}

async function handleSaveFullConfig(e) {
  e.preventDefault();
  const btn = $("btn-save-config");
  btn.disabled = true;
  try {
    await writeAppConfig({
      maintenanceMode: $("cfg-maintenance-mode").checked,
      maintenanceMessage: $("cfg-maintenance-msg").value,
      announcementText: $("cfg-announcement-text").value,
      paymentNumber: $("cfg-payment-number").value,
      paymentBackendUrl: $("cfg-payment-backend-url").value,
      priceWeek7: $("cfg-price-week7").value,
      priceMonth30: $("cfg-price-month30").value,
      priceHalfYear180: $("cfg-price-half180").value,
      priceYear365: $("cfg-price-year365").value,
      globalBlockedDomains: state.draftDomains
    });
    showToast(t("savedSuccess"));
  } catch (err) {
    showToast(err.message || "Failed to save config", true);
  } finally {
    btn.disabled = false;
  }
}

async function approvePaymentRequest(pay, triggerBtn) {
  if (triggerBtn) triggerBtn.disabled = true;
  try {
    const userRef = doc(db, "users", pay.userId);
    const userSnap = await getDoc(userRef);
    const existingExpiryMs = userSnap.exists() ? tsToMillis(userSnap.data().premiumExpiresAt) : 0;
    const baseMs = Math.max(Date.now(), existingExpiryMs);
    const durationDays = Number(pay.durationDays) || 30;
    const newExpiry = Timestamp.fromMillis(baseMs + durationDays * DAY_MS);

    // 1. Update payment request status (strictly allowed keys: status, reviewNote, updatedAt)
    await updateDoc(doc(db, "paymentRequests", pay.id), {
      status: "APPROVED",
      reviewNote: "Approved via SafeShield Web Admin",
      updatedAt: serverTimestamp()
    });

    // 2. Grant / extend user's Pro membership (strictly allowed admin keys)
    if (userSnap.exists()) {
      await updateDoc(userRef, {
        premiumPlanId: pay.planId,
        premiumExpiresAt: newExpiry,
        updatedAt: serverTimestamp()
      });
    }

    showToast(t("approvedSuccess"));
  } catch (err) {
    console.error("Approve failed:", err);
    showToast(err.message || "Approval failed", true);
  } finally {
    if (triggerBtn) triggerBtn.disabled = false;
  }
}

async function confirmRejectPayment() {
  const pay = state.activeModalPayment;
  if (!pay) return;
  const btn = $("btn-confirm-reject");
  btn.disabled = true;
  try {
    const note = $("reject-note-input").value.trim().slice(0, 200) || "Rejected by admin";
    await updateDoc(doc(db, "paymentRequests", pay.id), {
      status: "REJECTED",
      reviewNote: note,
      updatedAt: serverTimestamp()
    });
    closeModal("modal-reject");
    showToast(t("rejectedSuccess"));
  } catch (err) {
    showToast(err.message || "Reject failed", true);
  } finally {
    btn.disabled = false;
  }
}

async function confirmGrantPro() {
  const user = state.activeModalUser;
  if (!user) return;
  const days = parseInt($("grant-custom-days").value, 10);
  if (!Number.isInteger(days) || days < 1 || days > 3650) {
    showToast(t("invalidDays"), true);
    return;
  }

  const btn = $("btn-confirm-grant-pro");
  btn.disabled = true;
  try {
    const activePreset = document.querySelector("#grant-presets .preset-btn.active");
    const planId =
      activePreset && Number(activePreset.dataset.days) === days
        ? activePreset.dataset.plan
        : closestPlanIdForDays(days);

    const existingExpiryMs = tsToMillis(user.premiumExpiresAt);
    const baseMs = Math.max(Date.now(), existingExpiryMs);
    const newExpiry = Timestamp.fromMillis(baseMs + days * DAY_MS);

    await updateDoc(doc(db, "users", user.id), {
      premiumPlanId: planId,
      premiumExpiresAt: newExpiry,
      updatedAt: serverTimestamp()
    });

    closeModal("modal-grant-pro");
    showToast(t("proGrantedSuccess"));
  } catch (err) {
    showToast(err.message || "Failed to grant Pro", true);
  } finally {
    btn.disabled = false;
  }
}

function confirmRevokePro(user) {
  openConfirmModal(
    t("revokePro"),
    `${user.displayName || user.email || user.id} — ${
      state.lang === "bn"
        ? "এই ইউজারের প্রো মেম্বারশিপ এখনই বাতিল করতে চান?"
        : "Revoke Pro membership for this user immediately?"
    }`,
    async () => {
      await updateDoc(doc(db, "users", user.id), {
        premiumPlanId: null,
        premiumExpiresAt: Timestamp.fromMillis(0),
        updatedAt: serverTimestamp()
      });
      showToast(t("proRevokedSuccess"));
    },
    true
  );
}

async function confirmSuspendUser() {
  const user = state.activeModalUser;
  if (!user) return;
  const btn = $("btn-confirm-suspend");
  btn.disabled = true;
  try {
    const reason =
      $("suspend-reason-input").value.trim().slice(0, 250) ||
      "Account suspended by administrator.";
    await updateDoc(doc(db, "users", user.id), {
      accountStatus: "SUSPENDED",
      suspendReason: reason,
      updatedAt: serverTimestamp()
    });
    closeModal("modal-suspend");
    showToast(t("userSuspendedSuccess"));
  } catch (err) {
    showToast(err.message || "Suspend failed", true);
  } finally {
    btn.disabled = false;
  }
}

async function restoreUserAccount(user, triggerBtn) {
  if (triggerBtn) triggerBtn.disabled = true;
  try {
    await updateDoc(doc(db, "users", user.id), {
      accountStatus: "ACTIVE",
      suspendReason: "",
      updatedAt: serverTimestamp()
    });
    showToast(t("userRestoredSuccess"));
  } catch (err) {
    showToast(err.message || "Restore failed", true);
  } finally {
    if (triggerBtn) triggerBtn.disabled = false;
  }
}

function confirmResetUninstallLock(user) {
  const nextVersion = Math.min(1_000_000, (Number(user.lockResetVersion) || 0) + 1);
  openConfirmModal(
    t("resetLock"),
    `${user.displayName || user.email || user.id} — ${
      state.lang === "bn"
        ? `আনইনস্টল লক রিসেট (v${nextVersion}) পাঠাবেন? ইউজারের অ্যাপ পরবর্তী সিঙ্কেই আনলক হয়ে যাবে।`
        : `Send remote Uninstall Lock Reset (v${nextVersion})? The user's app will unlock on next sync.`
    }`,
    async () => {
      await updateDoc(doc(db, "users", user.id), {
        lockResetVersion: nextVersion,
        updatedAt: serverTimestamp()
      });
      showToast(t("lockResetSuccess"));
    },
    false
  );
}

// ===== MODALS =====
function openModal(id) {
  $(id).classList.remove("hidden");
}

function closeModal(id) {
  $(id).classList.add("hidden");
}

function updateGrantExpiryPreview() {
  const user = state.activeModalUser;
  const days = parseInt($("grant-custom-days").value, 10);
  const preview = $("grant-expiry-preview");
  if (!user || !Number.isInteger(days) || days < 1 || days > 3650) {
    preview.textContent = "";
    return;
  }
  const baseMs = Math.max(Date.now(), tsToMillis(user.premiumExpiresAt));
  const targetMs = baseMs + days * DAY_MS;
  preview.textContent =
    state.lang === "bn"
      ? `নতুন মেয়াদ শেষ হবে: ${formatDateOnly(targetMs)}`
      : `New expiry date: ${formatDateOnly(targetMs)}`;
}

function openGrantProModal(user) {
  state.activeModalUser = user;
  $("grant-user-label").textContent = `${user.displayName || "User"} (${user.email || user.id})`;
  $("grant-custom-days").value = "30";
  document.querySelectorAll("#grant-presets .preset-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.days === "30");
  });
  updateGrantExpiryPreview();
  openModal("modal-grant-pro");
}

function openSuspendModal(user) {
  state.activeModalUser = user;
  $("suspend-user-label").textContent = `${user.displayName || "User"} (${user.email || user.id})`;
  $("suspend-reason-input").value = user.suspendReason || "";
  openModal("modal-suspend");
}

function openRejectModal(pay) {
  state.activeModalPayment = pay;
  $("reject-payment-label").textContent = `${pay.userName || "User"} • ৳${pay.amountBdt || 0} • TrxID: ${pay.transactionId || ""}`;
  $("reject-note-input").value = "";
  openModal("modal-reject");
}

function openConfirmModal(title, message, onConfirm, isDanger = false) {
  $("modal-confirm-title").textContent = title;
  $("modal-confirm-message").textContent = message;
  const btn = $("btn-confirm-generic");
  btn.className = isDanger ? "btn btn-danger" : "btn btn-primary";
  btn.textContent = state.lang === "bn" ? "নিশ্চিত করুন" : "Confirm";
  state.pendingConfirmAction = onConfirm;
  openModal("modal-confirm");
}

// ===== AI SMART BLOCK SETTINGS (admin-only, Firestore aiSettings/global) ===== function syncAiSettingsToUI(keepDirty = false) { const enabledEl = $("ai-cfg-enabled"); const keyEl = $("ai-cfg-api-key"); const modelEl = $("ai-cfg-model"); const badge = $("ai-key-status-badge"); const updatedEl = $("ai-cfg-last-updated"); const saveBtn = $("btn-save-ai-settings"); if (!enabledEl || !keyEl || !modelEl) return; if (!keepDirty) state.aiSettingsDirty = false; enabledEl.checked = Boolean(state.aiSettings.enabled); keyEl.value = state.aiSettings.geminiApiKey || ""; modelEl.value = state.aiSettings.model || "gemini-2.5-flash"; if (badge) { const hasKey = Boolean(state.aiSettings.geminiApiKey); badge.textContent = hasKey ? t("aiKeyStatusFirestore") : t("aiKeyStatusEnvFallback"); badge.classList.toggle("badge-success", hasKey); badge.classList.toggle("badge-neutral", !hasKey); } if (updatedEl) { const ts = state.aiSettings.updatedAt; updatedEl.textContent = ts ? `${t("lastUpdated")} ${formatDateTime(ts)}` : ""; } if (saveBtn) saveBtn.disabled = !state.aiSettingsDirty; } async function handleSaveAiSettings() { const model = ($("ai-cfg-model").value || "").trim(); const apiKey = ($("ai-cfg-api-key").value || "").trim(); const enabled = Boolean($("ai-cfg-enabled").checked); if (!/^[a-zA-Z0-9._-]{3,80}$/.test(model)) { showToast("Invalid Gemini model name.", true); return; } if (apiKey && (apiKey.length < 10 || apiKey.length > 256)) { showToast("Gemini API key looks invalid.", true); return; } try { await setDoc(doc(db, "aiSettings", "global"), { enabled, geminiApiKey: apiKey, model, updatedAt: serverTimestamp() }, { merge: true }); state.aiSettingsDirty = false; syncAiSettingsToUI(false); showToast(t("aiSavedSuccess")); } catch (err) { console.error("Save AI settings failed:", err); showToast(err.message || "Failed to save AI settings.", true); } } // ===== EVENT WIRING =====
function bindEvents() {
  $("btn-google-signin").addEventListener("click", handleGoogleSignIn);
  $("btn-switch-account").addEventListener("click", handleSignOut);
  $("btn-signout-desktop").addEventListener("click", handleSignOut);
  $("btn-signout-mobile").addEventListener("click", handleSignOut);
  $("btn-lang-auth").addEventListener("click", toggleLanguage);
  $("btn-lang-main").addEventListener("click", toggleLanguage);

  // Navigation
  document.querySelectorAll(".nav-item, .mobile-tab").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });
  $("kpi-card-pending").addEventListener("click", () => {
    state.paymentFilter = "PENDING";
    syncFilterChipUI("payment-filters", "PENDING");
    switchTab("payments");
    renderPayments();
  });
  $("btn-view-all-payments").addEventListener("click", () => switchTab("payments"));

  // Quick Overview Controls
  $("quick-maintenance-toggle").addEventListener("change", async (e) => {
    const nextVal = e.target.checked;
    try {
      await writeAppConfig({ maintenanceMode: nextVal });
      showToast(t("savedSuccess"));
    } catch (err) {
      e.target.checked = !nextVal;
      showToast(err.message || "Update failed", true);
    }
  });

  $("btn-quick-publish-notice").addEventListener("click", async () => {
    const text = $("quick-announcement-input").value.trim().slice(0, 300);
    try {
      await writeAppConfig({ announcementText: text });
      showToast(t("savedSuccess"));
    } catch (err) {
      showToast(err.message || "Update failed", true);
    }
  });

  $("btn-quick-clear-notice").addEventListener("click", async () => {
    $("quick-announcement-input").value = "";
    try {
      await writeAppConfig({ announcementText: "" });
      showToast(t("savedSuccess"));
    } catch (err) {
      showToast(err.message || "Update failed", true);
    }
  });

  // Payment filters & search
  $("payment-filters").addEventListener("click", (e) => {
    const btn = e.target.closest(".chip");
    if (!btn) return;
    state.paymentFilter = btn.dataset.filter;
    syncFilterChipUI("payment-filters", state.paymentFilter);
    renderPayments();
  });
  $("payment-search").addEventListener("input", (e) => {
    state.paymentSearch = e.target.value;
    renderPayments();
  });

  // User filters & search
  $("user-filters").addEventListener("click", (e) => {
    const btn = e.target.closest(".chip");
    if (!btn) return;
    state.userFilter = btn.dataset.filter;
    syncFilterChipUI("user-filters", state.userFilter);
    renderUsers();
  });
  $("user-search").addEventListener("input", (e) => {
    state.userSearch = e.target.value;
    renderUsers();
  });

  // App config form
  $("app-config-form").addEventListener("submit", handleSaveFullConfig);
  $("app-config-form").addEventListener("input", () => {
    state.configDirty = true;
    updateCharCounters();
  });
  $("btn-add-domain").addEventListener("click", addDraftDomain);
  $("cfg-domain-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addDraftDomain();
    }
  });

  // AI Smart Block settings form const aiForm = $("ai-settings-form"); if (aiForm) { aiForm.addEventListener("submit", (e) => { e.preventDefault(); handleSaveAiSettings(); }); } const aiEnabledEl = $("ai-cfg-enabled"); if (aiEnabledEl) aiEnabledEl.addEventListener("change", () => { state.aiSettingsDirty = true; syncAiSettingsToUI(true); }); const aiKeyEl = $("ai-cfg-api-key"); if (aiKeyEl) aiKeyEl.addEventListener("input", () => { state.aiSettingsDirty = true; syncAiSettingsToUI(true); }); const aiModelEl = $("ai-cfg-model"); if (aiModelEl) aiModelEl.addEventListener("input", () => { state.aiSettingsDirty = true; syncAiSettingsToUI(true); }); const aiToggleBtn = $("btn-toggle-ai-key"); if (aiToggleBtn) aiToggleBtn.addEventListener("click", () => { const keyEl = $("ai-cfg-api-key"); if (!keyEl) return; const showing = keyEl.type === "text"; keyEl.type = showing ? "password" : "text"; aiToggleBtn.textContent = showing ? t("showKey") : t("hideKey"); }); // Grant Pro Modal
  $("grant-presets").addEventListener("click", (e) => {
    const btn = e.target.closest(".preset-btn");
    if (!btn) return;
    document.querySelectorAll("#grant-presets .preset-btn").forEach((b) => {
      b.classList.toggle("active", b === btn);
    });
    $("grant-custom-days").value = btn.dataset.days;
    updateGrantExpiryPreview();
  });
  $("grant-custom-days").addEventListener("input", updateGrantExpiryPreview);
  $("btn-confirm-grant-pro").addEventListener("click", confirmGrantPro);

  // Suspend & Reject Modals
  $("btn-confirm-suspend").addEventListener("click", confirmSuspendUser);
  $("btn-confirm-reject").addEventListener("click", confirmRejectPayment);

  // Generic confirm modal
  $("btn-confirm-generic").addEventListener("click", async () => {
    const fn = state.pendingConfirmAction;
    if (!fn) return;
    const btn = $("btn-confirm-generic");
    btn.disabled = true;
    try {
      await fn();
      closeModal("modal-confirm");
    } catch (err) {
      showToast(err.message || "Action failed", true);
    } finally {
      btn.disabled = false;
      state.pendingConfirmAction = null;
    }
  });

  // Close modal buttons & backdrop click
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
  });
  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) backdrop.classList.add("hidden");
    });
  });
}

function syncFilterChipUI(containerId, activeValue) {
  $(containerId)
    .querySelectorAll(".chip")
    .forEach((c) => c.classList.toggle("active", c.dataset.filter === activeValue));
}

// ===== BOOT =====
window.__SAFESHIELD_BOOTED__ = true;
bindEvents();
applyLanguage();
