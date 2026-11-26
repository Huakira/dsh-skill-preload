import { randomUUID } from 'node:crypto'

export const DEFAULT_SKIP_PROVIDERS = ['claude-code', 'claude-code-*']

export function matchesSkipProvider(provider, patterns = DEFAULT_SKIP_PROVIDERS) {
  if (!provider || typeof provider !== 'string' || !Array.isArray(patterns)) return false
  for (const raw of patterns) {
    if (typeof raw !== 'string') continue
    const pattern = raw.trim()
    if (!pattern) continue
    if (pattern.endsWith('*')) {
      if (provider.startsWith(pattern.slice(0, -1))) return true
    } else if (provider === pattern) {
      return true
    }
  }
  return false
}

export function hasPreloadMessage(session, pendingMessages = []) {
  if (Array.isArray(pendingMessages) && pendingMessages.some((m) => m?.source?.kind === 'skill-preload')) {
    return true
  }
  try {
    const derived = session?.deriveMessages?.()
    if (Array.isArray(derived) && derived.some((m) => m?.source?.kind === 'skill-preload')) {
      return true
    }
  } catch { /* ignore unreadable session history */ }
  return false
}

export function makePreloadMessage(text) {
  return {
    id: randomUUID(),
    role: 'user',
    content: [{ type: 'text', text }],
    source: { kind: 'skill-preload' },
  }
}

export function shouldInjectPreload({
  origin,
  provider,
  skipProviders = DEFAULT_SKIP_PROVIDERS,
  skillName,
  alreadyInjected = false,
  decision,
  aborted = false,
}) {
  if (!skillName || origin === 'subagent' || alreadyInjected || aborted) return false
  if (!decision || decision.kind !== 'enter') return false
  if (!Array.isArray(decision.messages) || decision.messages.length === 0) return false
  if (matchesSkipProvider(provider, skipProviders)) return false
  return true
}
