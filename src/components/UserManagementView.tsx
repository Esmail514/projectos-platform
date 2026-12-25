"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Copy, KeyRound, Pencil, Trash2, UserPlus } from "lucide-react";
import { Modal } from "@/components/Modal";
import { ShimmerStatus, ShimmerTableRows } from "@/components/Shimmer";
import { translations, type Language } from "@/lib/i18n";
import type { Permission, User, UserRole } from "@/types";

interface Props {
  lang: Language;
  currentUser: User;
  onCurrentUserChanged: () => void;
}

type UserDialog = { kind: "create" } | { kind: "edit" | "delete" | "rotate"; user: User } | { kind: "key"; apiKey: string };
type Overrides = Partial<Record<Permission, boolean>>;

const roles: UserRole[] = ["VIEWER", "DEVELOPER", "ADMIN", "SUPER_ADMIN"];
const permissionLabels = {
  manage_users: "permManageUsers",
  create_project: "permCreateProject",
  delete_project: "permDeleteProject",
  manage_schema: "permManageSchema",
  write_records: "permWriteRecords",
  delete_records: "permDeleteRecords",
  execute_sql: "permExecuteSQL",
  manage_alerts: "permManageAlerts",
  view_monitoring: "permViewMonitoring",
} satisfies Record<Permission, keyof typeof translations.en>;
const permissions = Object.keys(permissionLabels) as Permission[];
const control = "mt-1 block min-h-11 w-full rounded-lg border border-cyber-border bg-cyber-card px-3 py-2 text-base text-white";
const secondary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-cyber-border px-3 py-2 text-sm font-semibold text-slate-200 hover:bg-cyber-card disabled:opacity-60";
const primary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-600 disabled:opacity-60";
const danger = "inline-flex min-h-11 items-center justify-center rounded-lg bg-rose-800 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60";
const inlineAction = "grid size-11 place-items-center rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white";

const messages = {
  ar: {
    loading: "جاري تحميل المستخدمين…", loadError: "تعذّر تحميل المستخدمين.", retry: "إعادة المحاولة", empty: "لا يوجد مستخدمون لعرضهم.",
    saved: "تم الحفظ.", removed: "تم حذف المستخدم.", saving: "جاري الحفظ…", failed: "تعذّر إكمال الطلب. تحقق من البيانات وحاول مرة أخرى.", forbidden: "صلاحيات حسابك لا تسمح بهذا الإجراء.",
    exists: "تعذّر الحفظ. قد يكون البريد الإلكتروني مستخدمًا أو البيانات غير صالحة.", inherit: "افتراضي الدور", allow: "سماح", deny: "منع", overrides: "تخصيص صلاحيات الدور",
    newPassword: "كلمة مرور جديدة (اختياري)", passwordHint: "تغيير كلمة المرور يُنهي الجلسات النشطة لهذا الحساب.",
    deleteHint: "سيؤدي حذف الحساب إلى إلغاء وصوله إلى المنصة.", rotateHint: "توليد مفتاح جديد يُبطل المفتاح الحالي فورًا.", keyHint: "انسخ المفتاح الآن واحفظه في مكان آمن. يُعرض المفتاح عند إصداره فقط.",
    copyFailed: "تعذّر النسخ. حدّد المفتاح وانسخه يدويًا.", done: "تم",
  },
  en: {
    loading: "Loading users…", loadError: "Could not load users.", retry: "Try again", empty: "There are no users to display.",
    saved: "Changes saved.", removed: "User deleted.", saving: "Saving…", failed: "Could not complete the request. Check the details and try again.", forbidden: "Your account cannot perform this action.",
    exists: "Could not save. The email might be in use or the details might be invalid.", inherit: "Role default", allow: "Allow", deny: "Deny", overrides: "Customize role permissions",
    newPassword: "New password (optional)", passwordHint: "Changing the password ends the active sessions for this account.",
    deleteHint: "Deleting this account revokes its access to the platform.", rotateHint: "Issuing a new key immediately invalidates the current one.", keyHint: "Copy this key now and store it securely. The key is shown when it is issued.",
    copyFailed: "Copy failed. Select the key and copy it manually.", done: "Done",
  },
};

export function UserManagementView({ lang, currentUser, onCurrentUserChanged }: Props) {
  const t = translations[lang];
  const copy = messages[lang];
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [dialog, setDialog] = useState<UserDialog | null>(null);
  const [role, setRole] = useState<UserRole>("VIEWER");
  const [overrides, setOverrides] = useState<Overrides>({});
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<keyof typeof messages.en | null>(null);
  const [notice, setNotice] = useState<"saved" | "removed" | null>(null);
  const [copyStatus, setCopyStatus] = useState<"copied" | "failed" | null>(null);
  const isSuperAdmin = currentUser.role === "SUPER_ADMIN";
  const editableRoles = isSuperAdmin ? roles : roles.slice(0, 2);
  const roleNames = { SUPER_ADMIN: t.superAdmin, ADMIN: t.admin, DEVELOPER: t.developer, VIEWER: t.viewer };

  const loadUsers = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setLoadError(false);
    try {
      const response = await fetch("/api/v1/users", { signal });
      if (!response.ok) throw new Error("User list failed");
      const data = await response.json();
      if (!signal?.aborted) setUsers(data.users);
    } catch {
      if (!signal?.aborted) setLoadError(true);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadUsers(controller.signal);
    return () => controller.abort();
  }, [loadUsers]);

  function canEdit(user: User) {
    return isSuperAdmin || (editableRoles.includes(user.role) && permissions.every((permission) => !user.permissions?.[permission] || currentUser.permissions?.[permission]));
  }

  function openUserDialog(next: UserDialog) {
    setFormError(null);
    setNotice(null);
    setCopyStatus(null);
    if (next.kind === "create" || next.kind === "edit") {
      setRole(next.kind === "edit" ? next.user.role : "VIEWER");
      setOverrides(next.kind === "edit" ? next.user.permissionOverrides ?? {} : {});
    }
    setDialog(next);
  }

  function changeOverride(permission: Permission, value: string) {
    setOverrides((previous) => {
      const next = { ...previous };
      if (value === "inherit") delete next[permission];
      else next[permission] = value === "allow";
      return next;
    });
  }

  async function saveUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dialog || dialog.kind === "key" || busy) return;
    const { kind } = dialog;
    const subject = "user" in dialog ? dialog.user : undefined;
    const form = new FormData(event.currentTarget);
    const password = form.get("password");
    const fields = { name: String(form.get("name") ?? "").trim(), role, permissions: role === "SUPER_ADMIN" ? null : overrides };
    const body = kind === "create" ? { ...fields, email: form.get("email"), password }
      : kind === "edit" ? { ...fields, isActive: form.get("isActive") === "on", password: password || undefined }
        : kind === "rotate" ? { resetApiKey: true } : undefined;
    setBusy(true);
    setFormError(null);
    try {
      const response = await fetch(subject ? `/api/v1/users/${encodeURIComponent(subject.id)}` : "/api/v1/users", {
        method: kind === "create" ? "POST" : kind === "delete" ? "DELETE" : "PATCH",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!response.ok) {
        setFormError(response.status === 403 ? "forbidden" : kind === "create" && (response.status === 400 || response.status === 409) ? "exists" : "failed");
        return;
      }
      const data = await response.json();
      setDialog(data.user?.apiKey ? { kind: "key", apiKey: data.user.apiKey } : null);
      setNotice(kind === "delete" ? "removed" : "saved");
      void loadUsers();
      if (kind === "edit" && subject?.id === currentUser.id) onCurrentUserChanged();
    } catch {
      setFormError("failed");
    } finally {
      setBusy(false);
    }
  }

  async function copyKey(apiKey: string) {
    try {
      await navigator.clipboard.writeText(apiKey);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("failed");
    }
  }

  function closeDialog() {
    if (!busy) setDialog(null);
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-white">{t.usersControl}</h1>
        <button type="button" className={primary} onClick={() => openUserDialog({ kind: "create" })}>
          <UserPlus className="size-4" aria-hidden="true" />{t.addUser}
        </button>
      </div>

      {notice && <p role="status" className="rounded-lg border border-emerald-400/30 bg-emerald-500/10 p-3 text-sm text-emerald-200">{copy[notice]}</p>}
      {loading && (
        <ShimmerStatus label={copy.loading}>
          <ShimmerTableRows columns={5} rows={4} />
        </ShimmerStatus>
      )}
      {loadError && <div className="flex flex-wrap items-center gap-3"><p role="alert" className="text-sm text-rose-200">{copy.loadError}</p><button type="button" className={secondary} onClick={() => void loadUsers()}>{copy.retry}</button></div>}
      {!loading && !loadError && users.length === 0 && <p className="rounded-xl border border-dashed border-cyber-border p-6 text-center text-slate-300">{copy.empty}</p>}

      {users.length > 0 && (
        <div role="region" aria-label={t.usersControl} tabIndex={0} className="overflow-x-auto rounded-xl border border-cyber-border bg-cyber-dark">
          <table className="w-full min-w-[36rem] text-start text-sm">
            <thead className="bg-cyber-card text-slate-200">
              <tr>{[t.name, t.email, t.role, t.status, t.actions].map((heading) => <th key={heading} scope="col" className="px-3 py-3 text-start font-semibold">{heading}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-cyber-border text-slate-200">
              {users.map((user) => {
                const editable = canEdit(user);
                return (
                  <tr key={user.id} className="hover:bg-cyber-card/50">
                    <th scope="row" className="max-w-48 break-words px-3 py-2 text-start font-medium text-white"><bdi>{user.name}</bdi></th>
                    <td className="max-w-52 break-all px-3 py-2"><bdi dir="ltr">{user.email}</bdi></td>
                    <td className="px-3 py-2">{roleNames[user.role] ?? user.role}</td>
                    <td className={`px-3 py-2 ${user.isActive ? "text-emerald-300" : "text-slate-300"}`}>{user.isActive ? t.active : t.inactive}</td>
                    <td className="px-2 py-2">
                      <div className="flex">
                        {editable && <button type="button" aria-label={`${t.edit} ${user.name}`} className={inlineAction} onClick={() => openUserDialog({ kind: "edit", user })}><Pencil className="size-4" aria-hidden="true" /></button>}
                        {(editable || user.id === currentUser.id) && <button type="button" aria-label={`${t.generateNewKey} · ${user.name}`} className={inlineAction} onClick={() => openUserDialog({ kind: "rotate", user })}><KeyRound className="size-4" aria-hidden="true" /></button>}
                        {editable && user.id !== currentUser.id && <button type="button" aria-label={`${t.deleteUser} · ${user.name}`} className={`${inlineAction} hover:text-rose-300`} onClick={() => openUserDialog({ kind: "delete", user })}><Trash2 className="size-4" aria-hidden="true" /></button>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {dialog && (
        <Modal
          title={dialog.kind === "create" ? t.addUser : dialog.kind === "edit" ? t.editUser : dialog.kind === "delete" ? t.deleteUser : dialog.kind === "rotate" ? t.generateNewKey : t.apiKey}
          description={dialog.kind === "key" ? copy.keyHint : undefined}
          closeLabel={t.cancel}
          onClose={closeDialog}
        >
          {dialog.kind === "key" ? (
            <div className="space-y-3">
              <input aria-label={t.apiKey} value={dialog.apiKey} readOnly dir="ltr" className={`${control} font-mono`} onFocus={(event) => event.currentTarget.select()} />
              {copyStatus && <p role={copyStatus === "failed" ? "alert" : "status"} className="text-sm text-slate-200">{copyStatus === "copied" ? t.copied : copy.copyFailed}</p>}
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" className={secondary} onClick={closeDialog}>{copy.done}</button>
                <button type="button" className={primary} onClick={() => void copyKey(dialog.apiKey)}><Copy className="size-4" aria-hidden="true" />{t.copy}</button>
              </div>
            </div>
          ) : (
            <form onSubmit={saveUser} className="space-y-4" aria-busy={busy}>
              {dialog.kind === "create" || dialog.kind === "edit" ? (
                <>
                  <label className="block text-sm font-medium">{t.name}<input name="name" autoComplete="name" required maxLength={160} defaultValue={dialog.kind === "edit" ? dialog.user.name : ""} className={control} /></label>
                  {dialog.kind === "create" && (
                    <>
                      <label className="block text-sm font-medium">{t.email}<input name="email" type="email" autoComplete="off" required maxLength={254} dir="ltr" className={control} /></label>
                      <label className="block text-sm font-medium">{t.password}
                        <input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={256} dir="ltr" className={control} />
                        <span className="mt-1 block text-xs font-normal text-slate-400">
                          {lang === "ar"
                            ? "12+ حرفاً (كبير، صغير، رقم، رمز) — لا تستخدم كلمات شائعة أو البريد."
                            : "12+ chars (upper, lower, digit, symbol) — no common phrases or email."}
                        </span>
                      </label>
                    </>
                  )}
                  {dialog.kind === "edit" && (
                    <label className="block text-sm font-medium">{copy.newPassword}
                      <input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={256} dir="ltr" className={control} />
                      <span className="mt-1 block text-xs font-normal text-slate-300">{copy.passwordHint}</span>
                    </label>
                  )}
                  <label className="block text-sm font-medium">{t.role}
                    <select className={control} value={role} onChange={(event) => setRole(event.target.value as UserRole)}>
                      {editableRoles.map((option) => <option key={option} value={option}>{roleNames[option]}</option>)}
                    </select>
                  </label>
                  {dialog.kind === "edit" && <label className="flex min-h-11 items-center gap-2 text-sm"><input className="size-4 accent-sky-500" name="isActive" type="checkbox" defaultChecked={dialog.user.isActive} />{t.active}</label>}
                  {role !== "SUPER_ADMIN" && (
                    <details className="rounded-lg border border-cyber-border bg-cyber-card/50 px-3">
                      <summary className="cursor-pointer py-3 text-sm font-semibold">{copy.overrides}</summary>
                      <div className="space-y-3 pb-3">
                        {permissions.map((permission) => (
                          <label key={permission} className="grid items-center gap-1 text-sm text-slate-200 sm:grid-cols-[1fr_9rem]">
                            {t[permissionLabels[permission]]}
                            <select className={control} value={overrides[permission] === undefined ? "inherit" : overrides[permission] ? "allow" : "deny"} onChange={(event) => changeOverride(permission, event.target.value)}>
                              <option value="inherit">{copy.inherit}</option><option value="allow" disabled={!isSuperAdmin && !currentUser.permissions?.[permission]}>{copy.allow}</option><option value="deny">{copy.deny}</option>
                            </select>
                          </label>
                        ))}
                      </div>
                    </details>
                  )}
                </>
              ) : "user" in dialog && (
                <div className="space-y-2 text-sm text-slate-300">
                  <p><bdi className="font-semibold text-white">{dialog.user.name}</bdi> · <bdi className="break-all" dir="ltr">{dialog.user.email}</bdi></p>
                  <p>{dialog.kind === "delete" ? copy.deleteHint : copy.rotateHint}</p>
                </div>
              )}
              {formError && <p role="alert" className="rounded-lg border border-rose-400/30 bg-rose-500/10 p-3 text-sm text-rose-200">{copy[formError]}</p>}
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" className={secondary} disabled={busy} onClick={closeDialog}>{t.cancel}</button>
                <button type="submit" disabled={busy} className={dialog.kind === "delete" ? danger : primary}>
                  {busy ? copy.saving : dialog.kind === "create" ? t.create : dialog.kind === "delete" ? t.delete : dialog.kind === "rotate" ? t.generateNewKey : t.save}
                </button>
              </div>
            </form>
          )}
        </Modal>
      )}
    </section>
  );
}
