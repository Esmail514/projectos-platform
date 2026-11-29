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
  id: string;
  email: string;
  name: string;
  role: UserRole;
  isActive: boolean;
  apiKey?: string | null;
  permissions?: Record<Permission, boolean> | null;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface Session {
  id: string;
  token: string;
  userId: string;
  expiresAt: string | Date;
  createdAt?: string | Date;
  user?: User;
}

export interface Project {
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
  isUnique?: boolean;
  defaultValue?: string | null;
}

export interface RecordRow {
  id: string;
  tableId: string;
  data: Record<string, any>;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface SystemVitals {
  cpuUsage: number;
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
  project?: {
    name: string;
    slug: string;
  } | null;
}

export interface AlertSettings {
  telegramBotToken: string;
  telegramChatId: string;
  discordWebhook: string;
  isTelegramEnabled: boolean;
  isDiscordEnabled: boolean;
  cpuThreshold: number;
}

export interface DiskPartition {
  fs: string;
  type: string;
  size: string;
  used: string;
  avail: string;
  usePercent: number;
  mount: string;
}

export interface InodePartition {
  fs: string;
  inodesTotal: number;
  inodesUsed: number;
  inodesFree: number;
  usePercent: number;
  mount: string;
}

export interface DiskIoStat {
  device: string;
  readsCompleted: number;
  writesCompleted: number;
  readMb: number;
  writeMb: number;
}

export interface StorageSummary {
  totalGb: number;
  usedGb: number;
  freeGb: number;
  usePercent: number;
  status: "normal" | "warning" | "critical";
  partitions: DiskPartition[];
  inodes: InodePartition[];
  diskIo: DiskIoStat[];
}

export interface LinuxUserSession {
  user: string;
  tty: string;
  from: string;
  loginAt: string;
  idle: string;
  what: string;
}

export interface LinuxSystemUser {
  username: string;
  uid: number;
  gid: number;
  home: string;
  shell: string;
  isSystem: boolean;
  isInteractive: boolean;
}

export interface LinuxUserResourceUsage {
  user: string;
  processCount: number;
  totalCpu: number;
  totalMem: number;
  topCommand: string;
}

export interface LinuxRecentLogin {
  user: string;
  tty: string;
  ip: string;
  time: string;
  duration: string;
}

export interface LinuxUsersData {
  activeSessions: LinuxUserSession[];
  systemUsers: LinuxSystemUser[];
  sudoers: string[];
  recentLogins: LinuxRecentLogin[];
  userResourceUsage: LinuxUserResourceUsage[];
  totalSystemUsers: number;
  interactiveUsersCount: number;
  activeSessionsCount: number;
}

export interface ActiveWebSession {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  userRole: UserRole;
  tokenPreview: string;
  expiresAt: string;
  createdAt: string;
  isExpired: boolean;
  timeLeftFormatted: string;
}

export interface PlatformUserItem {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  isActive: boolean;
  apiKey?: string | null;
  permissions?: Record<Permission, boolean> | null;
  customOverridesCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformUsersTelemetry {
  totalUsers: number;
  activeUsers: number;
  inactiveUsers: number;
  roleDistribution: {
    superAdmin: number;
    admin: number;
    developer: number;
    viewer: number;
  };
  totalApiKeys: number;
  customPermissionsCount: number;
  activeSessions: ActiveWebSession[];
  activeSessionsCount: number;
  usersList: PlatformUserItem[];
  recentUserActivity: AuditLogItem[];
}

export interface LinuxProcess {
  pid: number;
  user: string;
  cpu: number;
  mem: number;
  stat: string;
  command: string;
}

export interface ProcessSummary {
  total: number;
  running: number;
  sleeping: number;
  stopped: number;
  zombie: number;
  topByCpu: LinuxProcess[];
  topByMem: LinuxProcess[];
}

export interface LinuxNetworkInterface {
  name: string;
  ipv4: string[];
  ipv6: string[];
  mac: string;
  rxBytes: number;
  txBytes: number;
  rxPackets: number;
  txPackets: number;
  rxErrors: number;
  txErrors: number;
  rxDrops: number;
  txDrops: number;
  rxFormatted: string;
  txFormatted: string;
  state: string;
}

export interface LinuxListeningPort {
  proto: string;
  state: string;
  localAddress: string;
  port: number;
}

export interface ActiveTcpConnection {
  proto: string;
  state: string;
  localAddress: string;
  remoteAddress: string;
}

export interface NetworkTelemetryData {
  interfaces: LinuxNetworkInterface[];
  listeningPorts: LinuxListeningPort[];
  activeConnections: ActiveTcpConnection[];
  connectionsSummary: {
    established: number;
    listen: number;
    timeWait: number;
    closeWait: number;
    total: number;
  };
}

export interface CpuCoreDetail {
  coreId: number;
  model: string;
  speedMhz: number;
  usagePercent: number;
}

export interface CpuTelemetryExtended {
  cores: CpuCoreDetail[];
  loadAvg: [number, number, number];
  contextSwitches: number;
  interrupts: number;
  procsRunning: number;
  procsBlocked: number;
}

export interface MemoryTelemetryExtended {
  totalMb: number;
  usedMb: number;
  freeMb: number;
  availableMb: number;
  cachedMb: number;
  buffersMb: number;
  activeMb: number;
  inactiveMb: number;
  dirtyMb: number;
  swapTotalMb: number;
  swapUsedMb: number;
  swapFreeMb: number;
  swapPercent: number;
}

export interface TableStatsItem {
  id: string;
  name: string;
  displayName?: string | null;
  projectName: string;
  projectSlug: string;
  columnsCount: number;
  recordsCount: number;
}

export interface DatabaseTelemetry {
  engine: string;
  dbSizeBytes: number;
  dbSizeFormatted: string;
  totalProjects: number;
  totalTables: number;
  totalRecords: number;
  tables: TableStatsItem[];
  recentTelemetryEvents: {
    id: string;
    path: string;
    method: string;
    statusCode: number;
    durationMs: number;
    createdAt: string | Date;
  }[];
}

export interface LinuxHostInfo {
  hostname: string;
  osName: string;
  kernel: string;
  arch: string;
  cpuModel: string;
  cpuCores: number;
  uptimeSeconds: number;
  uptimeFormatted: string;
  loadAvg: [number, number, number];
  totalRamMb: number;
  usedRamMb: number;
  freeRamMb: number;
  cachedRamMb: number;
  buffersRamMb: number;
  availableRamMb: number;
  swapTotalMb: number;
  swapUsedMb: number;
  swapFreeMb: number;
  swapPercent: number;
  openFileDescriptors?: number;
  maxFileDescriptors?: number;
  fileDescriptorsPercent?: number;
}

export interface LinuxServerTelemetry {
  vitals: SystemVitals;
  stats: TelemetryStats;
  host: LinuxHostInfo;
  cpuExtended: CpuTelemetryExtended;
  memoryExtended: MemoryTelemetryExtended;
  storage: StorageSummary;
  users: LinuxUsersData;
  platformUsers: PlatformUsersTelemetry;
  processes: ProcessSummary;
  network: NetworkTelemetryData;
  database: DatabaseTelemetry;
  alerts?: AlertSettings;
}
