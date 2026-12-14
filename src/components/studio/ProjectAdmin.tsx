"use client";
import { useState } from "react";
import { Block, Field, PickList, Output, Remove, endpoint, date, usePanel, values, type Props } from "./controls";
import type { Project } from "@/types";
import { Modal } from "../Modal";
const roles = ["VIEWER", "EDITOR", "ADMIN"];
const environments = ["development", "staging", "production"];
type TeamData = {
  members: { userId: string; role: string; allowedTables?: string; user: { name: string; email: string } }[];
  invites: { id: string; email: string; role: string; expiresAt: string }[];
};
export function Team({ project, ar }: Props) {
  const { data, status, busy, post, perform, remove } = usePanel<TeamData>(endpoint(project, "team"), ar);
  const owner = project.projectRole === "OWNER";
  return (
    <Block
      title={ar ? "أعضاء المشروع" : "Project team"}
      description={
        ar
          ? "تصل الدعوة إلى الحساب المطابق للبريد، وتنتهي خلال سبعة أيام. يحدد الدور الحد الأعلى للصلاحيات داخل المشروع."
          : "Invitations expire in seven days. Project roles cap platform permissions."
      }
    >
      {owner && (
        <form
          className="studio-form"
          onSubmit={(e) => {
            const fields = values(e);
            void perform(async () => {
              const out = await post<{ sent: boolean }>(fields);
              return out.sent
                ? ar
                  ? "أُرسلت الدعوة بالبريد"
                  : "Invitation sent"
                : ar
                  ? "الدعوة متاحة في الحساب. لم يُرسل بريد."
                  : "Invitation available in the account. Email was not sent.";
            });
          }}
        >
          <Field label={ar ? "البريد الإلكتروني" : "Email"} type="email" name="email" required />
          <PickList label={ar ? "الدور" : "Role"} name="role" options={roles} />
          <button className="studio-button" disabled={busy}>
            {ar ? "دعوة" : "Invite"}
          </button>
        </form>
      )}
      {status}
      {data?.members.map((m) => (
        <div key={m.userId} className="studio-row">
          <div className="flex-1">
            <b>{m.user.name}</b>
            <p className="text-zinc-400">{m.user.email}</p>
          </div>
          {owner && m.role !== "OWNER" ? (
            <>
              <select
                className="studio-input"
                aria-label={m.user.name}
                value={m.role}
                disabled={busy}
                onChange={(e) =>
                  perform(() =>
                    post({
                      action: "role",
                      id: m.userId,
                      role: e.target.value,
                      allowedTables: m.allowedTables ? JSON.parse(m.allowedTables) : null,
                    }),
                  )
                }
              >
                {roles.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
              {m.role !== "ADMIN" && (
                <details>
                  <summary className="cursor-pointer">
                    {ar ? "نطاق الجداول" : "Table access"} · {m.allowedTables ?? (ar ? "الكل" : "All")}
                  </summary>
                  <form
                    className="studio-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const allowedTables = new FormData(e.currentTarget).getAll("tables");
                      void perform(() => post({ action: "role", id: m.userId, role: m.role, allowedTables }));
                    }}
                  >
                    <p className="text-xs w-full">
                      {ar
                        ? "اختيار جداول يقصر العضوية عليها. أزل الاختيارات لإتاحة الكل."
                        : "Selecting tables limits membership to them. Clear all to restore full role access."}
                    </p>
                    {project.tables?.map((t) => (
                      <Field
                        type="checkbox"
                        name="tables"
                        value={t.name}
                        key={t.id}
                        label={t.name}
                        defaultChecked={m.allowedTables ? JSON.parse(m.allowedTables).includes(t.name) : false}
                      />
                    ))}
                    <button className="studio-button">{ar ? "حفظ" : "Save"}</button>
                  </form>
                </details>
              )}
              <Remove ar={ar} onClick={() => remove(m.userId)} />
            </>
          ) : (
            m.role
          )}
        </div>
      ))}
      {data?.invites.map((i) => (
        <div key={i.id} className="studio-row">
          <span>
            {i.email} · {i.role}
          </span>
          <small>{date(i.expiresAt)}</small>
          {owner && <Remove ar={ar} onClick={() => remove(i.id, "&invite=1")} />}
        </div>
      ))}
    </Block>
  );
}
export function Lifecycle({ project, ar, refresh }: Props) {
  const { data, post, perform, status, busy } = usePanel<Project>(endpoint(project, "project"), ar);
  return (
    <Block
      title={ar ? "إدارة المشروع والبيئة" : "Project & environment"}
      description={
        ar
          ? "الإيقاف والأرشفة يوقفان الوصول إلى البيانات والمهام. لاستنساخ بيئة مستقلة استخدم الاستعادة."
          : "Pausing or archiving blocks data access and jobs. Restore a snapshot to create an isolated environment."
      }
    >
      {data && (
        <form
          className="studio-form"
          onSubmit={(e) => {
            const fields = values(e);
            if (fields.status !== "active" && !confirm(ar ? "إيقاف الوصول للمشروع؟" : "Suspend project access?"))
              return;
            void perform(async () => {
              await post(fields);
              refresh();
            });
          }}
        >
          <Field name="name" label={ar ? "الاسم" : "Name"} defaultValue={data.name} required />
          <Field name="organization" label={ar ? "المؤسسة" : "Organization"} defaultValue={data.organization?.name} />
          <Field name="description" label={ar ? "الوصف" : "Description"} defaultValue={data.description ?? ""} />
          <PickList
            name="environment"
            label={ar ? "البيئة" : "Environment"}
            value={data.environment}
            options={environments}
          />
          <PickList
            name="status"
            label={ar ? "الحالة" : "Status"}
            value={data.status}
            options={["active", "paused", "archived"]}
          />
          <button className="studio-button" disabled={busy}>
            {ar ? "حفظ" : "Save"}
          </button>
        </form>
      )}
      {status}
    </Block>
  );
}
type Snapshot = { id: string; createdAt: string; bytes: number };
export function Backups({ project, ar, refresh }: Props) {
  const { data, status, busy, post, perform, remove } = usePanel<Snapshot[]>(endpoint(project, "backups"), ar);
  const [chosen, setChosen] = useState("");
  const [output, setOutput] = useState<unknown>();
  const [restored, setRestored] = useState<{ project: Project; issuedKeys: { secret: string } }>();
  return (
    <Block
      title={ar ? "النسخ والاستعادة" : "Backups & recovery"}
      description={
        ar
          ? "نسخة مشفّرة من البيانات والصور والملفات وصفحات SQL. تُستعاد في مشروع خاص جديد بمفاتيح جديدة وحسابات تطبيق معطلة."
          : "Encrypted data, images, files and SQL pages. Restore into a new private project with fresh keys and disabled app users."
      }
    >
      <button className="studio-button" disabled={busy} onClick={() => perform(() => post({ action: "create" }))}>
        {ar ? "إنشاء نسخة الآن" : "Create snapshot"}
      </button>
      {status}
      {data && !data.length && <p className="text-zinc-400 text-sm">{ar ? "لا توجد نسخ بعد" : "No snapshots yet"}</p>}
      {data?.map((b) => (
        <div key={b.id} className="studio-row">
          <span className="flex-1">
            {date(b.createdAt)} · {(b.bytes / 1024).toFixed(1)} KB
          </span>
          <button
            className="studio-button"
            disabled={busy}
            onClick={() => perform(async () => setOutput(await post({ action: "verify", id: b.id })), false)}
          >
            {ar ? "تحقق" : "Verify"}
          </button>
          <button className="studio-button" onClick={() => setChosen(b.id)}>
            {ar ? "استعادة نسخة" : "Restore copy"}
          </button>
          <Remove ar={ar} onClick={() => remove(b.id)} />
        </div>
      ))}
      {!!output && <Output value={output} />}
      {chosen && (
        <Modal
          title={ar ? "استعادة في مشروع جديد" : "Restore into new project"}
          closeLabel={ar ? "إغلاق" : "Close"}
          onClose={() => {
            if (!busy) setChosen("");
          }}
        >
          <form
            className="studio-form"
            onSubmit={(e) => {
              const fields = values(e);
              void perform(async () => {
                setRestored(await post({ action: "restore", id: chosen, ...fields }));
                setChosen("");
                refresh();
              });
            }}
          >
            <Field
              label="Slug"
              name="slug"
              pattern="[a-z0-9][a-z0-9\-]*"
              defaultValue={project.slug + "-copy"}
              required
            />
            <PickList name="environment" label={ar ? "البيئة" : "Environment"} options={environments} />
            <button disabled={busy} className="studio-button">
              {ar ? "استعادة" : "Restore"}
            </button>
          </form>
          {status}
        </Modal>
      )}
      {restored && (
        <Modal
          title={ar ? "انسخ المفتاح السري الآن" : "Save the new secret now"}
          closeLabel={ar ? "إغلاق" : "Close"}
          onClose={() => setRestored(undefined)}
        >
          <Output value={restored.issuedKeys.secret} />
          <a href={"?project=" + restored.project.id + "#overview"} className="studio-button mt-4">
            {ar ? "فتح المشروع" : "Open project"}
          </a>
        </Modal>
      )}
    </Block>
  );
}
type AppsData = { enabled: boolean; users: { id: string; email: string; active: boolean; createdAt: string }[] };
export function AppAccounts({ project, ar }: Props) {
  const { data, status, post, perform } = usePanel<AppsData>(endpoint(project, "users"), ar);
  return (
    <Block
      title={ar ? "مستخدمو التطبيق" : "Application users"}
      description={
        ar
          ? "حسابات مستقلة عن فريق الإدارة. استخدم المفتاح العام للتسجيل والدخول ثم رمز الجلسة للملف الشخصي والخروج."
          : "Separate from workspace users. Use a publishable key for registration and login, then a Bearer token for the profile and logout."
      }
    >
      <Output value={"/api/v1/apps/" + project.id + "/{register,login,me,logout}"} />
      {data && (
        <button
          className="studio-button"
          onClick={() => perform(() => post({ action: "registration", enabled: !data.enabled }))}
        >
          {data.enabled ? (ar ? "إيقاف التسجيل" : "Close registration") : ar ? "فتح التسجيل" : "Open registration"}
        </button>
      )}
      {status}
      {data?.users.map((u) => (
        <div key={u.id} className="studio-row">
          {u.email}
          <span>{date(u.createdAt)}</span>
          <button className="studio-button" onClick={() => perform(() => post({ id: u.id, active: !u.active }))}>
            {u.active ? (ar ? "تعطيل" : "Disable") : ar ? "تفعيل" : "Enable"}
          </button>
        </div>
      ))}
    </Block>
  );
}
