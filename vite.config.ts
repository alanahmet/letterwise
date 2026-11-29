import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

/** Fails a build whose output would contain the local App Check debug token. */
function noDebugToken(token: string | undefined): Plugin {
  return {
    name: 'no-appcheck-debug-token',
    apply: 'build',
    generateBundle(_, bundle) {
      if (!token) return
      for (const file of Object.values(bundle)) {
        const text = file.type === 'chunk' ? file.code : typeof file.source === 'string' ? file.source : ''
        if (text.includes(token)) this.error(`The App Check debug token would be shipped in ${file.fileName}.`)
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), noDebugToken(loadEnv(mode, process.cwd(), 'VITE_').VITE_APPCHECK_DEBUG_TOKEN)],
}))
