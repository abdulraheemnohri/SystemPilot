import { mount, signal, Text as NativeText, View, Scroll, effect, cleanup, lifecycle, Clipboard, keymap, Storage } from "nsh";
import { Window } from "nsh/desktop";
import { Button as BaseButton, Input } from "nsh/base";
import { SystemInfo } from "systempilot-native";

function Text(props: any) { return <NativeText {...props}>{props.children}</NativeText>; }


type ProcessRow = {
  pid: number;
  name: string;
  cpu_percent: number;
  memory_bytes: number;
  status: string;
};

type CpuCore = { index: number; name: string; usage_percent: number; frequency_mhz: number };
type DiskRow = { name: string; mount_point: string; file_system: string; kind: string; is_removable: boolean; total_bytes: number; available_bytes: number; used_bytes: number; used_percent: number; available_percent: number };
type NetworkRow = { name: string; received_total_bytes: number; transmitted_total_bytes: number };
type SensorRow = { label: string; temperature_celsius: number | null; max_temperature_celsius: number | null };
type BatteryRow = { name: string; capacity_percent: number | null; status: string };
type GpuRow = { name: string; vendor_id: string; device_id: string; vram_bytes: number | null; vram_used_bytes?: number | null; vram_free_bytes?: number | null; shared_memory_total_bytes?: number | null; shared_memory_used_bytes?: number | null; memory_type?: string; memory_usage_status?: string };
type SwapDeviceRow = { name: string; kind: string; total_bytes: number; used_bytes: number; priority: number | null };
type AcceleratorRow = { kind: string; name: string; vendor: string; vendor_id: string; device_id: string; driver: string; interface: string; runtime_status?: string; runtime_detail?: string; utilization_status?: string; detection_basis?: string; source: string };
type ConnectionRow = { protocol: string; local_address: string; remote_address: string; state: string };
type ServiceRow = { name: string; source: string; state: string };
type StartupRow = { name: string; source: string; enabled: boolean };
type DirectoryReport = { supported: boolean; path: string; total_bytes: number; file_count: number; directory_count: number; truncated: boolean; error?: string };
type FileEntry = { name: string; path: string; kind: "directory" | "file" | "other"; size_bytes: number | null };
type FileListing = { supported: boolean; path: string; parent_path: string | null; entries: FileEntry[]; truncated: boolean; error?: string };

type ResourceSample = {
  time: string;
  cpu_percent: number;
  memory_percent: number;
  storage_percent: number;
};

const HISTORY_RETENTION_OPTIONS = [30, 60, 120, 500] as const;
type HistoryRetention = typeof HISTORY_RETENTION_OPTIONS[number];

type Snapshot = {
  platform: string;
  hostname: string;
  uptime_seconds: number;
  cpu_percent: number;
  memory_total_bytes: number;
  memory_used_bytes: number;
  memory_available_bytes: number;
  swap_total_bytes: number;
  swap_used_bytes: number;
  virtual_memory_backing_total_bytes: number;
  virtual_memory_backing_used_bytes: number;
  memory_cached_bytes: number | null;
  memory_buffers_bytes: number | null;
  memory_committed_bytes: number | null;
  memory_commit_limit_bytes: number | null;
  memory_pressure_avg10_percent: number | null;
  memory_pressure_avg60_percent: number | null;
  memory_pressure_avg300_percent: number | null;
  memory_pressure_total_us: number | null;
  swap_devices: SwapDeviceRow[];
  storage_total_bytes: number;
  storage_used_bytes: number;
  cpu_cores: CpuCore[];
  disks: DiskRow[];
  network_interfaces: NetworkRow[];
  temperature_sensors: SensorRow[];
  batteries: BatteryRow[];
  gpu_devices: GpuRow[];
  accelerator_devices: AcceleratorRow[];
  accelerator_inventory_status: "detected" | "not_detected" | "unsupported" | "denied";
  network_connections: ConnectionRow[];
  services: ServiceRow[];
  startup_entries: StartupRow[];
  processes: ProcessRow[];
  permission_diagnostics: { schema?: string; platform?: string; account?: Record<string, unknown>; checks?: Record<string, { status?: string; detail?: string }>; limitations?: string[] };
  capabilities: {
    system_metrics: boolean;
    process_inventory: boolean;
    process_termination: boolean;
    service_control: boolean;
    cpu_core_inventory: boolean;
    disk_inventory: boolean;
    network_inventory: boolean;
    temperature_sensors: boolean;
    battery_inventory: boolean;
    gpu_inventory: boolean;
    accelerator_inventory: boolean;
    network_connection_inventory: boolean;
    service_inventory: boolean;
    startup_inventory: boolean;
  };
};

function readSnapshot(grants: PermissionMap): Snapshot {
  try {
    return JSON.parse(SystemInfo.snapshotWithPermissions(JSON.stringify(grants))) as Snapshot;
  } catch {
    return {
      platform: "unknown",
      hostname: "unavailable",
      uptime_seconds: 0,
      cpu_percent: 0,
      memory_total_bytes: 0,
      memory_used_bytes: 0,
      memory_available_bytes: 0,
      swap_total_bytes: 0,
      swap_used_bytes: 0,
      virtual_memory_backing_total_bytes: 0,
      virtual_memory_backing_used_bytes: 0,
      memory_cached_bytes: null,
      memory_buffers_bytes: null,
      memory_committed_bytes: null,
      memory_commit_limit_bytes: null,
      memory_pressure_avg10_percent: null,
      memory_pressure_avg60_percent: null,
      memory_pressure_avg300_percent: null,
      memory_pressure_total_us: null,
      swap_devices: [],
      storage_total_bytes: 0,
      storage_used_bytes: 0,
      cpu_cores: [],
      disks: [],
      network_interfaces: [],
      temperature_sensors: [],
      batteries: [],
      gpu_devices: [],
      accelerator_devices: [],
      accelerator_inventory_status: "unsupported",
      network_connections: [],
      services: [],
      startup_entries: [],
      processes: [],
      permission_diagnostics: { schema: "systempilot.permission-diagnostics.v1", platform: "unknown", checks: { host_permissions: { status: "error", detail: "Native diagnostics unavailable" } } },
      capabilities: { system_metrics: false, process_inventory: false, process_termination: false, service_control: false, cpu_core_inventory: false, disk_inventory: false, network_inventory: false, temperature_sensors: false, battery_inventory: false, gpu_inventory: false, accelerator_inventory: false, network_connection_inventory: false, service_inventory: false, startup_inventory: false }
    };
  }
}


type PermissionId = "system_metrics" | "process_inventory" | "cpu_core_inventory" | "disk_inventory" | "network_inventory" | "network_connection_inventory" | "temperature_sensors" | "battery_inventory" | "gpu_inventory" | "service_inventory" | "startup_inventory" | "directory_analysis" | "local_history" | "automatic_monitoring" | "automation_rules" | "clipboard_export";
type PermissionMap = Record<PermissionId, boolean>;
const PERMISSION_DEFINITIONS: { id: PermissionId; label: string; description: string }[] = [
  { id: "system_metrics", label: "System metrics", description: "CPU, memory, hostname and uptime" },
  { id: "process_inventory", label: "Process inventory", description: "Read-only process names, IDs and resource use" },
  { id: "cpu_core_inventory", label: "CPU core details", description: "Per-core load and frequency" },
  { id: "disk_inventory", label: "Storage inventory", description: "Mounted volumes and capacity" },
  { id: "network_inventory", label: "Network interface details", description: "Interface names and cumulative byte counters" },
  { id: "network_connection_inventory", label: "Network connections", description: "Read-only TCP/UDP endpoint metadata" },
  { id: "temperature_sensors", label: "Temperature sensors", description: "OS-exposed thermal sensor readings" },
  { id: "battery_inventory", label: "Battery details", description: "Battery capacity and status" },
  { id: "gpu_inventory", label: "GPU & accelerator inventory", description: "GPU, NPU, TPU, DSP, FPGA, VPU and AI accelerator device metadata" },
  { id: "service_inventory", label: "Service inventory", description: "Read-only service metadata and state" },
  { id: "startup_inventory", label: "Startup inventory", description: "Read-only startup entry metadata" },
  { id: "directory_analysis", label: "Directory analysis", description: "User-selected bounded directory scan" },
  { id: "local_history", label: "Local history", description: "Persist resource samples on this device" },
  { id: "automatic_monitoring", label: "Automatic monitoring", description: "Periodic foreground refreshes" },
  { id: "automation_rules", label: "Local automation rules", description: "Evaluate local resource thresholds" },
  { id: "clipboard_export", label: "Clipboard export/import", description: "Explicit user-triggered settings/history transfer" }
];
const DEFAULT_PERMISSIONS: PermissionMap = {
  system_metrics: false,
  process_inventory: false,
  cpu_core_inventory: false,
  disk_inventory: false,
  network_inventory: false,
  network_connection_inventory: false,
  temperature_sensors: false,
  battery_inventory: false,
  gpu_inventory: false,
  service_inventory: false,
  startup_inventory: false,
  directory_analysis: false,
  local_history: false,
  automatic_monitoring: false,
  automation_rules: false,
  clipboard_export: false
};
function applyPermissionPreferences(value: Snapshot, permissions: PermissionMap): Snapshot {
  const next = { ...value, capabilities: { ...value.capabilities } };
  if (!permissions.system_metrics) {
    next.hostname = "permission not granted";
    next.uptime_seconds = 0;
    next.cpu_percent = 0;
    next.memory_total_bytes = 0;
    next.memory_used_bytes = 0;
    next.memory_available_bytes = 0;
    next.swap_total_bytes = 0;
    next.swap_used_bytes = 0;
    next.virtual_memory_backing_total_bytes = 0;
    next.virtual_memory_backing_used_bytes = 0;
    next.memory_cached_bytes = null;
    next.memory_buffers_bytes = null;
    next.memory_committed_bytes = null;
    next.memory_commit_limit_bytes = null;
    next.memory_pressure_avg10_percent = null;
    next.memory_pressure_avg60_percent = null;
    next.memory_pressure_avg300_percent = null;
    next.memory_pressure_total_us = null;
    next.swap_devices = [];
    next.capabilities.system_metrics = false;
  }
  if (!permissions.process_inventory) { next.processes = []; next.capabilities.process_inventory = false; }
  if (!permissions.cpu_core_inventory) { next.cpu_cores = []; next.capabilities.cpu_core_inventory = false; }
  if (!permissions.disk_inventory) {
    next.disks = [];
    next.storage_total_bytes = 0;
    next.storage_used_bytes = 0;
    next.capabilities.disk_inventory = false;
  }
  if (!permissions.network_inventory) { next.network_interfaces = []; next.capabilities.network_inventory = false; }
  if (!permissions.network_connection_inventory) { next.network_connections = []; next.capabilities.network_connection_inventory = false; }
  if (!permissions.temperature_sensors) next.temperature_sensors = [];
  if (!permissions.battery_inventory) { next.batteries = []; next.capabilities.battery_inventory = false; }
  if (!permissions.gpu_inventory) {
    next.gpu_devices = [];
    next.accelerator_devices = [];
    next.accelerator_inventory_status = "denied";
    next.capabilities.gpu_inventory = false;
    next.capabilities.accelerator_inventory = false;
  }
  if (!permissions.service_inventory) { next.services = []; next.capabilities.service_inventory = false; }
  if (!permissions.startup_inventory) { next.startup_entries = []; next.capabilities.startup_inventory = false; }
  return next;
}

function bytes(value: number): string {
  if (!value) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let amount = value;
  let unit = 0;
  while (amount >= 1024 && unit < units.length - 1) { amount /= 1024; unit++; }
  return amount.toFixed(1) + " " + units[unit];
}

function percent(used: number, total: number): number {
  return total > 0 ? Math.min(100, Math.max(0, used / total * 100)) : 0;
}

function optionalPercent(value: number | null): string {
  return value == null || !Number.isFinite(value) ? "Not exposed" : value.toFixed(2) + "%";
}

type ResourceHealth = { level: "limited" | "normal" | "warning" | "critical"; findings: string[]; measured: string[] };

function analyzeResourceHealth(value: Snapshot, grants: PermissionMap): ResourceHealth {
  if (!grants.system_metrics || !value.capabilities.system_metrics) {
    return { level: "limited", findings: ["Grant System metrics permission to evaluate CPU, memory, swap and memory-pressure signals."], measured: [] };
  }
  const findings: string[] = [];
  const measured: string[] = [];
  if (Number.isFinite(value.cpu_percent)) {
    measured.push("CPU");
    if (value.cpu_percent >= 95) findings.push("Critical CPU load: " + value.cpu_percent.toFixed(1) + "% at this snapshot.");
    else if (value.cpu_percent >= 85) findings.push("High CPU load: " + value.cpu_percent.toFixed(1) + "% at this snapshot.");
  }
  if (value.memory_total_bytes > 0) {
    const used = percent(value.memory_used_bytes, value.memory_total_bytes);
    measured.push("physical memory");
    if (used >= 95) findings.push("Critical physical-memory use: " + used.toFixed(1) + "%.");
    else if (used >= 85) findings.push("High physical-memory use: " + used.toFixed(1) + "%.");
  }
  if (value.swap_total_bytes > 0) {
    const used = percent(value.swap_used_bytes, value.swap_total_bytes);
    measured.push("swap");
    if (used >= 95) findings.push("Swap/pagefile is nearly full: " + used.toFixed(1) + "% used.");
    else if (used >= 85) findings.push("Swap/pagefile use is high: " + used.toFixed(1) + "%.");
  }
  if (value.memory_pressure_avg10_percent != null && Number.isFinite(value.memory_pressure_avg10_percent)) {
    measured.push("Linux memory PSI");
    if (value.memory_pressure_avg10_percent >= 10) findings.push("Severe recent memory stalls: PSI some avg10 is " + value.memory_pressure_avg10_percent.toFixed(2) + "%.");
    else if (value.memory_pressure_avg10_percent >= 2) findings.push("Elevated recent memory stalls: PSI some avg10 is " + value.memory_pressure_avg10_percent.toFixed(2) + "%.");
  }
  if (grants.gpu_inventory) {
    for (const gpu of value.gpu_devices) {
      if (gpu.vram_bytes != null && gpu.vram_bytes > 0 && gpu.vram_used_bytes != null) {
        const used = percent(gpu.vram_used_bytes, gpu.vram_bytes);
        measured.push(gpu.name + " VRAM");
        if (used >= 95) findings.push("VRAM nearly full on " + gpu.name + ": " + used.toFixed(1) + "%.");
        else if (used >= 85) findings.push("High VRAM use on " + gpu.name + ": " + used.toFixed(1) + "%.");
      }
    }
  }
  const level = findings.some((item) => item.startsWith("Critical") || item.startsWith("Severe") || item.includes("nearly full")) ? "critical" : findings.length ? "warning" : measured.length ? "normal" : "limited";
  return { level, findings: findings.length ? findings : [measured.length ? "No configured resource-pressure indicators are elevated in this snapshot." : "No supported resource measurements are currently available."], measured };
}

function duration(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return days + "d " + hours + "h " + minutes + "m";
}

function MetricCard(props: { title: string; value: string; detail: string; amount: number }) {
  const glyph = props.title === "CPU LOAD" ? "◉" : props.title === "MEMORY" ? "▥" : "▣";
  const safeAmount = Math.max(0, Math.min(100, props.amount));
  return (
    <View class="flex-1 rounded-2xl border border-border bg-card p-4" style={{ gap: 11, minWidth: 145 }}>
      <View class="flex-row items-center justify-between">
        <Text class="text-xs font-semibold tracking-wider text-muted-foreground">{props.title}</Text>
        <View class="h-8 w-8 items-center justify-center rounded-lg bg-primary/10"><Text class="font-semibold text-primary">{glyph}</Text></View>
      </View>
      <Text class="text-2xl font-bold tracking-tight text-foreground">{props.value}</Text>
      <View class="h-1.5 overflow-hidden rounded-full bg-muted">
        <View class="h-1.5 rounded-full bg-primary" style={{ width: `${safeAmount}%` as `${number}%` }} />
      </View>
      <View class="flex-row items-center justify-between" style={{ gap: 5 }}>
        <Text class="flex-1 text-xs text-muted-foreground">{props.detail}</Text>
        <Text class="text-xs font-semibold text-primary">{safeAmount.toFixed(0)}%</Text>
      </View>
    </View>
  );
}

const NAV_GLYPHS: Record<string, string> = {
  Overview: "◫", Processes: "▤", Hardware: "▦", Storage: "▣", Network: "⌁",
  Files: "▤", History: "◷", Services: "⚙", Automation: "⌘", Security: "◇", Settings: "☷"
};

function NavItem(props: { title: string; active: boolean; onPress: () => void }) {
  const glyph = NAV_GLYPHS[props.title] || "·";
  return (
    <BaseButton accessibilityLabel={props.title} accessibilityHint={"Open " + props.title + " page"} selected={props.active} onPress={props.onPress} class={props.active ? "w-full rounded-xl border border-primary/20 bg-primary/10 px-3 py-3 text-left" : "w-full rounded-xl px-3 py-3 text-left"}>
      <View class="flex-row items-center gap-3">
        <View class={props.active ? "h-8 w-8 items-center justify-center rounded-lg bg-primary" : "h-8 w-8 items-center justify-center rounded-lg bg-muted"}>
          <Text class={props.active ? "font-semibold text-primary-foreground" : "font-semibold text-muted-foreground"}>{glyph}</Text>
        </View>
        <Text class={props.active ? "font-semibold text-primary" : "text-foreground"}>{props.title}</Text>
        {props.active ? <View class="ml-auto h-1.5 w-1.5 rounded-full bg-primary" /> : null}
      </View>
    </BaseButton>
  );
}

function MobileNavItem(props: { title: string; active: boolean; onPress: () => void }) {
  const glyph = NAV_GLYPHS[props.title] || "·";
  return (
    <BaseButton accessibilityLabel={props.title} accessibilityHint={"Open " + props.title + " page"} selected={props.active} onPress={props.onPress} class={props.active ? "flex-1 rounded-xl border border-primary/20 bg-primary/10 px-1 py-2 text-center" : "flex-1 rounded-xl px-1 py-2 text-center"} style={{ minWidth: 0, flexGrow: 1, flexShrink: 1 }}>
      <View class="items-center" style={{ gap: 3 }}>
        <Text class={props.active ? "font-semibold text-primary" : "text-muted-foreground"}>{glyph}</Text>
        <Text class={props.active ? "text-xs font-semibold text-primary" : "text-xs text-foreground"}>{props.title}</Text>
      </View>
    </BaseButton>
  );
}

function toResourceSample(value: Snapshot): ResourceSample {
  return {
    time: new Date().toLocaleTimeString(),
    cpu_percent: Math.min(100, Math.max(0, value.cpu_percent)),
    memory_percent: percent(value.memory_used_bytes, value.memory_total_bytes),
    storage_percent: percent(value.storage_used_bytes, value.storage_total_bytes)
  };
}

type HistoryMetric = "cpu_percent" | "memory_percent" | "storage_percent";
type HistoryStatistics = { minimum: number; average: number; maximum: number; latest: number; change: number };

function historyStatistics(samples: ResourceSample[], key: HistoryMetric): HistoryStatistics | null {
  if (!samples.length) return null;
  const values = samples.map((sample) => sample[key]).filter((value) => Number.isFinite(value));
  if (!values.length) return null;
  const latest = values[values.length - 1];
  return {
    minimum: Math.min(...values),
    average: values.reduce((sum, value) => sum + value, 0) / values.length,
    maximum: Math.max(...values),
    latest,
    change: latest - values[0]
  };
}

function HistoryStatCard(props: { label: string; stats: HistoryStatistics | null }) {
  const stats = props.stats;
  return (
    <View class="flex-1 rounded-xl border border-border bg-background p-3" style={{ minWidth: 145, gap: 5 }}>
      <Text class="text-xs font-semibold text-muted-foreground">{props.label}</Text>
      {stats ? (
        <>
          <Text class="text-xl font-bold text-foreground">{stats.average.toFixed(1)}% <Text class="text-xs font-normal text-muted-foreground">average</Text></Text>
          <Text class="text-xs text-muted-foreground">Min {stats.minimum.toFixed(1)}% · Max {stats.maximum.toFixed(1)}%</Text>
          <Text class="text-xs text-muted-foreground">Latest {stats.latest.toFixed(1)}% · Change {stats.change >= 0 ? "+" : ""}{stats.change.toFixed(1)} pp</Text>
        </>
      ) : <Text class="text-xs text-muted-foreground">No samples</Text>}
    </View>
  );
}

function HistoryBar(props: { label: string; value: number }) {
  return (
    <View style={{ gap: 5 }}>
      <View class="flex-row items-center justify-between">
        <Text class="text-xs text-muted-foreground">{props.label}</Text>
        <Text class="text-xs font-semibold text-foreground">{props.value.toFixed(1)}%</Text>
      </View>
      <View class="h-2 overflow-hidden rounded-full bg-muted">
        <View class="h-2 rounded-full bg-primary" style={{ width: `${props.value}%` as `${number}%` }} />
      </View>
    </View>
  );
}

function App() {
  const permissions = signal<PermissionMap>({ ...DEFAULT_PERMISSIONS });
  const initialSnapshot = applyPermissionPreferences(readSnapshot(permissions()), permissions());
  const snapshot = signal(initialSnapshot);
  const history = signal(permissions().local_history ? [toResourceSample(initialSnapshot)] : []);
  const historyRetention = signal<HistoryRetention>(30);
  const historyReady = signal(false);
  const historyStatus = signal("Loading saved history…");
  const exportStatus = signal("");
  const auditLog = signal<string[]>([]);
  const trustedPluginKeys = signal<Record<string, string>>({});
  const revokedPluginKeys = signal<string[]>([]);
  const pluginKeyIdInput = signal("");
  const pluginPublicKeyInput = signal("");
  const pluginExpectedFingerprintInput = signal("");
  const pluginManifestInput = signal("");
  const pluginPolicyResult = signal("");
  const pluginTrustStatus = signal("Plugin trust store is loading…");
  const pluginTrustReady = signal(false);
  const pluginTrustHealthy = signal(false);

  const directoryPath = signal("");
  const directoryReport = signal<DirectoryReport | null>(null);
  const directoryStatus = signal("Choose a directory path and run a bounded scan.");
  const fileListing = signal<FileListing | null>(null);
  const fileExplorerStatus = signal("Enter a directory path and select Open directory.");
  const androidFolderUri = signal("");
  const androidFolderStatus = signal("No Android folder grant selected.");
  const androidFolderStack = signal<string[]>([]);
  const androidFolderLoading = signal(false);
  const fileQuery = signal("");
  const fileKindFilter = signal("all");
  const fileSort = signal("name");
  const visibleFileEntries = () => {
    const query = fileQuery().trim().toLowerCase();
    return (fileListing()?.entries ?? []).filter((entry) =>
      (fileKindFilter() === "all" || entry.kind === fileKindFilter()) &&
      (!query || entry.name.toLowerCase().includes(query) || entry.path.toLowerCase().includes(query))
    ).slice().sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "directory" ? -1 : b.kind === "directory" ? 1 : 0;
      if (fileSort() === "size") return (b.size_bytes ?? -1) - (a.size_bytes ?? -1) || a.name.localeCompare(b.name);
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
    });
  };
  const automationEnabled = signal(false);
  const automationThresholds = signal({ cpu: 80, memory: 85, storage: 90 });
  const automationStatus = signal("Local threshold rules are off.");
  const lastAutomationFingerprint = signal("");
  const page = signal("Overview");
  const permissionsReady = Storage.getItem("systempilot.permissions.v1").then((stored) => { try { const parsed = stored ? JSON.parse(stored) as Record<string, unknown> : {}; const next = { ...DEFAULT_PERMISSIONS }; for (const definition of PERMISSION_DEFINITIONS) if (typeof parsed[definition.id] === "boolean") next[definition.id] = parsed[definition.id] as boolean; permissions.set(next); const current = applyPermissionPreferences(readSnapshot(next), next); snapshot.set(current); if (next.local_history) history.set([toResourceSample(current)]); else history.set([]); } catch { permissions.set({ ...DEFAULT_PERMISSIONS }); } }).catch(() => { permissions.set({ ...DEFAULT_PERMISSIONS }); });
  Storage.getItem("systempilot.resource-history.v1").then(async (stored) => {
    await permissionsReady;
    const savedRetention = Number(await Storage.getItem("systempilot.history-retention.v1").catch(() => null));
    if (HISTORY_RETENTION_OPTIONS.includes(savedRetention as HistoryRetention)) historyRetention.set(savedRetention as HistoryRetention);
    try {
      const parsed = stored ? JSON.parse(stored) as ResourceSample[] : [];
      const safe = Array.isArray(parsed) ? parsed.filter((sample) =>
        sample && typeof sample.time === "string" &&
        Number.isFinite(sample.cpu_percent) &&
        Number.isFinite(sample.memory_percent) &&
        Number.isFinite(sample.storage_percent)
      ).slice(-historyRetention()) : [];
      const permitted = permissions().local_history;
      history.set(permitted ? (safe.length ? safe : [toResourceSample(snapshot())]) : []);
      historyStatus.set(!permitted ? "Local history permission is disabled" : safe.length ? "History restored from this device" : "No saved samples yet");
    } catch {
      const permitted = permissions().local_history;
      history.set(permitted ? [toResourceSample(snapshot())] : []);
      historyStatus.set(!permitted ? "Local history permission is disabled" : "Saved history could not be read");
    }
    historyReady.set(true);
  }).catch(() => {
    historyStatus.set("Device storage unavailable — session-only mode");
    historyReady.set(true);
  });
  Storage.getItem("systempilot.audit.v1").then((stored) => { try { const parsed = stored ? JSON.parse(stored) as string[] : []; if (Array.isArray(parsed)) auditLog.set(parsed.filter((x) => typeof x === "string").slice(0, 100)); } catch {} }).catch(() => {});
  Promise.all([Storage.getItem("systempilot.plugin-trust.v1"), Storage.getItem("systempilot.plugin-revocations.v1")]).then(([trusted, revoked]) => {
    try {
      const parsedTrust = trusted ? JSON.parse(trusted) as Record<string, unknown> : {};
      const parsedRevoked = revoked ? JSON.parse(revoked) as unknown : [];
      if (!parsedTrust || typeof parsedTrust !== "object" || Array.isArray(parsedTrust) || !Array.isArray(parsedRevoked)) throw new Error("Invalid trust data shape.");
      const revokedIds = [...new Set(parsedRevoked.filter((id): id is string => typeof id === "string" && /^[a-zA-Z0-9._-]{1,64}$/.test(id)))];
      if (revokedIds.length > 256 || Object.keys(parsedTrust).length > 256) throw new Error("Trust data exceeds the 256-entry limit.");
      const safeTrust: Record<string, string> = {};
      for (const [id, key] of Object.entries(parsedTrust)) {
        if (!/^[a-zA-Z0-9._-]{1,64}$/.test(id) || typeof key !== "string" || !/^[0-9a-fA-F]{64}$/.test(key) || revokedIds.includes(id)) throw new Error("Invalid or revoked trusted-key entry.");
        safeTrust[id] = key.toLowerCase();
      }
      trustedPluginKeys.set(safeTrust);
      revokedPluginKeys.set(revokedIds);
      pluginTrustHealthy.set(true);
      pluginTrustStatus.set("Local trust store loaded · " + Object.keys(safeTrust).length + " trusted keys · " + revokedIds.length + " revoked keys.");
    } catch {
      trustedPluginKeys.set({});
      revokedPluginKeys.set([]);
      pluginTrustStatus.set("Stored trust data was invalid or exceeded safety limits. All plugin manifests remain denied until trust data is repaired.");
    }
    pluginTrustReady.set(true);
  }).catch(() => {
    trustedPluginKeys.set({});
    revokedPluginKeys.set([]);
    pluginTrustStatus.set("Local trust storage unavailable; plugin manifests remain denied.");
    pluginTrustReady.set(true);
  });
  const persistPluginTrust = () => {
    Storage.setItem("systempilot.plugin-trust.v1", JSON.stringify(trustedPluginKeys())).catch(() => pluginTrustStatus.set("Could not persist trusted keys."));
    Storage.setItem("systempilot.plugin-revocations.v1", JSON.stringify(revokedPluginKeys())).catch(() => pluginTrustStatus.set("Could not persist revocation list."));
  };
  const addPluginTrustKey = () => {
    if (!pluginTrustReady() || !pluginTrustHealthy()) { pluginTrustStatus.set("Plugin trust storage is not verified. Repair or clear the app-local trust data before continuing."); return; }
    const id = pluginKeyIdInput().trim();
    const key = pluginPublicKeyInput().trim().toLowerCase();
    if (!/^[a-zA-Z0-9._-]{1,64}$/.test(id)) { pluginTrustStatus.set("Key ID must be 1–64 letters, digits, dots, underscores or hyphens."); return; }
    if (!/^[0-9a-f]{64}$/.test(key)) { pluginTrustStatus.set("Ed25519 public key must be exactly 64 hexadecimal characters (32 bytes)."); return; }
    const actualFingerprint = SystemInfo.pluginKeyFingerprint(key);
    const expectedFingerprint = pluginExpectedFingerprintInput().trim().replace(/^SHA256:/i, "").replace(/:/g, "").toUpperCase();
    if (!/^[0-9A-F]{64}$/.test(expectedFingerprint)) { pluginTrustStatus.set("Enter the independently obtained SHA-256 fingerprint (64 hexadecimal characters)."); return; }
    if (actualFingerprint !== "SHA256:" + expectedFingerprint) { pluginTrustStatus.set("Fingerprint mismatch. The key was NOT trusted. Compare the full fingerprint through an independent trusted channel."); return; }
    if (revokedPluginKeys().includes(id)) { pluginTrustStatus.set("This key ID is revoked and cannot be trusted again in this profile."); return; }
    const existingKey = trustedPluginKeys()[id];
    if (existingKey) { pluginTrustStatus.set(existingKey === key ? "This signing key ID is already trusted." : "Key ID already exists. Replacing it is blocked; revoke it and use a new key ID."); return; }
    if (Object.keys(trustedPluginKeys()).length >= 256) { pluginTrustStatus.set("Trust store limit reached (256 keys)."); return; }
    trustedPluginKeys.set({ ...trustedPluginKeys(), [id]: key });
    persistPluginTrust();
    pluginKeyIdInput.set("");
    pluginPublicKeyInput.set("");
    pluginExpectedFingerprintInput.set("");
    pluginTrustStatus.set("Trusted public key added locally after fingerprint confirmation: " + id + ".");
    recordAudit("Plugin signing key added to local trust store: " + id);
  };
  const revokePluginTrustKey = (id: string) => {
    if (!pluginTrustReady()) { pluginTrustStatus.set("Wait for the local trust store to finish loading."); return; }
    if (!trustedPluginKeys()[id]) { pluginTrustStatus.set("Signing key is not currently trusted."); return; }
    if (revokedPluginKeys().length >= 256) { pluginTrustStatus.set("Revocation list limit reached (256 IDs). No key was changed."); return; }
    const next = { ...trustedPluginKeys() };
    delete next[id];
    trustedPluginKeys.set(next);
    revokedPluginKeys.set([...revokedPluginKeys(), id]);
    persistPluginTrust();
    pluginTrustStatus.set("Signing key revoked and removed from trusted keys: " + id);
    pluginPolicyResult.set("");
    recordAudit("Plugin signing key revoked: " + id);
  };
  const evaluatePluginManifest = () => {
    if (!pluginTrustReady() || !pluginTrustHealthy()) { pluginPolicyResult.set("Plugin trust storage is not verified; manifest evaluation is blocked and manifests remain denied."); return; }
    if (!pluginManifestInput().trim()) { pluginPolicyResult.set("Paste a signed plugin manifest JSON object first."); return; }
    try {
      const result = JSON.parse(SystemInfo.evaluatePluginManifest(pluginManifestInput(), JSON.stringify(trustedPluginKeys()), JSON.stringify(revokedPluginKeys()))) as Record<string, unknown>;
      pluginPolicyResult.set(JSON.stringify(result, null, 2));
      recordAudit("Plugin manifest policy evaluation completed; runtime remains disabled");
    } catch (error) {
      pluginPolicyResult.set("Policy evaluation failed closed: " + String(error));
    }
  };

  Storage.getItem("systempilot.automation.thresholds.v1").then((stored) => { try { const parsed = stored ? JSON.parse(stored) as Record<string, unknown> : {}; const safe = { cpu: 80, memory: 85, storage: 90 }; for (const key of ["cpu", "memory", "storage"] as const) { const value = parsed[key]; if (typeof value === "number" && Number.isInteger(value) && value >= 50 && value <= 99) safe[key] = value; } automationThresholds.set(safe); } catch { automationThresholds.set({ cpu: 80, memory: 85, storage: 90 }); } }).catch(() => {});
  Storage.getItem("systempilot.automation.enabled.v1").then(async (stored) => { await permissionsReady; const allowed = stored === "true" && permissions().automation_rules; automationEnabled.set(allowed); if (stored === "true" && !allowed) { automationStatus.set("Saved automation preference ignored because Local automation rules permission is denied."); Storage.setItem("systempilot.automation.enabled.v1", "false").catch(() => {}); } }).catch(() => {});
  const recordAudit = (message: string) => { const next = [(new Date()).toLocaleString() + " · " + message, ...auditLog()].slice(0, 100); auditLog.set(next); Storage.setItem("systempilot.audit.v1", JSON.stringify(next)).catch(() => {}); };
  const setHistoryRetention = (limit: number) => {
    if (!HISTORY_RETENTION_OPTIONS.includes(limit as HistoryRetention)) return;
    const safeLimit = limit as HistoryRetention;
    historyRetention.set(safeLimit);
    const trimmed = history().slice(-safeLimit);
    history.set(trimmed);
    Storage.setItem("systempilot.history-retention.v1", String(safeLimit)).catch(() => {});
    if (permissions().local_history) {
      Storage.setItem("systempilot.resource-history.v1", JSON.stringify(trimmed)).then(() => historyStatus.set("Retention updated · saved on this device")).catch(() => historyStatus.set("Retention updated for this session; device storage could not be updated"));
    }
    recordAudit("Resource history retention set to " + safeLimit + " samples");
  };
  const selectedPid = signal<number | null>(null);
  const processQuery = signal("");
  const processSort = signal("cpu");
  const visibleProcesses = () => {
    const query = processQuery().trim().toLowerCase();
    return snapshot().processes
      .filter((item) => !query || item.name.toLowerCase().includes(query) || String(item.pid).includes(query))
      .slice()
      .sort((a, b) => processSort() === "memory" ? b.memory_bytes - a.memory_bytes : processSort() === "name" ? a.name.localeCompare(b.name) : b.cpu_percent - a.cpu_percent);
  };
  const selectedProcess = () => snapshot().processes.find((item) => item.pid === selectedPid());
  const evaluateAutomation = (value: Snapshot) => {
    if (!automationEnabled()) { automationStatus.set("Local threshold rules are off."); lastAutomationFingerprint.set(""); return; }
    const warnings: string[] = [];
    const thresholds = automationThresholds();
    if (value.cpu_percent >= thresholds.cpu) warnings.push("CPU ≥ " + thresholds.cpu + "%");
    if (percent(value.memory_used_bytes, value.memory_total_bytes) >= thresholds.memory) warnings.push("Memory ≥ " + thresholds.memory + "%");
    if (percent(value.storage_used_bytes, value.storage_total_bytes) >= thresholds.storage) warnings.push("Storage ≥ " + thresholds.storage + "%");
    const fingerprint = warnings.join(" · ");
    automationStatus.set(fingerprint ? "Threshold alert: " + fingerprint : "All monitored resources are below alert thresholds.");
    if (fingerprint && fingerprint !== lastAutomationFingerprint()) recordAudit("Automation alert: " + fingerprint);
    lastAutomationFingerprint.set(fingerprint);
  };
  const setAutomation = (enabled: boolean) => { if (enabled && !permissions().automation_rules) { automationStatus.set("Grant Local automation rules permission in Settings first."); return; } automationEnabled.set(enabled); Storage.setItem("systempilot.automation.enabled.v1", String(enabled)).catch(() => {}); lastAutomationFingerprint.set(""); automationStatus.set(enabled ? "Rules enabled; evaluated on each refresh." : "Local threshold rules are off."); recordAudit("Automation rules " + (enabled ? "enabled" : "disabled")); if (enabled) evaluateAutomation(snapshot()); };
  const setAutomationThreshold = (key: "cpu" | "memory" | "storage", value: number) => {
    if (!Number.isInteger(value) || value < 50 || value > 99) return;
    const next = { ...automationThresholds(), [key]: value };
    automationThresholds.set(next);
    Storage.setItem("systempilot.automation.thresholds.v1", JSON.stringify(next)).catch(() => {});
    lastAutomationFingerprint.set("");
    recordAudit("Automation " + key + " threshold set to " + value + "%");
    if (automationEnabled()) evaluateAutomation(snapshot());
  };
  const scanDirectory = () => {
    if (!permissions().directory_analysis) { directoryStatus.set("Grant Directory analysis permission in Settings first."); return; }
    const path = directoryPath().trim();
    if (!path) { directoryStatus.set("Enter an absolute directory path first."); return; }
    try { const result = JSON.parse(SystemInfo.directoryUsage(path, permissions().directory_analysis)) as DirectoryReport; directoryReport.set(result); directoryStatus.set(result.error ? result.error : result.supported ? (result.truncated ? "Scan reached its safety limit; totals are partial." : "Directory scan completed.") : "Directory analysis is not supported on this platform."); recordAudit("Directory scan: " + path + (result.error ? " (error)" : "")); }
    catch { directoryReport.set(null); directoryStatus.set("Directory scan failed; check the path and permissions."); }
  };
  const openDirectory = (path?: string) => {
    if (!permissions().directory_analysis) { fileListing.set(null); fileExplorerStatus.set("Grant Directory analysis permission in Settings first."); return; }
    const requested = (path ?? directoryPath()).trim();
    if (!requested) { fileExplorerStatus.set("Enter an absolute directory path first."); return; }
    try {
      const result = JSON.parse(SystemInfo.directoryEntries(requested, permissions().directory_analysis)) as FileListing;
      fileListing.set(result);
      if (result.supported && !result.error) directoryPath.set(result.path);
      fileExplorerStatus.set(result.error || (!result.supported ? "File listing is not supported on this target." : result.truncated ? "Showing the first 200 entries. Narrow the directory to see more." : result.entries.length + " entries loaded."));
      recordAudit("File explorer opened: " + requested + (result.error ? " (error)" : ""));
    } catch {
      fileListing.set(null);
      fileExplorerStatus.set("Directory listing failed; check the path and permissions.");
    }
  };
  const loadAndroidFolder = async (documentId = "", nextStack: string[] = []) => {
    if (!permissions().directory_analysis) {
      androidFolderStatus.set("Grant Directory analysis permission in Settings first.");
      fileListing.set(null);
      return;
    }
    androidFolderLoading.set(true);
    androidFolderStatus.set("Reading folder metadata through Android's document provider…");
    try {
      const result = JSON.parse(SystemInfo.androidFolderEntries(documentId, true)) as FileListing;
      if (!result.supported || result.error) {
        fileListing.set(null);
        androidFolderStatus.set(result.error || "Android folder access is unavailable.");
        return;
      }
      fileListing.set(result);
      androidFolderUri.set("saved");
      androidFolderStack.set(nextStack);
      androidFolderStatus.set(result.truncated ? "Showing the first 200 direct children." : "Folder metadata loaded. File contents were not opened.");
    } catch (error) {
      fileListing.set(null);
      androidFolderStatus.set("Could not list Android folder: " + String(error));
    } finally {
      androidFolderLoading.set(false);
    }
  };
  const openAndroidDirectory = (documentId: string) => loadAndroidFolder(documentId, [...androidFolderStack(), documentId]);
  const goUpAndroidDirectory = () => {
    const next = androidFolderStack().slice(0, -1);
    loadAndroidFolder(next[next.length - 1] ?? "", next);
  };
  const revokeAndroidFolder = () => {
    try {
      const result = JSON.parse(SystemInfo.revokeAndroidFolder()) as { success: boolean; error?: string };
      if (!result.success) { androidFolderStatus.set(result.error || "Could not revoke Android folder access."); return; }
      androidFolderUri.set("");
      androidFolderStack.set([]);
      fileListing.set(null);
      androidFolderStatus.set("Persisted Android folder access revoked and local grant record removed.");
      recordAudit("Android Storage Access Framework grant revoked");
    } catch (error) {
      androidFolderStatus.set("Could not revoke Android folder access: " + String(error));
    }
  };
  const chooseAndroidFolder = async () => {
    if (!permissions().directory_analysis) { androidFolderStatus.set("Grant Directory analysis permission in Settings first."); return; }
    androidFolderStatus.set("Waiting for Android folder picker…");
    try {
      const uri = await SystemInfo.pickFolder();
      androidFolderUri.set(uri);
      recordAudit("Android Storage Access Framework folder grant saved");
      await loadAndroidFolder("", []);
    } catch (error) {
      androidFolderStatus.set(String(error));
    }
  };
  permissionsReady.then(() => {
    if (snapshot().platform === "android" && permissions().directory_analysis) { androidFolderUri.set("saved"); loadAndroidFolder("", []); }
  }).catch(() => {});
  const setPermission = (id: PermissionId, enabled: boolean) => { const next = { ...permissions(), [id]: enabled }; permissions.set(next); Storage.setItem("systempilot.permissions.v1", JSON.stringify(next)).catch(() => {}); const filtered = applyPermissionPreferences(readSnapshot(next), next); snapshot.set(filtered); recordAudit("Permission " + id + " " + (enabled ? "granted" : "revoked")); if (id === "process_inventory" && !enabled) selectedPid.set(null); if (id === "directory_analysis" && !enabled) { directoryReport.set(null); directoryStatus.set("Directory analysis permission is disabled; previous results were cleared."); fileListing.set(null); androidFolderStack.set([]); androidFolderStatus.set("Directory analysis permission is disabled; Android folder listing cleared. The saved system grant remains until explicitly revoked."); fileExplorerStatus.set("Directory analysis permission is disabled; file listing cleared."); } if (id === "local_history" && !enabled) { history.set([]); historyStatus.set("Local history permission is disabled"); Storage.setItem("systempilot.resource-history.v1", "[]").catch(() => {}); } if (id === "local_history" && enabled) { history.set([toResourceSample(filtered)]); historyStatus.set("Local history permission granted"); } if (id === "automatic_monitoring" && !enabled) setAutoRefresh(0); if (id === "automation_rules" && !enabled) setAutomation(false); if (id === "clipboard_export" && !enabled) exportStatus.set("Clipboard access permission revoked."); };
  const refresh = () => {
    const next = applyPermissionPreferences(readSnapshot(permissions()), permissions());
    evaluateAutomation(next);
    snapshot.set(next);
    if (historyReady()) {
      if (!permissions().local_history) return;
      const updated = [...history(), toResourceSample(next)].slice(-historyRetention());
      history.set(updated);
      Storage.setItem("systempilot.resource-history.v1", JSON.stringify(updated)).then(() => {
        historyStatus.set("Saved on this device");
      }).catch(() => {
        historyStatus.set("Could not save history — using session memory");
      });
    }
  };
  const exportHistory = async () => {
    if (!permissions().clipboard_export) { exportStatus.set("Clipboard permission is disabled in Settings"); return; }
    if (!permissions().local_history) { exportStatus.set("Grant Local history permission before exporting history"); return; }
    try { await Clipboard.writeText(JSON.stringify({ schema: "systempilot.history.v1", exported_at: new Date().toISOString(), samples: history() }, null, 2)); exportStatus.set("History JSON copied to clipboard"); recordAudit("Resource history exported to clipboard"); }
    catch { exportStatus.set("Clipboard access denied or unavailable"); }
  };
  const exportSettings = async () => {
    if (!permissions().clipboard_export) { exportStatus.set("Clipboard permission is disabled in Settings"); return; }
    try { await Clipboard.writeText(JSON.stringify({ schema: "systempilot.settings.v1", auto_refresh_seconds: autoRefreshSeconds(), history_retention_samples: historyRetention(), automation_enabled: automationEnabled(), automation_thresholds: automationThresholds(), permissions: permissions() }, null, 2)); exportStatus.set("Settings JSON copied to clipboard"); recordAudit("Settings exported to clipboard"); }
    catch { exportStatus.set("Clipboard access denied or unavailable"); }
  };
  const importSettings = async () => {
    if (!permissions().clipboard_export) { exportStatus.set("Clipboard permission is disabled in Settings"); return; }
    try {
      const raw = await Clipboard.readText();
      const parsed = JSON.parse(raw) as { schema?: string; auto_refresh_seconds?: number; history_retention_samples?: number; automation_enabled?: boolean; automation_thresholds?: Record<string, unknown>; permissions?: Record<string, unknown> };
      const importedThresholds = parsed.automation_thresholds;
      const thresholdsValid = importedThresholds === undefined || (["cpu", "memory", "storage"] as const).every((key) => typeof importedThresholds[key] === "number" && Number.isInteger(importedThresholds[key]) && (importedThresholds[key] as number) >= 50 && (importedThresholds[key] as number) <= 99);
      if (parsed.schema !== "systempilot.settings.v1" || ![0, 5, 15, 30, 60].includes(Number(parsed.auto_refresh_seconds)) || (parsed.history_retention_samples !== undefined && !HISTORY_RETENTION_OPTIONS.includes(parsed.history_retention_samples as HistoryRetention)) || (parsed.automation_enabled !== undefined && typeof parsed.automation_enabled !== "boolean") || !thresholdsValid) { exportStatus.set("Clipboard does not contain valid SystemPilot settings"); return; }
      if (parsed.permissions && typeof parsed.permissions === "object") { const imported = { ...DEFAULT_PERMISSIONS }; for (const definition of PERMISSION_DEFINITIONS) if (typeof parsed.permissions[definition.id] === "boolean") imported[definition.id] = parsed.permissions[definition.id] as boolean; permissions.set(imported); Storage.setItem("systempilot.permissions.v1", JSON.stringify(imported)).catch(() => {}); const current = applyPermissionPreferences(readSnapshot(imported), imported); snapshot.set(current); if (!imported.process_inventory) selectedPid.set(null); if (!imported.directory_analysis) { directoryReport.set(null); directoryStatus.set("Directory analysis permission is disabled; previous results were cleared."); fileListing.set(null); androidFolderStack.set([]); androidFolderStatus.set("Directory analysis permission is disabled; Android folder listing cleared."); fileExplorerStatus.set("Directory analysis permission is disabled; file listing cleared."); } if (!imported.local_history) { history.set([]); historyStatus.set("Local history permission is disabled"); Storage.setItem("systempilot.resource-history.v1", "[]").catch(() => {}); } else { history.set([toResourceSample(current)]); historyStatus.set("Local history permission granted"); } if (!imported.automatic_monitoring) setAutoRefresh(0); if (!imported.automation_rules) setAutomation(false); if (!imported.clipboard_export) exportStatus.set("Clipboard access permission revoked by imported settings."); }
      setAutoRefresh(Number(parsed.auto_refresh_seconds));
      setHistoryRetention(parsed.history_retention_samples ?? 30);
      if (importedThresholds) {
        const next = { cpu: importedThresholds.cpu as number, memory: importedThresholds.memory as number, storage: importedThresholds.storage as number };
        automationThresholds.set(next);
        Storage.setItem("systempilot.automation.thresholds.v1", JSON.stringify(next)).catch(() => {});
      }
      if (typeof parsed.automation_enabled === "boolean") setAutomation(parsed.automation_enabled);
      exportStatus.set("Settings imported and saved on this device"); recordAudit("Settings imported from clipboard");
    } catch { exportStatus.set("Could not read valid settings from clipboard"); }
  };
  const exportDiagnostics = async () => {
    if (!permissions().clipboard_export) { exportStatus.set("Clipboard permission is disabled in Settings"); return; }
    try {
      const bundle = {
        schema: "systempilot.diagnostics.v1",
        exported_at: new Date().toISOString(),
        app: { name: "SystemPilot", mode: "local-first-read-only" },
        platform: snapshot().platform,
        capabilities: snapshot().capabilities,
        permission_diagnostics: snapshot().permission_diagnostics,
        app_permissions: permissions(),
        accelerator_inventory: snapshot().accelerator_devices.map((device) => ({
          kind: device.kind, name: device.name, vendor: device.vendor,
          driver: device.driver, interface: device.interface,
          runtime_status: device.runtime_status,
          utilization_status: device.utilization_status,
          detection_basis: device.detection_basis
        })),
        monitoring: { interval_seconds: autoRefreshSeconds(), lifecycle: lifecycle() },
        safety: { process_termination: false, service_mutation: false, startup_mutation: false, firewall_mutation: false, automatic_elevation: false, telemetry_upload: false, plugin_execution: false }
      };
      await Clipboard.writeText(JSON.stringify(bundle, null, 2));
      exportStatus.set("Privacy-filtered diagnostics copied to clipboard");
      recordAudit("Privacy-filtered diagnostics exported to clipboard");
    } catch { exportStatus.set("Clipboard access denied or unavailable"); }
  };
  const clearHistory = () => {
    const empty: ResourceSample[] = [];
    history.set(empty);
    recordAudit("Resource history cleared");
    Storage.setItem("systempilot.resource-history.v1", JSON.stringify(empty)).then(() => {
      historyStatus.set("History cleared on this device");
    }).catch(() => {
      historyStatus.set("History cleared for this session; device storage could not be updated");
    });
  };
  const autoRefreshSeconds = signal(0);
  const setAutoRefresh = (seconds: number) => {
    const safeSeconds = [0, 5, 15, 30, 60].includes(seconds) ? seconds : 0;
    const allowed = safeSeconds === 0 || permissions().automatic_monitoring;
    autoRefreshSeconds.set(allowed ? safeSeconds : 0);
    Storage.setItem("systempilot.auto-refresh-seconds.v1", String(allowed ? safeSeconds : 0)).catch(() => {});
    recordAudit("Automatic monitoring interval set to " + (allowed ? safeSeconds : 0) + " seconds");
  };
  effect(() => {
    const seconds = autoRefreshSeconds();
    const appState = lifecycle();
    if (seconds <= 0 || appState === "background") return;
    const timer = setInterval(() => refresh(), seconds * 1000);
    cleanup(() => clearInterval(timer));
  });
  Storage.getItem("systempilot.auto-refresh-seconds.v1").then(async (stored) => {
    await permissionsReady;
    const saved = Number(stored);
    if ([5, 15, 30, 60].includes(saved) && permissions().automatic_monitoring) setAutoRefresh(saved);
    else if ([5, 15, 30, 60].includes(saved)) Storage.setItem("systempilot.auto-refresh-seconds.v1", "0").catch(() => {});
  }).catch(() => {});
  const pages = ["Overview", "Processes", "Hardware", "Storage", "Files", "Network", "History", "Services", "Automation", "Security", "Settings"];
  const pageRows = [pages.slice(0, 4), pages.slice(4, 8), pages.slice(8, 11)];
  const pageLabel = (name: string) => name;
  const disposeShortcuts = keymap.bind({ "mod+r": () => refresh(), "mod+1": () => page.set("Overview"), "mod+2": () => page.set("Processes"), "mod+3": () => page.set("Hardware"), "mod+4": () => page.set("Storage"), "mod+5": () => page.set("Files"), "mod+6": () => page.set("Network"), "mod+7": () => page.set("History"), "mod+8": () => page.set("Services"), "mod+9": () => page.set("Automation"), "mod+0": () => page.set("Settings") }, { when: "notEditing" });
  cleanup(() => disposeShortcuts());
  const mem = () => percent(snapshot().memory_used_bytes, snapshot().memory_total_bytes);
  const disk = () => percent(snapshot().storage_used_bytes, snapshot().storage_total_bytes);

  return (
    <View class="flex-1 bg-background" style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}>
      <View class="flex-1 flex-col md:flex-row" style={{ gap: 0 }}>
        <View class="hidden border-r border-border bg-card p-3 md:flex" style={{ width: 248, gap: 10 }}>
          <View class="flex-row items-center gap-3 px-2 py-4">
            <View class="h-11 w-11 items-center justify-center rounded-2xl bg-primary">
              <Text class="text-lg font-bold text-primary-foreground">SP</Text>
            </View>
            <View style={{ gap: 2 }}>
              <Text class="text-base font-bold tracking-tight text-foreground">SystemPilot</Text>
              <Text class="text-xs font-semibold tracking-widest text-muted-foreground">SYSTEM CONSOLE</Text>
            </View>
          </View>
          <View class="px-2 pb-1"><Text class="text-xs font-bold tracking-widest text-muted-foreground">WORKSPACE</Text></View>
          <Each of={pages}>{(item) => <NavItem title={pageLabel(item())} active={page() === item()} onPress={() => page.set(item())} />}</Each>
          <View class="mt-auto rounded-2xl border border-border bg-background p-3" style={{ gap: 7 }}>
            <View class="flex-row items-center gap-2">
              <View class="h-2 w-2 rounded-full bg-green-500" />
              <Text class="text-xs font-semibold text-green-500">LOCAL SESSION</Text>
            </View>
            <Text class="text-sm font-semibold text-foreground">{snapshot().hostname}</Text>
            <Text class="text-xs text-muted-foreground">{snapshot().platform} · Read-only mode</Text>
          </View>
        </View>

        <View class="flex-col gap-1 border-b border-border bg-card p-2 md:hidden" style={{ flexShrink: 0, minHeight: 150 }}>
          <Each of={pageRows}>{(row) => (
            <View class="flex-row gap-1">
              <Each of={row()}>{(item) => <MobileNavItem title={pageLabel(item())} active={page() === item()} onPress={() => page.set(item())} />}</Each>
            </View>
          )}</Each>
        </View>

        <View class="flex-1" style={{ minWidth: 0 }}>
          <View class="flex-row items-center justify-between border-b border-border bg-card/70 px-5 py-4" style={{ gap: 12 }}>
            <View style={{ gap: 4, flex: 1 }}>
              <Text class="text-xs font-bold tracking-widest text-primary">SystemPilot</Text>
              <Text class="text-xl font-bold tracking-tight text-foreground">{pageLabel(page())}</Text>
              <Text class="text-xs text-muted-foreground">{snapshot().hostname} · Uptime {duration(snapshot().uptime_seconds)}</Text>
            </View>
            <View class="flex-row items-center gap-2">
              <View class="flex-row items-center rounded-full border border-green-500/20 bg-green-500/10 px-3 py-2" style={{ gap: 6 }}>
                <View class="h-1.5 w-1.5 rounded-full bg-green-500" />
                <Text class="text-xs font-semibold text-green-500">LOCAL ONLY</Text>
              </View>
              <BaseButton onPress={refresh} class="rounded-xl bg-primary px-4 py-2">
                <Text class="font-semibold text-primary-foreground">↻ Refresh</Text>
              </BaseButton>
            </View>
          </View>

          <Scroll contentStyle={{ padding: 20, gap: 16 }}>
            {page() === "Overview" ? (
              <>
                <View class="overflow-hidden rounded-3xl border border-primary/20 bg-card p-5" style={{ gap: 14 }}>
                  <View class="flex-row items-center justify-between" style={{ gap: 10 }}>
                    <View style={{ gap: 5, flex: 1 }}>
                      <Text class="text-xs font-bold tracking-widest text-primary">SYSTEM OVERVIEW</Text>
                      <Text class="text-2xl font-bold tracking-tight text-foreground">Your device, at a glance.</Text>
                      <Text class="text-sm text-muted-foreground">A live, local snapshot of system health and resource usage.</Text>
                    </View>
                    <View class="h-12 w-12 items-center justify-center rounded-2xl bg-primary/10"><Text class="text-xl font-bold text-primary">◈</Text></View>
                  </View>
                  <View class="flex-row flex-wrap items-center gap-2">
                    <View class="rounded-full border border-green-500/20 bg-green-500/10 px-3 py-1.5"><Text class="text-xs font-semibold text-green-500">● READ-ONLY</Text></View>
                    <View class="rounded-full border border-border bg-background px-3 py-1.5"><Text class="text-xs font-semibold text-muted-foreground">{snapshot().platform.toUpperCase()}</Text></View>
                    <View class="rounded-full border border-border bg-background px-3 py-1.5"><Text class="text-xs font-semibold text-muted-foreground">{PERMISSION_DEFINITIONS.filter((item) => permissions()[item.id]).length}/16 PERMISSIONS</Text></View>
                  </View>
                </View>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
                  <MetricCard title="CPU LOAD" value={snapshot().cpu_percent.toFixed(1) + "%"} detail="Current aggregate utilization" amount={snapshot().cpu_percent} />
                  <MetricCard title="MEMORY" value={bytes(snapshot().memory_used_bytes)} detail={bytes(snapshot().memory_total_bytes) + " total · " + mem().toFixed(0) + "% used"} amount={mem()} />
                  <MetricCard title="STORAGE" value={bytes(snapshot().storage_used_bytes)} detail={bytes(snapshot().storage_total_bytes) + " total · " + disk().toFixed(0) + "% used"} amount={disk()} />
                </View>
                <View class="rounded-2xl border border-border bg-card p-4" style={{ gap: 9 }}>
                  <View class="flex-row items-center justify-between">
                    <Text class="font-semibold text-foreground">Resource intelligence</Text>
                    <Text class="text-xs font-semibold text-primary">{analyzeResourceHealth(snapshot(), permissions()).level.toUpperCase()}</Text>
                  </View>
                  <Text class="text-xs text-muted-foreground">Measured signals: {analyzeResourceHealth(snapshot(), permissions()).measured.join(" · ") || "None"}</Text>
                  {analyzeResourceHealth(snapshot(), permissions()).findings.map((finding) => <Text class="text-sm text-foreground">• {finding}</Text>)}
                  <Text class="text-xs text-muted-foreground">Snapshot-based diagnostics only. These thresholds are heuristics, not a diagnosis, forecast, or proof of a memory leak. Missing metrics are excluded rather than treated as zero.</Text>
                </View>
                <View class="rounded-2xl border border-border bg-card p-4" style={{ gap: 12 }}>
                  <View class="flex-row items-center justify-between">
                    <Text class="font-semibold text-foreground">Top processes</Text>
                    <BaseButton onPress={() => page.set("Processes")} class="rounded-lg px-3 py-2"><Text class="text-sm text-primary">View all →</Text></BaseButton>
                  </View>
                  <View class="flex-row border-b border-border pb-2">
                    <Text class="flex-1 text-xs text-muted-foreground">PROCESS</Text>
                    <Text class="w-16 text-xs text-muted-foreground">PID</Text>
                    <Text class="w-16 text-xs text-muted-foreground">CPU</Text>
                    <Text class="w-20 text-xs text-muted-foreground">MEMORY</Text>
                  </View>
                  <Each of={snapshot().processes.slice(0, 6)}>{(proc) => (
                    <View class="flex-row items-center border-b border-border py-2">
                      <Text class="flex-1 text-sm text-foreground">{proc().name}</Text>
                      <Text class="w-16 text-xs text-muted-foreground">{proc().pid}</Text>
                      <Text class="w-16 text-xs text-foreground">{proc().cpu_percent.toFixed(1)}%</Text>
                      <Text class="w-20 text-xs text-muted-foreground">{bytes(proc().memory_bytes)}</Text>
                    </View>
                  )}</Each>
                  {snapshot().processes.length === 0 ? <Text class="text-sm text-muted-foreground">{permissions().process_inventory ? "No process details are available on this target." : "Process inventory permission is denied. Grant it in Settings to view process metadata."}</Text> : null}
                </View>
                <View class="rounded-2xl border border-border bg-card p-4" style={{ gap: 8 }}>
                  <Text class="font-semibold text-foreground">Capability status</Text>
                  <Text class="text-sm text-muted-foreground">System metrics: {snapshot().capabilities.system_metrics ? "Available" : "Unavailable"}</Text>
                  <Text class="text-sm text-muted-foreground">Process inventory: {snapshot().capabilities.process_inventory ? "Available" : "Unavailable"}</Text>
                  <Text class="text-sm text-muted-foreground">Process termination: Disabled in MVP</Text>
                  <Text class="text-sm text-muted-foreground">Service control: Disabled in MVP</Text>
                  <Text class="text-xs text-muted-foreground">SystemPilot is read-only by default. Unsupported platform capabilities are never simulated.</Text>
                </View>
              </>
            ) : page() === "Processes" ? (
              <View class="rounded-2xl border border-border bg-card p-4" style={{ gap: 12 }}>
                <Text class="font-semibold text-foreground">Process inventory · read only</Text>
                <Text class="text-xs text-muted-foreground">Search by process name or PID. Ending processes is intentionally unavailable in this MVP.</Text>
                <Input value={processQuery()} onChange={({ value }) => processQuery.set(value)} placeholder="Search processes or PID…" accessibilityLabel="Search processes by name or PID" style={{ borderWidth: 1, borderColor: "var(--color-border)", borderRadius: 12, padding: 12 }} />
                <View class="flex-row flex-wrap gap-2">
                  <BaseButton onPress={() => processSort.set("cpu")} class={processSort() === "cpu" ? "rounded-lg bg-primary px-3 py-2" : "rounded-lg bg-muted px-3 py-2"}><Text class={processSort() === "cpu" ? "text-primary-foreground text-xs" : "text-foreground text-xs"}>Sort: CPU</Text></BaseButton>
                  <BaseButton onPress={() => processSort.set("memory")} class={processSort() === "memory" ? "rounded-lg bg-primary px-3 py-2" : "rounded-lg bg-muted px-3 py-2"}><Text class={processSort() === "memory" ? "text-primary-foreground text-xs" : "text-foreground text-xs"}>Sort: Memory</Text></BaseButton>
                  <BaseButton onPress={() => processSort.set("name")} class={processSort() === "name" ? "rounded-lg bg-primary px-3 py-2" : "rounded-lg bg-muted px-3 py-2"}><Text class={processSort() === "name" ? "text-primary-foreground text-xs" : "text-foreground text-xs"}>Sort: Name</Text></BaseButton>
                </View>
                <Text class="text-xs text-muted-foreground">Showing {visibleProcesses().length} of {snapshot().processes.length} processes</Text>
                <Each of={visibleProcesses()}>{(proc) => (
                  <BaseButton onPress={() => selectedPid.set(proc().pid)} class="w-full rounded-lg border-b border-border py-3 text-left">
                    <View class="flex-row items-center">
                      <View class="flex-1" style={{ gap: 3 }}>
                        <Text class="text-sm font-semibold text-foreground">{proc().name}</Text>
                        <Text class="text-xs text-muted-foreground">PID {proc().pid} · {proc().status}</Text>
                      </View>
                      <View style={{ width: 72, gap: 3 }}>
                        <Text class="text-xs text-foreground">{proc().cpu_percent.toFixed(1)}% CPU</Text>
                        <Text class="text-xs text-muted-foreground">{bytes(proc().memory_bytes)}</Text>
                      </View>
                    </View>
                  </BaseButton>
                )}</Each>
                {selectedProcess() ? (
                  <View class="rounded-xl border border-border bg-muted p-4" style={{ gap: 8 }}>
                    <View class="flex-row items-center justify-between">
                      <Text class="font-semibold text-foreground">Process details</Text>
                      <BaseButton onPress={() => selectedPid.set(null)} class="rounded-lg px-2 py-1">
                        <Text class="text-xs text-primary">Clear</Text>
                      </BaseButton>
                    </View>
                    <Text class="text-sm text-foreground">{selectedProcess()!.name}</Text>
                    <Text class="text-xs text-muted-foreground">PID: {selectedProcess()!.pid}</Text>
                    <Text class="text-xs text-muted-foreground">State: {selectedProcess()!.status}</Text>
                    <Text class="text-xs text-muted-foreground">CPU usage: {selectedProcess()!.cpu_percent.toFixed(2)}%</Text>
                    <Text class="text-xs text-muted-foreground">Memory: {bytes(selectedProcess()!.memory_bytes)}</Text>
                    <Text class="text-xs text-muted-foreground">Read-only inspection. No process signals or termination controls are exposed.</Text>
                  </View>
                ) : null}
                {snapshot().processes.length === 0 ? <Text class="text-sm text-muted-foreground">No process entries are exposed by this platform.</Text> : visibleProcesses().length === 0 ? <Text class="text-sm text-muted-foreground">No matching processes. Try another name or PID.</Text> : null}
              </View>
            ) : page() === "Hardware" ? (
              <View class="rounded-2xl border border-border bg-card p-4" style={{ gap: 12 }}>
                <Text class="font-semibold text-foreground">CPU cores</Text>
                <Each of={snapshot().cpu_cores}>{(core) => (
                  <View class="border-b border-border py-2" style={{ gap: 5 }}>
                    <View class="flex-row items-center justify-between">
                      <Text class="text-sm text-foreground">{core().name || "Core " + core().index}</Text>
                      <Text class="text-xs text-muted-foreground">{core().usage_percent.toFixed(1)}% · {core().frequency_mhz} MHz</Text>
                    </View>
                    <View class="h-2 overflow-hidden rounded-full bg-muted">
                      <View class="h-2 rounded-full bg-primary" style={{ width: `${Math.max(0, Math.min(100, core().usage_percent))}%` }} />
                    </View>
                  </View>
                )}</Each>
                {snapshot().cpu_cores.length === 0 ? <Text class="text-sm text-muted-foreground">Per-core telemetry is unavailable on this target.</Text> : null}
                <Text class="font-semibold text-foreground">Memory inventory</Text>
                <View class="rounded-xl border border-border p-3" style={{ gap: 7 }}>
                  <Text class="text-sm font-semibold text-foreground">Physical RAM</Text>
                  <Text class="text-xs text-muted-foreground">{bytes(snapshot().memory_used_bytes)} used · {bytes(snapshot().memory_available_bytes)} available · {bytes(snapshot().memory_total_bytes)} total</Text>
                  <View class="h-2 overflow-hidden rounded-full bg-muted"><View class="h-2 rounded-full bg-primary" style={{ width: `${percent(snapshot().memory_used_bytes, snapshot().memory_total_bytes)}%` }} /></View>
                  <Text class="text-xs text-muted-foreground">Swap / pagefile: {bytes(snapshot().swap_used_bytes)} used · {bytes(snapshot().swap_total_bytes)} total</Text>
                  <Text class="text-xs text-muted-foreground">Virtual-memory backing (RAM + swap): {bytes(snapshot().virtual_memory_backing_used_bytes)} used · {bytes(snapshot().virtual_memory_backing_total_bytes)} capacity</Text>
                  <Text class="text-xs text-muted-foreground">OS cache: {snapshot().memory_cached_bytes == null ? "Not exposed" : bytes(snapshot().memory_cached_bytes ?? 0)} · Buffers: {snapshot().memory_buffers_bytes == null ? "Not exposed" : bytes(snapshot().memory_buffers_bytes ?? 0)}</Text>
                  <Text class="text-xs text-muted-foreground">Linux commit accounting: {snapshot().memory_committed_bytes == null ? "Not exposed" : bytes(snapshot().memory_committed_bytes ?? 0) + " committed"} · Limit: {snapshot().memory_commit_limit_bytes == null ? "Not exposed" : bytes(snapshot().memory_commit_limit_bytes ?? 0)}</Text>
                  <Text class="text-sm font-semibold text-foreground">Memory pressure (Linux PSI)</Text>
                  <Text class="text-xs text-muted-foreground">Stall time avg10: {optionalPercent(snapshot().memory_pressure_avg10_percent)} · avg60: {optionalPercent(snapshot().memory_pressure_avg60_percent)} · avg300: {optionalPercent(snapshot().memory_pressure_avg300_percent)}</Text>
                  <Text class="text-xs text-muted-foreground">Cumulative memory stall time: {snapshot().memory_pressure_total_us == null ? "Not exposed" : ((snapshot().memory_pressure_total_us ?? 0) / 1000000).toFixed(2) + " seconds"}</Text>
                  <Text class="text-xs text-muted-foreground">PSI measures time tasks are stalled waiting for memory resources; it is a pressure signal, not RAM usage or a prediction. Other operating systems may not expose this interface.</Text>
                  <Text class="text-xs text-muted-foreground">Virtual-memory backing is a capacity summary, not process virtual address-space usage or a promise that all backing is immediately allocatable.</Text>
                  <Text class="text-sm font-semibold text-foreground">Swap devices / pagefile</Text>
                  <Each of={snapshot().swap_devices}>{(device) => <View class="flex-row items-center justify-between border-b border-border py-2"><View style={{ flex: 1, gap: 2 }}><Text class="text-xs font-semibold text-foreground">{device().name}</Text><Text class="text-xs text-muted-foreground">{device().kind} · Priority {device().priority ?? "Unknown"}</Text></View><Text class="text-xs text-muted-foreground">{bytes(device().used_bytes)} / {bytes(device().total_bytes)}</Text></View>}</Each>
                  {snapshot().swap_devices.length === 0 ? <Text class="text-xs text-muted-foreground">Per-device swap inventory is not exposed on this platform.</Text> : null}
                </View>
                <Text class="font-semibold text-foreground">GPU devices · best effort</Text>
                <Each of={snapshot().gpu_devices}>{(gpu) => (
                  <View class="border-b border-border py-2" style={{ gap: 4 }}>
                    <Text class="text-sm font-semibold text-foreground">{gpu().name}</Text>
                    <Text class="text-xs text-muted-foreground">Vendor {gpu().vendor_id} · Device {gpu().device_id} · VRAM capacity {gpu().vram_bytes == null ? "Unavailable" : bytes(gpu().vram_bytes ?? 0)}</Text>
                    <Text class="text-xs text-muted-foreground">VRAM used {gpu().vram_used_bytes == null ? "Not exposed" : bytes(gpu().vram_used_bytes ?? 0)} · Free {gpu().vram_free_bytes == null ? "Not exposed" : bytes(gpu().vram_free_bytes ?? 0)}</Text>
                    <Text class="text-xs text-muted-foreground">Shared GPU memory {gpu().shared_memory_used_bytes == null ? "usage not exposed" : bytes(gpu().shared_memory_used_bytes ?? 0) + " used"} · Capacity {gpu().shared_memory_total_bytes == null ? "not exposed" : bytes(gpu().shared_memory_total_bytes ?? 0)}</Text>
                    <Text class="text-xs text-muted-foreground">Memory type: {gpu().memory_type || "Unknown"} · Usage telemetry: {gpu().memory_usage_status || "not_exposed"}</Text>
                  </View>
                )}</Each>
                {snapshot().gpu_devices.length === 0 ? <Text class="text-xs text-muted-foreground">GPU inventory is not exposed by this platform adapter. Utilization is not reported.</Text> : null}
                <Text class="font-semibold text-foreground">AI & compute accelerators</Text>
                <Text class="text-xs text-muted-foreground">Read-only device discovery · runtime compatibility and live utilization are reported separately. No benchmark or accelerator workload is launched.</Text>
                <Each of={snapshot().accelerator_devices}>{(accelerator) => (
                  <View class="border-b border-border py-2" style={{ gap: 4 }}>
                    <View class="flex-row items-center justify-between">
                      <Text class="text-sm font-semibold text-foreground">{accelerator().name}</Text>
                      <Text class="rounded-md bg-primary/10 px-2 py-1 text-xs font-semibold text-primary">{accelerator().kind}</Text>
                    </View>
                    <Text class="text-xs text-muted-foreground">{accelerator().vendor} · Driver {accelerator().driver} · {accelerator().interface}</Text>
                    <Text class="text-xs text-muted-foreground">Vendor {accelerator().vendor_id || "Unknown"} · Device {accelerator().device_id || "Unknown"}</Text>
                    <Text class="text-xs text-muted-foreground">Identification: {accelerator().detection_basis === "integrated_chip_identity_inference" ? "Integrated chip identity (inferred)" : accelerator().detection_basis === "system_property_soc_inference" ? "SoC identity (inferred)" : "Operating-system device inventory"} · Runtime: {accelerator().runtime_status || "not_checked"} · Utilization: {accelerator().utilization_status || "not_exposed"}</Text>
                    <Text class="text-xs text-muted-foreground">{accelerator().runtime_detail || "Hardware detection does not confirm model execution support."}</Text>
                  </View>
                )}</Each>
                {snapshot().accelerator_devices.length === 0 ? <Text class="text-xs text-muted-foreground">{snapshot().accelerator_inventory_status === "denied" ? "Accelerator inventory permission has not been granted." : snapshot().accelerator_inventory_status === "unsupported" ? "Accelerator discovery is not implemented for this platform adapter yet." : "No supported accelerator was detected through the available operating-system interfaces."}</Text> : null}
                <Text class="font-semibold text-foreground">Battery status</Text>
                <Each of={snapshot().batteries}>{(battery) => (
                  <View class="flex-row items-center justify-between border-b border-border py-2">
                    <Text class="text-sm text-foreground">{battery().name} · {battery().status}</Text>
                    <Text class="text-sm text-muted-foreground">{battery().capacity_percent == null ? "Unavailable" : battery().capacity_percent + "%"}</Text>
                  </View>
                )}</Each>
                {snapshot().batteries.length === 0 ? <Text class="text-xs text-muted-foreground">Battery telemetry is unavailable on this platform or device.</Text> : null}
                <Text class="font-semibold text-foreground">Temperature sensors</Text>
                <Each of={snapshot().temperature_sensors}>{(sensor) => (
                  <View class="flex-row items-center justify-between border-b border-border py-2">
                    <Text class="text-sm text-foreground">{sensor().label}</Text>
                    <Text class="text-sm text-muted-foreground">{sensor().temperature_celsius == null ? "Unavailable" : (sensor().temperature_celsius ?? 0).toFixed(1) + " °C"}</Text>
                  </View>
                )}</Each>
                {snapshot().temperature_sensors.length === 0 ? <Text class="text-sm text-muted-foreground">No temperature sensors were exposed by the operating system.</Text> : null}
              </View>
            ) : page() === "Storage" ? (
              <View class="rounded-2xl border border-border bg-card p-4" style={{ gap: 12 }}>
                <Text class="font-semibold text-foreground">Mounted volumes</Text>
                <Text class="text-xs text-muted-foreground">Capacity utilization · used and available percentages</Text>
                <Text class="text-xs text-muted-foreground">Volume details · filesystem type and removable-media status when reported by the OS</Text>
                <Each of={snapshot().disks}>{(disk) => (
                  <View class="border-b border-border py-3" style={{ gap: 5 }}>
                    <Text class="text-sm font-semibold text-foreground">{disk().name || disk().mount_point}</Text>
                    <Text class="text-xs text-muted-foreground">{disk().mount_point} · {disk().file_system || "Unknown filesystem"}</Text>
                    <Text class="text-xs text-muted-foreground">{disk().kind} · {disk().is_removable ? "Removable media" : "Fixed / non-removable"}</Text>
                    <View class="h-2 overflow-hidden rounded-full bg-muted">
                      <View class="h-2 rounded-full bg-primary" style={{ width: `${percent(disk().used_bytes, disk().total_bytes)}%` }} />
                    </View>
                    <Text class="text-xs text-muted-foreground">{disk().used_percent.toFixed(1)}% used · {disk().available_percent.toFixed(1)}% free</Text>
                    <Text class="text-xs text-muted-foreground">{bytes(disk().used_bytes)} used · {bytes(disk().available_bytes)} free · {bytes(disk().total_bytes)} total</Text>
                  </View>
                )}</Each>
                {snapshot().disks.length === 0 ? <Text class="text-sm text-muted-foreground">{permissions().disk_inventory ? "Volume inventory is unavailable on this target." : "Storage inventory permission is denied. Grant it in Settings to view mounted volumes."}</Text> : null}
                <View class="mt-3 rounded-xl border border-border bg-muted p-3" style={{ gap: 10 }}>
                  <Text class="font-semibold text-foreground">Directory usage analyzer · bounded scan</Text>
                  <Text class="text-xs text-muted-foreground">Native adapter (unavailable in browser). Enter an absolute path you can read. Symlinks are skipped; traversal is limited to 5,000 entries and depth 5. No files are changed or deleted.</Text>
                  <Input value={directoryPath()} onChange={({ value }) => directoryPath.set(value)} placeholder="/home/username/Documents" accessibilityLabel="Absolute directory path to analyze" style={{ borderWidth: 1, borderColor: "var(--color-border)", borderRadius: 12, padding: 12 }} />
                  <BaseButton onPress={scanDirectory} class="self-start rounded-xl bg-primary px-4 py-2"><Text class="font-semibold text-primary-foreground">Analyze directory</Text></BaseButton>
                  <Text class="text-xs text-muted-foreground">{directoryStatus()}</Text>
                  {directoryReport() ? <View style={{ gap: 5 }}><Text class="text-sm text-foreground">Path: {directoryReport()!.path}</Text><Text class="text-sm text-foreground">Total size: {bytes(directoryReport()!.total_bytes)}</Text><Text class="text-sm text-foreground">Files: {directoryReport()!.file_count} · Directories: {directoryReport()!.directory_count}</Text><Text class="text-xs text-muted-foreground">{directoryReport()!.truncated ? "Partial result: safety limit reached." : directoryReport()!.supported ? "Complete within configured scan bounds." : "Not supported on this platform."}</Text></View> : null}
                </View>
              </View>
            ) : page() === "History" ? (
              <View class="rounded-2xl border border-border bg-card p-4" style={{ gap: 14 }}>
                <View style={{ gap: 4 }}>
                  <Text class="font-semibold text-foreground">Resource sample history</Text>
                  <Text class="text-xs text-muted-foreground">Up to {historyRetention()} resource samples, saved locally on this device. Samples are recorded by manual refresh or your selected automatic interval.</Text>
                  <Text class="text-xs text-muted-foreground">{historyStatus()}</Text>
                </View>
                <View style={{ gap: 7 }}>
                  <Text class="text-sm font-semibold text-foreground">History retention</Text>
                  <Text class="text-xs text-muted-foreground">Choose how many recent samples to keep. Older samples are trimmed locally when the limit changes.</Text>
                  <View class="flex-row flex-wrap gap-2">
                    {HISTORY_RETENTION_OPTIONS.map((limit) => <BaseButton onPress={() => setHistoryRetention(limit)} class={historyRetention() === limit ? "rounded-lg bg-primary px-3 py-2" : "rounded-lg border border-border px-3 py-2"}><Text class={historyRetention() === limit ? "text-xs font-semibold text-primary-foreground" : "text-xs text-foreground"}>{limit} samples</Text></BaseButton>)}
                  </View>
                </View>
                <View class="flex-row flex-wrap gap-2">
                  <View class="rounded-xl bg-muted p-3" style={{ minWidth: 90, gap: 3 }}>
                    <Text class="text-xs text-muted-foreground">Samples</Text>
                    <Text class="text-xl font-semibold text-foreground">{history().length}</Text>
                  </View>
                  <View class="rounded-xl bg-muted p-3" style={{ minWidth: 90, gap: 3 }}>
                    <Text class="text-xs text-muted-foreground">Window</Text>
                    <Text class="text-xl font-semibold text-foreground">{historyRetention()} max</Text>
                  </View>
                </View>
                <View style={{ gap: 8 }}>
                  <Text class="text-sm font-semibold text-foreground">Trend analytics · current history window</Text>
                  <Text class="text-xs text-muted-foreground">Average, minimum, maximum and first-to-latest change across the retained samples. Change is measured in percentage points, not relative percent.</Text>
                  <View class="flex-row flex-wrap gap-2">
                    <HistoryStatCard label="CPU" stats={historyStatistics(history(), "cpu_percent")} />
                    <HistoryStatCard label="Physical memory" stats={historyStatistics(history(), "memory_percent")} />
                    <HistoryStatCard label="Storage" stats={historyStatistics(history(), "storage_percent")} />
                  </View>
                </View>
                <View class="rounded-xl border border-border bg-muted p-3" style={{ gap: 12 }}>
                  <View style={{ gap: 3 }}>
                    <Text class="font-semibold text-foreground">Resource trends · last 12 samples</Text>
                    <Text class="text-xs text-muted-foreground">Each bar represents one saved sample. Bar height is percentage utilization.</Text>
                  </View>
                  <View style={{ gap: 5 }}>
                    <View class="flex-row items-center justify-between">
                      <Text class="text-xs font-semibold text-foreground">CPU</Text>
                      <Text class="text-xs text-muted-foreground">{history().length ? history()[history().length - 1].cpu_percent.toFixed(1) + "% latest" : "No data"}</Text>
                    </View>
                    <View class="flex-row items-end" style={{ height: 76, gap: 4 }}>
                      <Each of={history().slice(-12)}>{(sample) => (
                        <View class="flex-1 rounded-t bg-primary" style={{ height: Math.max(3, Math.min(100, sample().cpu_percent) * 0.7) }} />
                      )}</Each>
                    </View>
                  </View>
                  <View style={{ gap: 5 }}>
                    <View class="flex-row items-center justify-between">
                      <Text class="text-xs font-semibold text-foreground">Memory</Text>
                      <Text class="text-xs text-muted-foreground">{history().length ? history()[history().length - 1].memory_percent.toFixed(1) + "% latest" : "No data"}</Text>
                    </View>
                    <View class="flex-row items-end" style={{ height: 76, gap: 4 }}>
                      <Each of={history().slice(-12)}>{(sample) => (
                        <View class="flex-1 rounded-t bg-primary/70" style={{ height: Math.max(3, Math.min(100, sample().memory_percent) * 0.7) }} />
                      )}</Each>
                    </View>
                  </View>
                  <View style={{ gap: 5 }}>
                    <View class="flex-row items-center justify-between">
                      <Text class="text-xs font-semibold text-foreground">Storage</Text>
                      <Text class="text-xs text-muted-foreground">{history().length ? history()[history().length - 1].storage_percent.toFixed(1) + "% latest" : "No data"}</Text>
                    </View>
                    <View class="flex-row items-end" style={{ height: 76, gap: 4 }}>
                      <Each of={history().slice(-12)}>{(sample) => (
                        <View class="flex-1 rounded-t bg-primary/40" style={{ height: Math.max(3, Math.min(100, sample().storage_percent) * 0.7) }} />
                      )}</Each>
                    </View>
                  </View>
                </View>
                <Each of={history().slice().reverse()}>{(sample) => (
                  <View class="border-b border-border py-3" style={{ gap: 9 }}>
                    <Text class="text-xs font-semibold text-muted-foreground">{sample().time}</Text>
                    <HistoryBar label="CPU" value={sample().cpu_percent} />
                    <HistoryBar label="Memory" value={sample().memory_percent} />
                    <HistoryBar label="Storage" value={sample().storage_percent} />
                  </View>
                )}</Each>
                <View class="flex-row flex-wrap gap-2">
                  <BaseButton onPress={refresh} class="self-start rounded-xl bg-primary px-4 py-2">
                    <Text class="font-semibold text-primary-foreground">Record sample</Text>
                  </BaseButton>
                  <BaseButton onPress={clearHistory} class="self-start rounded-xl border border-border px-4 py-2">
                    <Text class="font-semibold text-foreground">Clear history</Text>
                  </BaseButton>
                  <BaseButton onPress={exportHistory} class="self-start rounded-xl border border-border px-4 py-2"><Text class="font-semibold text-foreground">Export JSON</Text></BaseButton>
                  <Text class="text-xs text-muted-foreground">{exportStatus()}</Text>
                </View>
              </View>
            ) : page() === "Files" ? (
              <View class="rounded-2xl border border-border bg-card p-4" style={{ gap: 14 }}>
                <View style={{ gap: 5 }}>
                  <Text class="font-semibold text-foreground">Read-only file explorer</Text>
                  <Text class="text-xs text-muted-foreground">Browse direct children of a directory you are authorized to access. Symlinks are skipped, each listing is limited to 200 entries, and file contents are never opened. Browser/WASM builds report unsupported.</Text>
                </View>
                <Input value={directoryPath()} onChange={({ value }) => directoryPath.set(value)} placeholder="/home/username/Documents or C:\Users\name" accessibilityLabel="Absolute directory path" style={{ borderWidth: 1, borderColor: "var(--color-border)", borderRadius: 12, padding: 12 }} />
                {snapshot().platform === "android" ? (
                  <View class="rounded-xl border border-border p-3" style={{ gap: 8 }}>
                    <Text class="text-sm font-semibold text-foreground">Android folder access · SAF</Text>
                    <Text class="text-xs text-muted-foreground">Choose a folder through Android's system picker. SystemPilot requests read-only access and stores the persistable grant locally.</Text>
                    <View class="flex-row flex-wrap gap-2">
                      <BaseButton onPress={chooseAndroidFolder} class="rounded-xl border border-border px-4 py-2"><Text class="font-semibold text-foreground">Choose Android folder</Text></BaseButton>
                      {androidFolderUri() ? <BaseButton onPress={() => loadAndroidFolder(androidFolderStack()[androidFolderStack().length - 1] ?? "", androidFolderStack())} disabled={androidFolderLoading()} class="rounded-xl border border-border px-4 py-2"><Text class="font-semibold text-foreground">Refresh folder</Text></BaseButton> : null}
                      {androidFolderUri() ? <BaseButton onPress={revokeAndroidFolder} class="rounded-xl border border-border px-4 py-2"><Text class="font-semibold text-foreground">Revoke access</Text></BaseButton> : null}
                    </View>
                    <Text class="text-xs text-muted-foreground">{androidFolderStatus()}</Text>
                    {androidFolderLoading() ? <Text class="text-xs text-muted-foreground">Loading…</Text> : null}
                  </View>
                ) : null}
                <View class="flex-row flex-wrap gap-2">
                  <BaseButton onPress={() => openDirectory()} class="rounded-xl bg-primary px-4 py-2"><Text class="font-semibold text-primary-foreground">Open directory</Text></BaseButton>
                  {snapshot().platform === "android" && androidFolderStack().length > 0 ? <BaseButton onPress={goUpAndroidDirectory} class="rounded-xl border border-border px-4 py-2"><Text class="font-semibold text-foreground">Up one level</Text></BaseButton> : fileListing()?.parent_path ? <BaseButton onPress={() => openDirectory(fileListing()!.parent_path!)} class="rounded-xl border border-border px-4 py-2"><Text class="font-semibold text-foreground">Up one level</Text></BaseButton> : null}
                  <BaseButton onPress={() => { fileListing.set(null); fileExplorerStatus.set("Listing cleared."); }} class="rounded-xl border border-border px-4 py-2"><Text class="font-semibold text-foreground">Clear</Text></BaseButton>
                </View>
                <Text class="text-xs text-muted-foreground">{fileExplorerStatus()}</Text>
                {fileListing() ? (
                  <View class="rounded-xl border border-border p-3" style={{ gap: 8 }}>
                    <Text class="text-xs font-semibold text-muted-foreground">CURRENT DIRECTORY</Text>
                    <Text class="text-sm text-foreground">{fileListing()!.path}</Text>
                    <Text class="text-xs text-muted-foreground">{visibleFileEntries().length} of {fileListing()!.entries.length} entries shown · {fileListing()!.truncated ? "listing capped at 200" : "complete direct-child listing"}</Text>
                    <Input value={fileQuery()} onChange={({ value }) => fileQuery.set(value)} placeholder="Search names or paths…" accessibilityLabel="Search files and directories" style={{ borderWidth: 1, borderColor: "var(--color-border)", borderRadius: 12, padding: 10 }} />
                    <View class="flex-row flex-wrap gap-2">
                      {(["all", "directory", "file"] as const).map((kind) => <BaseButton onPress={() => fileKindFilter.set(kind)} class={fileKindFilter() === kind ? "rounded-lg bg-primary px-3 py-2" : "rounded-lg border border-border px-3 py-2"}><Text class={fileKindFilter() === kind ? "text-xs font-semibold text-primary-foreground" : "text-xs text-foreground"}>{kind === "all" ? "All items" : kind === "directory" ? "Folders" : "Files"}</Text></BaseButton>)}
                      <BaseButton onPress={() => fileSort.set(fileSort() === "name" ? "size" : "name")} class="rounded-lg border border-border px-3 py-2"><Text class="text-xs text-foreground">Sort: {fileSort() === "name" ? "Name" : "Size"} ↕</Text></BaseButton>
                    </View>
                    <Each of={visibleFileEntries()}>{(entry) => (
                      <View class="flex-row items-center justify-between border-b border-border py-2" style={{ gap: 8 }}>
                        <View class="flex-1" style={{ gap: 3 }}>
                          <Text class="text-sm font-semibold text-foreground">{entry().kind === "directory" ? "▰ " : entry().kind === "file" ? "▤ " : "◇ "}{entry().name}</Text>
                          <Text class="text-xs text-muted-foreground">{entry().kind === "directory" ? "Directory" : entry().kind === "file" ? "File · " + bytes(entry().size_bytes ?? 0) : "Other item"}</Text>
                        </View>
                        {entry().kind === "directory" ? <BaseButton onPress={() => snapshot().platform === "android" ? openAndroidDirectory(entry().path) : openDirectory(entry().path)} class="rounded-lg border border-border px-3 py-2"><Text class="text-xs font-semibold text-foreground">Open</Text></BaseButton> : null}
                      </View>
                    )}</Each>
                    {fileListing()!.entries.length === 0 ? <Text class="text-sm text-muted-foreground">This directory is empty or contains no readable direct children.</Text> : visibleFileEntries().length === 0 ? <Text class="text-sm text-muted-foreground">No items match the current search and filter.</Text> : null}
                  </View>
                ) : null}
                <View class="rounded-xl bg-muted p-3" style={{ gap: 4 }}>
                  <Text class="text-sm font-semibold text-foreground">Safety boundaries</Text>
                  <Text class="text-xs text-muted-foreground">No file preview, content reads, edits, rename, copy, move, upload or delete operations. Native permission is checked before path resolution. Directory access still depends on the operating system and app sandbox.</Text>
                </View>
              </View>
            ) : page() === "Network" ? (
              <View class="rounded-2xl border border-border bg-card p-4" style={{ gap: 12 }}>
                <Text class="font-semibold text-foreground">Network interfaces</Text>
                <Text class="text-xs text-muted-foreground">Cumulative interface counters since the operating system started tracking them. These are not live throughput rates.</Text>
                <Each of={snapshot().network_interfaces}>{(network) => (
                  <View class="border-b border-border py-3" style={{ gap: 5 }}>
                    <Text class="text-sm font-semibold text-foreground">{network().name}</Text>
                    <View class="flex-row justify-between">
                      <Text class="text-xs text-muted-foreground">↓ Received</Text>
                      <Text class="text-xs text-foreground">{bytes(network().received_total_bytes)}</Text>
                    </View>
                    <View class="flex-row justify-between">
                      <Text class="text-xs text-muted-foreground">↑ Transmitted</Text>
                      <Text class="text-xs text-foreground">{bytes(network().transmitted_total_bytes)}</Text>
                    </View>
                  </View>
                )}</Each>
                {snapshot().network_interfaces.length === 0 ? <Text class="text-sm text-muted-foreground">Network interface counters are unavailable on this target.</Text> : null}
                <Text class="font-semibold text-foreground">Socket inventory · read only</Text>
                <Text class="text-xs text-muted-foreground">Kernel-reported TCP/UDP endpoints. Process ownership and packet contents are not collected.</Text>
                <Each of={snapshot().network_connections}>{(connection) => (<View class="border-b border-border py-2" style={{ gap: 3 }}><Text class="text-xs font-semibold text-foreground">{connection().protocol.toUpperCase()} · {connection().state}</Text><Text class="text-xs text-muted-foreground">{connection().local_address} → {connection().remote_address}</Text></View>)}</Each>
                {snapshot().network_connections.length === 0 ? <Text class="text-xs text-muted-foreground">Socket inventory is unavailable or not exposed by this platform.</Text> : null}
              </View>
            ) : page() === "Services" ? (
              <View class="rounded-2xl border border-border bg-card p-4" style={{ gap: 12 }}>
                <Text class="font-semibold text-foreground">Installed service units · read only</Text>
                <Text class="text-xs text-muted-foreground">Linux systemd unit-file inventory only. Presence does not mean active state. No service is started, stopped, enabled or disabled.</Text>
                <Each of={snapshot().services}>{(service) => (<View class="border-b border-border py-2" style={{ gap: 4 }}><Text class="text-sm font-semibold text-foreground">{service().name}</Text><Text class="text-xs text-muted-foreground">{service().state} · {service().source}</Text></View>)}</Each>
                {snapshot().services.length === 0 ? <Text class="text-sm text-muted-foreground">Service inventory unavailable or no unit files found.</Text> : null}
                <Text class="font-semibold text-foreground">Startup application entries</Text>
                <Text class="text-xs text-muted-foreground">User/system XDG autostart entries. Configured entries do not prove an app launched successfully.</Text>
                <Each of={snapshot().startup_entries}>{(entry) => (<View class="border-b border-border py-2" style={{ gap: 4 }}><Text class="text-sm font-semibold text-foreground">{entry().name}</Text><Text class="text-xs text-muted-foreground">{entry().enabled ? "Enabled entry" : "Hidden/disabled entry"} · {entry().source}</Text></View>)}</Each>
                {snapshot().startup_entries.length === 0 ? <Text class="text-sm text-muted-foreground">Startup entry inventory unavailable or empty.</Text> : null}
              </View>
            ) : page() === "Automation" ? (
              <View class="rounded-2xl border border-border bg-card p-4" style={{ gap: 12 }}>
                <Text class="font-semibold text-foreground">Local resource rules</Text>
                <Text class="text-xs text-muted-foreground">Rules run only when SystemPilot takes a snapshot. No background service, network call or remote notification.</Text>
                <View class="rounded-xl bg-muted p-3" style={{ gap: 4 }}><Text class="text-sm font-semibold text-foreground">{automationEnabled() ? "Automation enabled" : "Automation disabled"}</Text><Text class="text-xs text-muted-foreground">{automationStatus()}</Text></View>
                <BaseButton onPress={() => setAutomation(!automationEnabled())} class="self-start rounded-xl bg-primary px-4 py-2"><Text class="font-semibold text-primary-foreground">{automationEnabled() ? "Disable rules" : "Enable rules"}</Text></BaseButton>
                {(["cpu", "memory", "storage"] as const).map((key) => (
                  <View class="rounded-xl border border-border p-3" style={{ gap: 8 }}>
                    <View class="flex-row items-center justify-between">
                      <Text class="text-sm font-semibold text-foreground">{key === "cpu" ? "CPU" : key === "memory" ? "Memory" : "Storage"} threshold</Text>
                      <Text class="text-sm font-semibold text-foreground">{automationThresholds()[key]}%</Text>
                    </View>
                    <View class="flex-row flex-wrap gap-2">
                      <BaseButton disabled={automationThresholds()[key] <= 50} onPress={() => setAutomationThreshold(key, automationThresholds()[key] - 5)} class="rounded-lg border border-border px-3 py-2"><Text class="text-xs text-foreground">−5%</Text></BaseButton>
                      <BaseButton disabled={automationThresholds()[key] <= 50} onPress={() => setAutomationThreshold(key, automationThresholds()[key] - 1)} class="rounded-lg border border-border px-3 py-2"><Text class="text-xs text-foreground">−1%</Text></BaseButton>
                      <BaseButton disabled={automationThresholds()[key] >= 99} onPress={() => setAutomationThreshold(key, automationThresholds()[key] + 1)} class="rounded-lg border border-border px-3 py-2"><Text class="text-xs text-foreground">+1%</Text></BaseButton>
                      <BaseButton disabled={automationThresholds()[key] >= 99} onPress={() => setAutomationThreshold(key, automationThresholds()[key] + 5)} class="rounded-lg border border-border px-3 py-2"><Text class="text-xs text-foreground">+5%</Text></BaseButton>
                    </View>
                  </View>
                ))}
                <BaseButton onPress={() => { evaluateAutomation(snapshot()); recordAudit("Automation rules evaluated manually"); }} class="self-start rounded-xl border border-border px-4 py-2"><Text class="font-semibold text-foreground">Evaluate now</Text></BaseButton>
              </View>
            ) : page() === "Security" ? (
              <View class="rounded-2xl border border-border bg-card p-4" style={{ gap: 12 }}>
                <Text class="font-semibold text-foreground">Local activity audit</Text>
                <Text class="text-xs text-muted-foreground">Up to 100 app-level events are stored locally. This is not an OS security log and excludes activity outside SystemPilot.</Text>
                <Text class="text-xs text-muted-foreground">{auditLog().length} recorded events</Text>
                <Each of={auditLog()}>{(entry) => <Text class="border-b border-border py-2 text-xs text-foreground">{entry()}</Text>}</Each>
                {auditLog().length === 0 ? <Text class="text-sm text-muted-foreground">No app activity recorded yet.</Text> : null}
                <BaseButton onPress={() => { auditLog.set([]); Storage.setItem("systempilot.audit.v1", "[]").catch(() => {}); }} class="self-start rounded-xl border border-border px-4 py-2"><Text class="font-semibold text-foreground">Clear audit history</Text></BaseButton>

                <View class="rounded-xl border border-border p-3" style={{ gap: 9 }}>
                  <Text class="font-semibold text-foreground">Plugin trust & revocation</Text>
                  <Text class="text-xs text-muted-foreground">Manage Ed25519 public-key trust roots and revoked key IDs locally. Trusting a key is a security decision: verify its full fingerprint with the publisher through an independent channel before adding it. No plugin code is downloaded, loaded or executed.</Text>
                  <Text class="text-xs text-muted-foreground">{pluginTrustStatus()}</Text>
                  <Text class="text-xs font-semibold text-foreground">Add trusted signing key</Text>
                  <Input value={pluginKeyIdInput()} onChange={({ value }) => pluginKeyIdInput.set(value)} placeholder="Signing key ID" accessibilityLabel="Plugin signing key ID" style={{ borderWidth: 1, borderColor: "var(--color-border)", borderRadius: 10, padding: 10 }} />
                  <Input value={pluginPublicKeyInput()} onChange={({ value }) => pluginPublicKeyInput.set(value)} placeholder="64-character Ed25519 public key hex" accessibilityLabel="Ed25519 public key hex" style={{ borderWidth: 1, borderColor: "var(--color-border)", borderRadius: 10, padding: 10 }} />
                  <Text class="text-xs text-muted-foreground">Calculated fingerprint: {pluginPublicKeyInput().trim() ? SystemInfo.pluginKeyFingerprint(pluginPublicKeyInput().trim().toLowerCase()) : "Enter a public key to calculate its fingerprint."}</Text>
                  <Input value={pluginExpectedFingerprintInput()} onChange={({ value }) => pluginExpectedFingerprintInput.set(value)} placeholder="Independently verified SHA-256 fingerprint" accessibilityLabel="Expected plugin key fingerprint" style={{ borderWidth: 1, borderColor: "var(--color-border)", borderRadius: 10, padding: 10 }} />
                  <Text class="text-xs text-muted-foreground">Compare the calculated fingerprint with a value obtained from the publisher through a separate trusted channel. Key trust is blocked unless they match.</Text>
                  <BaseButton onPress={addPluginTrustKey} class="self-start rounded-xl bg-primary px-4 py-2"><Text class="font-semibold text-primary-foreground">Trust public key</Text></BaseButton>
                  <Text class="text-xs font-semibold text-foreground">Trusted keys · {Object.keys(trustedPluginKeys()).length}</Text>
                  {Object.entries(trustedPluginKeys()).map(([id, key]) => (
                    <View class="rounded-lg border border-border p-2" style={{ gap: 5 }}>
                      <Text class="text-sm font-semibold text-foreground">{id}</Text>
                      <Text class="text-xs text-muted-foreground">{key}</Text>
                      <BaseButton onPress={() => revokePluginTrustKey(id)} class="self-start rounded-lg border border-border px-3 py-2"><Text class="text-xs font-semibold text-foreground">Revoke key</Text></BaseButton>
                    </View>
                  ))}
                  {Object.keys(trustedPluginKeys()).length === 0 ? <Text class="text-xs text-muted-foreground">No trusted signing keys. All plugin manifests are denied by default.</Text> : null}
                  <Text class="text-xs font-semibold text-foreground">Revoked key IDs · {revokedPluginKeys().length}</Text>
                  {revokedPluginKeys().map((id) => <Text class="text-xs text-muted-foreground">• {id} · permanently denied in this local profile</Text>)}
                  <Text class="text-xs font-semibold text-foreground">Verify signed manifest (policy only)</Text>
                  <Input value={pluginManifestInput()} onChange={({ value }) => pluginManifestInput.set(value)} placeholder="Paste complete signed manifest JSON" accessibilityLabel="Signed plugin manifest JSON" style={{ borderWidth: 1, borderColor: "var(--color-border)", borderRadius: 10, padding: 10 }} />
                  <BaseButton onPress={evaluatePluginManifest} class="self-start rounded-xl border border-border px-4 py-2"><Text class="font-semibold text-foreground">Evaluate manifest</Text></BaseButton>
                  {pluginPolicyResult() ? <Text class="text-xs text-foreground">{pluginPolicyResult()}</Text> : null}
                  <Text class="text-xs text-muted-foreground">Security boundary: accepted means signature and capability policy passed only. runtime_enabled remains false. Trust data is app-local storage, not hardware-backed or administrator-protected provisioning. Runtime sandboxing and execution enforcement are not implemented.</Text>
                </View>
              </View>
            ) : page() === "Settings" ? (
              <View class="rounded-2xl border border-border bg-card p-4" style={{ gap: 14 }}>
                <View style={{ gap: 4 }}>
                  <Text class="font-semibold text-foreground">Automatic monitoring</Text>
                  <Text class="text-xs text-muted-foreground">Choose how often SystemPilot reads a fresh native snapshot. Every automatic refresh also records a local resource-history sample.</Text>
                </View>
                <View class="rounded-xl bg-muted p-3" style={{ gap: 4 }}>
                  <Text class="text-sm font-semibold text-foreground">{autoRefreshSeconds() === 0 ? "Automatic refresh is off" : "Refreshing every " + autoRefreshSeconds() + " seconds"}</Text>
                  <Text class="text-xs text-muted-foreground">Opt-in · local-only · no telemetry upload. {autoRefreshSeconds() > 0 && lifecycle() === "background" ? "Paused while the app is in the background." : autoRefreshSeconds() > 0 ? "Monitoring while the app is active." : "No monitoring timer is running."}</Text>
                </View>
                <View class="flex-row flex-wrap gap-2">
                  <BaseButton onPress={() => setAutoRefresh(0)} class={autoRefreshSeconds() === 0 ? "rounded-lg bg-primary px-3 py-2" : "rounded-lg bg-muted px-3 py-2"}>
                    <Text class={autoRefreshSeconds() === 0 ? "text-xs text-primary-foreground" : "text-xs text-foreground"}>Off</Text>
                  </BaseButton>
                  <BaseButton onPress={() => setAutoRefresh(5)} class={autoRefreshSeconds() === 5 ? "rounded-lg bg-primary px-3 py-2" : "rounded-lg bg-muted px-3 py-2"}>
                    <Text class={autoRefreshSeconds() === 5 ? "text-xs text-primary-foreground" : "text-xs text-foreground"}>5 seconds</Text>
                  </BaseButton>
                  <BaseButton onPress={() => setAutoRefresh(15)} class={autoRefreshSeconds() === 15 ? "rounded-lg bg-primary px-3 py-2" : "rounded-lg bg-muted px-3 py-2"}>
                    <Text class={autoRefreshSeconds() === 15 ? "text-xs text-primary-foreground" : "text-xs text-foreground"}>15 seconds</Text>
                  </BaseButton>
                  <BaseButton onPress={() => setAutoRefresh(30)} class={autoRefreshSeconds() === 30 ? "rounded-lg bg-primary px-3 py-2" : "rounded-lg bg-muted px-3 py-2"}>
                    <Text class={autoRefreshSeconds() === 30 ? "text-xs text-primary-foreground" : "text-xs text-foreground"}>30 seconds</Text>
                  </BaseButton>
                  <BaseButton onPress={() => setAutoRefresh(60)} class={autoRefreshSeconds() === 60 ? "rounded-lg bg-primary px-3 py-2" : "rounded-lg bg-muted px-3 py-2"}>
                    <Text class={autoRefreshSeconds() === 60 ? "text-xs text-primary-foreground" : "text-xs text-foreground"}>60 seconds</Text>
                  </BaseButton>
                </View>
                <BaseButton onPress={refresh} class="self-start rounded-xl bg-primary px-4 py-2">
                  <Text class="font-semibold text-primary-foreground">Refresh now</Text>
                </BaseButton>
                <View style={{ gap: 8 }}><Text class="font-semibold text-foreground">Settings backup</Text><View class="flex-row flex-wrap gap-2"><BaseButton onPress={exportSettings} class="rounded-xl border border-border px-3 py-2"><Text class="text-xs text-foreground">Export settings</Text></BaseButton><BaseButton onPress={importSettings} class="rounded-xl border border-border px-3 py-2"><Text class="text-xs text-foreground">Import from clipboard</Text></BaseButton><BaseButton onPress={exportDiagnostics} class="rounded-xl border border-border px-3 py-2"><Text class="text-xs text-foreground">Export diagnostics</Text></BaseButton></View><Text class="text-xs text-muted-foreground">{exportStatus()}</Text></View>
                <View style={{ gap: 10 }}>
                  <Text class="font-semibold text-foreground">Permission Center</Text>
                  <Text class="text-xs text-muted-foreground">{PERMISSION_DEFINITIONS.filter((item) => permissions()[item.id]).length} of {PERMISSION_DEFINITIONS.length} permissions granted · all optional permissions default to denied.</Text>
                  <Text class="text-xs text-muted-foreground">Current runtime: {snapshot().platform}. These switches are SystemPilot app-consent settings only. OS authorization is reported separately below; no diagnostic requests permissions or elevates the process.</Text>
                  <View class="rounded-xl border border-border p-3" style={{ gap: 6 }}>
                    <Text class="text-sm font-semibold text-foreground">Operating-system diagnostics · read only</Text>
                    <Text class="text-xs text-muted-foreground">Schema: {snapshot().permission_diagnostics?.schema || "unavailable"} · Platform: {snapshot().permission_diagnostics?.platform || snapshot().platform}</Text>
                    {Object.entries((snapshot().permission_diagnostics?.checks || {}) as Record<string, { status?: string; detail?: string }>).map(([name, check]) => (
                      <View class="flex-row items-start justify-between" style={{ gap: 8 }}>
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text class="text-xs font-semibold text-foreground">{name.replace(/_/g, " ")}</Text>
                          <Text class="text-xs text-muted-foreground">{check.detail || "No detail supplied"}</Text>
                        </View>
                        <Text class="text-xs font-semibold text-foreground">{check.status || "not_checked"}</Text>
                      </View>
                    ))}
                    {(snapshot().permission_diagnostics?.limitations || []).map((item) => <Text class="text-xs text-muted-foreground">• {item}</Text>)}
                  </View>
                  {PERMISSION_DEFINITIONS.map((definition) => (
                    <View class="rounded-xl border border-border p-3" style={{ gap: 6 }}>
                      <View class="flex-row items-center justify-between">
                        <View style={{ flex: 1, gap: 3 }}>
                          <Text class="text-sm font-semibold text-foreground">{definition.label}</Text>
                          <Text class="text-xs text-muted-foreground">{definition.description}</Text>
                        </View>
                        <BaseButton onPress={() => setPermission(definition.id, !permissions()[definition.id])} class={permissions()[definition.id] ? "rounded-lg bg-primary px-3 py-2" : "rounded-lg border border-border px-3 py-2"}>
                          <Text class={permissions()[definition.id] ? "text-xs text-primary-foreground" : "text-xs text-foreground"}>{permissions()[definition.id] ? "Allowed" : "Denied"}</Text>
                        </BaseButton>
                      </View>
                      <Text class="text-xs text-muted-foreground">App consent: {permissions()[definition.id] ? "Granted" : "Denied"} · OS authorization: Not checked</Text>
                    </View>
                  ))}
                  <Text class="font-semibold text-foreground">Platform permission availability</Text>
                  <Text class="text-xs text-muted-foreground">Linux reports effective UID, capability mask and procfs/sysfs readability. Windows reports current token integrity. Android folder access uses persisted, read-only Storage Access Framework grants. These are separate from app-level consent; current Android inventory does not require additional runtime prompts. iOS privacy prompts and macOS TCC still require native public API integration. Web remains sandboxed. GPUI/TUI inherit the host adapter.</Text>
                  <Text class="text-xs text-muted-foreground">A diagnostic status is not a grant. SystemPilot never requests root, administrator elevation, jailbreak access or changes to OS security settings.</Text>
                  <Text class="font-semibold text-foreground">Never grantable</Text>
                  <Text class="text-xs text-muted-foreground">Process termination · service start/stop/enable/disable · startup modification · firewall mutation · automatic elevation · remote telemetry upload.</Text>
                </View>
                <View style={{ gap: 5 }}><Text class="font-semibold text-foreground">Keyboard shortcuts</Text><Text class="text-xs text-muted-foreground">{keymap.label("mod+r")} Refresh · {keymap.label("mod+1")}–{keymap.label("mod+0")} Navigate pages (disabled while editing text).</Text></View>
              </View>
            ) : (
              <View class="rounded-2xl border border-border bg-card p-5" style={{ gap: 8 }}>
                <Text class="text-lg font-semibold text-foreground">{page()}</Text>
                <Text class="text-sm text-muted-foreground">This module is planned for a later milestone. Controls remain unavailable until a real, permission-aware native adapter is implemented for this platform.</Text>
                <Text class="text-xs text-muted-foreground">No mock data · No background telemetry upload · No automatic elevation</Text>
              </View>
            )}
            <Text class="text-xs text-muted-foreground">SYSTEMPILOT · LOCAL-FIRST · READ-ONLY · {autoRefreshSeconds() === 0 ? "Manual monitoring" : "Auto refresh · " + autoRefreshSeconds() + "s"}</Text>
          </Scroll>
        </View>
      </View>
    </View>
  );
}

mount(() => <Window id="main">{App}</Window>);
