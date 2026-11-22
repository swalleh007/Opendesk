import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Eye, FolderPlus, Pencil, Plus, ThumbsUp, Trash2 } from "lucide-react";
import { clsx } from "clsx";
import { api, qs } from "../../lib/api";
import type { Article, Category } from "../../lib/types";
import { timeAgo } from "../../lib/format";
import { Button, EmptyState, ErrorText, Field, Modal, PageHeader, Spinner } from "../../components/ui";

export default function KnowledgeBase() {
  const qc = useQueryClient();
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const [catModal, setCatModal] = useState<Partial<Category> | null>(null);

  const { data: categories } = useQuery({
    queryKey: ["kb", "categories", "all"],
    queryFn: () => api.get<{ categories: Category[] }>("/kb/categories?all=1").then((r) => r.categories),
  });
  const { data: articles, isLoading } = useQuery({
    queryKey: ["kb", "articles", "all", categoryId, q],
    queryFn: () => api.get<{ articles: Article[] }>(`/kb/articles${qs({ all: 1, categoryId, q, limit: 100 })}`).then((r) => r.articles),
  });

  const saveCat = useMutation({
    mutationFn: (c: Partial<Category>) =>
      c.id ? api.patch(`/kb/categories/${c.id}`, { name: c.name, description: c.description || null }) : api.post("/kb/categories", { name: c.name, description: c.description || null }),
    onSuccess: () => {
      setCatModal(null);
      qc.invalidateQueries({ queryKey: ["kb"] });
    },
  });
  const delCat = useMutation({
    mutationFn: (id: number) => api.del(`/kb/categories/${id}`),
    onSuccess: () => {
      setCategoryId(null);
      qc.invalidateQueries({ queryKey: ["kb"] });
    },
  });
  const submitCat = (e: FormEvent) => {
    e.preventDefault();
    if (catModal) saveCat.mutate(catModal);
  };

  return (
    <div className="flex min-h-0 flex-1">
      <aside className="hidden w-64 shrink-0 overflow-y-auto border-r border-slate-200 bg-white md:block">
        <div className="flex items-center justify-between px-4 pb-2 pt-4">
          <h2 className="text-sm font-semibold">Categories</h2>
          <button className="rounded p-1 text-slate-500 hover:bg-slate-100" onClick={() => setCatModal({ name: "", description: "" })} aria-label="New category"><FolderPlus className="h-4 w-4" /></button>
        </div>
        <nav className="px-2 pb-4">
          <button onClick={() => setCategoryId(null)} className={clsx("flex w-full rounded-md px-2.5 py-1.5 text-left text-sm", categoryId === null ? "bg-brand-50 font-medium text-brand-800" : "hover:bg-slate-100")}>All articles</button>
          {categories?.map((c) => (
            <div key={c.id} className={clsx("group flex items-center rounded-md", categoryId === c.id ? "bg-brand-50" : "hover:bg-slate-100")}>
              <button onClick={() => setCategoryId(c.id)} className={clsx("flex flex-1 justify-between px-2.5 py-1.5 text-left text-sm", categoryId === c.id && "font-medium text-brand-800")}>
                <span className="truncate">{c.name}</span>
                <span className="text-xs text-slate-500">{c._count?.articles}</span>
              </button>
              <button className="hidden p-1 text-slate-400 hover:text-slate-700 group-hover:block" onClick={() => setCatModal(c)} aria-label={`Edit ${c.name}`}><Pencil className="h-3.5 w-3.5" /></button>
            </div>
          ))}
        </nav>
      </aside>
      <section className="min-w-0 flex-1 overflow-y-auto">
        <PageHeader
          title="Knowledge base"
          subtitle="Self-service articles published to your Help Center"
          actions={
            <>
              <a href="/" target="_blank" rel="noreferrer"><Button variant="secondary"><Eye className="h-4 w-4" />View Help Center</Button></a>
              <Link to={`/agent/kb/articles/new${categoryId ? `?categoryId=${categoryId}` : ""}`}><Button><Plus className="h-4 w-4" />New article</Button></Link>
            </>
          }
        />
        <div className="p-6">
          <input className="input mb-4 max-w-md" placeholder="Search articles…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="card overflow-hidden">
            {isLoading ? (
              <Spinner />
            ) : !articles?.length ? (
              <EmptyState icon={<BookOpen className="h-10 w-10" />} title="No articles yet">Write your first article to help customers help themselves.</EmptyState>
            ) : (
              <table className="min-w-full divide-y divide-slate-200">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="table-head">Title</th>
                    <th className="table-head">Category</th>
                    <th className="table-head">Status</th>
                    <th className="table-head">Views</th>
                    <th className="table-head">Helpful</th>
                    <th className="table-head">Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {articles.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50">
                      <td className="table-cell"><Link to={`/agent/kb/articles/${a.id}`} className="font-medium hover:text-brand-700">{a.title}</Link></td>
                      <td className="table-cell text-slate-600">{a.category?.name}</td>
                      <td className="table-cell">
                        <span className={clsx("rounded px-1.5 py-0.5 text-[11px] font-semibold uppercase", a.published ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600")}>{a.published ? "Published" : "Draft"}</span>
                      </td>
                      <td className="table-cell tabular-nums">{a.views}</td>
                      <td className="table-cell tabular-nums"><span className="inline-flex items-center gap-1"><ThumbsUp className="h-3.5 w-3.5 text-slate-400" />{a.helpfulYes + a.helpfulNo ? `${Math.round((a.helpfulYes / (a.helpfulYes + a.helpfulNo)) * 100)}%` : "—"}</span></td>
                      <td className="table-cell text-slate-500">{timeAgo(a.updatedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </section>
      <Modal open={Boolean(catModal)} onClose={() => setCatModal(null)} title={catModal?.id ? "Edit category" : "New category"}>
        {catModal && (
          <form onSubmit={submitCat} className="space-y-4">
            <ErrorText error={saveCat.error} />
            <Field label="Name"><input className="input" required value={catModal.name ?? ""} onChange={(e) => setCatModal({ ...catModal, name: e.target.value })} /></Field>
            <Field label="Description"><input className="input" value={catModal.description ?? ""} onChange={(e) => setCatModal({ ...catModal, description: e.target.value })} /></Field>
            <div className="flex justify-between">
              {catModal.id ? (
                <Button type="button" variant="ghost" className="text-rose-600" onClick={() => confirm("Delete this category and all its articles?") && delCat.mutate(catModal.id!)}><Trash2 className="h-4 w-4" />Delete</Button>
              ) : <span />}
              <div className="flex gap-2"><Button type="button" variant="secondary" onClick={() => setCatModal(null)}>Cancel</Button><Button loading={saveCat.isPending}>Save</Button></div>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
