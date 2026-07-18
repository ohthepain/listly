import { Link, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/_main/admin/')({
  component: AdminIndexPage,
})

function AdminIndexPage() {
  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-2xl font-bold">Admin</h1>
      <ul className="mt-4 space-y-2">
        <li>
          <Link to="/admin/pgboss" className="text-[var(--accent)] underline">
            pg-boss jobs
          </Link>
        </li>
        <li>
          <Link to="/" className="underline">
            Back to map
          </Link>
        </li>
      </ul>
    </main>
  )
}
