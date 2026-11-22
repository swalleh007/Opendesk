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
      <PageHeader title="Branding" subtitle="How your helpdesk appears to customers." actions={<Button onClick={() => save.mutate()} loading={save.isPending}>Save</Button>} />
      <div className="max-w-xl space-y-4 p-6">
        <ErrorText error={save.error} />
        {save.isSuccess && <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Settings saved.</p>}
        <div className="card space-y-4 p-5">
          <Field label="Helpdesk name"><input className="input" value={form.helpdeskName} onChange={(e) => setForm({ ...form, helpdeskName: e.target.value })} /></Field>
          <Field label="Help Center headline"><input className="input" value={form.helpCenterTitle} onChange={(e) => setForm({ ...form, helpCenterTitle: e.target.value })} /></Field>
          <Field label="Support email"><input className="input" type="email" value={form.supportEmail} onChange={(e) => setForm({ ...form, supportEmail: e.target.value })} /></Field>
          <Field label="Brand color" hint="Used for the Help Center hero">
            <div className="flex items-center gap-2">
              <input type="color" className="h-9 w-12 cursor-pointer rounded border border-slate-300" value={form.brandColor} onChange={(e) => setForm({ ...form, brandColor: e.target.value })} />
              <input className="input w-32 font-mono" value={form.brandColor} onChange={(e) => setForm({ ...form, brandColor: e.target.value })} />
            </div>
          </Field>
        </div>
      </div>
    </>
  );
}
