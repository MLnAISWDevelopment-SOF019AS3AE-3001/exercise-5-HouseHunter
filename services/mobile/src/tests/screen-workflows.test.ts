import { expect, test } from "bun:test";
import EstimateWorkflow from "../features/estimate/EstimateWorkflow";
import SettingsWorkflow from "../features/settings/SettingsWorkflow";

const settings = { apiUrl: "https://housing.example", courseKey: "synthetic-key", reasoningMaxLines: 5 };

test("estimate validates before loading settings and forwards normalized input and cancellation", async () => {
  const calls: string[] = [];
  const controller = new AbortController();
  const workflow = new EstimateWorkflow({
    load: async () => { calls.push("load"); return settings; },
    request: async (connection, input, signal) => {
      calls.push("request");
      expect(connection).toEqual({ url: settings.apiUrl, courseKey: settings.courseKey });
      expect(input).toEqual({ Vuosi: 2025, Postinumero: "00100", Talotyyppi: "Kerrostalo yksiöt" });
      expect(signal).toBe(controller.signal);
      return { ...input, predicted_price_eur_m2: 8123, unit: "EUR/m2" };
    },
  });
  await expect(workflow.submit("no", "00100", "Kerrostalo yksiöt", controller.signal, () => calls.push("valid"))).rejects.toThrow("year");
  expect(calls).toEqual([]);
  expect((await workflow.submit("2025", " 00100 ", "Kerrostalo yksiöt", controller.signal, () => calls.push("valid"))).predicted_price_eur_m2).toBe(8123);
  expect(calls).toEqual(["valid", "load", "request"]);
});

test("settings workflow preserves save-before-download ordering and propagates failures", async () => {
  const calls: string[] = [];
  let failDownload = false;
  const workflow = new SettingsWorkflow({
    load: async () => { calls.push("load"); return settings; },
    findModel: async () => { calls.push("find"); return "file:///model"; },
    save: async (value) => { calls.push("save"); return value; },
    download: async (progress) => {
      calls.push("download");
      progress(0.5);
      if (failDownload) throw new Error("download failed");
    },
    remove: async () => { calls.push("remove"); },
  });
  expect(await workflow.loadWithModel(() => calls.push("loaded"))).toEqual({ settings, downloaded: true });
  expect(calls).toEqual(["load", "loaded", "find"]);
  calls.length = 0;
  await workflow.downloadModel(settings, () => calls.push("saved"), (progress) => calls.push(String(progress)));
  expect(calls).toEqual(["save", "saved", "download", "0.5"]);
  failDownload = true;
  await expect(workflow.downloadModel(settings, () => {}, () => {})).rejects.toThrow("download failed");
  expect(await workflow.saveSettings(settings)).toEqual(settings);
  await workflow.removeModel();
  expect(calls.at(-1)).toBe("remove");
});
