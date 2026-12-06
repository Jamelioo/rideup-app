import test from 'node:test'
import assert from 'node:assert/strict'
import webpush from 'web-push'
import { setUpWebPush, cleanKey } from '../api/_push.js'

const { publicKey, privateKey } = webpush.generateVAPIDKeys()

test('web push keys pasted with spaces, line breaks or quotes still work', () => {
  assert.equal(cleanKey(`  "${publicKey}"\n`), publicKey)
  assert.equal(setUpWebPush({ VAPID_PUBLIC_KEY: ` ${publicKey}\n`, VAPID_PRIVATE_KEY: `'${privateKey}'` }), 'ok')
})

test('bad web push keys turn push off instead of crashing the server', () => {
  assert.equal(setUpWebPush({}), 'not configured')
  assert.equal(setUpWebPush({ VAPID_PUBLIC_KEY: privateKey, VAPID_PRIVATE_KEY: publicKey }), 'invalid keys', 'swapped keys')
  assert.equal(setUpWebPush({ VAPID_PUBLIC_KEY: 'not-a-key!', VAPID_PRIVATE_KEY: privateKey }), 'invalid keys')
})

test('the server modules load even when the keys are broken', async () => {
  process.env.VAPID_PUBLIC_KEY = 'broken key with spaces'
  process.env.VAPID_PRIVATE_KEY = 'also broken'
  const push = await import(`../api/_push.js?broken=${Date.now()}`)
  assert.equal(push.webPushState, 'invalid keys')
})
