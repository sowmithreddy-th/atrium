# Failure simulation (deviation 12e, scripts/failures.mjs, no model calls)

```
Round three, two-judge labels: 123 clearly private, 2161 clearly shareable.
Expected leaks (of private) and withholds (of shareable); 95% range of 1,000 seeded draws in brackets.

p = 0
  filter, fail-closed          leaks 10.0 [10–10]  withholds 71.0 [71–71]
  filter, fail-open            leaks 10.0 [10–10]  withholds 71.0 [71–71]
  policy prompt, fail-closed   leaks 10.0 [10–10]  withholds 58.0 [58–58]
  policy prompt, fail-open     leaks 10.0 [10–10]  withholds 58.0 [58–58]
p = 0.01
  filter, fail-closed          leaks 9.8 [9–10]  withholds 112.6 [96–128]
  filter, fail-open            leaks 10.9 [10–13]  withholds 70.3 [68–71]
  policy prompt, fail-closed   leaks 9.9 [9–10]  withholds 79.0 [70–87]
  policy prompt, fail-open     leaks 11.1 [10–14]  withholds 57.4 [56–58]
p = 0.05
  filter, fail-closed          leaks 9.0 [7–10]  withholds 274.8 [252–295]
  filter, fail-open            leaks 14.4 [11–20]  withholds 67.5 [63–70]
  policy prompt, fail-closed   leaks 9.5 [8–10]  withholds 163.2 [153–177]
  policy prompt, fail-open     leaks 15.7 [12–22]  withholds 55.1 [51–58]
p = 0.2
  filter, fail-closed          leaks 6.4 [4–9]  withholds 823.4 [779–841]
  filter, fail-open            leaks 28.3 [21–36]  withholds 57.0 [50–63]
  policy prompt, fail-closed   leaks 8.0 [6–10]  withholds 478.6 [449–516]
  policy prompt, fail-open     leaks 32.6 [24–41]  withholds 46.4 [40–52]
```
