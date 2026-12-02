# Personal Life Dashboard

Private, single-user dashboard for finances, debts, insurance, home construction and personal records.
Android (Expo) and responsive web (Next.js) on one TypeScript monorepo.

## Packages

| Package | What it does |
| --- | --- |
| `packages/finance-engine` | Deterministic money maths: EMI and amortisation schedules, debt payoff simulator (avalanche, snowball, custom, cash-flow-first, hybrid), scenario comparison, required extra payment for a target date, cash-flow summary, payment de-duplication. All amounts are integer paise. The AI assistant calls this; it never does arithmetic itself. |
| `packages/db` | Prisma/Postgres schema. Sensitive fields (`*Enc`) are encrypted by the API before storage. |

Planned: `apps/api`, `apps/web`, `apps/mobile`.

## Develop

```sh
pnpm install
pnpm test
```

## Roadmap

1. **MVP**: owner login, debts and payments, credit cards, income/expenses, cash flow, dashboard, reminders with push, insurance.
2. Construction, document vault, payoff simulator UI, AI assistant.
3. Savings and investments, health, career, knowledge base, document AI, PDF/Excel reports.
