import Link from 'next/link'
import { notFound } from 'next/navigation'

import { Checkbox, ConfigForm, Field, SubmitButton } from '@/components/form'
import { requirePermission } from '@/lib/authz'
import { db } from '@/lib/db'
import { saveDepartment } from '@/lib/employees/actions'

export const metadata = { title: 'Edit department · TimeHero' }

export default async function EditDepartmentPage({
  params,
}: PageProps<'/admin/departments/[id]'>) {
  await requirePermission('MANAGE_EMPLOYEES')
  const { id } = await params
  const department = await db.department.findUnique({ where: { id } })
  if (!department) notFound()

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link href="/admin/departments" className="text-sm text-muted hover:underline">
          ← Departments
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">Edit {department.name}</h1>
        <p className="mt-1 text-sm text-muted">
          Untick Active to retire a department. It is no longer offered for new choices, and
          employees already in it stay there.
        </p>
      </div>
      <ConfigForm action={saveDepartment.bind(null, department.id)} successMessage="Saved.">
        <Field label="Name" name="name">
          <input
            id="name"
            name="name"
            required
            maxLength={100}
            defaultValue={department.name}
            className="th-input"
          />
        </Field>
        <Checkbox name="isActive" label="Active" defaultChecked={department.isActive} />
        <SubmitButton label="Save changes" />
      </ConfigForm>
    </div>
  )
}
