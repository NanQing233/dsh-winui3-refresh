/**
 * Host activation-order regression.
 *
 * The shipped defect (2026-11-30): the bundle row activated before the
 * Desktop webserver row. `apply()` did an optional `ctx.get('webServer')`,
 * saw undefined, and returned silently. The Client kept polling a route that
 * had never been registered, so every accent control stayed on the stock
 * blue fallback even though the registry held the user's real theme colour.
 *
 * These guards exercise the real Host module: its declared dependency and the
 * route it registers when the service is present.
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, inject } from '../index.js'

test('Host activation waits for the webserver service', () => {
  assert.ok(inject.includes('webServer'), 'webServer must be a hard Host dependency')
})

test('Host apply registers the exact system-appearance route', () => {
  const routes = []
  const cleanups = []
  let effectCleanup
  const server = {
    register(route) {
      routes.push(route)
      return () => cleanups.push(route.path)
    },
  }
  const ctx = {
    get(name) {
      assert.equal(name, 'webServer')
      return server
    },
    effect(factory, label) {
      assert.equal(label, 'dsh-winui3-refresh: system appearance route')
      effectCleanup = factory()
      return effectCleanup
    },
  }

  apply(ctx)
  assert.equal(routes.length, 1)
  assert.equal(routes[0].kind, 'exact')
  assert.equal(routes[0].path, '/dsh-winui3-refresh/system')
  assert.equal(typeof routes[0].handler, 'function')
  effectCleanup()
  assert.deepEqual(cleanups, ['/dsh-winui3-refresh/system'])
})

test('Host apply fails loudly instead of silently skipping the route', () => {
  const ctx = {
    get() { return undefined },
    effect(factory) { return factory() },
  }
  assert.throws(() => apply(ctx), /webServer service unavailable despite Host inject/)
})
