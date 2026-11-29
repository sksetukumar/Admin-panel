// SafeShield Standalone Web Admin Panel — Firebase Configuration
// Connects directly to the exact same Firebase project and named Firestore database
// as the SafeShield Android app. Security is enforced server-side by firestore.rules.

export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyD8FqRLHuB-x8U-0BnbVY7qJbDNhMIIBgU",
  authDomain: "gen-lang-client-0747823521.firebaseapp.com",
  projectId: "gen-lang-client-0747823521",
  storageBucket: "gen-lang-client-0747823521.firebasestorage.app",
  messagingSenderId: "213246182859"
};

// CRITICAL: SafeShield uses a named Firestore database (not "(default)").
export const FIRESTORE_DATABASE_ID =
  "ai-studio-android-safeguar-46913a55-1209-40cf-a321-dd1ab5c73d2c";

// Strictly enforced both here and in server-side firestore.rules
export const OWNER_ADMIN_EMAIL = "setukumershaha6@gmail.com";
