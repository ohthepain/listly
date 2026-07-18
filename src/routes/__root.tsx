import { Link, createRootRoute } from "@tanstack/react-router";
import appCss from "../styles.css?url";

export const Route = createRootRoute({
  notFoundComponent: () => (
    <main className="p-8">
      <h1 className="text-2xl font-bold">Page not found</h1>
      <Link to="/" className="mt-4 inline-block underline">
        Back home
      </Link>
    </main>
  ),
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Listly.live" },
    ],
    links: [{ rel: "stylesheet", href: appCss }],
  }),
});
