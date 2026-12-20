import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import vm from "node:vm"

// Die Rechenfunktionen werden direkt aus src/App.jsx geladen, mit festem Stichtag 1. Maerz 2026.
const src = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8")
const cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b))
const code = [cut("function toPlainNumber", "function toISODate"), cut("function daysBetween", "function buildBurndownSeries")].join("\n")
const ctx = {
  TODAY: new Date("2026-03-01T00:00:00Z"), DAY: 864e5,
  clamp01: (x) => Math.max(0, Math.min(1, x)),
  t: (k) => k, fmtEUR: (n) => String(n), fmtDate: (d) => d.toISOString().slice(0, 10),
}
vm.createContext(ctx)
vm.runInContext(code + "\nthis.api={toPlainNumber,getSpent,getAreaBreakdown,getBudgetProgress,getTimeProgress,getStatus,getForecast}", ctx)
const api = ctx.api

const project = (budget, bookings, start = "2026-01-01", end = "2026-05-01") => ({
  budget, start, end, areas: [{ id: "a", name: "Personal", budget: 60000 }, { id: "b", name: "Material", budget: 40000 }], bookings,
})

test("Zahlen deutsch und englisch", () => {
  assert.equal(api.toPlainNumber("85.000,50"), "85000.5")
  assert.equal(api.toPlainNumber("85,000.50"), "85000.5")
  assert.equal(api.toPlainNumber("€ 1.200"), "1200")
  assert.equal(api.toPlainNumber("abc"), "")
})

test("Summe und Bereiche", () => {
  const p = project(100000, [{ areaId: "a", amount: 30000 }, { areaId: "a", amount: "5000" }, { areaId: "b", amount: 10000 }])
  assert.equal(api.getSpent(p), 45000)
  const br = api.getAreaBreakdown(p)
  assert.equal(br[0].spent, 35000)
  assert.equal(br[1].spent, 10000)
  assert.equal(api.getBudgetProgress(p), 0.45)
})

test("Zeitfortschritt am Stichtag", () => {
  const p = project(100000, [])
  assert.ok(Math.abs(api.getTimeProgress(p) - 59 / 120) < 1e-9)
  assert.equal(api.getTimeProgress(project(1, [], "2026-05-01", "2026-04-01")), 1)
})

test("Ampel: gruen, gelb, rot", () => {
  assert.equal(api.getStatus(project(100000, [{ areaId: "a", amount: 40000 }])).level, "green")
  // 85 Prozent Budget bei 76 Prozent Zeit: Budget gelb, Tempo noch im Rahmen
  assert.equal(api.getStatus(project(100000, [{ areaId: "a", amount: 85000 }], "2026-01-01", "2026-03-20")).level, "yellow")
  assert.equal(api.getStatus(project(100000, [{ areaId: "a", amount: 100000 }])).level, "red")
  // Verbrauch 70 Prozent bei 49 Prozent Zeit: Tempo zu hoch
  assert.equal(api.getStatus(project(100000, [{ areaId: "a", amount: 70000 }])).level, "red")
})

test("Prognose: leer, aufgebraucht, laufend", () => {
  assert.equal(api.getForecast(project(100000, [])).text, "forecastNoBookings")
  assert.equal(api.getForecast(project(100000, [{ areaId: "a", amount: 100000 }])).text, "forecastExhausted")
  const f = api.getForecast(project(100000, [{ areaId: "a", amount: 30000 }]))
  assert.ok(typeof f.date.getTime === "function" && !isNaN(f.date.getTime()))
})

test("Keine Division durch null ohne Budget", () => {
  assert.equal(api.getBudgetProgress(project(0, [{ areaId: "a", amount: 10 }])), 0)
})
