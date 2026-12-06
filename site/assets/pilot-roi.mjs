export function estimatePilotValue({ reviews, minutesSaved, hourlyCost, auditHours, fee }) {
  if (![reviews, minutesSaved, hourlyCost, auditHours, fee].every(value => Number.isFinite(value) && value >= 0)) {
    return null;
  }

  const hours = reviews * minutesSaved / 60 + auditHours;
  const laborValue = hours * hourlyCost;
  const breakEvenHours = hourlyCost > 0 ? fee / hourlyCost : null;
  if (!Number.isFinite(laborValue) || !Number.isFinite(hours) || !Number.isFinite(breakEvenHours ?? 0)) {
    return null;
  }

  return { hours, laborValue, netValue: laborValue - fee, breakEvenHours };
}

const form = globalThis.document?.querySelector('#pilot-roi-form');
if (form) {
  const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  const hours = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
  const output = form.querySelector('output');

  form.addEventListener('submit', event => event.preventDefault());
  function updateEstimate() {
    const inputs = Object.fromEntries(
      ['reviews', 'minutesSaved', 'hourlyCost', 'auditHours', 'fee'].map(name => [
        name, form.elements.namedItem(name).valueAsNumber,
      ]),
    );
    const estimate = form.checkValidity() ? estimatePilotValue(inputs) : null;
    if (!estimate) {
      output.textContent = 'Enter a valid nonnegative number in every field.';
      return;
    }

    const breakEven = estimate.breakEvenHours === null
      ? 'Break-even hours require a positive hourly cost.'
      : `Break-even requires ${hours.format(estimate.breakEvenHours)} hours saved.`;
    output.textContent = `${hours.format(estimate.hours)} hours estimated · ${money.format(estimate.laborValue)} labor capacity · ${money.format(estimate.netValue)} after the entered fee. ${breakEven}`;
  }

  form.addEventListener('input', updateEstimate);
  updateEstimate();
}
