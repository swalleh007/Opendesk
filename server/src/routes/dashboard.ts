import { Router } from "express";
import { prisma } from "../lib/db.js";
import { asyncHandler } from "../lib/http.js";
import { requireStaff } from "../lib/auth.js";
import { STATUSES, PRIORITIES, CHANNELS } from "../lib/constants.js";

const router = Router();
router.use(requireStaff);

const DAY = 86_400_000;

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const now = new Date();
    const days = 14;
    const since = new Date(now.getTime() - (days - 1) * DAY);
    since.setHours(0, 0, 0, 0);
    const unsolved = { status: { in: ["NEW", "OPEN", "PENDING", "ON_HOLD"] } };

    const [byStatus, byPriority, byChannel, mine, unassigned, breached, recentCreated, recentSolved, rated, repliedTickets, agents] =
      await Promise.all([
        prisma.ticket.groupBy({ by: ["status"], _count: true }),
        prisma.ticket.groupBy({ by: ["priority"], _count: true, where: unsolved }),
        prisma.ticket.groupBy({ by: ["channel"], _count: true }),
        prisma.ticket.count({ where: { ...unsolved, assigneeId: req.user!.id } }),
        prisma.ticket.count({ where: { ...unsolved, assigneeId: null } }),
        prisma.ticket.count({
          where: {
            OR: [
              { firstRepliedAt: null, firstReplyDueAt: { lt: now }, status: { in: ["NEW", "OPEN"] } },
              { resolutionDueAt: { lt: now }, ...unsolved },
            ],
          },
        }),
        prisma.ticket.findMany({ where: { createdAt: { gte: since } }, select: { createdAt: true } }),
        prisma.ticket.findMany({ where: { solvedAt: { gte: since } }, select: { solvedAt: true } }),
        prisma.ticket.groupBy({ by: ["satisfaction"], _count: true, where: { satisfaction: { not: null } } }),
        prisma.ticket.findMany({
          where: { firstRepliedAt: { not: null }, createdAt: { gte: new Date(now.getTime() - 30 * DAY) } },
          select: { createdAt: true, firstRepliedAt: true },
        }),
        prisma.user.findMany({
          where: { role: { in: ["ADMIN", "AGENT"] }, active: true },
          select: {
            id: true,
            name: true,
            _count: { select: { assignedTickets: { where: unsolved } } },
          },
          orderBy: { name: "asc" },
        }),
      ]);

    const series = Array.from({ length: days }, (_, i) => {
      const d = new Date(since.getTime() + i * DAY);
      return { date: d.toISOString().slice(0, 10), created: 0, solved: 0 };
    });
    const idx = (d: Date) => Math.floor((d.getTime() - since.getTime()) / DAY);
    for (const t of recentCreated) {
      const i = idx(t.createdAt);
      if (series[i]) series[i].created++;
    }
    for (const t of recentSolved) {
      const i = idx(t.solvedAt!);
      if (series[i]) series[i].solved++;
    }

    const good = rated.find((r) => r.satisfaction === "GOOD")?._count ?? 0;
    const bad = rated.find((r) => r.satisfaction === "BAD")?._count ?? 0;
    const frt = repliedTickets.map((t) => (t.firstRepliedAt!.getTime() - t.createdAt.getTime()) / 60_000).sort((a, b) => a - b);
    const median = frt.length ? frt[Math.floor(frt.length / 2)] : null;

    const fill = <K extends string>(keys: readonly K[], rows: { _count: number }[], key: string) =>
      Object.fromEntries(keys.map((k) => [k, (rows as unknown as Record<string, unknown>[]).find((r) => r[key] === k)?._count ?? 0]));

    res.json({
      byStatus: fill(STATUSES, byStatus, "status"),
      unsolvedByPriority: fill(PRIORITIES, byPriority, "priority"),
      byChannel: fill(CHANNELS, byChannel, "channel"),
      mine,
      unassigned,
      slaBreached: breached,
      series,
      satisfaction: { good, bad, score: good + bad ? Math.round((good / (good + bad)) * 100) : null },
      medianFirstReplyMinutes: median === null ? null : Math.round(median),
      agents: agents.map((a) => ({ id: a.id, name: a.name, open: a._count.assignedTickets })),
    });
  }),
);

export default router;
