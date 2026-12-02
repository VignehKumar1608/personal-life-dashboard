import { type Paise, assertPaise } from "./money.js";

/**
 * Each transaction has exactly one kind, so nothing is double counted:
 * - card_spend is spending, recorded on the day the card was used.
 * - card_payment only reduces the card balance. It is cash out but NOT new spending.
 * - transfer moves money between your own accounts. It is neither income nor spending.
 * - debt_payment is split into interest (a cost) and principal (reduces debt, not a cost).
 */
export type Transaction =
  | { kind: "income"; amount: Paise }
  | { kind: "expense"; amount: Paise; fixed?: boolean }
  | { kind: "card_spend"; amount: Paise; fixed?: boolean }
  | { kind: "card_payment"; amount: Paise }
  | { kind: "transfer"; amount: Paise }
  | { kind: "debt_payment"; principal: Paise; interest: Paise; charges?: Paise }
  | { kind: "savings_contribution"; amount: Paise };

export interface CashFlowSummary {
  income: Paise;
  /** Everything consumed: expenses + card spends (when they happened). */
  spending: Paise;
  fixedSpending: Paise;
  variableSpending: Paise;
  debtPayments: Paise;
  principalRepaid: Paise;
  interestAndCharges: Paise;
  savingsContributions: Paise;
  cardPayments: Paise;
  transfers: Paise;
  /** income - spending - debt payments: what is left after living costs and commitments. */
  availableAfterCommitments: Paise;
  /** Actual cash leaving bank accounts: card spends are counted when the bill is paid. */
  bankOutflow: Paise;
  /** Savings contributions as a share of income (0..1), or null with no income. */
  savingsRate: number | null;
}

export function summarizeCashFlow(transactions: readonly Transaction[]): CashFlowSummary {
  const s = {
    income: 0, fixedSpending: 0, variableSpending: 0, principalRepaid: 0, interestAndCharges: 0,
    savingsContributions: 0, cardPayments: 0, transfers: 0, expenseCash: 0,
  };
  for (const t of transactions) {
    switch (t.kind) {
      case "income": assertPaise(t.amount); s.income += t.amount; break;
      case "expense":
        assertPaise(t.amount);
        if (t.fixed) s.fixedSpending += t.amount; else s.variableSpending += t.amount;
        s.expenseCash += t.amount;
        break;
      case "card_spend":
        assertPaise(t.amount);
        if (t.fixed) s.fixedSpending += t.amount; else s.variableSpending += t.amount;
        break;
      case "card_payment": assertPaise(t.amount); s.cardPayments += t.amount; break;
      case "transfer": assertPaise(t.amount); s.transfers += t.amount; break;
      case "debt_payment":
        assertPaise(t.principal); assertPaise(t.interest);
        s.principalRepaid += t.principal;
        s.interestAndCharges += t.interest + (t.charges ?? 0);
        break;
      case "savings_contribution": assertPaise(t.amount); s.savingsContributions += t.amount; break;
    }
  }
  const spending = s.fixedSpending + s.variableSpending;
  const debtPayments = s.principalRepaid + s.interestAndCharges;
  return {
    income: s.income,
    spending,
    fixedSpending: s.fixedSpending,
    variableSpending: s.variableSpending,
    debtPayments,
    principalRepaid: s.principalRepaid,
    interestAndCharges: s.interestAndCharges,
    savingsContributions: s.savingsContributions,
    cardPayments: s.cardPayments,
    transfers: s.transfers,
    availableAfterCommitments: s.income - spending - debtPayments,
    bankOutflow: s.expenseCash + s.cardPayments + debtPayments + s.savingsContributions,
    savingsRate: s.income > 0 ? s.savingsContributions / s.income : null,
  };
}
