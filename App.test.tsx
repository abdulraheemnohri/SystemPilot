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
