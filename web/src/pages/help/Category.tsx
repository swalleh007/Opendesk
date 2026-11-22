import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, FileText } from "lucide-react";
import { api } from "../../lib/api";
import type { Article, Category } from "../../lib/types";
import { Spinner } from "../../components/ui";
import { SearchBox } from "./Home";

export default function CategoryPage() {
  const { id } = useParams();
  const { data: categories } = useQuery({ queryKey: ["hc", "categories"], queryFn: () => api.get<{ categories: Category[] }>("/kb/categories").then((r) => r.categories) });
  const { data: articles, isLoading } = useQuery({ queryKey: ["hc", "category", id], queryFn: () => api.get<{ articles: Article[] }>(`/kb/articles?categoryId=${id}&sort=title&limit=100`).then((r) => r.articles) });
  const category = categories?.find((c) => String(c.id) === id);
  return (
    <div className="mx-auto max-w-4xl px-6 py-10">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <nav className="flex items-center gap-1 text-sm text-slate-500"><Link to="/" className="hover:text-brand-700">Help Center</Link><ChevronRight className="h-4 w-4" /><span className="text-slate-800">{category?.name}</span></nav>
        <div className="w-72"><SearchBox /></div>
      </div>
      <h1 className="text-2xl font-bold">{category?.name}</h1>
      <p className="mt-1 text-slate-600">{category?.description}</p>
      {isLoading ? <Spinner /> : (
        <ul className="mt-6 divide-y divide-slate-100 rounded-lg border border-slate-200">
          {articles?.map((a) => (
            <li key={a.id}><Link to={`/articles/${a.id}`} className="flex items-center gap-3 px-4 py-3 text-sm font-medium hover:bg-slate-50"><FileText className="h-4 w-4 text-slate-400" />{a.title}</Link></li>
          ))}
          {!articles?.length && <li className="px-4 py-6 text-sm text-slate-500">No articles in this category yet.</li>}
        </ul>
      )}
    </div>
  );
}
