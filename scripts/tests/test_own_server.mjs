#!/usr/bin/env node
// scripts/skimmer-hitch.mjs freePort and ownServer: a bench never takes another bench's server for its own.
// Usage: node scripts/tests/test_own_server.mjs
import { spawn } from 'node:child_process'
import net from 'node:net'
import { freePort, ownServer } from '../skimmer-hitch.mjs'

let fails = 0
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails++ }
const listen = (port) => new Promise((ok) => { const s = net.createServer((c) => c.end()).listen(port, '127.0.0.1', () => ok(s)) })
// a server that says where it listens, in colours as Vite does, or ends when the port is taken
const child = (port) => spawn(process.execPath, ['-e', `require('net').createServer().on('error',()=>process.exit(1)).listen(${port},'127.0.0.1',()=>console.log('http://127.0.0.1:\\x1b[1m${port}\\x1b[22m/'))`], { stdio: ['ignore', 'pipe', 'ignore'] })

const a = await listen(await freePort()), held = a.address().port
const ports = await Promise.all(Array.from({ length: 20 }, freePort))
check(ports.every((p) => p !== held && p > 1023), 'a port somebody listens on is never handed out')

const two = await Promise.all([ownServer(child), ownServer(child)])
check(two[0].port !== two[1].port, 'two benches at once get a server each')
two.forEach((s) => s.close())

const others = []; let n = 0
const s = await ownServer((port) => { others.push(port); return child(n++ ? port : held) }) // the first time somebody else was quicker
check(n === 2 && s.port === others[1], 'when another program took the port it tries the next one')
s.close()

let said = ''
await ownServer(() => spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: ['ignore', 'pipe', 'ignore'] }), { ms: 300, tries: 1 }).catch((e) => { said = e.message })
check(/did not start/.test(said), 'a server that never says it listens is not taken, whoever answers there')
a.close()
process.exit(fails ? 1 : 0)
