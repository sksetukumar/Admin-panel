# SafeShield Web Admin Panel & TakaFlow Auto Payment Backend (`admin-web/`)

এটি SafeShield Android অ্যাপের **আলাদা ওয়েব এডমিন প্যানেল** এবং **TakaFlow অটো MFS পেমেন্ট ব্যাকএন্ড** (bKash, Nagad, Rocket, Upay, CellFin)।

## অন্তর্ভুক্ত API রুটসমূহ (Vercel Serverless)
- `POST /api/takaflow/create-checkout` — Firebase Auth টোকেন যাচাই করে সার্ভার থেকে TakaFlow Checkout তৈরি করে (`X-MERCHANT-ID` ও `X-API-KEY` শুধু সার্ভারে থাকে)।
- `POST /api/takaflow-webhook` — TakaFlow থেকে `payment.completed` ওয়েবহুক রিসিভ করে, `TAKAFLOW_WEBHOOK_SECRET` যাচাই করে, ডুপ্লিকেট `trx_id` ও টাকার পরিমাণ মিলিয়ে অটোমেটিক Firestore-এ অর্ডার `PAID` করে এবং ইউজারের Pro চালু করে।
- `GET /api/takaflow/order-status` — `invoice_id` বা `order_id` দিয়ে পেমেন্ট স্ট্যাটাস ও রসিদ রিটার্ন করে।
- `/payment-success` — পেমেন্ট শেষ হলে TakaFlow থেকে ফিরে আসা ইউজারকে ভেরিফায়েড রসিদ দেখায় এবং `safeshield://payment-success` লিংকে অ্যাপে ফিরিয়ে আনে।

## Vercel-এ ডিপ্লয় ও Environment Variables সেটআপ
`admin-web/` ফোল্ডারের সব ফাইল (এবং `api/` ফোল্ডারসহ `package.json`, `vercel.json`, `payment-success.html`) আপনার Vercel GitHub রিপোতে আপলোড করুন। তারপর Vercel Dashboard → **Project Settings → Environment Variables**-এ নিচের ভেরিয়েবলগুলো যোগ করে Redeploy করুন:

1. `TAKAFLOW_BASE_URL` = `https://ais-pre-oduz5kmhhggnjbdcpjb6ob-91964660166.asia-southeast1.run.app`
2. `TAKAFLOW_MERCHANT_ID` = আপনার TakaFlow Merchant ID
3. `TAKAFLOW_API_KEY` = আপনার TakaFlow Live API Key (কখনো কোডে বা APK-তে লিখবেন না)
4. `TAKAFLOW_WEBHOOK_SECRET` = আপনার TakaFlow Webhook Secret
5. `FIREBASE_SERVICE_ACCOUNT_JSON` = Firebase Console → Project Settings → Service Accounts → **Generate new private key** থেকে পাওয়া JSON (পুরো JSON-টি অথবা Base64 করে বসান)
6. `APP_PUBLIC_BASE_URL` = আপনার Vercel প্রজেক্টের `https://...` লিংক (যেমন `https://adminpanel-seven-weld.vercel.app`)

> **Firestore Database ID:** ব্যাকএন্ডটি স্বয়ংক্রিয়ভাবে SafeShield-এর নামকৃত ডেটাবেস `ai-studio-android-safeguar-46913a55-1209-40cf-a321-dd1ab5c73d2c` ব্যবহার করে।
