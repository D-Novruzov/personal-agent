#!/usr/bin/env node
// Generates a VAPID key pair and writes it into an env file (default .env.agent).
//   pnpm push:keys .env.agent
// Prints only the PUBLIC key. Refuses to overwrite keys that are already set,
// because existing browser subscriptions are bound to them.
const { existsSync, readFileSync, writeFileSync } = require('node:fs');
const webpush = require('web-push');

const file = process.argv[2] || '.env.agent';
if (!existsSync(file)) {
  console.error(`${file} not found (copy .env.agent.example first)`);
  process.exit(1);
}
let text = readFileSync(file, 'utf8');
const value = (name) => (new RegExp(`^${name}=(.*)$`, 'm').exec(text)?.[1] ?? '').trim();
if (value('VAPID_PUBLIC_KEY') || value('VAPID_PRIVATE_KEY')) {
  console.error(`VAPID keys are already set in ${file}; nothing changed.`);
  process.exit(1);
}
const { publicKey, privateKey } = webpush.generateVAPIDKeys();
for (const [name, v] of [
  ['VAPID_PUBLIC_KEY', publicKey],
  ['VAPID_PRIVATE_KEY', privateKey],
]) {
  const line = new RegExp(`^${name}=.*$`, 'm');
  text = line.test(text) ? text.replace(line, `${name}=${v}`) : `${text.replace(/\n?$/, '\n')}${name}=${v}\n`;
}
writeFileSync(file, text);
console.log(`VAPID keys written to ${file} (public key ${publicKey.slice(0, 12)}…).`);
