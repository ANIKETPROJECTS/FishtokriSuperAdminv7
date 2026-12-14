---
name: Recharts 2 series inside fragments vanish under React 19
description: In this repo (recharts 2.15 + React 19) chart series wrapped in a React fragment are silently dropped, leaving an empty or half-drawn chart with no console error.
---
Never wrap `<Bar>`, `<Area>`, `<Line>` or other recharts chart children in `<>…</>`. Render each series as its own conditional child (`{cond && <Bar … />}`, `{!cond && <Bar … />}`).

**Why:** recharts 2.15 uses `react-is` 18, which does not recognise React 19 fragments, so it never finds the series inside them. The chart shows axes only (or only the non-wrapped series), and nothing is logged. It cost several rounds to find because the data and field names were all correct.

**How to apply:** when a recharts chart is blank or missing a series with no error, look for fragments or wrapper components around the series first. Verify in a headless browser by counting `.recharts-bar-rectangle` / `.recharts-area-area` elements and reading the Y-axis tick text; a screenshot alone can miss a half-drawn chart. Fragments around plain HTML/SVG (tooltips, treemap cell content) are fine.
