import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it, type TestContext } from "node:test";
import { Window } from "happy-dom";
import { mountCalculator } from "../src/calculator-form.ts";

// The real page markup: renaming a field id or dropping an element fails these tests.
const page = await readFile(new URL("../index.html", import.meta.url), "utf8");
const rubles = new Intl.NumberFormat("ru-RU", {
  style: "currency",
  currency: "RUB",
  maximumFractionDigits: 0
});

// Each test closes its window in t.after, so a failed assertion does not leak it.
function openCalculator(t: TestContext) {
  const window = new Window({
    settings: { disableJavaScriptFileLoading: true, disableCSSFileLoading: true }
  });
  t.after(() => window.close());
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
    form,
    newSubmitEvent: () => new window.Event("submit", { cancelable: true }) as unknown as Event,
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
    }
  };
}

describe("форма калькулятора на странице index.html", () => {
  it("сразу показывает расчёт по примеру спецификации", (t) => {
    const calculator = openCalculator(t);

    assert.deepEqual(
      calculator.results(),
      [41_738, 10_017_120, 7_017_120].map((value) => rubles.format(value))
    );
    assert.equal(calculator.errorSummary.hidden, true);
  });

  it("пустая ставка даёт ошибку поля, а не расчёт под 0%", (t) => {
    const calculator = openCalculator(t);
    calculator.submit({ annualRate: "" });

    assert.deepEqual(calculator.results(), ["—", "—", "—"]);
    assert.match(calculator.fieldError("annual-rate-error"), /Ставка должна быть числом/);
    assert.equal(calculator.inputs.annualRate.getAttribute("aria-invalid"), "true");
    assert.equal(calculator.inputs.principal.getAttribute("aria-invalid"), "false");
    assert.equal(calculator.errorSummary.hidden, false);
    // Compare identities: on failure assert.equal would try to print the whole DOM graph.
    assert.ok(
      calculator.document.activeElement === calculator.errorSummary,
      "focus moves to the error summary"
    );
  });

  it("явно введённый 0% считается без процентов", (t) => {
    const calculator = openCalculator(t);
    calculator.submit({ principal: "120000", annualRate: "0", months: "12" });

    assert.deepEqual(
      calculator.results(),
      [10_000, 120_000, 0].map((value) => rubles.format(value))
    );
    assert.equal(calculator.inputs.annualRate.getAttribute("aria-invalid"), "false");
  });

  it("дробный срок отклоняется с сообщением у поля", (t) => {
    const calculator = openCalculator(t);
    calculator.submit({ months: "1.5" });

    assert.deepEqual(calculator.results(), ["—", "—", "—"]);
    assert.match(calculator.fieldError("months-error"), /целым числом/);
  });

  it("ошибка очищает все прежние результаты, исправление восстанавливает расчёт", (t) => {
    const calculator = openCalculator(t);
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
  });

  it("отправка формы не перезагружает страницу", (t) => {
    const calculator = openCalculator(t);
    const event = calculator.newSubmitEvent();
    calculator.form.dispatchEvent(event);

    assert.equal(event.defaultPrevented, true);
  });

  it("результаты находятся в вежливой live-области", (t) => {
    const calculator = openCalculator(t);
    const region = calculator.document
      .getElementById("monthly-payment")
      ?.closest('[role="status"]');

    assert.ok(region, "the results are inside a role=status element");
    assert.equal(region.getAttribute("aria-live"), "polite");
    assert.ok(region.contains(calculator.document.getElementById("overpayment")));
  });
});
