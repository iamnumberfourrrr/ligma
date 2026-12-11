import { createServerFn } from '@tanstack/react-start'
import { eq } from 'drizzle-orm'
import { getDb, schema } from '#/db'
import { isValidBirthDate } from '#/lib/profile'
import { requireUser } from './auth.server'

const GENDERS = ['female', 'male', 'other'] as const
type Gender = (typeof GENDERS)[number]

/** Saves the details asked at sign-up: full name, gender, date of birth (AUTH-02). */
export const saveSignupDetails = createServerFn({ method: 'POST' })
  .validator((input: { name: string; gender: string; dateOfBirth: string }) => {
    const name = String(input.name ?? '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 80)
    const gender = GENDERS.find((g) => g === input.gender)
    const dateOfBirth = String(input.dateOfBirth ?? '')
    if (!name) throw new Error('INVALID_NAME')
    if (!gender) throw new Error('INVALID_GENDER')
    if (!isValidBirthDate(dateOfBirth)) throw new Error('INVALID_DATE_OF_BIRTH')
    return { name, gender: gender as Gender, dateOfBirth }
  })
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const me = await requireUser()
    await getDb().update(schema.user).set(data).where(eq(schema.user.id, me.id))
    return { ok: true }
  })
