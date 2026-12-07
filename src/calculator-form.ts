import {
  calculateLoan,
  validateLoanInput,
  type LoanField,
  type LoanInput,
  type LoanInputErrors,
  type LoanResult
} from "./calculator.ts";

const EMPTY_RESULT = "—";

const formatRubles = new Intl.NumberFormat("ru-RU", {
  style: "currency",
  currency: "RUB",
  maximumFractionDigits: 0
});

function requiredElement<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) {
    throw new Error(`Не найден элемент: ${selector}`);
  }
  return element;
}

/** Connects the loan form found in `root` to the calculator and renders the initial result. */
export function mountCalculator(root: ParentNode): void {
  const form = requiredElement<HTMLFormElement>(root, "#loan-form");
  const payment = requiredElement<HTMLElement>(root, "#monthly-payment");
  const total = requiredElement<HTMLElement>(root, "#total-payment");
  const overpayment = requiredElement<HTMLElement>(root, "#overpayment");
  const errorSummary = requiredElement<HTMLElement>(root, "#error-summary");

  const fields: Record<LoanField, { input: HTMLInputElement; error: HTMLElement }> = {
    principal: {
      input: requiredElement<HTMLInputElement>(root, "#principal"),
      error: requiredElement<HTMLElement>(root, "#principal-error")
    },
    annualRate: {
      input: requiredElement<HTMLInputElement>(root, "#annual-rate"),
      error: requiredElement<HTMLElement>(root, "#annual-rate-error")
    },
    months: {
      input: requiredElement<HTMLInputElement>(root, "#months"),
      error: requiredElement<HTMLElement>(root, "#months-error")
    }
  };

  // valueAsNumber is NaN for an empty or non-numeric field, so a cleared rate never becomes 0%.
  function readInput(): LoanInput {
    return {
      principal: fields.principal.input.valueAsNumber,
      annualRate: fields.annualRate.input.valueAsNumber,
      months: fields.months.input.valueAsNumber
    };
  }

  function renderFieldErrors(errors: LoanInputErrors): void {
    for (const name of Object.keys(fields) as LoanField[]) {
      const message = errors[name] ?? "";
      fields[name].error.textContent = message;
      fields[name].input.setAttribute("aria-invalid", String(Boolean(message)));
    }
  }

  function renderError(message: string, focusError: boolean): void {
    payment.textContent = EMPTY_RESULT;
    total.textContent = EMPTY_RESULT;
    overpayment.textContent = EMPTY_RESULT;
    errorSummary.hidden = false;
    errorSummary.textContent = message;
    if (focusError) {
      errorSummary.focus();
    }
  }

  function render(focusError = false): void {
    const input = readInput();
    const errors = validateLoanInput(input);
    renderFieldErrors(errors);

    if (Object.keys(errors).length > 0) {
      renderError("Исправьте отмеченные поля и повторите расчёт.", focusError);
      return;
    }

    let result: LoanResult;
    try {
      result = calculateLoan(input);
    } catch (error) {
      renderError(
        error instanceof Error
          ? error.message
          : "Не удалось рассчитать платёж. Проверьте значения.",
        focusError
      );
      return;
    }
    payment.textContent = formatRubles.format(result.monthlyPayment);
    total.textContent = formatRubles.format(result.totalPayment);
    overpayment.textContent = formatRubles.format(result.overpayment);
    errorSummary.hidden = true;
    errorSummary.textContent = "";
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    render(true);
  });

  render();
}
