import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../../lib/api";
import type { Settings } from "../../../lib/types";
import { useSettings } from "../../../lib/queries";
import { Button, ErrorText, Field, PageHeader } from "../../../components/ui";

export default function SettingsPage() {
  const qc = useQueryClient();
  const { data } = useSettings();
  const [form, setForm] = useState<Settings | null>(null);
  useEffect(() => {
    if (data) setForm(data);
  }, [data]);
  const save = useMutation({ mutationFn: () => api.put("/settings", form), onSuccess: () => qc.invalidateQueries({ queryKey: ["settings"] }) });
  if (!form) return null;
  return (
    <>
      <PageHeader title="Settings" subtitle="Configure helpdesk identity, Help Center and customer experience." actions={<Button onClick={() => save.mutate()} loading={save.isPending}>Save changes</Button>} />
      <div className="grid gap-6 p-6 xl:grid-cols-[minmax(0,720px)_320px]">
        <ErrorText error={save.error} />
        {save.isSuccess && <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Settings saved.</p>}
        <div className="space-y-6">
          <section className="card overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="font-semibold">Account</h2>
              <p className="mt-0.5 text-sm text-slate-500">Basic details shown across the workspace and Help Center.</p>
            </div>
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <Field label="Helpdesk name"><input className="input" value={form.helpdeskName} onChange={(e) => setForm({ ...form, helpdeskName: e.target.value })} /></Field>
              <Field label="Support email"><input className="input" type="email" value={form.supportEmail} onChange={(e) => setForm({ ...form, supportEmail: e.target.value })} /></Field>
              <Field label="Time zone">
                <select className="input" value={form.timeZone} onChange={(e) => setForm({ ...form, timeZone: e.target.value })}>
                  <option value="UTC">UTC</option>
                  <option value="America/New_York">America/New York</option>
                  <option value="America/Chicago">America/Chicago</option>
                  <option value="Europe/London">Europe/London</option>
                  <option value="Asia/Dubai">Asia/Dubai</option>
                  <option value="Asia/Kolkata">Asia/Kolkata</option>
                </select>
              </Field>
              <Field label="Customer language">
                <select className="input" value={form.customerLanguage} onChange={(e) => setForm({ ...form, customerLanguage: e.target.value })}>
                  <option>English</option>
                  <option>Arabic</option>
                  <option>French</option>
                  <option>Spanish</option>
                </select>
              </Field>
            </div>
          </section>

          <section className="card overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="font-semibold">Help Center</h2>
              <p className="mt-0.5 text-sm text-slate-500">Customize the public self-service experience.</p>
            </div>
            <div className="space-y-4 p-5">
              <Field label="Page headline"><input className="input" value={form.helpCenterTitle} onChange={(e) => setForm({ ...form, helpCenterTitle: e.target.value })} /></Field>
              <Field label="Page description"><textarea className="input min-h-20" value={form.helpCenterDescription} onChange={(e) => setForm({ ...form, helpCenterDescription: e.target.value })} /></Field>
              <Field label="Brand color" hint="Used for the Help Center hero and primary actions">
                <div className="flex items-center gap-2">
                  <input type="color" className="h-9 w-12 cursor-pointer rounded border border-slate-300" value={form.brandColor} onChange={(e) => setForm({ ...form, brandColor: e.target.value })} />
                  <input className="input w-32 font-mono" value={form.brandColor} onChange={(e) => setForm({ ...form, brandColor: e.target.value })} />
                </div>
              </Field>
            </div>
          </section>

          <section className="card overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="font-semibold">Customer access</h2>
              <p className="mt-0.5 text-sm text-slate-500">Control how customers can submit and track requests.</p>
            </div>
            <div className="p-5">
              <label className="flex items-start justify-between gap-4">
                <span>
                  <span className="block text-sm font-medium">Allow public request submission</span>
                  <span className="mt-1 block text-sm text-slate-500">Customers can submit requests from the Help Center.</span>
                </span>
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4 accent-brand-700"
                  checked={form.allowPublicRequests !== "false"}
                  onChange={(e) => setForm({ ...form, allowPublicRequests: e.target.checked ? "true" : "false" })}
                />
              </label>
            </div>
          </section>

          <section className="card overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="font-semibold">AI customer agent</h2>
              <p className="mt-0.5 text-sm text-slate-500">Ground replies in published knowledge and approved policies, gather missing details, and hand off when uncertain.</p>
            </div>
            <div className="space-y-4 p-5">
              <label className="flex items-start justify-between gap-4">
                <span>
                  <span className="block text-sm font-medium">Enable AI agent in website chat</span>
                  <span className="mt-1 block text-sm text-slate-500">Requires the local Ollama model to be running. When unavailable, customers are directed to the human support queue.</span>
                </span>
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4 accent-brand-700"
                  checked={form.aiAgentEnabled === "true"}
                  onChange={(e) => setForm({ ...form, aiAgentEnabled: e.target.checked ? "true" : "false" })}
                />
              </label>
              <Field label="Policies and agent boundaries" hint="Add approved terms, policies, tone, required customer details, and clear reasons to escalate. Published Help Center articles and privacy-scrubbed resolutions from solved tickets are also used as context.">
                <textarea
                  className="input min-h-40"
                  maxLength={10_000}
                  value={form.aiAgentInstructions}
                  onChange={(e) => setForm({ ...form, aiAgentInstructions: e.target.value })}
                  placeholder={"Example: Never promise refunds. Ask for the order number before billing investigations. Escalate account access, security incidents, and policy exceptions to a human."}
                />
              </Field>
            </div>
          </section>
        </div>

        <aside className="hidden xl:block">
          <div className="sticky top-6 space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Help Center preview</div>
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
              <div className="flex items-center border-b border-slate-200 px-3 py-2">
                <span className="mr-2 h-5 w-5 rounded" style={{ backgroundColor: form.brandColor }} />
                <span className="text-xs font-semibold">{form.helpdeskName}</span>
              </div>
              <div className="px-5 py-8 text-center text-white" style={{ background: `linear-gradient(135deg, ${form.brandColor}, #0f172a)` }}>
                <div className="text-base font-semibold">{form.helpCenterTitle}</div>
                <div className="mt-1 text-[10px] text-white/75">{form.helpCenterDescription}</div>
                <div className="mt-4 h-7 rounded bg-white/95 shadow" />
              </div>
              <div className="grid grid-cols-2 gap-2 p-3">
                {[1, 2, 3, 4].map((item) => <div key={item} className="h-14 rounded border border-slate-200 bg-slate-50" />)}
              </div>
            </div>
          </div>
        </aside>
      </div>
    </>
  );
}
