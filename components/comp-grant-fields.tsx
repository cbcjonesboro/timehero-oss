import { Checkbox, Field } from '@/components/form'

type Person = { id: string; firstName: string; lastName: string }

export function CompGrantFields({
  people,
  grant,
  incrementMinutes,
  hoursPerDay,
}: {
  people: Person[]
  grant?: { name: string; date: string; amount: string; employeeIds: string[] }
  incrementMinutes: number
  hoursPerDay: number
}) {
  const chosen = new Set(grant?.employeeIds)
  return (
    <>
      <Field label="Event" name="name">
        <input id="name" name="name" required maxLength={100} defaultValue={grant?.name} className="th-input" />
      </Field>
      <Field label="Date of the event" name="date">
        <input id="date" name="date" type="date" required defaultValue={grant?.date} className="th-input" />
      </Field>
      <Field
        label="Comp time for each person"
        name="amount"
        hint={`For example 1d or 4h (1d = ${hoursPerDay} hours). In steps of ${incrementMinutes} minutes.`}
      >
        <input id="amount" name="amount" required defaultValue={grant?.amount} className="th-input" autoComplete="off" />
      </Field>
      <fieldset className="space-y-2">
        <legend className="th-label">People</legend>
        <div className="grid max-h-96 gap-2 overflow-y-auto sm:grid-cols-2">
          {people.map((p) => (
            <Checkbox
              key={p.id}
              name="employeeIds"
              value={p.id}
              label={`${p.lastName}, ${p.firstName}`}
              defaultChecked={chosen.has(p.id)}
            />
          ))}
        </div>
      </fieldset>
    </>
  )
}
