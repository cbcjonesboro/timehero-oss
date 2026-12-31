import Link from 'next/link'

import { DeleteRecord } from '@/components/delete-record'
import { DepartmentForm } from '@/components/department-form'
import { requirePermission } from '@/lib/authz'
import { db } from '@/lib/db'
import { deleteDepartment } from '@/lib/employees/actions'
import { departmentBlocker } from '@/lib/records/usage'

export const metadata = { title: 'Departments · TimeHero' }

export default async function DepartmentsPage() {
  await requirePermission('MANAGE_EMPLOYEES')
  const departments = await db.department.findMany({
    orderBy: { name: 'asc' },
    select: {
      id: true,
      name: true,
      isActive: true,
      _count: { select: { employees: true } },
    },
  })

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <h1 className="text-2xl font-semibold">Departments</h1>

      <ul className="th-card divide-y divide-border">
        {departments.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
            <div className="min-w-0 flex-1">
              <div className="font-medium">
                {d.name}
                {!d.isActive && <span className="ml-2 text-xs text-danger">· inactive</span>}
              </div>
              <div className="text-xs text-muted">
                {d._count.employees} {d._count.employees === 1 ? 'employee' : 'employees'}
              </div>
            </div>
            <Link href={`/admin/departments/${d.id}`} className="text-accent hover:underline">
              Edit<span className="sr-only"> {d.name}</span>
            </Link>
            <DeleteRecord
              action={deleteDepartment.bind(null, d.id)}
              blocker={departmentBlocker(d._count)}
            />
          </li>
        ))}
        {departments.length === 0 && (
          <li className="px-4 py-3 text-sm text-muted">No departments yet.</li>
        )}
      </ul>

      <section className="space-y-3 border-t border-border pt-8">
        <h2 className="text-lg font-semibold">Add a department</h2>
        <DepartmentForm />
      </section>
    </div>
  )
}
