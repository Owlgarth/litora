// The scripts that drive a browser need somebody to be signed in: each time a new profile.
import { randomUUID } from 'node:crypto'

export async function signUp(context, site, name) {
  const profile = {
    nickname: name,
    email: `${name.replace(/\s/g, '')}-${randomUUID()}@example.org`,
    password: randomUUID(),
  }
  const send = () => context.request.post(`${site}/api/v1/accounts`, { data: profile })
  let answer = await send()
  if (!answer.ok() && (await answer.json()).error?.code === 'NICKNAME_TAKEN') {
    // Each name is used once, and this server has seen the script before.
    profile.nickname = `${name} ${randomUUID().slice(0, 4)}`
    answer = await send()
  }
  if (!answer.ok()) throw new Error(`sign-in: ${answer.status()}`)
}
