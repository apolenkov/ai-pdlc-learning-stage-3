export interface LoanInput {
  principal: number;
  annualRate: number;
  months: number;
}

export interface LoanResult {
  monthlyPayment: number;
  totalPayment: number;
  overpayment: number;
}

export type LoanField = keyof LoanInput;
export type LoanInputErrors = Partial<Record<LoanField, string>>;

/** One rule set for the form and the calculator: an empty or non-numeric field arrives as NaN. */
export function validateLoanInput(input: LoanInput): LoanInputErrors {
  const errors: LoanInputErrors = {};

  if (!Number.isFinite(input.principal) || input.principal <= 0) {
    errors.principal = "Сумма кредита должна быть числом больше нуля.";
  }

  if (!Number.isFinite(input.annualRate) || input.annualRate < 0) {
    errors.annualRate = "Ставка должна быть числом и не может быть отрицательной.";
  }

  if (!Number.isInteger(input.months) || input.months <= 0) {
    errors.months = "Срок должен быть целым числом месяцев больше нуля.";
  }

  return errors;
}

export function calculateLoan(input: LoanInput): LoanResult {
  const [firstError] = Object.values(validateLoanInput(input));
  if (firstError) {
    throw new Error(firstError);
  }

  const monthlyRate = input.annualRate / 100 / 12;
  const rawPayment =
    monthlyRate === 0
      ? input.principal / input.months
      : input.principal * (monthlyRate / -Math.expm1(-input.months * Math.log1p(monthlyRate)));

  const monthlyPayment = Math.round(rawPayment);
  // The total is the rounded payment times the term. When rounding down leaves part of the
  // debt unpaid (100 ₽ at 0% for 3 months is 3 × 33 ₽ = 99 ₽), the last payment covers the
  // remainder, so the total never falls below the principal and the overpayment is never negative.
  const totalPayment = Math.max(monthlyPayment * input.months, input.principal);
  if (!Number.isFinite(monthlyPayment) || !Number.isFinite(totalPayment)) {
    throw new Error(
      "Результат слишком велик для расчёта. Уменьшите сумму, ставку или срок кредита."
    );
  }

  return {
    monthlyPayment,
    totalPayment,
    overpayment: totalPayment - input.principal
  };
}
