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
type Incident = Item<{ cause: string; solution: string }>;
export function Assistant({ project, ar }: Props) {
  const { status, data, perform, post, busy, remove } = usePanel<Incident[]>(endpoint(project, "incident"), ar);
  const [answer, setAnswer] = useState<{ answer: string; related: unknown[]; slow: unknown[] }>();
  return (
    <div className="space-y-8">
      <Block
        title={ar ? "مساعد المشروع" : "Project assistant"}
        description={
          ar
            ? "البحث المحلي يطابق الحوادث السابقة ويقترح أمثلة SQL دون تنفيذ. الخيار الخارجي يرسل السؤال ومخطط الجداول والإحصاءات والحلول المتشابهة إلى النموذج المضبوط."
            : "Local search matches past incidents and suggests SQL without executing it. External mode sends the question, schema, metrics and relevant solutions to the configured model."
        }
      >
        <form
          className="studio-form"
          onSubmit={(e) => {
            const f = values(e);
            void perform(
              async () =>
                setAnswer(
                  await request(endpoint(project, "assistant"), {
                    question: f.question,
                    lang: ar ? "ar" : "en",
                    remote: !!f.remote,
                  }),
                ),
              false,
            );
          }}
        >
          <textarea
            name="question"
            required
            className="studio-input w-full"
            rows={3}
            aria-label={ar ? "السؤال" : "Question"}
            placeholder={ar ? "مثال، اعرض بيانات products" : "Show records from products"}
          />
          <Field type="checkbox" name="remote" label={ar ? "إرسال للنموذج الخارجي" : "Use external model"} />
          <button className="studio-button" disabled={busy}>
            {ar ? "تحليل" : "Analyze"}
          </button>
        </form>
        {status}
        {answer && (
          <>
            <Output value={answer.answer} />
            <details>
              <summary>{ar ? "الحوادث المشابهة وأبطأ الطلبات" : "Similar incidents & slow requests"}</summary>
              <Output value={{ related: answer.related, slow: answer.slow }} />
            </details>
          </>
        )}
      </Block>
      <Block title={ar ? "ذاكرة الحلول" : "Resolution history"}>
        <form
          className="studio-form"
          onSubmit={(e) => {
            const f = values(e),
              form = e.currentTarget;
            void perform(async () => {
              await post(f);
              form.reset();
            });
          }}
        >
          <Field label={ar ? "الحادثة" : "Incident"} name="name" required />
          <Field label={ar ? "السبب" : "Cause"} name="cause" required />
          <label className="flex-1 min-w-48">
            {ar ? "الحل المجرّب" : "Verified resolution"}
            <textarea className="studio-input" name="solution" required />
          </label>
          <button className="studio-button">{ar ? "حفظ" : "Save"}</button>
        </form>
        {data?.map((i) => (
          <div key={i.id} className="studio-row">
            <div>
              <b>{i.name}</b> · {i.data.cause}
              <p className="text-zinc-400">{i.data.solution}</p>
            </div>
            <Remove ar={ar} onClick={() => remove(i.id)} />
          </div>
        ))}
      </Block>
    </div>
  );
}
type Post = {
  id: string;
  channel: string;
  account: string;
  format: string;
  topic: string;
  body: string;
  publishedAt: string;
  paid: boolean;
};
type Archive = { posts: Post[]; count: number; feedback: Item[]; drafts: Item<{ text: string; channel: string }>[] };
type Study = {
  archiveCount: number;
  count: number;
  accepted: number;
  preferredLength: number;
  ranking: { topic: string; count: number; rate: number; examples: { externalId: string; body: string }[] }[];
  variants: string[];
  bestHourUTC: { hour: number; count: number } | null;
  similar: string[];
  holdout: unknown;
};
export function Content({ project, ar }: Props) {
  const { data, status, busy, post, perform, remove } = usePanel<Archive>(endpoint(project, "posts"), ar);
  const [rows, setRows] = useState<unknown[]>([]);
  const [preview, setPreview] = useState<unknown>();
  const [study, setStudy] = useState<Study>();
  const [filters, setFilters] = useState<Record<string, unknown>>({});
  const [draft, setDraft] = useState("");
  const [original, setOriginal] = useState("");
  const first = data?.posts[0];
  return (
    <div className="space-y-8">
      <Block
        title={ar ? "أرشيف المنشورات" : "Post archive"}
        description={
          ar
            ? "استورد CSV أو Excel أو JSON. استخدم سطرًا لكل منشور وفترة قياس، واترك المقاييس فارغة إذا لم تتوفر. يُحدَّث السجل المطابق عند تكرار الاستيراد."
            : "Import CSV, Excel or JSON. Use one row per post and measurement window. Metrics can be blank. Matching rows are updated."
        }
      >
        <div className="flex flex-wrap gap-3 items-center">
          <a
            className="studio-button"
            download="posts.csv"
            href={
              "data:text/csv;charset=utf-8," +
              encodeURIComponent(
                "channel,account,externalId,format,topic,body,publishedAt,paid,hours,impressions,clicks,saves,shares\n",
              )
            }
          >
            {ar ? "تنزيل قالب CSV" : "Download CSV template"}
          </a>
          <label className="studio-button cursor-pointer focus-within:ring">
            {ar ? "اختيار ملف" : "Select file"}
            <input
              type="file"
              className="sr-only"
              accept=".csv,.json,.xlsx"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file)
                  void perform(async () => {
                    setRows([]);
                    setPreview(undefined);
                    const batch = await (await import("@/lib/sheets")).readSheet(file);
                    setPreview(await post({ action: "import", rows: batch, preview: true }));
                    setRows(batch);
                  }, false);
              }}
            />
          </label>
          <span>
            {data?.count ?? "—"} {ar ? "منشور" : "posts"}
          </span>
        </div>
        {status}
        {rows.length > 0 && (
          <>
            <Output value={preview} />
            <button
              className="studio-button"
              disabled={busy}
              onClick={() =>
                perform(async () => {
                  await post({ action: "import", rows, preview: false });
                  setRows([]);
                  setStudy(undefined);
                })
              }
            >
              {ar ? "تأكيد الاستيراد" : "Confirm import"} · {rows.length}
            </button>
          </>
        )}
        <details>
          <summary>{ar ? "أحدث المنشورات" : "Recent posts"}</summary>
          {data?.posts.map((p) => (
            <div key={p.id} className="studio-row">
              <div className="flex-1">
                <b>
                  {p.channel} · {p.account} · {p.format} · {p.topic}
                </b>{" "}
                · {date(p.publishedAt)}
                <p className="line-clamp-2">{p.body}</p>
              </div>
              <Remove
                ar={ar}
                onClick={() => {
                  setStudy(undefined);
                  remove(p.id);
                }}
              />
            </div>
          ))}
        </details>
      </Block>
      <Block
        title={ar ? "ما الذي حقق نتائج أفضل؟" : "What worked best?"}
        description={
          ar
            ? "المقارنة حسب متوسط المعدّل لكل ظهور داخل المجموعة نفسها. يتطلب كل موضوع ثلاثة منشورات مقاسة على الأقل. الأوقات بتوقيت UTC."
            : "Compares mean per-post rates per impression within a cohort. At least three measured posts per topic. Hours in UTC."
        }
      >
        {data && (
          <form
            key={first?.id}
            className="studio-form"
            onSubmit={(e) => {
              const f = values(e);
              const group = {
                ...f,
                remote: !!f.remote,
                hours: Number(f.hours),
                paid: !!f.paid,
                lang: ar ? "ar" : "en",
              };
              void perform(async () => {
                setStudy(await post({ ...group, action: "insights", text: draft }));
                setFilters(group);
              }, false);
            }}
          >
            <Field label={ar ? "القناة" : "Channel"} name="channel" defaultValue={first?.channel} required />
            <Field label={ar ? "الحساب" : "Account"} name="account" defaultValue={first?.account} required />
            <Field label={ar ? "الصيغة" : "Format"} name="format" defaultValue={first?.format} required />
            <PickList label={ar ? "الهدف" : "Goal"} name="goal" options={["clicks", "shares", "saves"]} />
            <PickList label={ar ? "الساعات" : "Hours"} name="hours" options={["24", "168"]} />
            <Field
              name="remote"
              type="checkbox"
              label={
                ar
                  ? "إرسال أمثلة وتعديلات مقبولة للنموذج الخارجي لصياغة مسودتين"
                  : "Send examples and approved edits to the external model for two drafts"
              }
            />
            <Field name="paid" type="checkbox" defaultChecked={first?.paid} label={ar ? "مموّل" : "Paid"} />
            <button className="studio-button" disabled={busy}>
              {ar ? "تحليل وفحص التكرار" : "Analyze & check similarity"}
            </button>
          </form>
        )}
        {study && (
          <>
            <p className="text-sm text-zinc-400">
              {ar ? "منشورات قابلة للمقارنة" : "Measured posts"} {study.count} / {study.archiveCount} ·{" "}
              {ar ? "مسودات مقبولة" : "Accepted"} {study.accepted} ·{" "}
              {ar ? "متوسط الطول المقبول" : "Mean accepted length"} {study.preferredLength || "—"} · UTC{" "}
              {study.bestHourUTC?.hour ?? "—"}
            </p>
            {!study.ranking.length && (
              <p className="text-amber-200">
                {ar
                  ? "البيانات غير كافية لترتيب الموضوعات. أي مسودة أدناه مثال تحريري فقط."
                  : "Insufficient evidence to rank topics. Drafts below are editorial examples only."}
              </p>
            )}
            {study.ranking.map((r) => (
              <details key={r.topic} className="border-b border-zinc-800 py-2">
                <summary>
                  {r.topic} · {r.count} · {(100 * r.rate).toFixed(2)}%
                </summary>
                {r.examples.map((p) => (
                  <p className="text-sm py-2" key={p.externalId}>
                    {p.externalId} · {p.body}
                  </p>
                ))}
              </details>
            ))}
            {!!study.holdout && (
              <details>
                <summary>{ar ? "اختبار على أحدث 20٪" : "Latest 20% holdout"}</summary>
                <Output value={study.holdout} />
              </details>
            )}
            {study.similar.length > 0 && (
              <p className="text-amber-300">
                {ar ? "منشورات مشابهة" : "Similar posts"} {study.similar.join(", ")}
              </p>
            )}
            {study.variants.map((v) => (
              <button
                key={v}
                className="studio-row text-start w-full hover:text-emerald-300"
                onClick={() => {
                  setOriginal(v);
                  setDraft(v);
                }}
              >
                {v}
                <span>{ar ? "اختيار" : "Use"}</span>
              </button>
            ))}
            <textarea
              aria-label={ar ? "المسودة" : "Draft"}
              className="studio-input w-full"
              rows={4}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              {["draft", "accept", "reject"].map((a) => (
                <button
                  key={a}
                  className="studio-button"
                  disabled={!draft.trim() || busy}
                  onClick={() =>
                    perform(async () => {
                      await post({
                        ...filters,
                        action: a === "draft" ? "draft" : "feedback",
                        text: draft,
                        original: original || draft,
                        accepted: a === "accept",
                      });
                      setDraft("");
                      setOriginal("");
                    })
                  }
                >
                  {ar ? ({ draft: "حفظ دون نشر", accept: "قبول", reject: "رفض" } as Record<string, string>)[a] : a}
                </button>
              ))}
            </div>
          </>
        )}
        {data?.drafts.map((d) => (
          <div className="studio-row" key={d.id}>
            <span>
              {d.data.channel} · {d.data.text}
            </span>
            <Remove ar={ar} onClick={() => remove(d.id, "", endpoint(project, "draft"))} />
          </div>
        ))}
      </Block>
    </div>
  );
}
