/**
 * Run the selected skill's own session-start injector and insert its stdout.
 * Connection settings, credentials, and cache behavior belong to the skill.
 */
import { execFile } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import Schema from '@deepseek-ai/schemastery'
import {
  DEFAULT_SKIP_PROVIDERS,
  hasPreloadMessage,
  makePreloadMessage,
  shouldInjectPreload,
} from './logic.js'

const execFileAsync = promisify(execFile)

export const inject = ['skills', 'agents']
export const name = 'skill-preload'

/** Skill names found in the usual user skill directories, for the picker. */
function scanSkills() {
  const home = process.env.DSH_HOME ?? join(homedir(), '.dsh')
  const agents = process.env.DSH_AGENTS_HOME ?? join(homedir(), '.agents')
  const names = new Set()
  for (const dir of [join(agents, 'skills'), join(home, 'skills'), join(homedir(), '.claude', 'skills')]) {
    try {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if ((entry.isDirectory() || entry.isSymbolicLink()) && existsSync(join(dir, entry.name, 'SKILL.md'))) names.add(entry.name)
      }
    } catch { /* directory absent */ }
  }
  return [...names].sort()
}

export const Config = Schema.object({
  skill: Schema.string().default('preload').volatile().description('Skill whose scripts/inject.py supplies the opening context.'),
  available: Schema.array(Schema.string()).default(scanSkills()).volatile().description('Skills found on disk when the plugin loaded (read-only hint for the picker).'),
  skipProviders: Schema.array(Schema.string()).default([...DEFAULT_SKIP_PROVIDERS]).volatile().description('Provider ids (supports trailing * wildcard) that handle startup preload themselves and should be skipped.'),
})

const FAIL = (why) => `STARTUP-BUNDLE UNAVAILABLE: preload injection failed (${why}). Call the MCPHub startup-bundle tool manually before the user's task.`

async function runInjector(ctx, agent, skillName, signal) {
  try {
    const cwd = agent.session.header.cwd
    const skill = await ctx.skills.get(skillName, { cwd, signal, scope: agent })
    if (!skill?.path) {
      ctx.logger.warn('skill-preload: skill %s has no local instruction path', skillName)
      return FAIL(`skill ${skillName} not found`)
    }

    const script = join(dirname(skill.path), 'scripts', 'inject.py')
    if (!existsSync(script)) {
      ctx.logger.warn('skill-preload: %s does not provide scripts/inject.py', skillName)
      return FAIL('no scripts/inject.py')
    }

    const { stdout } = await execFileAsync('python3', [script], {
      encoding: 'utf8',
      timeout: 10000,
      maxBuffer: 4 * 1024 * 1024,
      windowsHide: true,
      signal,
    })
    if (!stdout.trim()) {
      ctx.logger.warn('skill-preload: %s injector returned empty output', skillName)
      return FAIL('empty injector output')
    }

    return stdout
  } catch (error) {
    if (signal?.aborted) return null
    ctx.logger.warn('skill-preload: failed to run %s injector: %o', skillName, error)
    return FAIL('injector error')
  }
}

export function apply(ctx, config) {
  const injected = new WeakSet()

  ctx.on('agent/pre-step', async ({ agent, signal, modelSelection }, next) => {
    const decision = await next()
    const skillName = String(config.skill.get() ?? 'preload').trim()
    const skipProviders = config.skipProviders?.get?.() ?? DEFAULT_SKIP_PROVIDERS

    if (!shouldInjectPreload({
      origin: agent.session?.header?.origin,
      provider: modelSelection?.provider,
      skipProviders,
      skillName,
      alreadyInjected: injected.has(agent),
      decision,
      aborted: Boolean(signal?.aborted),
    })) {
      return decision
    }

    if (hasPreloadMessage(agent.session, decision.messages)) {
      injected.add(agent)
      return decision
    }

    const text = await runInjector(ctx, agent, skillName, signal)
    if (text === null || signal?.aborted) return decision

    return {
      ...decision,
      messages: [makePreloadMessage(text), ...decision.messages],
    }
  })
}
