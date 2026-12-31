import { z } from 'zod'

const blankAsNull = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? null : value

export const calendarSettingsInput = z.object({
  calendarMailbox: z.preprocess(blankAsNull, z.email().nullable()),
  calendarName: z.preprocess(blankAsNull, z.string().trim().max(200).nullable()),
  calendarPostFrom: z.preprocess(blankAsNull, z.iso.date().nullable()),
})
