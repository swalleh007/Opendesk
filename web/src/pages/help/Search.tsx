import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import type { Article } from "../../lib/types";
import { Spinner } from "../../components/ui";
import { SearchBox } from "./Home";

export default function SearchPage() {
  const [params] = useSearchParams();
  const q = params.get("q") ?? "";
  const { data, isLoading } = useQuery({ queryKey: ["hc", "search", q], enabled: Boolean(q), queryFn: () => api.get<{ articles: Article[] }>(`/kb/articles?q=${encodeURIComponent(q)}&limit=30`).then((r) => r.articles) });
  return (
    <div className="mx-auto max-w-3xl px-6 py-10">
      <SearchBox key={q} initial={q} />
      <h1 className="mt-8 text-lg font-semibold">{data ? `${data.length} result${data.length === 1 ? "" : "s"} for "${q}"` : `Searching for "${q}"`}</h1>
      {isLoading ? <Spinner /> : (
        <ul className="mt-4 space-y-4">
          {data?.map((a) => (
            <li key={a.id} className="rounded-lg border border-slate-200 p-4 hover:bg-slate-50">
              <Link to={`/articles/${a.id}`} className="font-semibold text-brand-700 hover:underline">{a.title}</Link>
              <p className="mt-1 line-clamp-2 text-sm text-slate-600">{a.body.replace(/[#>*`|_-]/g, "").slice(0, 220)}</p>
              <p className="mt-1 text-xs text-slate-400">{a.category?.name}</p>
            </li>
          ))}
          {data?.length === 0 && <li className="text-sm text-slate-600">No articles matched. <Link to="/requests/new" className="font-medium text-brand-700 hover:underline">Submit a request</Link> and we'll help.</li>}
        </ul>
      )}
    </div>
  );
}
