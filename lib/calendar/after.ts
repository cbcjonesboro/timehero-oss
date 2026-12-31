/** Updating the shared calendar once an action's response has gone. */

import { after } from 'next/server'

import { syncCalendar } from './sync'

export function syncCalendarSoon() {
  after(async () => {
    try {
      const { failures } = await syncCalendar()
      if (failures.length > 0) {
        console.error('Calendar update failed; the hourly job will retry', failures)
      }
    } catch (error) {
      console.error('Calendar update failed; the hourly job will retry', error)
    }
  })
}
