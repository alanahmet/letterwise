// The matching logic of the outgoing-data guard. Plain JavaScript with no imports, so the
// service worker (guard-sw.js) and the command-line tests (tests/guard.test.ts) run the same code.

const WORD = /[\p{L}\p{N}]/u
const squeeze = (s) => s.replace(/[ \t ]+/g, ' ')

/** Every string inside a JSON value, however deeply nested. */
function strings(value, out) {
  if (typeof value === 'string') out.push(value)
  else if (Array.isArray(value)) for (const v of value) strings(v, out)
  else if (value && typeof value === 'object')
    for (const [k, v] of Object.entries(value)) {
      out.push(k)
      strings(v, out)
    }
  return out
}

/**
 * The different ways the same text can be written inside a request: as it is, as the strings of a
 * JSON body (where a line break is the two characters "\n"), and URL-decoded (form posts, queries).
 */
export function views(body, url = '') {
  const out = [body]
  try {
    out.push(strings(JSON.parse(body), []).join('\n'))
  } catch {
    // Not JSON.
  }
  for (const text of [body, url]) {
    try {
      const decoded = decodeURIComponent(text.replace(/\+/g, ' '))
      if (decoded !== text) out.push(decoded)
    } catch {
      // Not URL-encoded.
    }
  }
  if (url) out.push(url)
  return out.map(squeeze)
}

/** True when `value` stands in `text` as a whole: not as part of a longer word or number. */
export function contains(text, value) {
  const v = squeeze(value).trim()
  if (v.length < 2) return false
  for (let at = text.indexOf(v); at !== -1; at = text.indexOf(v, at + 1)) {
    const before = text[at - 1] ?? ''
    const after = text[at + v.length] ?? ''
    if (!(WORD.test(v[0]) && WORD.test(before)) && !(WORD.test(v[v.length - 1]) && WORD.test(after))) return true
  }
  return false
}

/** Which of the hidden values would leave the device in this request. */
export function findLeaks(body, url, hidden) {
  const seen = views(body, url)
  return hidden.filter((value) => seen.some((text) => contains(text, value)))
}

/** How many [NAME_1]-style placeholders a request carries: the visible trace of what was hidden. */
export function countPlaceholders(body) {
  return new Set(body.match(/\[[A-Z]+_\d+\]/g) ?? []).size
}

/** Hosts that receive the text of a letter. A request to one of these is refused unless the page has armed the guard. */
export const AI_HOSTS = ['firebasevertexai.googleapis.com', 'generativelanguage.googleapis.com']
