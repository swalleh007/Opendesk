import { Router } from "express";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/db.js";
import { asyncHandler, HttpError, idParam, parse } from "../lib/http.js";
import { requireStaff } from "../lib/auth.js";
import { isStaff } from "../lib/constants.js";

const router = Router();

const wantsDrafts = (req: { user?: { role: string }; query: Record<string, unknown> }) =>
  Boolean(req.query.all && req.user && isStaff(req.user.role));

router.get(
  "/categories",
  asyncHandler(async (req, res) => {
    const drafts = wantsDrafts(req);
    const categories = await prisma.category.findMany({
      orderBy: [{ position: "asc" }, { id: "asc" }],
      include: { _count: { select: { articles: drafts ? true : { where: { published: true } } } } },
    });
    res.json({ categories });
  }),
);

const categoryBody = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).nullable().optional(),
  icon: z.string().max(50).nullable().optional(),
  position: z.number().int().optional(),
});

router.post(
  "/categories",
  requireStaff,
  asyncHandler(async (req, res) => {
    const category = await prisma.category.create({ data: parse(categoryBody, req.body) });
    res.status(201).json({ category });
  }),
);
router.patch(
  "/categories/:id",
  requireStaff,
  asyncHandler(async (req, res) => {
    const category = await prisma.category.update({ where: { id: idParam(req.params.id) }, data: parse(categoryBody.partial(), req.body) });
    res.json({ category });
  }),
);
router.delete(
  "/categories/:id",
  requireStaff,
  asyncHandler(async (req, res) => {
    await prisma.category.delete({ where: { id: idParam(req.params.id) } });
    res.status(204).end();
  }),
);

router.get(
  "/articles",
  asyncHandler(async (req, res) => {
    const q = parse(
      z.object({
        q: z.string().optional(),
        categoryId: z.coerce.number().optional(),
        sort: z.enum(["popular", "recent", "title"]).default("recent"),
        limit: z.coerce.number().int().min(1).max(100).default(50),
      }),
      req.query,
    );
    const where: Prisma.ArticleWhereInput = {};
    if (!wantsDrafts(req)) where.published = true;
    if (q.categoryId) where.categoryId = q.categoryId;
    if (q.q) {
      const words = q.q.split(/\s+/).filter((w) => w.length > 1).slice(0, 8);
      where.OR = words.length
        ? words.flatMap((w) => [{ title: { contains: w } }, { body: { contains: w } }])
        : [{ title: { contains: q.q } }];
    }
    const orderBy: Prisma.ArticleOrderByWithRelationInput =
      q.sort === "popular" ? { views: "desc" } : q.sort === "title" ? { title: "asc" } : { updatedAt: "desc" };
    let articles = await prisma.article.findMany({
      where,
      orderBy,
      take: q.q ? 200 : q.limit,
      include: { category: { select: { id: true, name: true } }, author: { select: { id: true, name: true } } },
    });
    if (q.q) {
      // Rank by number of matched words, weighting title matches.
      const words = q.q.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
      const score = (a: (typeof articles)[number]) =>
        words.reduce((s, w) => s + (a.title.toLowerCase().includes(w) ? 3 : 0) + (a.body.toLowerCase().includes(w) ? 1 : 0), 0);
      articles = articles.sort((a, b) => score(b) - score(a)).slice(0, q.limit);
    }
    res.json({ articles });
  }),
);

router.get(
  "/articles/:id",
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const article = await prisma.article.findUnique({
      where: { id },
      include: { category: true, author: { select: { id: true, name: true } } },
    });
    const staff = req.user && isStaff(req.user.role);
    if (!article || (!article.published && !staff)) throw new HttpError(404, "Article not found");
    if (article.published && !staff) await prisma.article.update({ where: { id }, data: { views: { increment: 1 } } });
    const related = await prisma.article.findMany({
      where: { categoryId: article.categoryId, published: true, id: { not: id } },
      select: { id: true, title: true },
      take: 5,
      orderBy: { views: "desc" },
    });
    res.json({ article, related });
  }),
);

router.post(
  "/articles/:id/vote",
  asyncHandler(async (req, res) => {
    const { helpful } = parse(z.object({ helpful: z.boolean() }), req.body);
    const id = idParam(req.params.id);
    const existing = await prisma.article.findUnique({ where: { id } });
    if (!existing || (!existing.published && (!req.user || !isStaff(req.user.role)))) throw new HttpError(404, "Article not found");
    const article = await prisma.article.update({
      where: { id },
      data: helpful ? { helpfulYes: { increment: 1 } } : { helpfulNo: { increment: 1 } },
      select: { id: true, helpfulYes: true, helpfulNo: true },
    });
    res.json({ article });
  }),
);

const articleBody = z.object({
  title: z.string().min(1).max(250),
  body: z.string().min(1).max(100_000),
  categoryId: z.number().int(),
  published: z.boolean().default(false),
});

router.post(
  "/articles",
  requireStaff,
  asyncHandler(async (req, res) => {
    const article = await prisma.article.create({ data: { ...parse(articleBody, req.body), authorId: req.user!.id } });
    res.status(201).json({ article });
  }),
);
router.patch(
  "/articles/:id",
  requireStaff,
  asyncHandler(async (req, res) => {
    const article = await prisma.article.update({ where: { id: idParam(req.params.id) }, data: parse(articleBody.partial(), req.body) });
    res.json({ article });
  }),
);
router.delete(
  "/articles/:id",
  requireStaff,
  asyncHandler(async (req, res) => {
    await prisma.article.delete({ where: { id: idParam(req.params.id) } });
    res.status(204).end();
  }),
);

export default router;
