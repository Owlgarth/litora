import type { components } from './generated/openapi'

export type Features = components['schemas']['Features']

export async function getFeatures(): Promise<Features> {
  const response = await fetch('/api/v1/features')

  if (!response.ok) {
    throw new Error(`The features request failed with status ${response.status}.`)
  }

  return (await response.json()) as Features
}
