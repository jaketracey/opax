// Use full units in the opening explanation. Smaller, more precise amounts
// and workbook values remain available in the register below.
const decimal = new Intl.NumberFormat('en-AU', {maximumFractionDigits: 1})
export function moneyLabel(dollars: number) {
  const value = Math.abs(dollars)
  const label = value >= 1e9 ? decimal.format(value / 1e9) + ' billion'
    : value >= 1e6 ? decimal.format(value / 1e6) + ' million'
    : value.toLocaleString('en-AU', {maximumFractionDigits: 2})
  return (dollars < 0 ? '−$' : '$') + label
}

// The shortcuts submit an ordinary register query. The same URL works on
// reload, with JavaScript disabled and when shared with another reader.
export function registerSearch(kind: 'advertising' | 'tax') {
  const ads = kind === 'advertising'
  const path = ads ? 'gov-advertising#advertising-records' : 'tax-expenditures#tax-table-heading'
  const label = ads ? 'Find an advertiser or campaign' : 'Find a tax concession'
  const hint = ads ? 'Try road safety' : 'Try superannuation'
  return `<form role="search" class="money-lookup" aria-label="${label}" action="/register/${path}" method="get">
    <label for="${kind}-lookup">${label}</label>
    <div><input type="search" class="ui-input" id="${kind}-lookup" name="${kind}.q" maxlength="160" placeholder="${hint}" required>
    <button class="ui-button" data-variant="primary" type="submit">Search</button></div>
  </form>`
}
