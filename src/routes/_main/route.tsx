import {
  HeadContent,
  Outlet,
  Scripts,
  createFileRoute,
} from '@tanstack/react-router'
import '../../styles.css'

export const Route = createFileRoute('/_main')({
  component: MainLayout,
})

function MainLayout() {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body className="h-full antialiased">
        <Outlet />
        <Scripts />
      </body>
    </html>
  )
}
