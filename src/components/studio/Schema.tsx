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
type SchemaData = {
  native: Item<{ methods: string[]; columns: string[] }>[];
  history: { id: string; action: string; target: string; createdAt: string; details: string }[];
};
export function Schema({ project, ar, refresh }: Props) {
  const { data, post, perform, status, remove, busy } = usePanel<SchemaData>(endpoint(project, "schema"), ar);
  const [selected, setSelected] = useState("");
  const [column, setColumn] = useState("");
  const table = project.tables?.find((t) => t.name === selected) ?? project.tables?.[0];
  const c = table?.columns.find((x) => x.name === column);
  const [info, setInfo] = useState<{ table: string; columns: string[]; pk: string[] }>();
  const [preview, setPreview] = useState<unknown>();
  return (
    <div className="space-y-8">
      {status}
      <Block
        title={ar ? "الجداول والعلاقات" : "Catalog & relationships"}
        description={
          ar
            ? "اربط الحقول النصية بمعرّف سجل في جدول آخر. تُفحص السجلات السابقة قبل حفظ التعديلات."
            : "Link a text field to another table’s record ID. Existing rows are checked before changes are saved."
        }
      >
        <div className="flex flex-wrap gap-2">
          {project.tables?.map((t) => (
            <button
              key={t.id}
              aria-pressed={t.id === table?.id}
              className="studio-button aria-pressed:border-emerald-500"
              onClick={() => {
                setSelected(t.name);
                setColumn("");
              }}
            >
              {t.name}
            </button>
          ))}
        </div>
        {table && (
          <div key={table.id}>
            <form
              className="studio-form"
              onSubmit={(e) => {
                const f = values(e);
                if (
                  f.publicRead &&
                  !table.publicRead &&
                  !confirm(ar ? "السماح للمفتاح العام بقراءة كل حقول الجدول؟" : "Allow public keys to read all fields?")
                )
                  return;
                void perform(async () => {
                  await post({ ...f, table: table.name, action: "visibility", publicRead: !!f.publicRead });
                  refresh();
                });
              }}
            >
              <Field
                name="displayName"
                label={ar ? "اسم العرض" : "Display name"}
                defaultValue={table.displayName ?? table.name}
              />
              <Field
                name="publicRead"
                type="checkbox"
                label={ar ? "القراءة بالمفتاح العام" : "Publishable read"}
                defaultChecked={table.publicRead}
              />
              <button className="studio-button" disabled={busy}>
                {ar ? "حفظ" : "Save"}
              </button>
              <button
                type="button"
                className="studio-button"
                onClick={() =>
                  perform(
                    async () =>
                      setPreview(await request("/api/v1/projects/" + project.id + "/" + table.name + "?limit=5")),
                    false,
                  )
                }
              >
                {ar ? "تجربة GET" : "Try GET"}
              </button>
            </form>
            {table.columns.map((f) => (
              <div key={f.name} className="studio-row">
                <code>
                  {f.name} · {f.type}
                  {f.isRequired ? " *" : ""}
                  {f.isUnique ? " · UNIQUE" : ""}
                </code>
                {f.reference && (
                  <button
                    className="text-emerald-300"
                    dir="ltr"
                    onClick={() => {
                      setSelected(f.reference!);
                      setColumn("");
                    }}
                  >
                    {f.name} → {f.reference}.id
                  </button>
                )}
                <button className="studio-button" onClick={() => setColumn(f.name)}>
                  {ar ? "تعديل" : "Edit"}
                </button>
              </div>
            ))}
            <form
              key={column}
              className="studio-form"
              onSubmit={(e) => {
                const f = values(e);
                void perform(async () => {
                  await post({ ...f, table: table.name, action: "column", required: !!f.required, unique: !!f.unique });
                  setColumn("");
                  refresh();
                });
              }}
            >
              <Field
                name="name"
                label={ar ? "الحقل" : "Field"}
                defaultValue={c?.name}
                readOnly={!!c}
                required
                pattern="[a-z_][a-z0-9_]*"
              />
              <Field name="displayName" label={ar ? "اسم العرض" : "Display name"} defaultValue={c?.displayName ?? ""} />
              <PickList
                name="type"
                options={["string", "number", "boolean", "datetime", "json"]}
                value={c?.type}
                label={ar ? "النوع" : "Type"}
              />
              <PickList
                name="reference"
                options={["", ...(project.tables?.map((t) => t.name) ?? [])]}
                value={c?.reference ?? ""}
                label={ar ? "الارتباط" : "Reference"}
              />
              <Field name="defaultValue" label={ar ? "افتراضي" : "Default"} defaultValue={c?.defaultValue ?? ""} />
              <Field name="required" type="checkbox" label={ar ? "مطلوب" : "Required"} defaultChecked={c?.isRequired} />
              <Field name="unique" type="checkbox" label={ar ? "فريد" : "Unique"} defaultChecked={c?.isUnique} />
              <button className="studio-button" disabled={busy}>
                {c ? (ar ? "تعديل الحقل" : "Update field") : ar ? "إضافة حقل" : "Add field"}
              </button>
              {c && (
                <button className="studio-button" type="button" onClick={() => setColumn("")}>
                  {ar ? "إلغاء" : "Cancel"}
                </button>
              )}
            </form>
          </div>
        )}
      </Block>
      <Block
        title={ar ? "إتاحة جدول PostgreSQL عبر REST" : "Publish a PostgreSQL table"}
        description={
          ar
            ? "حدّد الأعمدة والعمليات المسموحة. تتطلب عمليات التعديل والحذف مفتاحًا أساسيًا واحدًا."
            : "Choose fields and actions. Updates and deletes require one primary key."
        }
      >
        <form
          className="studio-form"
          onSubmit={(e) => {
            const f = values(e);
            void perform(async () => {
              const result = await post<{ columns: string[]; pk: string[] }>({ ...f, action: "inspect" });
              setInfo({ ...result, table: f.name });
            }, false);
          }}
        >
          <Field label={ar ? "الجدول الأصلي" : "Native table"} name="name" required />
          <button className="studio-button">{ar ? "فحص" : "Inspect"}</button>
        </form>
        {info && (
          <form
            key={info.table}
            className="studio-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void perform(async () => {
                await post({
                  name: info.table,
                  action: "publish",
                  columns: f.getAll("columns"),
                  methods: f.getAll("methods"),
                  publicRead: f.has("publicRead"),
                });
                setInfo(undefined);
              });
            }}
          >
            <b>{info.table}</b>
            {info.columns.map((k) => (
              <Field
                key={k}
                type="checkbox"
                name="columns"
                value={k}
                label={k + (info.pk.includes(k) ? " · PK" : "")}
              />
            ))}
            {["GET", "POST", "PATCH", "DELETE"].map((m) => (
              <Field key={m} type="checkbox" name="methods" label={m} value={m} defaultChecked={m === "GET"} />
            ))}
            <Field name="publicRead" label={ar ? "قراءة عامة بمفتاح" : "Publishable read"} type="checkbox" />
            <button className="studio-button">{ar ? "إتاحة" : "Publish"}</button>
          </form>
        )}
        {data?.native.map((n) => (
          <div key={n.id} className="studio-row">
            <div>
              <code dir="ltr">
                /api/v1/native/{project.id}/{n.name}
              </code>
              <p>
                {n.data.methods.join(" · ")} | {n.data.columns.join(", ")}
              </p>
            </div>
            {n.data.methods.includes("GET") && (
              <button
                className="studio-button"
                onClick={() =>
                  perform(
                    async () => setPreview(await request("/api/v1/native/" + project.id + "/" + n.name + "?limit=5")),
                    false,
                  )
                }
              >
                {ar ? "معاينة" : "Preview"}
              </button>
            )}
            <Remove ar={ar} onClick={() => remove(n.id, "", endpoint(project, "native"))} />
          </div>
        ))}
      </Block>
      {preview != null && <Output value={preview} />}
      <Block title={ar ? "سجل تغييرات المخطط" : "Schema history"}>
        {data?.history.map((h) => (
          <details key={h.id}>
            <summary className="cursor-pointer text-sm">
              {date(h.createdAt)} · {h.action} · {h.target}
            </summary>
            <Output value={h.details} />
          </details>
        ))}
      </Block>
    </div>
  );
}
