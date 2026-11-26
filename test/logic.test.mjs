import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DEFAULT_SKIP_PROVIDERS,
  hasPreloadMessage,
  makePreloadMessage,
  matchesSkipProvider,
  shouldInjectPreload,
} from '../logic.js'

test('matchesSkipProvider matches exact and wildcard providers', () => {
  assert.equal(matchesSkipProvider('claude-code'), true)
  assert.equal(matchesSkipProvider('claude-code-work'), true)
  assert.equal(matchesSkipProvider('claude-code-mac'), true)
  assert.equal(matchesSkipProvider('axonhub'), false)
  assert.equal(matchesSkipProvider('deepseek'), false)
  assert.equal(matchesSkipProvider('my-claude-code'), false)
  assert.equal(matchesSkipProvider('claude-code', []), false)
  assert.equal(matchesSkipProvider(undefined), false)
})

test('shouldInjectPreload skips claude-code, subagent, rejected, empty, and already injected steps', () => {
  const enter = { kind: 'enter', messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }], source: { kind: 'user' } }] }

  assert.equal(shouldInjectPreload({ origin: 'user', provider: 'axonhub', skillName: 'preload', decision: enter }), true)
  assert.equal(shouldInjectPreload({ origin: 'user', provider: 'claude-code', skillName: 'preload', decision: enter }), false)
  assert.equal(shouldInjectPreload({ origin: 'user', provider: 'claude-code-ssh', skillName: 'preload', decision: enter }), false)
  assert.equal(shouldInjectPreload({ origin: 'user', provider: 'claude-code', skipProviders: [], skillName: 'preload', decision: enter }), true)
  assert.equal(shouldInjectPreload({ origin: 'subagent', provider: 'axonhub', skillName: 'preload', decision: enter }), false)
  assert.equal(shouldInjectPreload({ origin: 'user', provider: 'axonhub', skillName: 'preload', alreadyInjected: true, decision: enter }), false)
  assert.equal(shouldInjectPreload({ origin: 'user', provider: 'axonhub', skillName: 'preload', aborted: true, decision: enter }), false)
  assert.equal(shouldInjectPreload({ origin: 'user', provider: 'axonhub', skillName: '', decision: enter }), false)
  assert.equal(shouldInjectPreload({ origin: 'user', provider: 'axonhub', skillName: 'preload', decision: { kind: 'reject' } }), false)
  assert.equal(shouldInjectPreload({ origin: 'user', provider: 'axonhub', skillName: 'preload', decision: { kind: 'enter', messages: [] } }), false)
})

test('hasPreloadMessage detects skill-preload in pending or derived session messages', () => {
  const preload = makePreloadMessage('STARTUP-BUNDLE test')
  assert.equal(preload.role, 'user')
  assert.equal(preload.source.kind, 'skill-preload')
  assert.match(preload.id, /^[0-9a-f-]{36}$/)

  assert.equal(hasPreloadMessage({ deriveMessages: () => [] }, []), false)
  assert.equal(hasPreloadMessage({ deriveMessages: () => [] }, [preload]), true)
  assert.equal(hasPreloadMessage({ deriveMessages: () => [preload] }, []), true)
  assert.equal(hasPreloadMessage({ deriveMessages: () => { throw new Error('boom') } }, []), false)
})

test('DEFAULT_SKIP_PROVIDERS covers default and named claude-code mounts', () => {
  assert.deepEqual(DEFAULT_SKIP_PROVIDERS, ['claude-code', 'claude-code-*'])
})
