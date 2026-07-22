import { Hono } from "hono";
import { cors } from "hono/cors";
import { auth, getTrustedOrigins } from "./auth";
import { listingDetailRoutes, listingsCollectionRoutes } from "./routes/listings";
import { timelineRoutes } from "./routes/timeline";
import { adminRoutes } from "./routes/admin";
import { mapTileRoutes } from "./routes/map-tiles";
import { portfolioRoutes } from "./routes/portfolio";

const corsOrigins = getTrustedOrigins();

export const app = new Hono({ strict: false }).basePath("/api");

app.use(
  "*",
  cors({
    origin: corsOrigins,
    allowHeaders: ["Content-Type", "Authorization", "Cookie"],
    exposeHeaders: ["Set-Cookie"],
    credentials: true,
  }),
);

app.on(["GET", "POST"], "/auth/*", (c) => auth.handler(c.req.raw));

app.get("/health", (c) =>
  c.json({
    ok: true,
    service: "listly",
    ts: new Date().toISOString(),
  }),
);

app.route("/listings", listingsCollectionRoutes);
app.route("/listing", listingDetailRoutes);
app.route("/timeline", timelineRoutes);
app.route("/admin", adminRoutes);
app.route("/portfolio", portfolioRoutes);
app.route("/map-tiles", mapTileRoutes);
