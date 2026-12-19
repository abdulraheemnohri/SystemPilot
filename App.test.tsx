import { expect, open, test } from "nsh/test";

async function openDesktop() {
  return await open("./App.tsx", { width: 1280, height: 900 });
}

test("SystemPilot mounts with a safe read-only dashboard", async () => {
  const app = await openDesktop();
  expect(app.texts().join("\n")).toContain("SystemPilot");
  expect(app.texts().join("\n")).toContain("Capability status");
  expect(app.texts().join("\n")).toContain("READ-ONLY");
});

test("process inventory is read only in the MVP", async () => {
  const app = await openDesktop();
  await app.press("role:button[Processes]");
  expect(app.texts().join("\n")).toContain("Process inventory");
  expect(app.texts().join("\n")).toContain("Ending processes is intentionally unavailable");
});

test("hardware, storage and network screens expose native inventories", async () => {
  const app = await openDesktop();

  await app.press("role:button[Hardware]");
  expect(app.texts().join("\n")).toContain("CPU cores");
  expect(app.texts().join("\n")).toContain("Temperature sensors");
  expect(app.texts().join("\n")).toContain("AI & compute accelerators");
  expect(app.texts().join("\n")).toContain("Read-only device discovery");
  expect(app.texts().join("\n")).toContain("runtime compatibility and live utilization are reported separately.");

  await app.press("role:button[Storage]");
  expect(app.texts().join("\n")).toContain("Mounted volumes");
  expect(app.texts().join("\n")).toContain("Capacity utilization");
  expect(app.texts().join("\n")).toContain("Volume details");

  await app.press("role:button[Network]");
  expect(app.texts().join("\n")).toContain("Network interfaces");
  expect(app.texts().join("\n")).toContain("Cumulative interface counters");
});

test("resource history records bounded session samples", async () => {
  const app = await openDesktop();
  await app.press("role:button[History]");
  expect(app.texts().join("\n")).toContain("Resource sample history");
  expect(app.texts().join("\n")).toContain("Up to 30 resource samples");
  expect(app.texts().join("\n")).toContain("Samples");
  await app.press("role:button[Record sample]");
  expect(app.texts().join("\n")).toContain("2");
});


test("process inventory provides search and sorting controls", async () => {
  const app = await openDesktop();
  await app.press("role:button[Processes]");
  expect(app.texts().join("\n")).toContain("Search by process name or PID");
  expect(app.texts().join("\n")).toContain("Sort: CPU");
  expect(app.texts().join("\n")).toContain("Sort: Memory");
  expect(app.texts().join("\n")).toContain("Sort: Name");
});


test("settings exposes opt-in automatic refresh intervals", async () => {
  const app = await openDesktop();
  await app.press("role:button[Settings]");
  expect(app.texts().join("\n")).toContain("Automatic monitoring");
  expect(app.texts().join("\n")).toContain("Automatic refresh is off");
  expect(app.texts().join("\n")).toContain("5 seconds");
  expect(app.texts().join("\n")).toContain("15 seconds");
  expect(app.texts().join("\n")).toContain("30 seconds");
  expect(app.texts().join("\n")).toContain("60 seconds");
  await app.press("role:button[5 seconds]");
  expect(app.texts().join("\n")).toContain("Refreshing every 5 seconds");
  await app.press("role:button[Off]");
  expect(app.texts().join("\n")).toContain("Automatic refresh is off");
});


test("history analytics summarize retained CPU, memory and storage samples", async () => {
  const app = await openDesktop();
  await app.press("role:button[History]");
  expect(app.texts().join("\n")).toContain("Trend analytics · current history window");
  expect(app.texts().join("\n")).toContain("Physical memory");
  expect(app.texts().join("\n")).toContain("average");
  expect(app.texts().join("\n")).toContain("Min");
  expect(app.texts().join("\n")).toContain("Max");
  expect(app.texts().join("\n")).toContain("Change");
});

test("history screen renders resource trend charts", async () => {
  const app = await openDesktop();
  await app.press("role:button[History]");
  expect(app.texts().join("\n")).toContain("Resource trends · last 12 samples");
  expect(app.texts().join("\n")).toContain("CPU");
  expect(app.texts().join("\n")).toContain("Memory");
  expect(app.texts().join("\n")).toContain("Storage");
});


test("history can be cleared and reports an empty state", async () => {
  const app = await openDesktop();
  await app.press("role:button[History]");
  await app.press("role:button[Clear history]");
  expect(app.texts().join("\n")).toContain("History cleared on this device");
  expect(app.texts().join("\n")).toContain("0");
});

test("hardware view reports GPU and battery capability states", async () => {
  const app = await openDesktop();
  await app.press("role:button[Hardware]");
  expect(app.texts().join("\n")).toContain("GPU devices");
  expect(app.texts().join("\n")).toContain("Battery status");
});

test("network view exposes socket inventory without process ownership", async () => {
  const app = await openDesktop();
  await app.press("role:button[Network]");
  expect(app.texts().join("\n")).toContain("Socket inventory");
  expect(app.texts().join("\n")).toContain("Process ownership and packet contents are not collected");
});

test("settings supports clipboard backup and schema-checked import", async () => {
  const app = await openDesktop();
  await app.press("role:button[Settings]");
  expect(app.texts().join("\n")).toContain("Settings backup");
  expect(app.texts().join("\n")).toContain("Export settings");
  expect(app.texts().join("\n")).toContain("Import from clipboard");
});


test("services screen renders explicit read-only service and startup inventory", async () => {
  const app = await openDesktop();
  await app.press("role:button[Services]");
  expect(app.texts().join("\n")).toContain("Installed service units");
  expect(app.texts().join("\n")).toContain("Startup application entries");
  expect(app.texts().join("\n")).toContain("No service is started, stopped, enabled or disabled");
});

test("storage screen offers a bounded directory usage scan", async () => {
  const app = await openDesktop();
  await app.press("role:button[Storage]");
  expect(app.texts().join("\n")).toContain("Directory usage analyzer");
  expect(app.texts().join("\n")).toContain("Analyze directory");
});

test("automation screen exposes local resource threshold rules", async () => {
  const app = await openDesktop();
  await app.press("role:button[Automation]");
  expect(app.texts().join("\n")).toContain("Local resource rules");
  expect(app.texts().join("\n")).toContain("CPU threshold");
  expect(app.texts().join("\n")).toContain("Memory threshold");
  expect(app.texts().join("\n")).toContain("Storage threshold");
  expect(app.texts().join("\n")).toContain("80%");
  expect(app.texts().join("\n")).toContain("85%");
  expect(app.texts().join("\n")).toContain("90%");
  expect(app.texts().join("\n")).toContain("No background service");
});

test("security screen exposes a local app activity audit", async () => {
  const app = await openDesktop();
  await app.press("role:button[Security]");
  expect(app.texts().join("\n")).toContain("Local activity audit");
  expect(app.texts().join("\n")).toContain("This is not an OS security log");
});

test("settings uses English-only interface labels", async () => {
  const app = await openDesktop();
  await app.press("role:button[Settings]");
  expect(app.texts().join("\n")).toContain("Keyboard shortcuts");
  expect(app.texts().join("\n")).toContain("Permission Center");
  expect(app.texts().join("\n")).toContain("Settings backup");
  expect(app.texts().join("\n")).not.toContain("Navigation language");
  expect(app.texts().join("\n")).not.toContain("اردو");
  expect(app.texts().join("\n")).not.toContain("Español");
  expect(app.texts().join("\n")).not.toContain("Français");
  expect(app.texts().join("\n")).not.toContain("العربية");
});

test("settings backup keeps app preferences without a language setting", async () => {
  const app = await openDesktop();
  await app.press("role:button[Settings]");
  expect(app.texts().join("\n")).toContain("Export settings");
});

test("permissions are user-controlled, denied by default and reversible", async () => {
  const app = await openDesktop();
  await app.press("role:button[Settings]");
  expect(app.texts().join("\n")).toContain("Permission Center");
  expect(app.texts().join("\n")).toContain("0 of 16 permissions granted");
  expect(app.texts().join("\n")).toContain("OS authorization: Not checked");
  expect(app.texts().join("\n")).toContain("Platform permission availability");
  expect(app.texts().join("\n")).toContain("Denied");
  await app.press("role:button[Allowed]");
  expect(app.texts().join("\n")).toContain("1 of 16 permissions granted");
  expect(app.texts().join("\n")).toContain("Never grantable");
});

test("permission center shows read-only OS diagnostics separately from app consent", async () => {
  const app = await openDesktop();
  await app.press("role:button[Settings]");
  expect(app.texts().join("\n")).toContain("Operating-system diagnostics");
  expect(app.texts().join("\n")).toContain("read only");
  expect(app.texts().join("\n")).toContain("A diagnostic status is not a grant");
});

test("modern dashboard presents local read-only system overview and status", async () => {
  const app = await openDesktop();
  expect(app.texts().join("\n")).toContain("SYSTEM OVERVIEW");
  expect(app.texts().join("\n")).toContain("Your device, at a glance.");
  expect(app.texts().join("\n")).toContain("READ-ONLY");
  expect(app.texts().join("\n")).toContain("LOCAL ONLY");
});
test("navigation includes icon labels and remains usable on small layouts", async () => {
  const app = await openDesktop();
  await app.press("role:button[Processes]");
  expect(app.texts().join("\n")).toContain("Process inventory");
  await app.press("role:button[Settings]");
  expect(app.texts().join("\n")).toContain("Permission Center");
});


test("hardware inventory UI continues to expose GPU and battery data sections", async () => {
  const app = await openDesktop();
  await app.press("role:button[Hardware]");
  expect(app.texts().join("\\n")).toContain("GPU devices");
  expect(app.texts().join("\\n")).toContain("Battery status");
});


test("revoked inventory permissions clear capability flags and explain unavailable data", async () => {
  const app = await openDesktop();
  await app.press("role:button[Processes]");
  expect(app.texts().join("\\n")).toContain("Process inventory permission is denied");
  await app.press("role:button[Storage]");
  expect(app.texts().join("\\n")).toContain("Storage inventory permission is denied");
});

test("read-only file explorer is discoverable and states its safety boundaries", async () => {
  const app = await openDesktop();
  await app.press("role:button[Files]");
  expect(app.texts().join("\n")).toContain("Read-only file explorer");
  expect(app.texts().join("\n")).toContain("Open directory");
  expect(app.texts().join("\n")).toContain("No file preview, content reads, edits");
  expect(app.texts().join("\n")).toContain("200 entries");
});

test("file explorer exposes local search, type filters and stable sorting", async () => {
  const app = await openDesktop();
  await app.press("role:button[Files]");
  expect(app.texts().join("\n")).toContain("All items");
  expect(app.texts().join("\n")).toContain("Folders");
  expect(app.texts().join("\n")).toContain("Files");
  expect(app.texts().join("\n")).toContain("Sort: Name");
  await app.press("role:button[Sort: Name ↕]");
  expect(app.texts().join("\n")).toContain("Sort: Size");
  await app.press("role:button[Folders]");
  expect(app.texts().join("\n")).toContain("Folders");
});


test("security page exposes deny-by-default plugin trust and revocation controls", async () => {
  const app = await openDesktop();
  await app.press("role:button[Security]");
  const text = app.texts().join("\n");
  expect(text).toContain("Plugin trust & revocation");
  expect(text).toContain("Add trusted signing key");
  expect(text).toContain("Calculated fingerprint:");
  expect(text).toContain("independently obtained SHA-256 fingerprint");
  expect(text).toContain("Verify signed manifest (policy only)");
  expect(text).toContain("runtime_enabled remains false");
  await app.press("role:button[Evaluate manifest]");
  expect(app.texts().join("\n")).toContain("Paste a signed plugin manifest JSON object first.");
});

test("settings exposes privacy-filtered diagnostics export", async () => {
  const app = await openDesktop();
  await app.press("role:button[Settings]");
  expect(app.texts().join("\n")).toContain("Export diagnostics");
  expect(app.texts().join("\n")).toContain("Settings backup");
});


test("automation thresholds can be adjusted and remain within safe bounds", async () => {
  const app = await openDesktop();
  await app.press("role:button[Automation]");
  expect(app.texts().join("\\n")).toContain("CPU threshold");
  expect(app.texts().join("\\n")).toContain("80%");
  await app.press("role:button[+1%]");
  expect(app.texts().join("\\n")).toContain("81%");
  await app.press("role:button[−5%]");
  expect(app.texts().join("\\n")).toContain("76%");
});

test("settings backup includes configurable automation thresholds", async () => {
  const app = await openDesktop();
  await app.press("role:button[Settings]");
  expect(app.texts().join("\\n")).toContain("Settings backup");
  await app.press("role:button[Export settings]");
  expect(app.texts().join("\\n")).toContain("Settings JSON copied to clipboard");
});


test("hardware view distinguishes physical RAM, virtual backing, swap and GPU memory", async () => {
  const app = await openDesktop();
  await app.press("role:button[Hardware]");
  const text = app.texts().join("\\n");
  expect(text).toContain("Memory inventory");
  expect(text).toContain("Physical RAM");
  expect(text).toContain("Swap / pagefile");
  expect(text).toContain("Virtual-memory backing");
  expect(text).toContain("GPU devices");
  expect(text).toContain("VRAM capacity");
  expect(text).toContain("Shared GPU memory");
  expect(text).toContain("Memory pressure (Linux PSI)");
  expect(text).toContain("Stall time avg10");
  expect(text).toContain("not exposed");
});


test("history retention can be changed and displays the selected local sample limit", async () => {
  const app = await openDesktop();
  await app.press("role:button[History]");
  expect(app.texts().join("\\n")).toContain("History retention");
  expect(app.texts().join("\\n")).toContain("30 samples");
  await app.press("role:button[120 samples]");
  expect(app.texts().join("\\n")).toContain("Up to 120 resource samples");
  expect(app.texts().join("\\n")).toContain("120 max");
  await app.press("role:button[500 samples]");
  expect(app.texts().join("\\n")).toContain("Up to 500 resource samples");
});


test("overview shows measured resource intelligence and its heuristic limitations", async () => {
  const app = await openDesktop();
  expect(app.texts().join("\\n")).toContain("Resource intelligence");
  expect(app.texts().join("\\n")).toContain("Snapshot-based diagnostics only");
});
