"use client";
import { useState } from "react";
import {
  Block,
  Field,
  PickList,
  Output,
  Remove,
  endpoint,
  date,
  usePanel,
  values,
  request,
  type Props,
  type Item,
} from "./controls";

type Job = {
  id: string;
  name: string;
  kind: string;
  nextRun?: string;
  lastRun?: string;
  result?: string;
  cron?: string;
  leaseId?: string;
};
type JobsData = { tasks: Job[]; policy?: { processor: number; errors: number; latency: number }; reports: Item[] };
export function Jobs({ project, ar }: Props) {
  const { data, status, perform, post, remove, busy, load } = usePanel<JobsData>(endpoint(project, "jobs"), ar);
  return (
    <div className="space-y-8">
      <Block
        title={ar ? "جدولة المهام" : "Scheduled work"}
        description={
          ar
            ? "استخدم توقيت UTC. اترك الجدول فارغًا للتنفيذ مرة واحدة عبر عامل المهام. للنسخ الدورية يُحتفظ بآخر 14 نسخة لكل مهمة."
            : "Use UTC. A blank schedule queues one run. Each scheduled backup keeps its latest 14 copies."
        }
      >
        <form
          className="studio-form"
          onSubmit={(e) => {
            const f = values(e);
            void perform(() => post({ ...f, input: JSON.parse(f.input || "{}") }));
          }}
        >
          <Field name="name" label={ar ? "اسم المهمة" : "Job name"} required />
          <PickList
            name="kind"
            label={ar ? "العملية" : "Action"}
            options={["backup", "report", "sync", "webhook", "function"]}
          />
          <Field name="cron" label="Cron · UTC" placeholder="0 8 * * 1" />
          <Field name="target" label={ar ? "اسم الاتصال أو الدالة" : "Source or function name"} />
          <Field name="input" label="JSON" placeholder="{}" />
          <button className="studio-button" disabled={busy}>
            {ar ? "إضافة مهمة" : "Add job"}
          </button>
        </form>
        {status}
        <button className="studio-button" onClick={() => load()}>
          {ar ? "تحديث الحالة" : "Refresh status"}
        </button>
        {data?.tasks.map((t) => (
          <div key={t.id} className="studio-row">
            <div className="flex-1 min-w-48">
              <b>{t.name}</b> · {t.kind} <code dir="ltr">{t.cron}</code>
              <p className="text-xs text-zinc-400">
                {ar ? "التالي" : "Next"} {date(t.nextRun)} · {ar ? "السابق" : "Last"} {date(t.lastRun)}
              </p>
              {t.result && (
                <details>
                  <summary>{ar ? "النتيجة" : "Result"}</summary>
                  <Output value={JSON.parse(t.result)} />
                </details>
              )}
            </div>
            <button
              className="studio-button"
              disabled={busy || !!t.leaseId}
              onClick={() => perform(() => post({ action: "run", id: t.id }))}
            >
              {ar ? "تشغيل الآن" : "Run now"}
            </button>
            <Remove ar={ar} onClick={() => remove(t.id)} />
          </div>
        ))}
      </Block>
      <Block
        title={ar ? "حدود التنبيهات" : "Alert thresholds"}
        description={
          ar
            ? "تُقيّم الطلبات في نافذة خمس دقائق. قياس المعالج يخص الخادم."
            : "Traffic is evaluated over five minutes. CPU is host-wide."
        }
      >
        {data && (
          <form
            className="studio-form"
            onSubmit={(e) => {
              const f = values(e);
              void perform(() =>
                post({
                  action: "policy",
                  processor: Number(f.processor),
                  errors: Number(f.errors),
                  latency: Number(f.latency),
                }),
              );
            }}
          >
            <Field
              name="processor"
              type="number"
              min={1}
              max={100}
              defaultValue={data.policy?.processor ?? 85}
              label="CPU %"
            />
            <Field name="errors" type="number" min={1} defaultValue={data.policy?.errors ?? 5} label="5xx" />
            <Field
              name="latency"
              type="number"
              min={1}
              defaultValue={data.policy?.latency ?? 1000}
              label={ar ? "زمن الاستجابة (ms)" : "Latency (ms)"}
            />
            <button className="studio-button">{ar ? "حفظ" : "Save"}</button>
          </form>
        )}
      </Block>
      {data?.reports.map((r) => (
        <details key={r.id}>
          <summary>
            {ar ? "تقرير أسبوعي" : "Weekly report"} · {date(r.updatedAt)}
          </summary>
          <Output value={r.data} />
        </details>
      ))}
    </div>
  );
}
type ConnectionData = { available: { name: string; type: string }[]; history: Item<{ rows: unknown; ok: boolean }>[] };
export function Connections({ project, ar }: Props) {
  const { data, status, perform, post, busy } = usePanel<ConnectionData>(endpoint(project, "connections"), ar);
  const [out, setOut] = useState<unknown>();
  return (
    <Block
      title={ar ? "مصادر البيانات والخدمات" : "Data sources & services"}
      description={
        ar
          ? "الاتصالات المعتمدة للمشروع من إعداد الخادم PROJECTOS_CONNECTIONS. المزامنة للقراءة، وتُرسل أحداث Webhook من المهام."
          : "Server-approved PROJECTOS_CONNECTIONS for this project. Sync is read-only. Webhooks run through jobs."
      }
    >
      {status}
      {data && !data.available.length && (
        <p className="text-sm text-zinc-400">
          {ar ? "لم تُضبط اتصالات لهذا المشروع بعد. معرّف المشروع" : "No sources configured yet. Project ID"}{" "}
          <code>{project.id}</code>
        </p>
      )}
      {data?.available.map((s) => {
        const last = data.history.find((r) => r.name === s.name);
        return (
          <form
            className="studio-form"
            key={s.name}
            onSubmit={(e) => {
              const f = values(e);
              void perform(async () => {
                setOut(undefined);
                setOut((await post<{ rows: unknown }>({ name: s.name, ...f })).rows);
              });
            }}
          >
            <div className="flex-1">
              <b>{s.name}</b> · {s.type}
              <p className="text-zinc-400 text-xs">
                {last ? (last.data.ok ? "✓ " : "× ") + date(last.updatedAt) : "—"}
              </p>
            </div>
            {["mysql", "postgresql"].includes(s.type) && (
              <Field label={ar ? "اسم جدول لمعاينة 50 سجلًا" : "Table to preview 50 rows"} name="table" />
            )}
            {s.type !== "webhook" && (
              <button className="studio-button" disabled={busy}>
                {ar ? "مزامنة أو معاينة" : "Sync or preview"}
              </button>
            )}
          </form>
        );
      })}
      {out != null && <Output value={out} />}
    </Block>
  );
}
export function Files({ project, ar }: Props) {
  const url = endpoint(project, "file");
  const { data, perform, post, status, remove, busy } = usePanel<Item<{ size: number }>[]>(url, ar);
  const [folder, setFolder] = useState("");
  return (
    <Block
      title={ar ? "الملفات والمجلدات" : "Files & folders"}
      description={ar ? "ملفات خاصة مشفّرة، حتى 8 ميغابايت للملف." : "Private encrypted files, up to 8 MB each."}
    >
      {project.projectPermissions?.write_records && (
        <form
          className="studio-form"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            void perform(async () => {
              await post(new FormData(form));
              form.reset();
              setFolder("");
            });
          }}
        >
          <Field name="folder" label={ar ? "المجلد" : "Folder"} placeholder="assets/docs" />
          <Field name="file" type="file" required label={ar ? "الملف" : "File"} />
          <button className="studio-button" disabled={busy}>
            {ar ? "رفع" : "Upload"}
          </button>
        </form>
      )}
      {status}
      <select className="studio-input" aria-label="Folder" value={folder} onChange={(e) => setFolder(e.target.value)}>
        <option value="">{ar ? "كل المجلدات" : "All folders"}</option>
        {[...new Set(data?.map((f) => f.name.split("/").slice(0, -1).join("/")).filter(Boolean))].map((d) => (
          <option key={d}>{d}</option>
        ))}
      </select>
      {data
        ?.filter((i) => !folder || i.name.startsWith(folder + "/"))
        .map((i) => (
          <div key={i.id} className="studio-row">
            <a href={url + "?id=" + i.id} download className="text-emerald-300 hover:underline" dir="auto">
              {i.name}
            </a>
            <span>{Math.ceil(i.data.size / 1024)} KB</span>
            {project.projectPermissions?.delete_records && <Remove ar={ar} onClick={() => remove(i.id)} />}
          </div>
        ))}
    </Block>
  );
}
export function CodeTools({ project, ar, secret }: { secret: boolean } & Props) {
  const { data, status, post, perform, remove, busy } = usePanel<Item<{ body?: string }>[]>(
    endpoint(project, secret ? "secret" : "function"),
    ar,
  );
  const [out, setOut] = useState<unknown>();
  const [name, setName] = useState("");
  const [body, setBody] = useState("return { message: input.name };");
  return (
    <Block
      title={secret ? (ar ? "أسرار البيئة" : "Environment secrets") : ar ? "دوال JavaScript" : "JavaScript functions"}
      description={
        secret
          ? ar
            ? "تُشفَّر القيمة وتُستخدم باسمها في إعداد الاتصال، ولا تظهر بعد حفظها."
            : "Values are encrypted and can be referenced by name in a connection. They are never returned."
          : ar
            ? "دوال متزامنة بمعزل عن الشبكة والملفات. استخدم input وأعد قيمة JSON خلال 250 مللي ثانية."
            : "Synchronous functions without network or file access. Read input and return JSON in 250 ms."
      }
    >
      <form
        className="studio-form"
        onSubmit={(e) => {
          const form = e.currentTarget,
            f = values(e);
          void perform(async () => {
            await post(f);
            if (secret) form.reset();
            setName("");
          });
        }}
      >
        <Field
          label={ar ? "الاسم" : "Name"}
          name="name"
          required
          pattern="[A-Za-z_][A-Za-z0-9_]{0,62}"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        {secret ? (
          <Field name="secret" type="password" autoComplete="new-password" label={ar ? "القيمة" : "Value"} required />
        ) : (
          <textarea
            className="studio-input w-full font-mono"
            aria-label="JavaScript"
            rows={6}
            name="body"
            dir="ltr"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            required
          />
        )}
        <button className="studio-button" disabled={busy}>
          {ar ? "حفظ" : "Save"}
        </button>
      </form>
      {status}
      {data?.map((i) => (
        <div className="studio-row" key={i.id}>
          <div>
            <b>{i.name}</b>
            <p className="text-xs text-zinc-400">{date(i.updatedAt)}</p>
          </div>
          {!secret && (
            <form
              className="flex flex-wrap gap-2"
              onSubmit={(e) => {
                const f = values(e);
                void perform(
                  async () =>
                    setOut(await request("/api/v1/functions/" + project.id + "/" + i.name, JSON.parse(f.input))),
                  false,
                );
              }}
            >
              <button
                type="button"
                className="studio-button"
                onClick={() => {
                  setName(i.name);
                  setBody(i.data.body ?? "");
                }}
              >
                {ar ? "تعديل" : "Edit"}
              </button>
              <input
                className="studio-input font-mono"
                name="input"
                aria-label="Input JSON"
                defaultValue='{"name":"ProjectOS"}'
                dir="ltr"
              />
              <button disabled={busy} className="studio-button">
                {ar ? "تشغيل" : "Run"}
              </button>
            </form>
          )}
          <Remove ar={ar} onClick={() => remove(i.id)} />
        </div>
      ))}
      {out != null && <Output value={out} />}
    </Block>
  );
}
