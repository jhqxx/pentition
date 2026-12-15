import crypto from 'node:crypto'

export function hashPassword(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = crypto.scryptSync(password, salt, 64).toString('hex')
  return { salt, hash }
}

export function verifyPassword(password: string, salt: string, expectedHex: string): boolean {
  try {
    if (!salt || !expectedHex || expectedHex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(expectedHex)) {
      return false
    }
    const expected = Buffer.from(expectedHex, 'hex')
    const actual = crypto.scryptSync(password, salt, expected.length)
    return expected.length > 0 && actual.length === expected.length && crypto.timingSafeEqual(actual, expected)
  } catch {
    return false
  }
}

export function newToken(): string {
  return crypto.randomBytes(32).toString('hex')
}
