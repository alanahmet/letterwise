import { initializeApp } from 'firebase/app'
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check'
import { getAI, GoogleAIBackend } from 'firebase/ai'
import { getAuth, signInAnonymously } from 'firebase/auth'
import { getFirestore, type Firestore } from 'firebase/firestore'
import { fetchAndActivate, getRemoteConfig, getValue, type RemoteConfig } from 'firebase/remote-config'

// Read each variable as `import.meta.env.NAME`. Vite inlines those one by one and drops the
// DEV-only branches from a production build; `const env = import.meta.env` would instead inline
// the whole object, local App Check debug token included (vite.config.ts fails such a build).
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

/** True when a real Firebase project is wired in. Without it only on-device features work. */
export const configured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId)

// On-device inference never touches the network, so a placeholder app keeps the
// private features usable before a project is connected.
const app = initializeApp(
  configured ? firebaseConfig : { apiKey: 'local-only', projectId: 'local-only', appId: 'local-only' },
)

if (configured) {
  // App Check is required by Firebase AI Logic. Locally we use the debug provider;
  // the token printed in the console must be registered in the Firebase console.
  if (import.meta.env.DEV) {
    ;(self as unknown as Record<string, unknown>).FIREBASE_APPCHECK_DEBUG_TOKEN =
      import.meta.env.VITE_APPCHECK_DEBUG_TOKEN || true
  }
  const siteKey = import.meta.env.VITE_APPCHECK_SITE_KEY || (import.meta.env.DEV ? 'debug-provider-only' : '')
  if (siteKey) {
    initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(siteKey),
      isTokenAutoRefreshEnabled: true,
    })
  } else {
    console.warn('VITE_APPCHECK_SITE_KEY is missing: cloud requests will be rejected by App Check.')
  }
}

export const ai = getAI(app, { backend: new GoogleAIBackend() })

export const db: Firestore | null = configured ? getFirestore(app) : null

/** Anonymous sign-in so the routing log is per-visitor without asking for an account. */
export const uidReady: Promise<string | null> = configured
  ? signInAnonymously(getAuth(app))
      .then((c) => c.user.uid)
      .catch((e) => {
        console.warn('Anonymous sign-in failed', e)
        return null
      })
  : Promise.resolve(null)

// ---- Remote Config: the routing policy lives here so it can change without a deploy ----

const defaults = {
  cloud_model: 'gemini-3.5-flash-lite',
  /** Characters per on-device redaction request (the on-device limit is 9216 tokens). */
  local_chunk_chars: 2500,
  /** Kill switch for every cloud call. */
  cloud_enabled: true,
  /** Looking up rules with Google Search. Needs the pay-as-you-go plan, so it is off until switched on. */
  web_lookup: import.meta.env.DEV,
}

let rc: RemoteConfig | null = null
export const policyReady: Promise<void> = (async () => {
  if (!configured) return
  try {
    rc = getRemoteConfig(app)
    rc.settings.minimumFetchIntervalMillis = import.meta.env.DEV ? 0 : 3_600_000
    rc.defaultConfig = defaults
    await fetchAndActivate(rc)
  } catch (e) {
    console.warn('Remote Config unavailable, using built-in policy', e)
  }
})()

export const policy = {
  get cloudModel() {
    return (rc && getValue(rc, 'cloud_model').asString()) || defaults.cloud_model
  },
  get localChunkChars() {
    return (rc && getValue(rc, 'local_chunk_chars').asNumber()) || defaults.local_chunk_chars
  },
  get webLookup() {
    return rc ? getValue(rc, 'web_lookup').asBoolean() : defaults.web_lookup
  },
  get cloudEnabled() {
    return rc ? getValue(rc, 'cloud_enabled').asBoolean() : defaults.cloud_enabled
  },
}
