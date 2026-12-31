import { z } from 'zod'

/**
 * The id of an existing record, as a form posts it back. Not held to the cuid
 * shape the application generates: a record loaded into the database by other
 * means has to remain usable. Whether it exists is the database's to say.
 */
export const recordId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, 'That is not a valid choice.')
