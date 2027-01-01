// The scripts that drive a browser need somebody to be signed in: each time a new profile.
import { randomUUID } from 'node:crypto'

export async function signUp(context, site, name) {
  const profile = { nickname: name, login: `${name.replace(/\s/g, '')}-${randomUUID()}`, password: randomUUID() }
  const answer = await context.request.post(`${site}/api/v1/accounts`, { data: profile })
  if (!answer.ok()) throw new Error(`sign-in: ${answer.status()}`)
}
