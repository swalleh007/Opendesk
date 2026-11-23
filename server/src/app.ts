import express from "express";
import cors from "cors";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { attachUser } from "./lib/auth.js";
import { errorHandler } from "./lib/http.js";
import auth from "./routes/auth.js";
import tickets from "./routes/tickets.js";
import kb from "./routes/kb.js";
import dashboard from "./routes/dashboard.js";
import inbound from "./routes/inbound.js";
import copilot from "./routes/copilot.js";
import { appointments } from "./routes/appointments.js";
import { followUps } from "./routes/followUps.js";
import { channels } from "./routes/channels.js";
import { users, organizations, groups } from "./routes/people.js";
import { macros, views, triggers, sla, settings } from "./routes/config.js";

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "2mb" }));
  app.use(attachUser);

  app.get("/api/health", (_req, res) => res.json({ ok: true }));
  app.use("/api/auth", auth);
  app.use("/api/tickets", tickets);
  app.use("/api/users", users);
  app.use("/api/organizations", organizations);
  app.use("/api/groups", groups);
  app.use("/api/macros", macros);
  app.use("/api/views", views);
  app.use("/api/triggers", triggers);
  app.use("/api/sla", sla);
  app.use("/api/settings", settings);
  app.use("/api/kb", kb);
  app.use("/api/dashboard", dashboard);
  app.use("/api/inbound", inbound);
  app.use("/api/copilot", copilot);
  app.use("/api/appointments", appointments);
  app.use("/api/follow-ups", followUps);
  app.use("/api/channels", channels);
  app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));

  // In production, serve the built web app.
  const webDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../web/dist");
  if (fs.existsSync(webDist)) {
    app.use(express.static(webDist));
    app.get("*", (_req, res) => res.sendFile(path.join(webDist, "index.html")));
  }

  app.use(errorHandler);
  return app;
}
