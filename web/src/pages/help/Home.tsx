import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, CreditCard, FileText, Plug, Rocket, Search, Wrench } from "lucide-react";
import { api } from "../../lib/api";
import type { Article, Category } from "../../lib/types";
import { useSettings } from "../../lib/queries";

const ICONS: Record<string, typeof BookOpen> = { rocket: Rocket, "credit-card": CreditCard, wrench: Wrench, plug: Plug };

export function SearchBox({ initial = "", large }: { initial?: string; large?: boolean }) {
  const [q, setQ] = useState(initial);
  const navigate = useNavigate();
  return (
    <form className="relative" onSubmit={(e) => { e.preventDefault(); if (q.trim()) navigate(`/search?q=${encodeURIComponent(q.trim())}`); }}>
      <Search className={`pointer-events-none absolute left-4 text-slate-400 ${large ? "top-4 h-5 w-5" : "top-2.5 h-4 w-4"}`} />
      <input
        className={`w-full rounded-lg border-0 bg-white text-slate-900 shadow-lg ring-1 ring-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500 ${large ? "py-4 pl-12 pr-4 text-base" : "py-2 pl-10 pr-3 text-sm"}`}
        placeholder="Search for articles…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        aria-label="Search the Help Center"
      />
    </form>
  );
}

export default function HelpHome() {
  const { data: settings } = useSettings();
  const { data: categories } = useQuery({ queryKey: ["hc", "categories"], queryFn: () => api.get<{ categories: Category[] }>("/kb/categories").then((r) => r.categories) });
  const { data: popular } = useQuery({ queryKey: ["hc", "popular"], queryFn: () => api.get<{ articles: Article[] }>("/kb/articles?sort=popular&limit=6").then((r) => r.articles) });

  return (
    <>
      <section className="px-6 py-20 text-white" style={{ background: `linear-gradient(135deg, ${settings?.brandColor ?? "#0f766e"}, #0f172a)` }}>
        <div className="mx-auto max-w-2xl text-center">
          <h1 className="text-3xl font-bold sm:text-4xl">{settings?.helpCenterTitle ?? "How can we help?"}</h1>
          <p className="mt-3 text-white/80">{settings?.helpCenterDescription ?? "Search our knowledge base or browse categories below."}</p>
          <div className="mt-8"><SearchBox large /></div>
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-6 py-12">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {categories?.map((c) => {
            const Icon = ICONS[c.icon ?? ""] ?? BookOpen;
            return (
              <Link key={c.id} to={`/categories/${c.id}`} className="card group p-6 transition hover:-translate-y-0.5 hover:shadow-md">
                <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-brand-50 text-brand-700 group-hover:bg-brand-700 group-hover:text-white"><Icon className="h-5 w-5" /></span>
                <h2 className="mt-4 font-semibold">{c.name}</h2>
                <p className="mt-1 text-sm text-slate-500">{c.description}</p>
                <p className="mt-3 text-xs text-slate-400">{c._count?.articles ?? 0} articles</p>
              </Link>
            );
          })}
        </div>
        <div className="mt-14 grid gap-10 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <h2 className="mb-4 text-lg font-semibold">Popular articles</h2>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {popular?.map((a) => (
                <li key={a.id}>
                  <Link to={`/articles/${a.id}`} className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-slate-50">
                    <FileText className="h-4 w-4 text-slate-400" />
                    <span className="font-medium text-slate-800">{a.title}</span>
                    <span className="ml-auto text-xs text-slate-400">{a.category?.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div className="card h-fit bg-slate-50 p-6">
            <h2 className="font-semibold">Can't find what you need?</h2>
            <p className="mt-1 text-sm text-slate-600">Our support team is here to help.</p>
            <Link to="/requests/new" className="mt-4 inline-flex rounded-md bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800">Submit a request</Link>
          </div>
        </div>
      </section>
    </>
  );
}
