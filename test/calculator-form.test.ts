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
  // Registered after mountCalculator, so it sees whether the app cancelled the page reload.
  let lastSubmitPrevented: boolean | undefined;
  form.addEventListener("submit", (event) => {
    lastSubmitPrevented = event.defaultPrevented;
  });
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
    submitPrevented: () => lastSubmitPrevented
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
    // assert.equal would print the whole happy-dom tree on failure; compare identity instead.
    assert.ok(
      calculator.document.activeElement === calculator.errorSummary,
      "focus must move to the error summary"
    );
    assert.equal(calculator.submitPrevented(), true);
  });

  it("явно введённый 0% считается без процентов", (t) => {
    const calculator = openCalculator(t);
    calculator.submit({ principal: "120000", annualRate: "0", months: "12" });

    assert.deepEqual(
      calculator.results(),
      [10_000, 120_000, 0].map((value) => rubles.format(value))
    );
    assert.equal(calculator.inputs.annualRate.getAttribute("aria-invalid"), "false");
    assert.equal(calculator.submitPrevented(), true);
  });

  it("результаты лежат в live-регионе, который объявит их программа чтения с экрана", (t) => {
    const calculator = openCalculator(t);
    const region = calculator.document.querySelector(".result");

    assert.ok(region, ".result is missing in index.html");
    assert.equal(region.getAttribute("role"), "status");
    assert.equal(region.getAttribute("aria-live"), "polite");
    for (const id of ["monthly-payment", "total-payment", "overpayment"]) {
      assert.ok(
        region.contains(calculator.document.getElementById(id)),
        `#${id} is outside the live region`
      );
    }
  });

  it("недопустимая сумма отклоняется с сообщением у поля", (t) => {
    const calculator = openCalculator(t);
    calculator.submit({ principal: "0" });

    assert.deepEqual(calculator.results(), ["—", "—", "—"]);
    assert.match(
      calculator.fieldError("principal-error"),
      /Сумма кредита должна быть числом больше нуля/
    );
    assert.equal(calculator.inputs.principal.getAttribute("aria-invalid"), "true");
  });

  it("каждое поле связано со своим текстом ошибки, сводка объявляется сразу", (t) => {
    const calculator = openCalculator(t);
    for (const [name, errorId] of [
      ["principal", "principal-error"],
      ["annualRate", "annual-rate-error"],
      ["months", "months-error"]
    ] as const) {
      const describedBy = calculator.inputs[name].getAttribute("aria-describedby") ?? "";
      assert.ok(describedBy.split(/\s+/u).includes(errorId), `${name} must reference #${errorId}`);
    }
    assert.equal(calculator.errorSummary.getAttribute("role"), "alert");
  });

  it("текст ошибки не входит в подпись поля", (t) => {
    const calculator = openCalculator(t);
    calculator.submit({ principal: "0", annualRate: "", months: "1.5" });

    for (const [name, errorId, title] of [
      ["principal", "principal-error", "Сумма кредита, ₽"],
      ["annualRate", "annual-rate-error", "Ставка, % годовых"],
      ["months", "months-error", "Срок, месяцев"]
    ] as const) {
      assert.ok(calculator.fieldError(errorId), `#${errorId} shows an error`);
      // A label that wraps the error would read it out as part of the field's name.
      const label = calculator.inputs[name].closest("label")?.textContent ?? "";
      assert.equal(label.replace(/\s+/gu, " ").trim(), title);
    }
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
});
