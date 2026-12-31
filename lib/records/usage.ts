/**
 * Why a configuration record cannot be deleted, as a sentence for the
 * administrator, or null when nothing uses it. Pure, so the admin pages and
 * the delete itself give the same answer. Every one of these records can be
 * retired instead (untick Active), which keeps its history.
 */

const RETIRE = 'Untick Active to retire it instead.'

function count(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`
}

function list(parts: string[]): string {
  return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`
}

export function departmentBlocker(usage: { employees: number }): string | null {
  const n = usage.employees
  if (n === 0) return null
  return `${count(n, 'employee')} ${n === 1 ? 'is' : 'are'} in this department. ${RETIRE}`
}

export function employeeTypeBlocker(usage: { employees: number }): string | null {
  const n = usage.employees
  if (n === 0) return null
  return `${count(n, 'employee')} ${n === 1 ? 'has' : 'have'} this employee type. ${RETIRE}`
}

export function leavePolicyBlocker(usage: {
  employees: number
  typeDefaults: number
}): string | null {
  const reasons: string[] = []
  const n = usage.employees
  if (n > 0) {
    reasons.push(`${count(n, 'employee')} ${n === 1 ? 'is or was' : 'are or were'} assigned to this policy.`)
  }
  const t = usage.typeDefaults
  if (t > 0) reasons.push(`${count(t, 'employee type')} ${t === 1 ? 'uses' : 'use'} this policy.`)
  return reasons.length ? `${reasons.join(' ')} ${RETIRE}` : null
}

export function leaveTypeBlocker(usage: {
  policies: number
  ledgerEntries: number
  leaveRequests: number
  timeEntries: number
  typeDefaults: number
  compFor: number
}): string | null {
  const used = [
    usage.policies && count(usage.policies, 'policy', 'policies'),
    usage.ledgerEntries && count(usage.ledgerEntries, 'ledger entry', 'ledger entries'),
    usage.leaveRequests && count(usage.leaveRequests, 'leave request'),
    usage.timeEntries && count(usage.timeEntries, 'timesheet entry', 'timesheet entries'),
    usage.typeDefaults && count(usage.typeDefaults, 'employee type default'),
  ].filter((part): part is string => Boolean(part))

  const reasons: string[] = []
  if (used.length) reasons.push(`In use by ${list(used)}.`)
  if (usage.compFor > 0) reasons.push('It is the comp time type in Settings.')
  return reasons.length ? `${reasons.join(' ')} ${RETIRE}` : null
}
