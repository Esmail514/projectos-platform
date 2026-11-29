"use client";

import React, { useState, useEffect, useMemo } from "react";
import { Language, translations } from "@/lib/i18n";
import { authHeaders } from "@/lib/client-auth";
import { User, UserRole, Permission } from "@/types";
import {
  Users,
  UserPlus,
  Shield,
  Key,
  Check,
  Copy,
  Trash2,
  Edit3,
  AlertCircle,
  CheckCircle2,
  Search,
  RefreshCw,
  Eye,
  EyeOff,
  X,
  Database,
  Activity,
  FolderGit2,
  Sparkles,
  ChevronDown,
  UserCheck,
  UserX,
} from "lucide-react";

interface Props {
  lang: Language;
  currentUser: User | null;
}

// -------------------------------------------------------------
// Granular ABAC Permissions Definition
// -------------------------------------------------------------
export interface PermissionMeta {
  key: Permission;
  category: "admin" | "projects" | "data" | "monitoring";
  labelEn: string;
  labelAr: string;
  descEn: string;
  descAr: string;
}

const ALL_PERMISSIONS: PermissionMeta[] = [
  // Admin & Security
  {
    key: "manage_users",
    category: "admin",
    labelEn: "Manage Users & Permissions",
    labelAr: "إدارة المستخدمين والصلاحيات",
    descEn: "Invite users, edit roles, assign ABAC policies, and delete accounts",
    descAr: "دعوة المستخدمين، تعديل الأدوار، تعيين سياسات ABAC، وحذف الحسابات",
  },
  {
    key: "manage_alerts",
    category: "admin",
    labelEn: "Manage Alert Channels",
    labelAr: "إدارة قنوات التنبيهات",
    descEn: "Configure Telegram bot tokens, Discord webhooks, and threshold alerts",
    descAr: "تهيئة رموز بوت تيليجرام، روابط ديسكورد، وعتبات التنبيه للعتاد",
  },
  // Projects & Infrastructure
  {
    key: "create_project",
    category: "projects",
    labelEn: "Create New Projects",
    labelAr: "إنشاء مشاريع جديدة",
    descEn: "Provision new isolated project schemas and database namespaces",
    descAr: "إنشاء مساحات عمل جديدة ومخططات قواعد بيانات معزولة",
  },
  {
    key: "delete_project",
    category: "projects",
    labelEn: "Delete Projects",
    labelAr: "حذف المشاريع",
    descEn: "Permanently drop project databases, tables, and generated APIs",
    descAr: "حذف قواعد بيانات المشاريع والجداول والـ APIs بشكل نهائي",
  },
  // Database & Schema Engine
  {
    key: "manage_schema",
    category: "data",
    labelEn: "Manage Tables & Schema",
    labelAr: "تعديل الجداول وتصميم المخططات",
    descEn: "Create tables, alter column types, add indices, generate REST endpoints",
    descAr: "إنشاء الجداول، تعديل الأعمدة، إضافة الفهارس، وتوليد واجهات REST",
  },
  {
    key: "write_records",
    category: "data",
    labelEn: "Insert & Update Records",
    labelAr: "إضافة وتعديل السجلات",
    descEn: "Insert new rows and update existing data via DataGrid or REST API",
    descAr: "إدراج وتحديث الصفوف عبر شبكة البيانات أو واجهات البرمجة REST",
  },
  {
    key: "delete_records",
    category: "data",
    labelEn: "Delete Records",
    labelAr: "حذف السجلات",
    descEn: "Permanently delete rows from project tables via UI or REST API",
    descAr: "حذف السجلات من الجداول عبر واجهة المستخدم أو الـ API",
  },
  {
    key: "execute_sql",
    category: "data",
    labelEn: "Execute Raw SQL Queries",
    labelAr: "تنفيذ استعلامات SQL حرة",
    descEn: "Direct terminal access to execute raw SQL statements against databases",
    descAr: "الوصول المباشر للطرفية لتنفيذ استعلامات SQL حرة على قواعد البيانات",
  },
  // Observability & Telemetry
  {
    key: "view_monitoring",
    category: "monitoring",
    labelEn: "View Observability & Logs",
    labelAr: "عرض شاشات المراقبة والسجلات الحية",
    descEn: "Access 360° hardware metrics, server health vitals, and live system logs",
    descAr: "الوصول لمقاييس العتاد 360°، مؤشرات صحة الخادم، وتدفق السجلات الحية",
  },
];

// Role Default Permissions Matrix (ABAC baseline)
const ROLE_DEFAULTS: Record<UserRole, Record<Permission, boolean>> = {
  SUPER_ADMIN: {
    manage_users: true,
    create_project: true,
    delete_project: true,
    manage_schema: true,
    write_records: true,
    delete_records: true,
    execute_sql: true,
    manage_alerts: true,
    view_monitoring: true,
  },
  ADMIN: {
    manage_users: true,
    create_project: true,
    delete_project: true,
    manage_schema: true,
    write_records: true,
    delete_records: true,
    execute_sql: true,
    manage_alerts: true,
    view_monitoring: true,
  },
  DEVELOPER: {
    manage_users: false,
    create_project: true,
    delete_project: false,
    manage_schema: true,
    write_records: true,
    delete_records: true,
    execute_sql: true,
    manage_alerts: false,
    view_monitoring: true,
  },
  VIEWER: {
    manage_users: false,
    create_project: false,
    delete_project: false,
    manage_schema: false,
    write_records: false,
    delete_records: false,
    execute_sql: false,
    manage_alerts: false,
    view_monitoring: true,
  },
};

const CATEGORY_INFO = {
  admin: {
    titleEn: "Administration & Security",
    titleAr: "الإدارة والأمان",
    icon: Shield,
    color: "text-violet-400 bg-violet-500/10 border-violet-500/25",
  },
  projects: {
    titleEn: "Projects & Workspaces",
    titleAr: "المشاريع ومساحات العمل",
    icon: FolderGit2,
    color: "text-cyan-400 bg-cyan-500/10 border-cyan-500/25",
  },
  data: {
    titleEn: "Database & Schema Engine",
    titleAr: "محرك البيانات والمخططات",
    icon: Database,
    color: "text-emerald-400 bg-emerald-500/10 border-emerald-500/25",
  },
  monitoring: {
    titleEn: "Observability & Telemetry",
    titleAr: "المراقبة والقياسات الحية",
    icon: Activity,
    color: "text-amber-400 bg-amber-500/10 border-amber-500/25",
  },
};

// Deterministic Aurora Obsidian avatar gradient generator
function getAvatarColor(name: string) {
  const colors = [
    "from-indigo-500 to-violet-600 text-white",
    "from-cyan-500 to-indigo-600 text-white",
    "from-emerald-500 to-teal-600 text-white",
    "from-violet-500 to-purple-600 text-white",
    "from-amber-500 to-orange-600 text-white",
    "from-rose-500 to-pink-600 text-white",
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return colors[Math.abs(hash) % colors.length];
}

// Generate user initials
function getInitials(name: string): string {
  if (!name) return "U";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function UserManagementView({ lang, currentUser }: Props) {
  const t = translations[lang];
  const isRtl = lang === "ar";

  // Data & status state
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; ok: boolean } | null>(null);

  // Search & Filtering
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  // UI Modals state
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [deletingUser, setDeletingUser] = useState<User | null>(null);
  const [regenKeyUser, setRegenKeyUser] = useState<User | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Key visibility & copy state
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});

  // Form State: Add User
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [newRole, setNewRole] = useState<UserRole>("DEVELOPER");
  const [newIsActive, setNewIsActive] = useState(true);
  const [newPerms, setNewPerms] = useState<Record<Permission, boolean>>(ROLE_DEFAULTS.DEVELOPER);

  // Form State: Edit User
  const [editName, setEditName] = useState("");
  const [editRole, setEditRole] = useState<UserRole>("DEVELOPER");
  const [editIsActive, setEditIsActive] = useState(true);
  const [editPassword, setEditPassword] = useState("");
  const [showEditPassword, setShowEditPassword] = useState(false);
  const [editPerms, setEditPerms] = useState<Record<Permission, boolean>>(ROLE_DEFAULTS.DEVELOPER);
  const [resetApiKeyOnSave, setResetApiKeyOnSave] = useState(false);

  // Fetch Users
  const fetchUsers = async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const res = await fetch("/api/v1/users", { headers: authHeaders() });
      const json = await res.json();
      if (json.success && json.users) {
        setUsers(json.users);
      } else {
        setStatusMsg({
          text: json.error || (isRtl ? "تعذر تحميل المستخدمين" : "Failed to load users"),
          ok: false,
        });
      }
    } catch (err: any) {
      setStatusMsg({ text: err.message, ok: false });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  // Close open modals cleanly via Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) {
        if (deletingUser) {
          setDeletingUser(null);
          setModalError(null);
        } else if (regenKeyUser) {
          setRegenKeyUser(null);
          setModalError(null);
        } else if (editingUser) {
          setEditingUser(null);
          setModalError(null);
        } else if (showAddModal) {
          setShowAddModal(false);
          setModalError(null);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showAddModal, editingUser, deletingUser, regenKeyUser, submitting]);

  // Set defaults when opening edit modal
  useEffect(() => {
    if (editingUser) {
      setModalError(null);
      setEditName(editingUser.name);
      setEditRole(editingUser.role);
      setEditIsActive(editingUser.isActive);
      setEditPassword("");
      setShowEditPassword(false);
      setResetApiKeyOnSave(false);

      // Merge current permissions with role defaults
      const currentPerms: Record<string, any> = (editingUser.permissions as any) || {};
      const baseline = ROLE_DEFAULTS[editingUser.role] || ROLE_DEFAULTS.DEVELOPER;
      const merged: Record<Permission, boolean> = { ...baseline };
      ALL_PERMISSIONS.forEach((p) => {
        if (typeof currentPerms[p.key] === "boolean") {
          merged[p.key] = currentPerms[p.key];
        }
      });
      setEditPerms(merged);
    }
  }, [editingUser]);

  // Handle Role Change in Add Modal: Pre-fill permissions with role defaults
  const handleNewRoleChange = (role: UserRole) => {
    setNewRole(role);
    setNewPerms({ ...ROLE_DEFAULTS[role] });
  };

  // Handle Role Change in Edit Modal: Update permissions to role defaults
  const handleEditRoleChange = (role: UserRole) => {
    setEditRole(role);
    setEditPerms({ ...ROLE_DEFAULTS[role] });
  };

  // Generate strong random password
  const generateStrongPassword = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%&*";
    let pwd = "";
    for (let i = 0; i < 14; i++) {
      pwd += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return pwd;
  };

  // Filtered Users List
  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      const q = searchQuery.toLowerCase().trim();
      const matchQuery =
        !q ||
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q) ||
        (u.apiKey && u.apiKey.toLowerCase().includes(q));

      const matchRole = roleFilter === "ALL" || u.role === roleFilter;
      const matchStatus =
        statusFilter === "ALL" ||
        (statusFilter === "ACTIVE" && u.isActive) ||
        (statusFilter === "INACTIVE" && !u.isActive);

      return matchQuery && matchRole && matchStatus;
    });
  }, [users, searchQuery, roleFilter, statusFilter]);

  // Statistics
  const stats = useMemo(() => {
    const total = users.length;
    const active = users.filter((u) => u.isActive).length;
    const superAdmins = users.filter((u) => u.role === "SUPER_ADMIN").length;
    const devs = users.filter((u) => u.role === "DEVELOPER").length;
    const withApiKey = users.filter((u) => !!u.apiKey).length;
    return { total, active, superAdmins, devs, withApiKey };
  }, [users]);

  // Create User Handler
  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/users", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          email: newEmail.trim(),
          name: newName.trim(),
          password: newPassword,
          role: newRole,
          isActive: newIsActive,
          permissions: newPerms,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setShowAddModal(false);
        setModalError(null);
        setNewEmail("");
        setNewName("");
        setNewPassword("");
        fetchUsers();
        setStatusMsg({
          text: isRtl
            ? "تمت إضافة المستخدم بنجاح وتعيين صلاحيات ABAC!"
            : "User created successfully with ABAC permissions!",
          ok: true,
        });
        setTimeout(() => setStatusMsg(null), 4000);
      } else {
        setModalError(
          data.error || (isRtl ? "فشل إنشاء المستخدم" : "Failed to create user")
        );
      }
    } catch (err: any) {
      setModalError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  // Update User Handler
  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setModalError(null);
    setSubmitting(true);
    try {
      const payload: any = {
        name: editName.trim(),
        role: editRole,
        isActive: editIsActive,
        permissions: editPerms,
      };
      if (editPassword.trim()) {
        payload.password = editPassword.trim();
      }
      if (resetApiKeyOnSave) {
        payload.resetApiKey = true;
      }

      const res = await fetch(`/api/v1/users/${editingUser.id}`, {
        method: "PATCH",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setEditingUser(null);
        setModalError(null);
        fetchUsers();
        setStatusMsg({
          text: isRtl
            ? "تم تحديث المستخدم وصلاحيات ABAC بنجاح!"
            : "User and ABAC permissions updated successfully!",
          ok: true,
        });
        setTimeout(() => setStatusMsg(null), 4000);
      } else {
        setModalError(
          data.error || (isRtl ? "فشل تحديث المستخدم" : "Failed to update user")
        );
      }
    } catch (err: any) {
      setModalError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  // Quick Toggle User Active Status
  const handleToggleActive = async (user: User) => {
    if (user.id === currentUser?.id) {
      setStatusMsg({
        text: isRtl
          ? "لا يمكنك تعطيل حسابك النشط الحالي!"
          : "You cannot deactivate your own logged-in account!",
        ok: false,
      });
      setTimeout(() => setStatusMsg(null), 4000);
      return;
    }
    try {
      const res = await fetch(`/api/v1/users/${user.id}`, {
        method: "PATCH",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ isActive: !user.isActive }),
      });
      if (res.ok) {
        fetchUsers();
        setStatusMsg({
          text: isRtl
            ? `تم ${!user.isActive ? "تفعيل" : "تعطيل"} حساب ${user.name}`
            : `User account ${!user.isActive ? "activated" : "deactivated"} successfully`,
          ok: true,
        });
        setTimeout(() => setStatusMsg(null), 3000);
      } else {
        const data = await res.json().catch(() => ({}));
        setStatusMsg({
          text:
            data.error ||
            (isRtl ? "تعذر تحديث حالة الحساب" : "Failed to update account status"),
          ok: false,
        });
      }
    } catch (err: any) {
      setStatusMsg({ text: err.message, ok: false });
    }
  };

  // Confirmed Quick Regenerate API Key
  const confirmRegenerateKey = async () => {
    if (!regenKeyUser) return;
    setModalError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/v1/users/${regenKeyUser.id}`, {
        method: "PATCH",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ resetApiKey: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setRegenKeyUser(null);
        fetchUsers();
        setStatusMsg({
          text: isRtl ? "تم توليد مفتاح API جديد بنجاح!" : "New API key generated successfully!",
          ok: true,
        });
        setTimeout(() => setStatusMsg(null), 3000);
      } else {
        setModalError(
          data.error ||
            (isRtl ? "فشل إعادة توليد مفتاح API" : "Failed to regenerate API key")
        );
      }
    } catch (err: any) {
      setModalError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  // Delete User Handler
  const confirmDeleteUser = async () => {
    if (!deletingUser) return;
    if (deletingUser.id === currentUser?.id) {
      setDeletingUser(null);
      setModalError(null);
      setStatusMsg({ text: t.cannotDeleteSelf, ok: false });
      setTimeout(() => setStatusMsg(null), 4000);
      return;
    }

    setModalError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/v1/users/${deletingUser.id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setDeletingUser(null);
        setModalError(null);
        fetchUsers();
        setStatusMsg({
          text: isRtl ? "تم حذف المستخدم نهائياً من النظام." : "User deleted permanently.",
          ok: true,
        });
        setTimeout(() => setStatusMsg(null), 3000);
      } else {
        setModalError(
          data.error || (isRtl ? "فشل حذف المستخدم" : "Failed to delete user")
        );
      }
    } catch (err: any) {
      setModalError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  // Copy API Key Helper
  const copyApiKey = (key: string) => {
    navigator.clipboard.writeText(key);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  // Toggle reveal key
  const toggleRevealKey = (userId: string) => {
    setRevealedKeys((prev) => ({ ...prev, [userId]: !prev[userId] }));
  };

  // Role Badge Styling (Aurora Obsidian)
  const getRoleBadge = (role: UserRole) => {
    switch (role) {
      case "SUPER_ADMIN":
        return {
          bg: "bg-violet-500/10 text-violet-300 border-violet-500/25",
          dot: "bg-violet-400",
          label: isRtl ? "مدير أعلى" : "Super Admin",
        };
      case "ADMIN":
        return {
          bg: "bg-cyan-500/10 text-cyan-300 border-cyan-500/25",
          dot: "bg-cyan-400",
          label: isRtl ? "مدير نظام" : "Admin",
        };
      case "DEVELOPER":
        return {
          bg: "bg-indigo-500/10 text-indigo-300 border-indigo-500/25",
          dot: "bg-indigo-400",
          label: isRtl ? "مطور" : "Developer",
        };
      case "VIEWER":
      default:
        return {
          bg: "bg-white/[0.04] text-slate-300 border-white/[0.10]",
          dot: "bg-slate-400",
          label: isRtl ? "مشاهد" : "Viewer",
        };
    }
  };

  // Count active permissions for a user
  const countActivePermissions = (user: User) => {
    if (!user.permissions) {
      const baseline = ROLE_DEFAULTS[user.role] || {};
      return Object.values(baseline).filter(Boolean).length;
    }
    return Object.values(user.permissions).filter(Boolean).length;
  };

  // Reusable Aurora Obsidian Switch Control
  const renderToggleSwitch = (checked: boolean, disabled = false) => (
    <span
      aria-hidden="true"
      className={`inline-flex h-5 w-9 shrink-0 items-center rounded-full border p-0.5 transition-all duration-200 ${
        checked
          ? "bg-gradient-to-r from-cyan-500 to-indigo-500 border-cyan-300/60 shadow-[0_0_12px_-2px_rgba(34,211,238,0.6)]"
          : "bg-white/[0.1] border-white/[0.18]"
      } ${disabled ? "opacity-50" : ""}`}
    >
      <span
        className={`h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-all duration-200 ${
          checked ? "ms-4" : "ms-0"
        }`}
      />
    </span>
  );

  // Shared Categorized ABAC Permissions Matrix Renderer
  const renderPermissionsMatrix = (
    perms: Record<Permission, boolean>,
    setPerms: React.Dispatch<React.SetStateAction<Record<Permission, boolean>>>,
    roleForDefault: UserRole,
    titleEn: string,
    titleAr: string,
    descEn: string,
    descAr: string
  ) => (
    <div className="space-y-4 pt-4 border-t border-white/[0.06]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
            {isRtl ? titleAr : titleEn}
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {isRtl ? descAr : descEn}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              const allOn = {} as Record<Permission, boolean>;
              ALL_PERMISSIONS.forEach((p) => (allOn[p.key] = true));
              setPerms(allOn);
            }}
            className="text-[11px] font-medium text-slate-400 hover:text-indigo-300 rounded px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 transition-colors"
          >
            {isRtl ? "تحديد الكل" : "Select All"}
          </button>
          <span aria-hidden="true" className="text-slate-400">•</span>
          <button
            type="button"
            onClick={() => setPerms({ ...ROLE_DEFAULTS[roleForDefault] })}
            className="text-[11px] font-medium text-slate-400 hover:text-cyan-300 rounded px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 transition-colors"
          >
            {isRtl ? "افتراضي الدور" : "Role Default"}
          </button>
          <span aria-hidden="true" className="text-slate-400">•</span>
          <button
            type="button"
            onClick={() => {
              const allOff = {} as Record<Permission, boolean>;
              ALL_PERMISSIONS.forEach((p) => (allOff[p.key] = false));
              setPerms(allOff);
            }}
            className="text-[11px] font-medium text-slate-400 hover:text-rose-400 rounded px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 transition-colors"
          >
            {isRtl ? "إلغاء الكل" : "Clear All"}
          </button>
        </div>
      </div>

      {/* Categorized Permissions Grid */}
      <div className="space-y-3.5">
        {(["admin", "projects", "data", "monitoring"] as const).map((cat) => {
          const catInfo = CATEGORY_INFO[cat];
          const permsInCat = ALL_PERMISSIONS.filter((p) => p.category === cat);
          const CatIcon = catInfo.icon;

          return (
            <div
              key={cat}
              className="rounded-xl glass-well p-3.5 space-y-3"
            >
              <div className="flex items-center gap-2.5">
                <div
                  className={`flex h-6 w-6 items-center justify-center rounded-md border ${catInfo.color}`}
                >
                  <CatIcon className="h-3.5 w-3.5" />
                </div>
                <span className="text-xs font-semibold text-slate-100">
                  {isRtl ? catInfo.titleAr : catInfo.titleEn}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {permsInCat.map((p) => {
                  const isChecked = !!perms[p.key];
                  return (
                    <label
                      key={p.key}
                      className={`flex items-start justify-between gap-3 p-3 rounded-xl border cursor-pointer focus-within:ring-2 focus-within:ring-cyan-400/70 transition-all ${
                        isChecked
                          ? "bg-cyan-500/[0.12] border-cyan-400/45 text-white shadow-[0_0_16px_-6px_rgba(34,211,238,0.35)]"
                          : "bg-white/[0.04] border-white/[0.1] text-slate-300 hover:bg-white/[0.09] hover:border-white/[0.2]"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => setPerms({ ...perms, [p.key]: e.target.checked })}
                        className="sr-only"
                      />
                      <div className="text-start min-w-0">
                        <span
                          className={`text-xs font-medium block ${
                            isChecked ? "text-white" : "text-slate-200"
                          }`}
                        >
                          {isRtl ? p.labelAr : p.labelEn}
                        </span>
                        <span className="text-[10px] text-slate-400 block leading-snug mt-0.5">
                          {isRtl ? p.descAr : p.descEn}
                        </span>
                      </div>
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 inline-flex h-4 w-7 shrink-0 items-center rounded-full border p-0.5 transition-all duration-200 ${
                          isChecked
                            ? "bg-gradient-to-r from-cyan-500 to-indigo-500 border-cyan-300/60"
                            : "bg-white/[0.1] border-white/[0.18]"
                        }`}
                      >
                        <span
                          className={`h-2.5 w-2.5 rounded-full bg-white transition-all duration-200 ${
                            isChecked ? "ms-3" : "ms-0"
                          }`}
                        />
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="space-y-6" dir={isRtl ? "rtl" : "ltr"}>
      {/* ------------------------------------------------------------- */}
      {/* 1. Architectural Top Header Banner                            */}
      {/* ------------------------------------------------------------- */}
      <div className="rounded-2xl glass-card border-gradient p-6 relative overflow-hidden">
        {/* Top Prism Hairline & Dot-Matrix Backdrop */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px] opacity-90"
          style={{
            background:
              "linear-gradient(90deg, rgba(139,92,246,0.2) 0%, rgba(99,102,241,0.85) 35%, rgba(34,211,238,0.85) 65%, rgba(139,92,246,0.2) 100%)",
          }}
        />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.06)_1px,transparent_1px)] [background-size:20px_20px] [mask-image:linear-gradient(to_bottom,#000_20%,transparent_100%)] opacity-45" />
        <div className="absolute top-0 end-0 -mt-10 -me-10 h-52 w-52 rounded-full bg-indigo-500/12 blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 start-0 -mb-12 -ms-12 h-40 w-40 rounded-full bg-cyan-500/8 blur-3xl pointer-events-none" />

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative z-10">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500/25 via-violet-500/15 to-cyan-500/20 border border-indigo-400/35 text-cyan-300 shadow-[0_0_24px_-4px_rgba(99,102,241,0.45),inset_0_1px_0_0_rgba(255,255,255,0.14)]">
              <Users className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center flex-wrap gap-3">
                <h1 className="text-xl font-extrabold font-sans tracking-tight text-white">
                  {isRtl ? "إدارة المستخدمين والمصادقة" : "Auth & Users Management"}
                </h1>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-mono tabular-nums font-bold glass-pill text-cyan-200 border-cyan-400/35">
                  {stats.total} {isRtl ? "مستخدمين" : "users"}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-slate-300 leading-relaxed max-w-2xl">
                {isRtl
                  ? "نظام الصلاحيات المتقدم (ABAC) لإدارة المستخدمين والمصادقة، التحكم الدقيق بالوصول، مفاتيح API الآمنة، والأدوار الإدارية."
                  : "Enterprise RBAC authentication and user directory with fine-grained Attribute-Based Access Control (ABAC), project API keys, and tiered roles."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => fetchUsers(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-2 rounded-xl glass-well px-3.5 py-2 text-xs font-medium text-slate-100 hover:text-white hover:bg-white/[0.12] hover:border-cyan-400/40 transition-all focus:outline-none focus:ring-2 focus:ring-cyan-400/50 focus-visible:ring-cyan-400/70 disabled:opacity-50"
              title={isRtl ? "تحديث القائمة" : "Refresh list"}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin text-cyan-400" : ""}`}
              />
              <span>{isRtl ? "تحديث" : "Refresh"}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setModalError(null);
                setNewName("");
                setNewEmail("");
                setNewPassword(generateStrongPassword());
                setNewRole("DEVELOPER");
                setNewIsActive(true);
                setNewPerms(ROLE_DEFAULTS.DEVELOPER);
                setShowAddModal(true);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500/90 to-indigo-500/90 hover:from-cyan-400 hover:to-indigo-400 border border-cyan-300/35 px-4 py-2 text-xs font-semibold text-white shadow-[0_0_24px_-4px_rgba(34,211,238,0.45)] transition-all focus:outline-none focus:ring-2 focus:ring-cyan-400/50 focus-visible:ring-cyan-300/80"
            >
              <UserPlus className="h-4 w-4" />
              <span>{isRtl ? "إضافة مستخدم جديد" : "Add User"}</span>
            </button>
          </div>
        </div>

        {/* 4 Quick Stat Indicators */}
        <div className="mt-6 pt-5 border-t border-white/[0.06] grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs relative z-10">
          <div className="flex items-center gap-3 p-3 rounded-xl glass-well">
            <div className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.7)]" />
            <div>
              <span className="text-slate-400 block text-[11px]">
                {isRtl ? "الحسابات النشطة" : "Active Users"}
              </span>
              <span className="font-mono tabular-nums font-bold text-white text-sm">
                {stats.active} / {stats.total}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 p-3 rounded-xl glass-well">
            <div className="h-2.5 w-2.5 rounded-full bg-violet-400 shadow-[0_0_10px_rgba(167,139,250,0.7)]" />
            <div>
              <span className="text-slate-400 block text-[11px]">
                {isRtl ? "المدراء الأعلى" : "Super Admins"}
              </span>
              <span className="font-mono tabular-nums font-bold text-white text-sm">
                {stats.superAdmins}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 p-3 rounded-xl glass-well">
            <div className="h-2.5 w-2.5 rounded-full bg-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.7)]" />
            <div>
              <span className="text-slate-400 block text-[11px]">
                {isRtl ? "المطورون" : "Developers"}
              </span>
              <span className="font-mono tabular-nums font-bold text-white text-sm">
                {stats.devs}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 p-3 rounded-xl glass-well">
            <div className="h-2.5 w-2.5 rounded-full bg-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.7)]" />
            <div>
              <span className="text-slate-400 block text-[11px]">
                {isRtl ? "مفاتيح API الصادرة" : "API Keys Issued"}
              </span>
              <span className="font-mono tabular-nums font-bold text-white text-sm">
                {stats.withApiKey}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 2. Toast / Status Notification                                */}
      {/* ------------------------------------------------------------- */}
      {statusMsg && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl p-3.5 text-xs transition-all backdrop-blur-md ${
            statusMsg.ok
              ? "bg-emerald-500/10 text-emerald-300 border border-emerald-500/25"
              : "bg-rose-500/10 text-rose-300 border border-rose-500/25"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {statusMsg.ok ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
            )}
            <span className="font-medium">{statusMsg.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            aria-label={isRtl ? "إغلاق التنبيه" : "Dismiss notification"}
            className="text-slate-400 hover:text-white p-1 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 transition-colors"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 3. Search & Filters Toolbar                                   */}
      {/* ------------------------------------------------------------- */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-4 rounded-xl glass-card">
        {/* Search Input */}
        <div className="relative flex-1">
          <Search className="absolute top-1/2 -translate-y-1/2 start-3.5 h-4 w-4 text-slate-400 pointer-events-none" />
          <input
            type="text"
            aria-label={isRtl ? "البحث في المستخدمين" : "Search users"}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              isRtl
                ? "البحث بالاسم، البريد الإلكتروني، أو مفتاح الـ API..."
                : "Search users by name, email, or API key..."
            }
            className="w-full rounded-xl border border-white/[0.14] bg-white/[0.06] backdrop-blur-md ps-10 pe-9 py-2 text-xs text-slate-100 placeholder-slate-400 focus:border-indigo-500/70 focus:ring-2 focus:ring-indigo-500/20 focus-visible:ring-cyan-400/70 focus:outline-none transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label={isRtl ? "مسح البحث" : "Clear search"}
              className="absolute top-1/2 -translate-y-1/2 end-3 text-slate-400 hover:text-white p-0.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Filter Dropdowns */}
        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Role Filter */}
          <div className="relative">
            <select
              aria-label={isRtl ? "تصفية حسب الدور" : "Filter by role"}
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="rounded-xl border border-white/[0.14] bg-white/[0.06] backdrop-blur-md px-3 py-2 text-xs text-slate-200 focus:border-indigo-500/70 focus:ring-2 focus:ring-indigo-500/20 focus-visible:ring-cyan-400/70 focus:outline-none cursor-pointer pe-8 appearance-none transition-all"
            >
              <option value="ALL" className="bg-slate-950 text-white">{isRtl ? "جميع الأدوار" : "All Roles"}</option>
              <option value="SUPER_ADMIN" className="bg-slate-950 text-white">
                {isRtl ? "مدير أعلى (Super Admin)" : "Super Admin"}
              </option>
              <option value="ADMIN" className="bg-slate-950 text-white">{isRtl ? "مدير (Admin)" : "Admin"}</option>
              <option value="DEVELOPER" className="bg-slate-950 text-white">{isRtl ? "مطور (Developer)" : "Developer"}</option>
              <option value="VIEWER" className="bg-slate-950 text-white">{isRtl ? "مشاهد (Viewer)" : "Viewer"}</option>
            </select>
            <ChevronDown className="absolute top-1/2 -translate-y-1/2 end-2.5 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
          </div>

          {/* Status Filter */}
          <div className="relative">
            <select
              aria-label={isRtl ? "تصفية حسب الحالة" : "Filter by status"}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-white/[0.14] bg-white/[0.06] backdrop-blur-md px-3 py-2 text-xs text-slate-200 focus:border-indigo-500/70 focus:ring-2 focus:ring-indigo-500/20 focus-visible:ring-cyan-400/70 focus:outline-none cursor-pointer pe-8 appearance-none transition-all"
            >
              <option value="ALL" className="bg-slate-950 text-white">{isRtl ? "جميع الحالات" : "All Statuses"}</option>
              <option value="ACTIVE" className="bg-slate-950 text-white">{isRtl ? "نشط فقط" : "Active"}</option>
              <option value="INACTIVE" className="bg-slate-950 text-white">{isRtl ? "معطل فقط" : "Inactive"}</option>
            </select>
            <ChevronDown className="absolute top-1/2 -translate-y-1/2 end-2.5 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
          </div>

          {/* Reset Filters */}
          {(searchQuery || roleFilter !== "ALL" || statusFilter !== "ALL") && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setRoleFilter("ALL");
                setStatusFilter("ALL");
              }}
              className="rounded-xl px-3 py-2 text-xs text-slate-300 hover:text-white hover:bg-white/[0.1] border border-transparent hover:border-white/[0.14] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 transition-all"
            >
              {isRtl ? "إعادة تعيين" : "Reset"}
            </button>
          )}
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 4. Users Table                                                */}
      {/* ------------------------------------------------------------- */}
      <div className="overflow-hidden glass-card">
        <div className="overflow-x-auto">
          <table className="w-full text-start text-xs border-collapse">
            <thead>
              <tr className="border-b border-white/[0.1] bg-white/[0.06] text-slate-300 font-mono font-semibold uppercase text-[11px] tracking-wider">
                <th className="px-5 py-3.5 text-start">{isRtl ? "المستخدم" : "User"}</th>
                <th className="px-4 py-3.5 text-start">
                  {isRtl ? "الدور والصلاحية" : "Role"}
                </th>
                <th className="px-4 py-3.5 text-start">
                  {isRtl ? "حالة الحساب" : "Status"}
                </th>
                <th className="px-4 py-3.5 text-start">
                  {isRtl ? "مفتاح API الخاص" : "API Key"}
                </th>
                <th className="px-4 py-3.5 text-start">
                  {isRtl ? "صلاحيات ABAC" : "Permissions"}
                </th>
                <th className="px-5 py-3.5 text-end">
                  {isRtl ? "الإجراءات" : "Actions"}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] text-slate-200">
              {loading && users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-slate-400">
                    <RefreshCw className="h-6 w-6 animate-spin mx-auto text-indigo-400 mb-2" />
                    <span>
                      {isRtl ? "جاري تحميل المستخدمين..." : "Loading users directory..."}
                    </span>
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-slate-400">
                    <div className="max-w-xs mx-auto space-y-2">
                      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl glass-well">
                        <Users className="h-5 w-5 text-slate-400" />
                      </div>
                      <p className="font-medium text-slate-200">
                        {isRtl ? "لم يتم العثور على أي مستخدمين" : "No users found"}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {isRtl
                          ? "جرّب تغيير عبارة البحث أو الفلاتر المختارة."
                          : "Try adjusting your search query or role/status filters."}
                      </p>
                      {(searchQuery || roleFilter !== "ALL" || statusFilter !== "ALL") && (
                        <button
                          onClick={() => {
                            setSearchQuery("");
                            setRoleFilter("ALL");
                            setStatusFilter("ALL");
                          }}
                          className="mt-2 text-xs text-indigo-400 hover:text-cyan-300 hover:underline transition-colors"
                        >
                          {isRtl ? "مسح الفلاتر" : "Clear filters"}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => {
                  const roleBadge = getRoleBadge(u.role);
                  const isCurrent = u.id === currentUser?.id;
                  const isKeyRevealed = !!revealedKeys[u.id];
                  const activePermsCount = countActivePermissions(u);

                  return (
                    <tr
                      key={u.id}
                      className="hover:bg-white/[0.07] transition-colors group"
                    >
                      {/* User Column (Avatar Initials + Name + Email) */}
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${getAvatarColor(
                              u.name
                            )} font-bold text-xs shadow-sm ring-1 ring-white/10`}
                          >
                            {getInitials(u.name)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-white truncate">
                                {u.name}
                              </span>
                              {isCurrent && (
                                <span className="rounded-md bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-medium text-indigo-300 border border-indigo-500/30">
                                  {isRtl ? "حسابك" : "You"}
                                </span>
                              )}
                            </div>
                            <span
                              className="text-[11px] font-mono text-slate-400 block truncate"
                              dir="ltr"
                            >
                              {u.email}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Role Badge */}
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium border ${roleBadge.bg}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${roleBadge.dot}`} />
                          {roleBadge.label}
                        </span>
                      </td>

                      {/* Active/Inactive Status Pill */}
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleToggleActive(u)}
                          disabled={isCurrent}
                          aria-label={
                            isCurrent
                              ? isRtl
                                ? "لا يمكنك تغيير حالة حسابك الحالي"
                                : "You cannot toggle your own active status"
                              : isRtl
                              ? `تغيير حالة حساب ${u.name}`
                              : `Toggle active status for ${u.name}`
                          }
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 ${
                            u.isActive
                              ? "bg-emerald-500/15 text-emerald-300 border-emerald-400/35 hover:bg-emerald-500/25"
                              : "glass-well text-slate-300 hover:bg-white/[0.12]"
                          } ${isCurrent ? "cursor-default opacity-80" : "cursor-pointer"}`}
                          title={
                            isCurrent
                              ? isRtl
                                ? "لا يمكنك تغيير حالة حسابك الحالي"
                                : "You cannot toggle your own active status"
                              : isRtl
                              ? "انقر لتغيير الحالة"
                              : "Click to toggle active state"
                          }
                        >
                          {u.isActive ? (
                            <>
                              <span className="relative flex h-2 w-2">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60" />
                                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                              </span>
                              <span>{isRtl ? "نشط" : "Active"}</span>
                            </>
                          ) : (
                            <>
                              <span className="h-2 w-2 rounded-full bg-slate-400" />
                              <span>{isRtl ? "معطل" : "Inactive"}</span>
                            </>
                          )}
                        </button>
                      </td>

                      {/* API Key Preview */}
                      <td className="px-4 py-3.5">
                        {u.apiKey ? (
                          <div className="flex items-center gap-1.5 max-w-[220px]">
                            <div
                              className="font-mono tabular-nums text-[11px] glass-well px-2.5 py-1 rounded-lg text-slate-200 truncate select-all flex-1"
                              dir="ltr"
                            >
                              {isKeyRevealed
                                ? u.apiKey
                                : `${u.apiKey.slice(0, 6)}••••••••${u.apiKey.slice(-4)}`}
                            </div>
                            <button
                              type="button"
                              onClick={() => toggleRevealKey(u.id)}
                              aria-label={
                                isKeyRevealed
                                  ? isRtl
                                    ? `إخفاء مفتاح API للمستخدم ${u.name}`
                                    : `Mask API key for ${u.name}`
                                  : isRtl
                                  ? `إظهار مفتاح API للمستخدم ${u.name}`
                                  : `Reveal API key for ${u.name}`
                              }
                              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.1] border border-transparent hover:border-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 transition-all"
                              title={
                                isKeyRevealed
                                  ? isRtl
                                    ? "إخفاء"
                                    : "Mask"
                                  : isRtl
                                  ? "إظهار"
                                  : "Reveal"
                              }
                            >
                              {isKeyRevealed ? (
                                <EyeOff className="h-3.5 w-3.5" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => copyApiKey(u.apiKey!)}
                              aria-label={
                                isRtl
                                  ? `نسخ مفتاح API للمستخدم ${u.name}`
                                  : `Copy API key for ${u.name}`
                              }
                              className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-white/[0.1] border border-transparent hover:border-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 transition-all"
                              title={isRtl ? "نسخ المفتاح" : "Copy key"}
                            >
                              {copiedKey === u.apiKey ? (
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setModalError(null);
                              setRegenKeyUser(u);
                            }}
                            className="inline-flex items-center gap-1.5 text-[11px] text-indigo-400 hover:text-cyan-300 hover:underline rounded px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 transition-colors"
                          >
                            <Sparkles className="h-3 w-3" />
                            <span>{isRtl ? "توليد مفتاح" : "Generate key"}</span>
                          </button>
                        )}
                      </td>

                      {/* Granular Permissions Count / Summary */}
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2.5 py-0.5 rounded-md text-[11px] font-mono tabular-nums border ${
                              activePermsCount === ALL_PERMISSIONS.length
                                ? "bg-violet-500/10 text-violet-300 border-violet-500/25"
                                : activePermsCount > 4
                                ? "bg-indigo-500/10 text-indigo-300 border-indigo-500/25"
                                : "glass-well text-slate-300"
                            }`}
                          >
                            {activePermsCount}/{ALL_PERMISSIONS.length}{" "}
                            {isRtl ? "صلاحيات" : "perms"}
                          </span>
                        </div>
                      </td>

                      {/* Action Buttons */}
                      <td className="px-5 py-3.5 text-end whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {/* Edit User & Permissions */}
                          <button
                            type="button"
                            onClick={() => {
                              setModalError(null);
                              setEditingUser(u);
                            }}
                            aria-label={
                              isRtl
                                ? `تعديل ${u.name} وصلاحياته`
                                : `Edit permissions and user ${u.name}`
                            }
                            className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-300 hover:bg-white/[0.1] transition-all border border-transparent hover:border-indigo-400/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70"
                            title={
                              isRtl
                                ? "تعديل المستخدم والصلاحيات"
                                : "Edit permissions & user"
                            }
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>

                          {/* Regenerate Key */}
                          <button
                            type="button"
                            onClick={() => {
                              setModalError(null);
                              setRegenKeyUser(u);
                            }}
                            aria-label={
                              isRtl
                                ? `إعادة توليد مفتاح API للمستخدم ${u.name}`
                                : `Regenerate API key for ${u.name}`
                            }
                            className="p-1.5 rounded-lg text-slate-400 hover:text-amber-300 hover:bg-amber-500/10 transition-all border border-transparent hover:border-amber-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70"
                            title={isRtl ? "إعادة توليد مفتاح API" : "Regenerate API key"}
                          >
                            <Key className="h-4 w-4" />
                          </button>

                          {/* Delete User */}
                          {!isCurrent && (
                            <button
                              type="button"
                              onClick={() => {
                                setModalError(null);
                                setDeletingUser(u);
                              }}
                              aria-label={isRtl ? `حذف ${u.name}` : `Delete ${u.name}`}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-all border border-transparent hover:border-rose-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/70"
                              title={isRtl ? "حذف المستخدم" : "Delete user"}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer info bar */}
        <div className="flex items-center justify-between border-t border-white/[0.1] px-5 py-3 text-xs text-slate-300 bg-white/[0.04] backdrop-blur-md">
          <span className="tabular-nums">
            {isRtl
              ? `عرض ${filteredUsers.length} من أصل ${users.length} مستخدمين مسجلين`
              : `Showing ${filteredUsers.length} of ${users.length} registered users`}
          </span>
          <span className="font-mono text-[11px] text-slate-400">
            ProjectOS • Enterprise RBAC & ABAC Engine
          </span>
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 5. MODAL 1: Add New User Modal                                */}
      {/* ------------------------------------------------------------- */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-md p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-user-modal-title"
        >
          <div
            className="w-full max-w-2xl max-h-[92vh] flex flex-col glass-modal border-gradient overflow-hidden animate-in fade-in zoom-in-95 duration-150"
            dir={isRtl ? "rtl" : "ltr"}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-white/[0.1] px-6 py-4 bg-white/[0.04] backdrop-blur-md">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500/25 to-indigo-500/20 border border-cyan-400/35 text-cyan-200">
                  <UserPlus className="h-5 w-5" />
                </div>
                <div>
                  <h2
                    id="add-user-modal-title"
                    className="text-base font-bold font-sans tracking-tight text-white"
                  >
                    {isRtl ? "إضافة مستخدم جديد" : "Add New User"}
                  </h2>
                  <p className="text-xs text-slate-300">
                    {isRtl
                      ? "إنشاء حساب مستخدم وتعيين الدور وصلاحيات الوصول المبنية على السمات (ABAC)"
                      : "Create user credentials and configure fine-grained ABAC policies"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label={isRtl ? "إغلاق" : "Close"}
                onClick={() => {
                  setShowAddModal(false);
                  setModalError(null);
                }}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleCreateUser} className="flex-1 overflow-y-auto p-6 space-y-6">
              {modalError && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-200"
                >
                  <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              {/* Credentials Section */}
              <div className="space-y-4">
                <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                  {isRtl ? "معلومات الحساب والمصادقة" : "Account Credentials"}
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Full Name */}
                  <div>
                    <label
                      htmlFor="add-user-name"
                      className="text-xs font-medium text-slate-300 block mb-1.5"
                    >
                      {isRtl ? "الاسم الكامل" : "Full Name"}{" "}
                      <span className="text-indigo-400">*</span>
                    </label>
                    <input
                      id="add-user-name"
                      type="text"
                      required
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder={isRtl ? "مثال: أحمد عبد الله" : "e.g. John Doe"}
                      className="w-full rounded-xl border border-white/[0.14] bg-white/[0.06] backdrop-blur-md px-3.5 py-2 text-xs text-white placeholder-slate-400 focus:border-indigo-500/70 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none transition-all"
                    />
                  </div>

                  {/* Email */}
                  <div>
                    <label
                      htmlFor="add-user-email"
                      className="text-xs font-medium text-slate-300 block mb-1.5"
                    >
                      {isRtl ? "البريد الإلكتروني" : "Email Address"}{" "}
                      <span className="text-indigo-400">*</span>
                    </label>
                    <input
                      id="add-user-email"
                      type="email"
                      required
                      dir="ltr"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      placeholder="user@example.com"
                      className="w-full rounded-xl border border-white/[0.14] bg-white/[0.06] backdrop-blur-md px-3.5 py-2 text-xs font-mono text-white placeholder-slate-400 focus:border-indigo-500/70 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none transition-all"
                    />
                  </div>
                </div>

                {/* Password with generator */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="add-user-password"
                      className="text-xs font-medium text-slate-300"
                    >
                      {isRtl ? "كلمة المرور" : "Initial Password"}{" "}
                      <span className="text-indigo-400">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setNewPassword(generateStrongPassword())}
                      className="inline-flex items-center gap-1 text-[11px] text-cyan-400 hover:text-cyan-300 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 rounded px-1 transition-colors"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>
                        {isRtl ? "توليد كلمة مرور قوية" : "Generate strong password"}
                      </span>
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="add-user-password"
                      type={showNewPassword ? "text" : "password"}
                      required
                      dir="ltr"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full rounded-xl border border-white/[0.14] bg-white/[0.06] backdrop-blur-md ps-3.5 pe-10 py-2 text-xs font-mono text-white focus:border-indigo-500/70 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      aria-label={
                        showNewPassword
                          ? isRtl
                            ? "إخفاء كلمة المرور"
                            : "Hide password"
                          : isRtl
                          ? "إظهار كلمة المرور"
                          : "Show password"
                      }
                      className="absolute top-1/2 -translate-y-1/2 end-3 text-slate-400 hover:text-white p-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 transition-colors"
                    >
                      {showNewPassword ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Active switch */}
                <div className="flex items-center justify-between p-3.5 rounded-xl glass-well">
                  <div className="flex items-center gap-3">
                    {newIsActive ? (
                      <UserCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                    ) : (
                      <UserX className="h-4 w-4 text-slate-400 shrink-0" />
                    )}
                    <div>
                      <span className="text-xs font-medium text-white block">
                        {isRtl ? "حالة الحساب فور الإنشاء" : "Account Active Status"}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {isRtl
                          ? "السماح للمستخدم بتسجيل الدخول واستدعاء الـ APIs فوراً"
                          : "Allow user to immediately sign in and execute APIs"}
                      </span>
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer rounded-full focus-within:ring-2 focus-within:ring-cyan-400/70">
                    <input
                      type="checkbox"
                      aria-label={
                        isRtl ? "تفعيل الحساب فور الإنشاء" : "Account Active Status"
                      }
                      checked={newIsActive}
                      onChange={(e) => setNewIsActive(e.target.checked)}
                      className="sr-only"
                    />
                    {renderToggleSwitch(newIsActive)}
                  </label>
                </div>
              </div>

              {/* Role Selector Cards */}
              <div className="space-y-3 pt-4 border-t border-white/[0.06]">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                    {isRtl ? "الدور الإداري الأساسي" : "Select Primary Role"}
                  </h3>
                  <span className="text-[11px] text-slate-400">
                    {isRtl
                      ? "يحدد الصلاحيات الافتراضية تلقائياً"
                      : "Applies role permission defaults"}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(["SUPER_ADMIN", "ADMIN", "DEVELOPER", "VIEWER"] as UserRole[]).map(
                    (r) => {
                      const badge = getRoleBadge(r);
                      const isSelected = newRole === r;

                      return (
                        <button
                          key={r}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => handleNewRoleChange(r)}
                          className={`text-start p-3.5 rounded-xl border cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 ${
                            isSelected
                              ? "border-cyan-400/55 bg-cyan-500/[0.12] shadow-[0_0_20px_-6px_rgba(34,211,238,0.4)]"
                              : "border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.09] hover:border-white/[0.2]"
                          }`}
                        >
                          <div className="flex items-center justify-between mb-2">
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-medium border ${badge.bg}`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${badge.dot}`}
                              />
                              {badge.label}
                            </span>
                            <span
                              aria-hidden="true"
                              className={`flex h-4 w-4 items-center justify-center rounded-full border transition-colors ${
                                isSelected
                                  ? "border-cyan-400 bg-cyan-500/20"
                                  : "border-white/25 bg-white/[0.04]"
                              }`}
                            >
                              {isSelected && (
                                <span className="h-2 w-2 rounded-full bg-cyan-300" />
                              )}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 leading-snug">
                            {r === "SUPER_ADMIN" &&
                              (isRtl
                                ? "صلاحيات مطلقة لإدارة المستخدمين، المشاريع، والأمان."
                                : "Unrestricted access across all schemas, users, and infrastructure.")}
                            {r === "ADMIN" &&
                              (isRtl
                                ? "إدارة المشاريع، الجداول، والتنبيهات مع صلاحيات متقدمة."
                                : "Manage projects, schemas, and alerting channels.")}
                            {r === "DEVELOPER" &&
                              (isRtl
                                ? "تصميم الجداول، كتابة واستعلام SQL، والتعامل مع السجلات."
                                : "Design tables, run direct SQL queries, and manage data rows.")}
                            {r === "VIEWER" &&
                              (isRtl
                                ? "صلاحيات قراءة فقط لمراقبة النظام والبيانات دون تعديل."
                                : "Read-only access for observing system health and logs.")}
                          </p>
                        </button>
                      );
                    }
                  )}
                </div>
              </div>

              {/* Granular ABAC Permissions Matrix */}
              {renderPermissionsMatrix(
                newPerms,
                setNewPerms,
                newRole,
                "Granular ABAC Permissions",
                "صلاحيات الوصول الدقيقة (Granular ABAC)",
                "Fine-tune individual permissions independently from the primary role",
                "يمكنك تخصيص وتجاوز أي صلاحية بشكل منفصل لهذا المستخدم"
              )}

              {/* Modal Actions */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddModal(false);
                    setModalError(null);
                  }}
                  className="rounded-xl glass-well px-4 py-2 text-xs font-medium text-slate-200 hover:text-white hover:bg-white/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 transition-colors"
                >
                  {isRtl ? "إلغاء" : "Cancel"}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-gradient-to-r from-cyan-500/90 to-indigo-500/90 hover:from-cyan-400 hover:to-indigo-400 border border-cyan-300/35 px-5 py-2 text-xs font-semibold text-white shadow-[0_0_20px_-4px_rgba(34,211,238,0.45)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/80 transition-all flex items-center gap-2 disabled:opacity-50"
                >
                  {submitting && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                  <span>{isRtl ? "إنشاء المستخدم" : "Create User"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 6. MODAL 2: Edit User Permissions Modal                       */}
      {/* ------------------------------------------------------------- */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-md p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-user-modal-title"
        >
          <div
            className="w-full max-w-2xl max-h-[92vh] flex flex-col glass-modal border-gradient overflow-hidden animate-in fade-in zoom-in-95 duration-150"
            dir={isRtl ? "rtl" : "ltr"}
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-white/[0.1] px-6 py-4 bg-white/[0.04] backdrop-blur-md">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${getAvatarColor(
                    editingUser.name
                  )} font-bold text-sm text-white shadow-sm ring-1 ring-white/10`}
                >
                  {getInitials(editingUser.name)}
                </div>
                <div>
                  <h2
                    id="edit-user-modal-title"
                    className="text-base font-bold font-sans tracking-tight text-white flex items-center gap-2"
                  >
                    <span>
                      {isRtl ? "تعديل صلاحيات المستخدم" : "Edit User & Permissions"}
                    </span>
                  </h2>
                  <p className="text-xs text-slate-400 font-mono" dir="ltr">
                    {editingUser.email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label={isRtl ? "إغلاق" : "Close"}
                onClick={() => {
                  setEditingUser(null);
                  setModalError(null);
                }}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Edit Form */}
            <form onSubmit={handleUpdateUser} className="flex-1 overflow-y-auto p-6 space-y-6">
              {modalError && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-200"
                >
                  <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              {/* Profile Details */}
              <div className="space-y-4">
                <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                  {isRtl ? "بيانات الحساب الأساسية" : "User Profile & Identity"}
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Name */}
                  <div>
                    <label
                      htmlFor="edit-user-name"
                      className="text-xs font-medium text-slate-300 block mb-1.5"
                    >
                      {isRtl ? "الاسم الكامل" : "Full Name"}
                    </label>
                    <input
                      id="edit-user-name"
                      type="text"
                      required
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full rounded-xl border border-white/[0.14] bg-white/[0.06] backdrop-blur-md px-3.5 py-2 text-xs text-white focus:border-indigo-500/70 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none transition-all"
                    />
                  </div>

                  {/* Role Selector */}
                  <div>
                    <label
                      htmlFor="edit-user-role"
                      className="text-xs font-medium text-slate-300 block mb-1.5"
                    >
                      {isRtl ? "الدور الإداري" : "Role"}
                    </label>
                    <div className="relative">
                      <select
                        id="edit-user-role"
                        aria-label={isRtl ? "الدور الإداري" : "Role"}
                        value={editRole}
                        onChange={(e) => handleEditRoleChange(e.target.value as UserRole)}
                        className="w-full rounded-xl border border-white/[0.14] bg-white/[0.06] backdrop-blur-md px-3.5 py-2 pe-9 text-xs text-white focus:border-indigo-500/70 focus:ring-2 focus:ring-indigo-500/20 focus-visible:ring-cyan-400/70 focus:outline-none transition-all cursor-pointer appearance-none"
                      >
                        <option value="SUPER_ADMIN" className="bg-slate-950 text-white">
                          {isRtl ? "مدير أعلى (Super Admin)" : "Super Admin"}
                        </option>
                        <option value="ADMIN" className="bg-slate-950 text-white">{isRtl ? "مدير (Admin)" : "Admin"}</option>
                        <option value="DEVELOPER" className="bg-slate-950 text-white">
                          {isRtl ? "مطور (Developer)" : "Developer"}
                        </option>
                        <option value="VIEWER" className="bg-slate-950 text-white">{isRtl ? "مشاهد (Viewer)" : "Viewer"}</option>
                      </select>
                      <ChevronDown className="absolute top-1/2 -translate-y-1/2 end-3 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
                    </div>
                  </div>
                </div>

                {/* Password Reset (Optional) */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="edit-user-password"
                      className="text-xs font-medium text-slate-300"
                    >
                      {isRtl
                        ? "تغيير كلمة المرور (اختياري)"
                        : "Change Password (optional)"}
                    </label>
                    <button
                      type="button"
                      onClick={() => setEditPassword(generateStrongPassword())}
                      className="inline-flex items-center gap-1 text-[11px] text-cyan-400 hover:text-cyan-300 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 rounded px-1 transition-colors"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>{isRtl ? "توليد كلمة مرور" : "Generate password"}</span>
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="edit-user-password"
                      type={showEditPassword ? "text" : "password"}
                      dir="ltr"
                      value={editPassword}
                      onChange={(e) => setEditPassword(e.target.value)}
                      placeholder={
                        isRtl
                          ? "اترك الحقل فارغاً للإبقاء على كلمة المرور الحالية"
                          : "Leave blank to keep current password"
                      }
                      className="w-full rounded-xl border border-white/[0.14] bg-white/[0.06] backdrop-blur-md ps-3.5 pe-10 py-2 text-xs font-mono text-white placeholder-slate-400 focus:border-indigo-500/70 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowEditPassword(!showEditPassword)}
                      aria-label={
                        showEditPassword
                          ? isRtl
                            ? "إخفاء كلمة المرور"
                            : "Hide password"
                          : isRtl
                          ? "إظهار كلمة المرور"
                          : "Show password"
                      }
                      className="absolute top-1/2 -translate-y-1/2 end-3 text-slate-400 hover:text-white p-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 transition-colors"
                    >
                      {showEditPassword ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Active switch */}
                <div className="flex items-center justify-between p-3.5 rounded-xl glass-well">
                  <div className="flex items-center gap-3">
                    {editIsActive ? (
                      <UserCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                    ) : (
                      <UserX className="h-4 w-4 text-slate-400 shrink-0" />
                    )}
                    <div>
                      <span className="text-xs font-medium text-white block">
                        {isRtl ? "حالة الحساب" : "Account Active Status"}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {editIsActive
                          ? isRtl
                            ? "الحساب مفعّل ويمكنه الوصول للنظام"
                            : "Account is active and can access the platform"
                          : isRtl
                          ? "الحساب معطّل وممنوع من تسجيل الدخول"
                          : "Account is locked and disabled from sign in"}
                      </span>
                    </div>
                  </div>
                  <label
                    className={`relative inline-flex items-center rounded-full focus-within:ring-2 focus-within:ring-cyan-400/70 ${
                      editingUser.id === currentUser?.id
                        ? "cursor-not-allowed"
                        : "cursor-pointer"
                    }`}
                  >
                    <input
                      type="checkbox"
                      aria-label={isRtl ? "تفعيل الحساب" : "Account Active Status"}
                      checked={editIsActive}
                      disabled={editingUser.id === currentUser?.id}
                      onChange={(e) => setEditIsActive(e.target.checked)}
                      className="sr-only"
                    />
                    {renderToggleSwitch(
                      editIsActive,
                      editingUser.id === currentUser?.id
                    )}
                  </label>
                </div>

                {/* API Key Management in Edit Modal */}
                <div className="p-3.5 rounded-xl glass-well space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Key className="h-4 w-4 text-amber-400" />
                      <span className="text-xs font-semibold text-white">
                        {isRtl ? "مفتاح API الخاص" : "Private API Key"}
                      </span>
                    </div>
                    {editingUser.apiKey && (
                      <button
                        type="button"
                        onClick={() => copyApiKey(editingUser.apiKey!)}
                        className="inline-flex items-center gap-1 text-[11px] text-cyan-400 hover:text-cyan-300 hover:underline transition-colors"
                      >
                        {copiedKey === editingUser.apiKey ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-400" />
                            <span className="text-emerald-400">
                              {isRtl ? "تم النسخ!" : "Copied!"}
                            </span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>{isRtl ? "نسخ المفتاح" : "Copy key"}</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                  <div
                    className="font-mono tabular-nums text-xs glass-well p-2.5 rounded-lg text-slate-200 truncate"
                    dir="ltr"
                  >
                    {editingUser.apiKey ||
                      (isRtl ? "لم يتم إصدار مفتاح حتى الآن" : "No API key issued yet")}
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={resetApiKeyOnSave}
                      onChange={(e) => setResetApiKeyOnSave(e.target.checked)}
                      className="rounded border-white/20 bg-white/[0.08] accent-cyan-400 cursor-pointer"
                    />
                    <span>
                      {isRtl
                        ? "إعادة توليد مفتاح API جديد عند الحفظ وإلغاء المفتاح القديم"
                        : "Regenerate new API key upon saving (invalidates current key)"}
                    </span>
                  </label>
                </div>
              </div>

              {/* Granular ABAC Permissions Editor */}
              {renderPermissionsMatrix(
                editPerms,
                setEditPerms,
                editRole,
                "Granular ABAC Permissions",
                "تعديل صلاحيات ABAC التفصيلية",
                "Configure individual policy overrides for this user",
                "تعيين الصلاحيات الفردية للتحكم بالوصول الدقيق"
              )}

              {/* Modal Actions */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="rounded-xl glass-well px-4 py-2 text-xs font-medium text-slate-200 hover:text-white hover:bg-white/[0.12] transition-colors"
                >
                  {isRtl ? "إلغاء" : "Cancel"}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-gradient-to-r from-cyan-500/90 to-indigo-500/90 hover:from-cyan-400 hover:to-indigo-400 border border-cyan-300/35 px-5 py-2 text-xs font-semibold text-white shadow-[0_0_20px_-4px_rgba(34,211,238,0.45)] transition-all flex items-center gap-2 disabled:opacity-50"
                >
                  {submitting && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                  <span>{isRtl ? "حفظ التغييرات" : "Save Changes"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 7. MODAL 3: Delete User Confirmation Modal                    */}
      {/* ------------------------------------------------------------- */}
      {deletingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-md p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-user-modal-title"
        >
          <div
            className="w-full max-w-md glass-modal border-gradient p-6 space-y-5"
            dir={isRtl ? "rtl" : "ltr"}
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-400 shrink-0">
                <Trash2 className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h3
                  id="delete-user-modal-title"
                  className="text-base font-bold font-sans tracking-tight text-white"
                >
                  {isRtl ? "تأكيد حذف المستخدم" : "Confirm User Deletion"}
                </h3>
                <p className="text-xs text-slate-400 font-mono truncate" dir="ltr">
                  {deletingUser.email}
                </p>
              </div>
            </div>

            {modalError && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-200"
              >
                <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <p className="text-xs text-slate-300 leading-relaxed">
              {isRtl
                ? `هل أنت متأكد من رغبتك في حذف الحساب "${deletingUser.name}"؟ سيتم إلغاء صلاحياته ومفتاح الـ API الخاص به نهائياً.`
                : `Are you sure you want to permanently delete user "${deletingUser.name}"? Their session and API key will be revoked immediately.`}
            </p>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/[0.06]">
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setDeletingUser(null);
                  setModalError(null);
                }}
                className="rounded-xl glass-well px-4 py-2 text-xs font-medium text-slate-200 hover:text-white hover:bg-white/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 transition-colors disabled:opacity-50"
              >
                {isRtl ? "إلغاء" : "Cancel"}
              </button>
              <button
                type="button"
                onClick={confirmDeleteUser}
                disabled={submitting}
                className="rounded-xl bg-gradient-to-r from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 px-5 py-2 text-xs font-semibold text-white shadow-[0_0_20px_-4px_rgba(244,63,94,0.45)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/80 transition-all flex items-center gap-2 disabled:opacity-50"
              >
                {submitting && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                <span>{isRtl ? "نعم، حذف الحساب" : "Delete User"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 8. MODAL 4: Confirm API Key Regeneration Modal                */}
      {/* ------------------------------------------------------------- */}
      {regenKeyUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-md p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="regen-key-modal-title"
        >
          <div
            className="w-full max-w-md glass-modal border-gradient p-6 space-y-5"
            dir={isRtl ? "rtl" : "ltr"}
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-300 shrink-0">
                <Key className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h3
                  id="regen-key-modal-title"
                  className="text-base font-bold font-sans tracking-tight text-white"
                >
                  {isRtl ? "إعادة توليد مفتاح API" : "Regenerate API Key"}
                </h3>
                <p className="text-xs text-slate-400 font-mono truncate" dir="ltr">
                  {regenKeyUser.email}
                </p>
              </div>
            </div>

            {modalError && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-200"
              >
                <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <p className="text-xs text-slate-300 leading-relaxed">
              {isRtl
                ? `هل أنت متأكد من إعادة توليد مفتاح API للمستخدم "${regenKeyUser.name}"؟ ستتوقف التكاملات التي تستخدم المفتاح القديم عن العمل فوراً.`
                : `Regenerate API key for "${regenKeyUser.name}"? Integrations using the previous key will become invalid immediately.`}
            </p>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/[0.06]">
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setRegenKeyUser(null);
                  setModalError(null);
                }}
                className="rounded-xl glass-well px-4 py-2 text-xs font-medium text-slate-200 hover:text-white hover:bg-white/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 transition-colors disabled:opacity-50"
              >
                {isRtl ? "إلغاء" : "Cancel"}
              </button>
              <button
                type="button"
                onClick={confirmRegenerateKey}
                disabled={submitting}
                className="rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 px-5 py-2 text-xs font-semibold text-slate-950 shadow-[0_0_20px_-4px_rgba(245,158,11,0.45)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/80 transition-all flex items-center gap-2 disabled:opacity-50"
              >
                {submitting && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                <span>{isRtl ? "نعم، إعادة التوليد" : "Regenerate Key"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
