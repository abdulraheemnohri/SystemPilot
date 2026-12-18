import { mount, signal, Text, View, Scroll, Each, Input, effect, cleanup, lifecycle, Clipboard } from "nsh";
import { Window } from "nsh/desktop";
import { Storage } from "nsh/storage";
import { Button as BaseButton } from "nsh/base";
import { SystemInfo } from "systempilot-native";

type ProcessRow = {
  pid: number;
  name: string;
  cpu_percent: number;
  memory_bytes: number;
  status: string;
};

type CpuCore = { index: number; name: string; usage_percent: number; frequency_mhz: number };
type DiskRow = { name: string; mount_point: string; file_system: string; total_bytes: number; available_bytes: number; used_bytes: number };
type NetworkRow = { name: string; received_total_bytes: number; transmitted_total_bytes: number };
type SensorRow = { label: string; temperature_celsius: number | null; max_temperature_celsius: number | null };
type BatteryRow = { name: string; capacity_percent: number | null; status: string };
type GpuRow = { name: string; vendor_id: string; device_id: string; vram_bytes: number | null };
type ConnectionRow = { protocol: string; local_address: string; remote_address: string; state: string };

type ResourceSample = {
  time: string;
  cpu_percent: number;
  memory_percent: number;
  storage_percent: number;
};

type Snapshot = {
  platform: string;
  hostname: string;
  uptime_seconds: number;
  cpu_percent: number;
  memory_total_bytes: number;
  memory_used_bytes: number;
  storage_total_bytes: number;
  storage_used_bytes: number;
  cpu_cores: CpuCore[];
  disks: DiskRow[];
  network_interfaces: NetworkRow[];
  temperature_sensors: SensorRow[];
  batteries: BatteryRow[];
  gpu_devices: GpuRow[];
  network_connections: ConnectionRow[];
  processes: ProcessRow[];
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
    network_connection_inventory: boolean;
  };
};

function readSnapshot(): Snapshot {
  try {
    return JSON.parse(SystemInfo.snapshot()) as Snapshot;
  } catch {
    return {
      platform: "unknown",
      hostname: "unavailable",
      uptime_seconds: 0,
      cpu_percent: 0,
      memory_total_bytes: 0,
      memory_used_bytes: 0,
      storage_total_bytes: 0,
      storage_used_bytes: 0,
      cpu_cores: [],
      disks: [],
      network_interfaces: [],
      temperature_sensors: [],
      batteries: [],
      gpu_devices: [],
      network_connections: [],
      processes: [],
      capabilities: { system_metrics: false, process_inventory: false, process_termination: false, service_control: false, cpu_core_inventory: false, disk_inventory: false, network_inventory: false, temperature_sensors: false, battery_inventory: false, gpu_inventory: false, network_connection_inventory: false }
    };
  }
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

function duration(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return days + "d " + hours + "h " + minutes + "m";
}

function MetricCard(props: { title: string; value: string; detail: string; amount: number }) {
  return (
    <View class="flex-1 rounded-2xl border border-border bg-card p-4" style={{ gap: 10, minWidth: 140 }}>
      <Text class="text-sm text-muted-foreground">{props.title}</Text>
      <Text class="text-2xl font-semibold text-foreground">{props.value}</Text>
      <View class="h-2 overflow-hidden rounded-full bg-muted">
        <View class="h-2 rounded-full bg-primary" style={{ width: props.amount + "%" }} />
      </View>
      <Text class="text-xs text-muted-foreground">{props.detail}</Text>
    </View>
  );
}

function NavItem(props: { title: string; active: boolean; onPress: () => void }) {
  return (
    <BaseButton onPress={props.onPress} class={props.active ? "w-full rounded-xl bg-primary px-3 py-3 text-left text-primary-foreground" : "w-full rounded-xl px-3 py-3 text-left text-muted-foreground"}>
      <Text class={props.active ? "font-semibold text-primary-foreground" : "text-foreground"}>{props.title}</Text>
    </BaseButton>
  );
}

function MobileNavItem(props: { title: string; active: boolean; onPress: () => void }) {
  return (
    <BaseButton onPress={props.onPress} class={props.active ? "w-1/3 rounded-xl bg-primary px-2 py-3 text-center text-primary-foreground" : "w-1/3 rounded-xl px-2 py-3 text-center text-muted-foreground"}>
      <Text class={props.active ? "text-xs font-semibold text-primary-foreground" : "text-xs text-foreground"}>{props.title}</Text>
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

function HistoryBar(props: { label: string; value: number }) {
  return (
    <View style={{ gap: 5 }}>
      <View class="flex-row items-center justify-between">
        <Text class="text-xs text-muted-foreground">{props.label}</Text>
        <Text class="text-xs font-semibold text-foreground">{props.value.toFixed(1)}%</Text>
      </View>
      <View class="h-2 overflow-hidden rounded-full bg-muted">
        <View class="h-2 rounded-full bg-primary" style={{ width: props.value + "%" }} />
      </View>
    </View>
  );
}

function App() {
  const initialSnapshot = readSnapshot();
  const snapshot = signal(initialSnapshot);
  const history = signal([toResourceSample(initialSnapshot)]);
  const historyReady = signal(false);
  const historyStatus = signal("Loading saved history…");\n  const exportStatus = signal("");
  const page = signal("Overview");
  Storage.getItem("systempilot.resource-history.v1").then((stored) => {
    try {
      const parsed = stored ? JSON.parse(stored) as ResourceSample[] : [];
      const safe = Array.isArray(parsed) ? parsed.filter((sample) =>
        sample && typeof sample.time === "string" &&
        Number.isFinite(sample.cpu_percent) &&
        Number.isFinite(sample.memory_percent) &&
        Number.isFinite(sample.storage_percent)
      ).slice(-30) : [];
      history.set(safe.length ? safe : [toResourceSample(initialSnapshot)]);
      historyStatus.set(safe.length ? "History restored from this device" : "No saved samples yet");
    } catch {
      history.set([toResourceSample(initialSnapshot)]);
      historyStatus.set("Saved history could not be read");
    }
    historyReady.set(true);
  }).catch(() => {
    historyStatus.set("Device storage unavailable — session-only mode");
    historyReady.set(true);
  });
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
  const refresh = () => {
    const next = readSnapshot();
    snapshot.set(next);
    if (historyReady()) {
      const updated = [...history(), toResourceSample(next)].slice(-30);
      history.set(updated);
      Storage.setItem("systempilot.resource-history.v1", JSON.stringify(updated)).then(() => {
        historyStatus.set("Saved on this device");
      }).catch(() => {
        historyStatus.set("Could not save history — using session memory");
      });
    }
  };
  const exportHistory = async () => {\n    try { await Clipboard.writeText(JSON.stringify({ schema: "systempilot.history.v1", exported_at: new Date().toISOString(), samples: history() }, null, 2)); exportStatus.set("History JSON copied to clipboard"); }\n    catch { exportStatus.set("Clipboard access denied or unavailable"); }\n  };\n  const exportSettings = async () => {\n    try { await Clipboard.writeText(JSON.stringify({ schema: "systempilot.settings.v1", auto_refresh_seconds: autoRefreshSeconds() }, null, 2)); exportStatus.set("Settings JSON copied to clipboard"); }\n    catch { exportStatus.set("Clipboard access denied or unavailable"); }\n  };\n  const importSettings = async () => {\n    try {\n      const raw = await Clipboard.readText();\n      const parsed = JSON.parse(raw) as { schema?: string; auto_refresh_seconds?: number };\n      if (parsed.schema !== "systempilot.settings.v1" || ![0, 5, 15, 30].includes(Number(parsed.auto_refresh_seconds))) { exportStatus.set("Clipboard does not contain valid SystemPilot settings"); return; }\n      setAutoRefresh(Number(parsed.auto_refresh_seconds));\n      exportStatus.set("Settings imported and saved on this device");\n    } catch { exportStatus.set("Could not read valid settings from clipboard"); }\n  };\n  const clearHistory = () => {
    const empty: ResourceSample[] = [];
    history.set(empty);
    Storage.setItem("systempilot.resource-history.v1", JSON.stringify(empty)).then(() => {
      historyStatus.set("History cleared on this device");
    }).catch(() => {
      historyStatus.set("History cleared for this session; device storage could not be updated");
    });
  };
  const autoRefreshSeconds = signal(0);
  const setAutoRefresh = (seconds: number) => {
    const safeSeconds = [0, 5, 15, 30].includes(seconds) ? seconds : 0;
    autoRefreshSeconds.set(safeSeconds);
    Storage.setItem("systempilot.auto-refresh-seconds.v1", String(safeSeconds)).catch(() => {});
  };
  effect(() => {
    const seconds = autoRefreshSeconds();
    const appState = lifecycle();
    if (seconds <= 0 || appState === "background") return;
    const timer = setInterval(() => refresh(), seconds * 1000);
    cleanup(() => clearInterval(timer));
  });
  Storage.getItem("systempilot.auto-refresh-seconds.v1").then((stored) => {
    const saved = Number(stored);
    if ([5, 15, 30].includes(saved)) setAutoRefresh(saved);
  }).catch(() => {});
  const pages = ["Overview", "Processes", "Hardware", "Storage", "Network", "History", "Services", "Automation", "Security", "Settings"];
  const mem = () => percent(snapshot().memory_used_bytes, snapshot().memory_total_bytes);
  const disk = () => percent(snapshot().storage_used_bytes, snapshot().storage_total_bytes);

  return (
    <View class="flex-1 bg-background" style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}>
      <View class="flex-1 flex-col md:flex-row" style={{ gap: 0 }}>
        <View class="hidden border-r border-border bg-card p-3 md:flex" style={{ width: 218, gap: 8 }}>
          <View class="flex-row items-center gap-3 px-2 py-3">
            <View class="h-10 w-10 items-center justify-center rounded-xl bg-primary">
              <Text class="font-bold text-primary-foreground">SP</Text>
            </View>
            <View style={{ gap: 2 }}>
              <Text class="font-bold text-foreground">SystemPilot</Text>
              <Text class="text-xs text-muted-foreground">NATIVE CONTROL CENTER</Text>
            </View>
          </View>
          <Text class="px-2 pb-1 text-xs font-semibold text-muted-foreground">WORKSPACE</Text>
          <Each of={pages}>{(item) => <NavItem title={item()} active={page() === item()} onPress={() => page.set(item())} />}</Each>
          <View class="mt-auto rounded-xl border border-border p-3" style={{ gap: 5 }}>
            <Text class="text-xs font-semibold text-foreground">DEVICE</Text>
            <Text class="text-xs text-muted-foreground">{snapshot().hostname}</Text>
            <Text class="text-xs text-muted-foreground">{snapshot().platform}</Text>
            <Text class="text-xs text-green-500">● Local-only session</Text>
          </View>
        </View>

        <View class="flex-row flex-wrap gap-1 border-b border-border p-2 md:hidden">
          <Each of={pages}>{(item) => <MobileNavItem title={item()} active={page() === item()} onPress={() => page.set(item())} />}</Each>
        </View>

        <View class="flex-1" style={{ minWidth: 0 }}>
          <View class="flex-row items-center justify-between border-b border-border px-5 py-4">
            <View style={{ gap: 3 }}>
              <Text class="text-xl font-bold text-foreground">{page()}</Text>
              <Text class="text-xs text-muted-foreground">{snapshot().hostname} · Uptime {duration(snapshot().uptime_seconds)}</Text>
            </View>
            <BaseButton onPress={refresh} class="rounded-xl bg-primary px-4 py-2">
              <Text class="font-semibold text-primary-foreground">↻ Refresh</Text>
            </BaseButton>
          </View>

          <Scroll contentStyle={{ padding: 20, gap: 16 }}>
            {page() === "Overview" ? (
              <>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
                  <MetricCard title="CPU LOAD" value={snapshot().cpu_percent.toFixed(1) + "%"} detail="Current aggregate utilization" amount={snapshot().cpu_percent} />
                  <MetricCard title="MEMORY" value={bytes(snapshot().memory_used_bytes)} detail={bytes(snapshot().memory_total_bytes) + " total · " + mem().toFixed(0) + "% used"} amount={mem()} />
                  <MetricCard title="STORAGE" value={bytes(snapshot().storage_used_bytes)} detail={bytes(snapshot().storage_total_bytes) + " total · " + disk().toFixed(0) + "% used"} amount={disk()} />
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
                  {snapshot().processes.length === 0 ? <Text class="text-sm text-muted-foreground">No process details are available on this target.</Text> : null}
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
                <Input value={processQuery()} onChange={({ value }) => processQuery.set(value)} placeholder="Search processes or PID…" style={{ borderWidth: 1, borderColor: "var(--color-border)", borderRadius: 12, padding: 12 }} />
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
                      <View class="h-2 rounded-full bg-primary" style={{ width: core().usage_percent + "%" }} />
                    </View>
                  </View>
                )}</Each>
                {snapshot().cpu_cores.length === 0 ? <Text class="text-sm text-muted-foreground">Per-core telemetry is unavailable on this target.</Text> : null}
                <Text class="font-semibold text-foreground">GPU devices · best effort</Text>\n                <Each of={snapshot().gpu_devices}>{(gpu) => (\n                  <View class="border-b border-border py-2" style={{ gap: 4 }}>\n                    <Text class="text-sm font-semibold text-foreground">{gpu().name}</Text>\n                    <Text class="text-xs text-muted-foreground">Vendor {gpu().vendor_id} · Device {gpu().device_id} · VRAM {gpu().vram_bytes == null ? "Unavailable" : bytes(gpu().vram_bytes)}</Text>\n                  </View>\n                )}</Each>\n                {snapshot().gpu_devices.length === 0 ? <Text class="text-xs text-muted-foreground">GPU inventory is not exposed by this platform adapter. Utilization is not reported.</Text> : null}\n                <Text class="font-semibold text-foreground">Battery status</Text>\n                <Each of={snapshot().batteries}>{(battery) => (\n                  <View class="flex-row items-center justify-between border-b border-border py-2">\n                    <Text class="text-sm text-foreground">{battery().name} · {battery().status}</Text>\n                    <Text class="text-sm text-muted-foreground">{battery().capacity_percent == null ? "Unavailable" : battery().capacity_percent + "%"}</Text>\n                  </View>\n                )}</Each>\n                {snapshot().batteries.length === 0 ? <Text class="text-xs text-muted-foreground">Battery telemetry is unavailable on this platform or device.</Text> : null}\n                <Text class="font-semibold text-foreground">Temperature sensors</Text>
                <Each of={snapshot().temperature_sensors}>{(sensor) => (
                  <View class="flex-row items-center justify-between border-b border-border py-2">
                    <Text class="text-sm text-foreground">{sensor().label}</Text>
                    <Text class="text-sm text-muted-foreground">{sensor().temperature_celsius == null ? "Unavailable" : sensor().temperature_celsius.toFixed(1) + " °C"}</Text>
                  </View>
                )}</Each>
                {snapshot().temperature_sensors.length === 0 ? <Text class="text-sm text-muted-foreground">No temperature sensors were exposed by the operating system.</Text> : null}
              </View>
            ) : page() === "Storage" ? (
              <View class="rounded-2xl border border-border bg-card p-4" style={{ gap: 12 }}>
                <Text class="font-semibold text-foreground">Mounted volumes</Text>
                <Each of={snapshot().disks}>{(disk) => (
                  <View class="border-b border-border py-3" style={{ gap: 5 }}>
                    <Text class="text-sm font-semibold text-foreground">{disk().name || disk().mount_point}</Text>
                    <Text class="text-xs text-muted-foreground">{disk().mount_point} · {disk().file_system || "Unknown filesystem"}</Text>
                    <View class="h-2 overflow-hidden rounded-full bg-muted">
                      <View class="h-2 rounded-full bg-primary" style={{ width: percent(disk().used_bytes, disk().total_bytes) + "%" }} />
                    </View>
                    <Text class="text-xs text-muted-foreground">{bytes(disk().used_bytes)} used · {bytes(disk().available_bytes)} free · {bytes(disk().total_bytes)} total</Text>
                  </View>
                )}</Each>
                {snapshot().disks.length === 0 ? <Text class="text-sm text-muted-foreground">Volume inventory is unavailable on this target.</Text> : null}
              </View>
            ) : page() === "History" ? (
              <View class="rounded-2xl border border-border bg-card p-4" style={{ gap: 14 }}>
                <View style={{ gap: 4 }}>
                  <Text class="font-semibold text-foreground">Resource sample history</Text>
                  <Text class="text-xs text-muted-foreground">Up to 30 resource samples, saved locally on this device. Samples are recorded by manual refresh or your selected automatic interval.</Text>
                  <Text class="text-xs text-muted-foreground">{historyStatus()}</Text>
                </View>
                <View class="flex-row flex-wrap gap-2">
                  <View class="rounded-xl bg-muted p-3" style={{ minWidth: 90, gap: 3 }}>
                    <Text class="text-xs text-muted-foreground">Samples</Text>
                    <Text class="text-xl font-semibold text-foreground">{history().length}</Text>
                  </View>
                  <View class="rounded-xl bg-muted p-3" style={{ minWidth: 90, gap: 3 }}>
                    <Text class="text-xs text-muted-foreground">Window</Text>
                    <Text class="text-xl font-semibold text-foreground">30 max</Text>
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
                </View>
                <BaseButton onPress={refresh} class="self-start rounded-xl bg-primary px-4 py-2">
                  <Text class="font-semibold text-primary-foreground">Refresh now</Text>
                </BaseButton>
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
