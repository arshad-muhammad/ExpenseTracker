'use client';

import PEMS from '../lib/data.js';

export function categorySlug(name, txType) {
  if (txType === 'transfer') return 'transfer';
  if (txType === 'income') return 'income';
  const s = String(name || 'other').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  if (s === 'study') return 'education';
  if (s === 'salary' || s === 'freelance' || s === 'business' || s === 'other-income') return 'income';
  return s;
}

export default function CategoryChart({ categoryTotals, categoryBudgets, activeCategory, onSelectCategory }) {
  const rows = (categoryTotals || []).slice();
  const present = new Set(rows.map((r) => r.category));
  Object.keys(categoryBudgets || {}).forEach((cat) => {
    const limit = Number(categoryBudgets[cat]) || 0;
    if (limit > 0 && !present.has(cat)) {
      rows.push({
        category: cat,
        amountPaise: 0,
        count: 0,
        percent: 0,
        limitPaise: limit,
        budgetSpentPaise: 0,
        budgetPercent: 0
      });
    }
  });

  if (rows.length === 0) {
    return <p className="chart-empty">No expenses in this period.</p>;
  }

  const totalSpent = rows.reduce((acc, r) => acc + r.amountPaise, 0);
  const maxAmount = Math.max(1, rows[0].amountPaise || 1);

  return (
    <>
      {totalSpent > 0 && (
        <div className="cat-stack" aria-hidden="true">
          {rows.map((row) => {
            if (row.percent <= 0) return null;
            const slug = categorySlug(row.category, 'expense');
            const isDim = activeCategory !== 'ALL' && activeCategory !== row.category;
            return (
              <span
                key={row.category}
                className={`cat-stack__seg cat-color--${slug}${isDim ? ' is-dim' : ''}`}
                style={{ width: `${row.percent.toFixed(1)}%` }}
              />
            );
          })}
        </div>
      )}

      <div className="cat-bars" role="list" aria-label="Spending by category">
        {rows.map((row) => {
          const slug = categorySlug(row.category, 'expense');
          const isSelected = activeCategory === row.category;
          const isDimmed = activeCategory !== 'ALL' && !isSelected;
          const ratio = row.amountPaise > 0 ? Math.max(0.02, Math.min(1, row.amountPaise / maxAmount)) : 0;
          const usedPct = row.budgetPercent || 0;
          const isOver = row.limitPaise > 0 && row.budgetSpentPaise > row.limitPaise;
          const isWarn = row.limitPaise > 0 && !isOver && usedPct >= 80;

          return (
            <button
              key={row.category}
              type="button"
              role="listitem"
              aria-pressed={isSelected}
              className={`cat-bar__row cat-bar__row--interactive${isSelected ? ' is-selected' : ''}${isDimmed ? ' is-dim' : ''}`}
              onClick={() => onSelectCategory(isSelected ? 'ALL' : row.category)}
            >
              <div className="cat-bar__main">
                <span className="cat-bar__label">
                  <span className={`cat-swatch cat-color--${slug}`} aria-hidden="true" />
                  <span className="cat-bar__name">{row.category}</span>
                </span>

                <span className="cat-bar__track" aria-hidden="true">
                  <span
                    className={`cat-bar__fill cat-color--${slug}`}
                    style={{ transform: `scaleX(${ratio.toFixed(4)})` }}
                  />
                </span>

                <span className="cat-bar__val">
                  <span className="num">{PEMS.formatINR(row.amountPaise)}</span>
                  <span className="cat-bar__pct num">{row.percent.toFixed(1)}%</span>
                </span>
              </div>

              {row.limitPaise > 0 && (
                <div className="cat-limit">
                  <span className="cat-limit__track" aria-hidden="true">
                    <span
                      className={`cat-limit__fill${isOver ? ' is-over' : isWarn ? ' is-warn' : ''}`}
                      style={{ transform: `scaleX(${Math.max(0, Math.min(1, usedPct / 100)).toFixed(4)})` }}
                    />
                  </span>
                  <span className={`cat-limit__text num${isOver ? ' is-over' : isWarn ? ' is-warn' : ''}`}>
                    {isOver
                      ? `Over ${PEMS.formatINR(row.limitPaise)} by ${PEMS.formatINR(row.budgetSpentPaise - row.limitPaise)}`
                      : `${PEMS.formatINR(row.budgetSpentPaise)} of ${PEMS.formatINR(row.limitPaise)} (${usedPct.toFixed(0)}%)`}
                  </span>
                </div>
              )}
            </button>
          );
        })}
      </div>
    </>
  );
}
