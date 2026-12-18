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
