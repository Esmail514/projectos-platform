export type UserRole = "SUPER_ADMIN" | "ADMIN" | "DEVELOPER" | "VIEWER";

export type Permission =
  | "manage_users"
  | "create_project"
  | "delete_project"
  | "manage_schema"
  | "write_records"
  | "delete_records"
  | "execute_sql"
  | "manage_alerts"
  | "view_monitoring";

export interface User {
  projectId?: string;
  projectRole?: string;
  keyType?: string;
  allowedTables?: string[];
  id: string;
  email: string;
  name: string;
  role: UserRole;
  isActive: boolean;
  apiKey?: string | null;
  permissions?: Record<Permission, boolean> | null;
  permissionOverrides?: Partial<Record<Permission, boolean>> | null;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface Session {
  id: string;
  token: string;
  userId: string;
  expiresAt: string | Date;
  user?: User;
}

export interface ProjectApiKeyItem {
  id: string;
  projectId: string;
  name: string;
  keyType: "publishable" | "secret";
  keyPrefix: string;
  keyPreview: string;
  publicKey?: string | null;
  isActive: boolean;
  expiresAt?: string | null;
  allowedTables?: string | null;
  lastUsedAt?: string | Date | null;
  createdAt: string | Date;
}

export interface Project {
  environment?: string;
  projectRole?: string;
  projectPermissions?: Record<Permission, boolean>;
  organization?: { id: string; name: string } | null;
  id: string;
  name: string;
  slug: string;
  description: string | null;
  dbType: string;
  status: string;
  createdAt: string | Date;
  updatedAt: string | Date;
  tables?: TableSchema[];
}

export interface TableSchema {
  publicRead?: boolean;
  id: string;
  projectId: string;
  name: string;
  displayName?: string | null;
  description?: string | null;
  createdAt?: string | Date;
  updatedAt?: string | Date;
  columns: ColumnSchema[];
  records?: RecordRow[];
}

export interface ColumnSchema {
  id?: string;
  tableId?: string;
  name: string;
  displayName?: string | null;
  type: "string" | "number" | "boolean" | "datetime" | "json";
  isRequired: boolean;
  reference?: string | null;
  isUnique?: boolean;
  defaultValue?: string | null;
}

export interface NativeTableColumn {
  name: string;
  type: string;
  nullable: boolean;
  hasDefault: boolean;
  isPrimary: boolean;
}

export interface NativeTableInfo {
  name: string;
  columns: NativeTableColumn[];
  pk: string[];
  rowCount: number;
}

export interface RecordRow {
  id: string;
  tableId: string;
  data: Record<string, unknown>;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface SystemVitals {
  cpuUsage: number | null;
  cpuModel: string;
  cpuCores: number;
  totalMemoryMb: number;
  usedMemoryMb: number;
  freeMemoryMb: number;
  memoryUsagePercent: number;
  uptimeSeconds: number;
  platform: string;
  arch: string;
  nodeVersion: string;
  timestamp: string;
}

export interface TelemetryStats {
  totalRequests: number;
  avgLatencyMs: number;
  requestsPerSecond: number;
  successRate: number;
  status2xx: number;
  status4xx: number;
  status5xx: number;
}

export interface AuditLogItem {
  id: string;
  projectId?: string | null;
  action: string;
  target: string;
  details?: string | null;
  ipAddress?: string | null;
  createdAt: string | Date;
}

export interface AlertSettings {
  telegramBotToken: string;
  telegramChatId: string;
  discordWebhook: string;
  isTelegramEnabled: boolean;
  isDiscordEnabled: boolean;
  cpuThreshold: number;
}
