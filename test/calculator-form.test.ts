import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { Window } from "happy-dom";
import { mountCalculator } from "../src/calculator-form.ts";

// The real page markup: renaming a field id or dropping an element fails these tests.
const page = await readFile(new URL("../index.html", import.meta.url), "utf8");
const rubles = new Intl.NumberFormat("ru-RU", {
  style: "currency",
  currency: "RUB",
  maximumFractionDigits: 0
});

function openCalculator() {
  const window = new Window({
    settings: { disableJavaScriptFileLoading: true, disableCSSFileLoading: true }
  });
  window.document.write(page);
  const document = window.document as unknown as Document;
  mountCalculator(document);

  const byId = <T extends HTMLElement>(id: string) => {
    const element = document.getElementById(id);
    assert.ok(element, `#${id} is missing in index.html`);
    return element as T;
  };
  const form = byId<HTMLFormElement>("loan-form");
  const inputs = {
    principal: byId<HTMLInputElement>("principal"),
    annualRate: byId<HTMLInputElement>("annual-rate"),
    months: byId<HTMLInputElement>("months")
  };

  return {
    document,
    inputs,
    errorSummary: byId("error-summary"),
    fieldError: (id: string) => byId(id).textContent,
    results: () =>
      [byId("monthly-payment"), byId("total-payment"), byId("overpayment")].map(
        (element) => element.textContent
      ),
    submit(values: Partial<Record<keyof typeof inputs, string>>) {
      for (const [name, value] of Object.entries(values) as Array<[keyof typeof inputs, string]>) {
        inputs[name].value = value;
      }
      form.requestSubmit();
    },
    close: () => window.close()
  };
}

describe("форма калькулятора на странице index.html", () => {
  it("сразу показывает расчёт по примеру спецификации", () => {
    const calculator = openCalculator();

    assert.deepEqual(
      calculator.results(),
      [41_738, 10_017_120, 7_017_120].map((value) => rubles.format(value))
    );
    assert.equal(calculator.errorSummary.hidden, true);
    calculator.close();
  });

  it("пустая ставка даёт ошибку поля, а не расчёт под 0%", () => {
    const calculator = openCalculator();
    calculator.submit({ annualRate: "" });

    assert.deepEqual(calculator.results(), ["—", "—", "—"]);
    assert.match(calculator.fieldError("annual-rate-error"), /Ставка должна быть числом/);
    assert.equal(calculator.inputs.annualRate.getAttribute("aria-invalid"), "true");
    assert.equal(calculator.inputs.principal.getAttribute("aria-invalid"), "false");
    assert.equal(calculator.errorSummary.hidden, false);
    assert.equal(calculator.document.activeElement, calculator.errorSummary);
    calculator.close();
  });

  it("явно введённый 0% считается без процентов", () => {
    const calculator = openCalculator();
    calculator.submit({ principal: "120000", annualRate: "0", months: "12" });

    assert.deepEqual(
      calculator.results(),
      [10_000, 120_000, 0].map((value) => rubles.format(value))
    );
    assert.equal(calculator.inputs.annualRate.getAttribute("aria-invalid"), "false");
    calculator.close();
  });

  it("дробный срок отклоняется с сообщением у поля", () => {
    const calculator = openCalculator();
    calculator.submit({ months: "1.5" });

    assert.deepEqual(calculator.results(), ["—", "—", "—"]);
    assert.match(calculator.fieldError("months-error"), /целым числом/);
    calculator.close();
  });

  it("ошибка очищает все прежние результаты, исправление восстанавливает расчёт", () => {
    const calculator = openCalculator();
    calculator.submit({ principal: String(Number.MAX_VALUE) });

    assert.deepEqual(calculator.results(), ["—", "—", "—"]);
    assert.match(calculator.errorSummary.textContent ?? "", /Результат слишком велик/);

    calculator.submit({ principal: "120000", annualRate: "1e-13", months: "12" });
    assert.deepEqual(
      calculator.results(),
      [10_000, 120_000, 0].map((value) => rubles.format(value))
    );
    assert.equal(calculator.errorSummary.hidden, true);
    assert.equal(calculator.errorSummary.textContent, "");
    calculator.close();
  });
});
