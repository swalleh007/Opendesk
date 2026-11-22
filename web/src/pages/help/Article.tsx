import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ChevronRight, ThumbsDown, ThumbsUp } from "lucide-react";
import { api } from "../../lib/api";
import type { Article } from "../../lib/types";
import { formatDate } from "../../lib/format";
import { Button, ErrorText, Markdown, Spinner } from "../../components/ui";
import { SearchBox } from "./Home";

export default function ArticlePage() {
  const { id } = useParams();
  const [voted, setVoted] = useState<boolean | null>(null);
  const { data, isLoading, error } = useQuery({ queryKey: ["hc", "article", id], queryFn: () => api.get<{ article: Article; related: { id: number; title: string }[] }>(`/kb/articles/${id}`) });
  const vote = useMutation({ mutationFn: (helpful: boolean) => api.post(`/kb/articles/${id}/vote`, { helpful }), onSuccess: (_d, helpful) => setVoted(helpful) });
  if (isLoading) return <Spinner />;
  if (!data) return <div className="mx-auto max-w-3xl p-10"><ErrorText error={error} /></div>;
  const { article, related } = data;
  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <nav className="flex items-center gap-1 text-sm text-slate-500">
          <Link to="/" className="hover:text-brand-700">Help Center</Link><ChevronRight className="h-4 w-4" />
          <Link to={`/categories/${article.categoryId}`} className="hover:text-brand-700">{article.category?.name}</Link>
        </nav>
        <div className="w-72"><SearchBox /></div>
      </div>
      <div className="grid gap-10 lg:grid-cols-4">
        <article className="lg:col-span-3">
          <h1 className="text-3xl font-bold">{article.title}</h1>
          <p className="mt-2 text-sm text-slate-500">{article.author?.name} · Updated {formatDate(article.updatedAt)}</p>
          <Markdown className="prose-base mt-8">{article.body}</Markdown>
          <div className="mt-12 rounded-lg border border-slate-200 p-6 text-center">
            {voted === null ? (
              <>
                <p className="font-medium">Was this article helpful?</p>
                <div className="mt-3 flex justify-center gap-2">
                  <Button variant="secondary" onClick={() => vote.mutate(true)}><ThumbsUp className="h-4 w-4" />Yes</Button>
                  <Button variant="secondary" onClick={() => vote.mutate(false)}><ThumbsDown className="h-4 w-4" />No</Button>
                </div>
              </>
            ) : (
              <p className="text-slate-700">Thanks for your feedback!{!voted && <> Still need help? <Link to="/requests/new" className="font-medium text-brand-700 hover:underline">Submit a request</Link></>}</p>
            )}
          </div>
        </article>
        <aside>
          {related.length > 0 && (
            <>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Related articles</h2>
              <ul className="space-y-2 text-sm">{related.map((r) => <li key={r.id}><Link to={`/articles/${r.id}`} className="text-brand-700 hover:underline">{r.title}</Link></li>)}</ul>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
