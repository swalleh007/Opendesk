import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Trash2 } from "lucide-react";
import { clsx } from "clsx";
import { api } from "../../lib/api";
import type { Article, Category } from "../../lib/types";
import { Button, ErrorText, Field, Markdown, PageHeader, Spinner, Toggle } from "../../components/ui";

export default function ArticleEditor() {
  const { id } = useParams();
  const isNew = !id;
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [tab, setTab] = useState<"write" | "preview">("write");
  const [form, setForm] = useState({ title: "", body: "", categoryId: params.get("categoryId") ?? "", published: false });

  const { data: categories } = useQuery({ queryKey: ["kb", "categories", "all"], queryFn: () => api.get<{ categories: Category[] }>("/kb/categories?all=1").then((r) => r.categories) });
  const { data, isLoading } = useQuery({ queryKey: ["kb", "article", id], enabled: !isNew, queryFn: () => api.get<{ article: Article }>(`/kb/articles/${id}`).then((r) => r.article) });

  useEffect(() => {
    if (data) setForm({ title: data.title, body: data.body, categoryId: String(data.categoryId), published: data.published });
  }, [data]);
  useEffect(() => {
    if (isNew && !form.categoryId && categories?.length) setForm((f) => ({ ...f, categoryId: String(categories[0].id) }));
  }, [categories, isNew, form.categoryId]);

  const save = useMutation({
    mutationFn: () => {
      const payload = { ...form, categoryId: Number(form.categoryId) };
      return isNew ? api.post<{ article: Article }>("/kb/articles", payload) : api.patch<{ article: Article }>(`/kb/articles/${id}`, payload);
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["kb"] });
      if (isNew) navigate(`/agent/kb/articles/${r.article.id}`, { replace: true });
    },
  });
  const del = useMutation({
    mutationFn: () => api.del(`/kb/articles/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["kb"] });
      navigate("/agent/kb");
    },
  });

  if (!isNew && isLoading) return <Spinner className="flex-1" />;

  return (
    <div className="flex-1 overflow-y-auto">
      <PageHeader
        title={isNew ? "New article" : "Edit article"}
        actions={
          <>
            {!isNew && form.published && <a href={`/articles/${id}`} target="_blank" rel="noreferrer"><Button variant="secondary"><ExternalLink className="h-4 w-4" />View</Button></a>}
            {!isNew && <Button variant="ghost" className="text-rose-600" onClick={() => confirm("Delete this article?") && del.mutate()}><Trash2 className="h-4 w-4" /></Button>}
            <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!form.title || !form.body || !form.categoryId}>{isNew ? "Create" : "Save"}</Button>
          </>
        }
      />
      <div className="mx-auto grid max-w-6xl gap-6 p-6 lg:grid-cols-4">
        <div className="space-y-4 lg:col-span-3">
          <ErrorText error={save.error} />
          {save.isSuccess && !isNew && <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
          <input className="input text-lg font-semibold" placeholder="Article title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <div className="card overflow-hidden">
            <div className="flex border-b border-slate-200 bg-slate-50 text-sm">
              {(["write", "preview"] as const).map((t) => (
                <button key={t} onClick={() => setTab(t)} className={clsx("px-4 py-2 font-medium capitalize", tab === t ? "border-b-2 border-brand-700 bg-white text-slate-900" : "text-slate-500")}>{t}</button>
              ))}
              <span className="ml-auto self-center pr-3 text-xs text-slate-400">Markdown supported</span>
            </div>
            {tab === "write" ? (
              <textarea className="block min-h-[420px] w-full resize-y border-0 p-4 font-mono text-sm focus:outline-none focus:ring-0" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="Write your article…" />
            ) : (
              <div className="min-h-[420px] p-6"><Markdown>{form.body || "_Nothing to preview_"}</Markdown></div>
            )}
          </div>
        </div>
        <div className="card h-fit space-y-4 p-5">
          <Field label="Category">
            <select className="input" value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
              {categories?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Published</span>
            <Toggle checked={form.published} onChange={(v) => setForm({ ...form, published: v })} label="Published" />
          </div>
          <p className="text-xs text-slate-500">Drafts are only visible to agents.</p>
          {data && <p className="text-xs text-slate-500">{data.views} views · {data.helpfulYes} 👍 · {data.helpfulNo} 👎</p>}
        </div>
      </div>
    </div>
  );
}
