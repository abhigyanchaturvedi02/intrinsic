# Intrinsic

**A share price is a forecast. Intrinsic reads it back to you.**

Most DCF tools ask what a company will do and print a value. Intrinsic also runs the sum backwards: given today's price, how fast does the business have to grow? Then it puts that number next to your own view.

[**Open the tool**](https://abhigyanchaturvedi02.github.io/intrinsic/)

![Intrinsic showing the growth rate a share price assumes](docs/screenshot.png)

## What it does

| Question | How it answers |
| --- | --- |
| What growth is this price assuming? | Reverse DCF, solved by bisection |
| What is my own case worth? | Two-stage DCF with fading growth, a margin path and reinvestment tied to growth |
| How sure can I be? | 5,000 Monte Carlo runs, with your own uncertainty on each driver |
| Which assumption matters? | Tornado chart and a discount-rate vs long-run-growth table |
| How do my cases compare? | Save cases in the browser, or share one as a link |

The example company is made up. Replace it with figures from an annual report.

## Modelling choices

- **Growth costs money.** Each year's reinvestment is the rise in revenue divided by sales-to-capital, so fast growth is never free.
- **The terminal value is held honest.** Long-run reinvestment is `g / ROIC`. If new capital earns only its cost, extra growth adds nothing, and a test checks exactly that.
- **Growth holds, then fades.** It stays level for the first half of the forecast, then falls in a straight line to the long-run rate.
- **Simulations repeat.** The random generator is seeded, so the same case always gives the same spread.

Not modelled: share-based pay, cyclical margins, changing capital structure and mid-year discounting.

## Architecture

```
src/
  dcf.ts        valuation, reverse solve, tornado, grid, simulation (pure functions)
  dcf.test.ts   10 tests, including a check against the Gordon growth formula
  model.ts      fields, limits, link encoding, Indian number formatting
  charts.tsx    hand-written SVG charts, no chart library
  App.tsx       state and layout
```

React, TypeScript (strict) and Vite. No backend: nothing you type leaves the browser.

## Run it

```bash
npm install
npm run dev      # local server
npm run check    # lint, tests, type check and production build
```

Every push to `main` runs the same checks, then deploys to GitHub Pages.

## Licence

MIT. Not investment advice.
