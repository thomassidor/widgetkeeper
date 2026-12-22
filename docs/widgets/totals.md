# Chart · Totals

[← All widgets](../../README.md#widgets)

<img src="../screenshots/totals.png" alt="Chart · Totals on a Homey dashboard: the main meter's kilowatt-hours a month this year, beside last year's, both years' totals at the top" width="358">

How much a value went up per hour, day or month, like the Homey app's Energy tab, optionally beside the period before (March beside last year's March). Any value that only counts up: a meter's kWh or m³, a rain gauge, hours of TV, or a meter that starts again each month or year.

**A meter that starts again every day** (such as an inverter's *energy today*) reads too low over a month or longer, by up to a quarter: Homey only keeps an average per 6 hours that far back, so what was counted just before each reset is lost. Up to 7 days it's close. Pick the device's total energy instead if it has one.

**Cost:** with *Show* set to *Cost (electricity)*, a meter's kWh become what they cost: each hour's use at that hour's electricity price in Homey Energy, with your tariffs and taxes (or your fixed price). Past days' prices are read once and kept, so a year's first load can take a little while. Hours Homey has no price for are left out, and the chart says so.

**Settings:** the value (meters first), show the amount or the cost, [time span](charts.md#time-spans), compare with the period before, chart height (small, normal or tall), the legend (above, below or hidden), title, the totals at the top, colour, [colour style](../../README.md#colour-style).

## Looks

<p>
<img src="../variants/totals-light.webp" alt="Chart · Totals: Light" width="300" align="top">
<img src="../variants/totals-vivid.webp" alt="Chart · Totals: Vivid" width="300" align="top">
<img src="../variants/totals-month.webp" alt="Chart · Totals: This month, a bar a day" width="300" align="top">
<img src="../variants/totals-week.webp" alt="Chart · Totals: Light · This week" width="300" align="top">
<img src="../variants/totals-cost.webp" alt="Chart · Totals: What it cost: this month against last" width="300" align="top">
<img src="../variants/totals-today.webp" alt="Chart · Totals: Light · Today, a bar an hour" width="300" align="top">
<img src="../variants/totals-no-header.webp" alt="Chart · Totals: Without the header" width="300" align="top">
<img src="../variants/totals-below.webp" alt="Chart · Totals: Light · Legend below" width="300" align="top">
<img src="../variants/totals-small.webp" alt="Chart · Totals: Small" width="300" align="top">
</p>

---
[← All widgets](../../README.md#widgets)
