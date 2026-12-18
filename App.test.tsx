import { expect, open, test } from "nsh/test";

test("SystemPilot mounts with a safe read-only dashboard", async () => {
  const app = await open("./App.tsx");
  expect(app.texts()).toContain("SystemPilot");
  expect(app.texts()).toContain("Capability status");
  expect(app.texts()).toContain("READ-ONLY");
});

test("process inventory is read only in the MVP", async () => {
  const app = await open("./App.tsx");
  await app.press("Processes");
  expect(app.texts()).toContain("Process inventory");
  expect(app.texts()).toContain("Ending processes is intentionally unavailable");
});

test("hardware, storage and network screens expose native inventories", async () => {
  const app = await open("./App.tsx");

  await app.press("Hardware");
  expect(app.texts()).toContain("CPU cores");
  expect(app.texts()).toContain("Temperature sensors");

  await app.press("Storage");
  expect(app.texts()).toContain("Mounted volumes");

  await app.press("Network");
  expect(app.texts()).toContain("Network interfaces");
  expect(app.texts()).toContain("Cumulative interface counters");
});

test("resource history records bounded session samples", async () => {
  const app = await open("./App.tsx");
  await app.press("History");
  expect(app.texts()).toContain("Resource sample history");
  expect(app.texts()).toContain("Up to 30 resource samples");
  expect(app.texts()).toContain("Samples");
  await app.press("Record sample");
  expect(app.texts()).toContain("2");
});


test("process inventory provides search and sorting controls", async () => {
  const app = await open("./App.tsx");
  await app.press("Processes");
  expect(app.texts()).toContain("Search by process name or PID");
  expect(app.texts()).toContain("Sort: CPU");
  expect(app.texts()).toContain("Sort: Memory");
  expect(app.texts()).toContain("Sort: Name");
});


test("settings exposes opt-in automatic refresh intervals", async () => {
  const app = await open("./App.tsx");
  await app.press("Settings");
  expect(app.texts()).toContain("Automatic monitoring");
  expect(app.texts()).toContain("Automatic refresh is off");
  expect(app.texts()).toContain("5 seconds");
  expect(app.texts()).toContain("15 seconds");
  expect(app.texts()).toContain("30 seconds");
  await app.press("5 seconds");
  expect(app.texts()).toContain("Refreshing every 5 seconds");
  await app.press("Off");
  expect(app.texts()).toContain("Automatic refresh is off");
});


test("history screen renders resource trend charts", async () => {
  const app = await open("./App.tsx");
  await app.press("History");
  expect(app.texts()).toContain("Resource trends · last 12 samples");
  expect(app.texts()).toContain("CPU");
  expect(app.texts()).toContain("Memory");
  expect(app.texts()).toContain("Storage");
});


test("history can be cleared and reports an empty state", async () => {
  const app = await open("./App.tsx");
  await app.press("History");
  await app.press("Clear history");
  expect(app.texts()).toContain("History cleared on this device");
  expect(app.texts()).toContain("0");
});

test("hardware view reports GPU and battery capability states", async () => {
  const app = await open("./App.tsx");
  await app.press("Hardware");
  expect(app.texts()).toContain("GPU devices");
  expect(app.texts()).toContain("Battery status");
});

test("network view exposes socket inventory without process ownership", async () => {
  const app = await open("./App.tsx");
  await app.press("Network");
  expect(app.texts()).toContain("Socket inventory");
  expect(app.texts()).toContain("Process ownership and packet contents are not collected");
});

test("settings supports clipboard backup and schema-checked import", async () => {
  const app = await open("./App.tsx");
  await app.press("Settings");
  expect(app.texts()).toContain("Settings backup");
  expect(app.texts()).toContain("Export settings");
  expect(app.texts()).toContain("Import from clipboard");
});


test("services screen renders explicit read-only service and startup inventory", async () => {
  const app = await open("./App.tsx");
  await app.press("Services");
  expect(app.texts()).toContain("Installed service units");
  expect(app.texts()).toContain("Startup application entries");
  expect(app.texts()).toContain("No service is started, stopped, enabled or disabled");
});

test("storage screen offers a bounded directory usage scan", async () => {
  const app = await open("./App.tsx");
  await app.press("Storage");
  expect(app.texts()).toContain("Directory usage analyzer");
  expect(app.texts()).toContain("Analyze directory");
});

test("automation screen exposes local resource threshold rules", async () => {
  const app = await open("./App.tsx");
  await app.press("Automation");
  expect(app.texts()).toContain("Local resource rules");
  expect(app.texts()).toContain("CPU utilization ≥ 80%");
  expect(app.texts()).toContain("No background service");
});

test("security screen exposes a local app activity audit", async () => {
  const app = await open("./App.tsx");
  await app.press("Security");
  expect(app.texts()).toContain("Local activity audit");
  expect(app.texts()).toContain("This is not an OS security log");
});

test("settings exposes keyboard shortcuts and Urdu navigation language", async () => {
  const app = await open("./App.tsx");
  await app.press("Settings");
  expect(app.texts()).toContain("Keyboard shortcuts");
  expect(app.texts()).toContain("اردو");
});


test("settings offers multiple interface languages with English as default", async () => {
  const app = await open("./App.tsx");
  await app.press("Settings");
  expect(app.texts()).toContain("English");
  expect(app.texts()).toContain("Español");
  expect(app.texts()).toContain("Français");
  expect(app.texts()).toContain("العربية");
  expect(app.texts()).toContain("اردو");
});

test("Spanish language selection translates navigation and process screen", async () => {
  const app = await open("./App.tsx");
  await app.press("Settings");
  await app.press("Español");
  await app.press("Procesos");
  expect(app.texts()).toContain("Lista de procesos · solo lectura");
  expect(app.texts()).toContain("Ordenar: CPU");
});

test("Urdu language selection translates primary screens and settings controls", async () => {
  const app = await open("./App.tsx");
  await app.press("Settings");
  await app.press("اردو");
  expect(app.texts()).toContain("ترتیبات");
  expect(app.texts()).toContain("نیویگیشن کی زبان");
});


test("permissions are user-controlled, denied by default and reversible", async () => {
  const app = await open("./App.tsx");
  await app.press("Settings");
  expect(app.texts()).toContain("Permission Center");
  expect(app.texts()).toContain("0 of 16 permissions granted");
  expect(app.texts()).toContain("OS authorization: Not checked");
  expect(app.texts()).toContain("Platform permission availability");
  expect(app.texts()).toContain("Denied");
  await app.press("Allowed");
  expect(app.texts()).toContain("1 of 16 permissions granted");
  expect(app.texts()).toContain("Never grantable");
});

test("permission center shows read-only OS diagnostics separately from app consent", async () => {
  const app = await open("./App.tsx");
  await app.press("Settings");
  expect(app.texts()).toContain("Operating-system diagnostics");
  expect(app.texts()).toContain("read only");
  expect(app.texts()).toContain("A diagnostic status is not a grant");
});

test("modern dashboard presents local read-only system overview and status", async () => {
  const app = await open("./App.tsx");
  expect(app.texts()).toContain("SYSTEM OVERVIEW");
  expect(app.texts()).toContain("Your device, at a glance.");
  expect(app.texts()).toContain("READ-ONLY");
  expect(app.texts()).toContain("LOCAL ONLY");
});
test("navigation includes icon labels and remains usable on small layouts", async () => {
  const app = await open("./App.tsx");
  await app.press("Processes");
  expect(app.texts()).toContain("Process inventory");
  await app.press("Settings");
  expect(app.texts()).toContain("Permission Center");
});
