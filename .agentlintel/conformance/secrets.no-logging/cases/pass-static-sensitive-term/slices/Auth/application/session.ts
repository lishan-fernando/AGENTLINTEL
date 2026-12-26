export function noteSessionState(userId: string) {
  console.info('session token not found')
  logger.warn('secret metadata was unavailable', { userId })
}

export function noteUsage(tokenCount: number) {
  console.info(tokenCount, `used ${tokenCount}`, 'tokens: ' + tokenCount)
}

declare const logger: { warn(message: string, context: unknown): void }
