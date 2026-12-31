import { describe, expect, it } from 'vitest'

import { employeeInput } from '@/lib/employees/schema'

const base = {
  email: 'someone@example.test',
  firstName: 'Some',
  lastName: 'One',
  employmentType: 'HOURLY',
  hireDate: '2024-01-01',
  standardMinutesPerDay: '480',
}

describe('record ids on the employee form', () => {
  it('accepts an employee type whose id the application did not generate', () => {
    for (const id of ['custodian', 'etype_custodian', '3f2b8c1e-9d4a-4e2b-a1c7-5b6f0d9e8a21']) {
      expect(employeeInput.safeParse({ ...base, employeeTypeId: id }).success).toBe(true)
    }
  })

  it('still refuses something that is not an id at all', () => {
    expect(employeeInput.safeParse({ ...base, employeeTypeId: 'a b; c' }).success).toBe(false)
  })
})
