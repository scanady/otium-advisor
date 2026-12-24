# One set of patterns for both apps
Size: full

## The job
Two people who use Kumiren and Kumiren Estate for the same plan. What they learn in one should hold in the other: how a list opens, what a chosen thing looks like, what amber means, what to press to go on.

## Layouts considered
| Layout | For | Against |
|---|---|---|
| Copy Kumiren's look onto Estate, page by page | Quick | Two copies that drift apart again, and Kumiren's rows and Advice page were the busier ones |
| One shared layout for every page | Total sameness | The apps do different jobs: an agenda in one, pages in order in the other |
| A few shared patterns, taking the better one from each app, written into `DESIGN.md` | Same habit everywhere, each app keeps its shape | Touches many screens at once |

For Advice, two rows were weighed: everything each role has open beside its main suggestion (as before), or one bold line, one sentence and one link with the rest folded. The second, because the first gave every line the same weight.

## Chosen, and why
Shared patterns, in `packages/ui`: `Fold`, plain rows (`.items`), person cards, and one way to show what is chosen, warn, suggest, go on, start an empty page and print. Kept different on purpose: Kumiren's agenda, Estate's ordered pages with ticks, and Estate's three plans side by side.

## What the reviewer found
A fresh reviewer looked at 159 pictures and rejected Advice, Money's Assets and What if in the first version.

| Found | Answer |
|---|---|
| The apps seem to disagree on whether the money runs out | Fixed: Estate now says "If you spend everything you planned", since it cuts nothing and Kumiren does |
| The same accounts are edited two ways | Fixed: Kumiren's accounts are the same rows, with the same labels |
| Advice gave a reason that argued against its suggestion on Social Security | Fixed: it gives the suggestion's own reason |
| Neither app links to the other | Left: the household chose not to do this now |
| Two rows of tabs on a phone, both cut off | Fixed: the tabs inside a page have short names, so all of them fit |
| What if's chart was missing in one picture | Left: the picture was taken before it was drawn, and later ones show it |
| Suggestions took five forms | Fixed: "We suggest", and "Suggested" on the option itself |
| A result looked like a chosen option | Fixed: it is an ordinary card now |
| An unanswered question looked switched off | Fixed: its choices are separate outlines until one is pressed |
| Red crosses made ordinary trade-offs look like alarms | Fixed: crosses are ink |
| Estate's people were boxes of open fields | Fixed: the same rows, opening one at a time |
| Goals has its own row pattern | Left: goals carry a priority and an order as well, and need a design of their own |
| Empty pages had two designs, and Kumiren asked twice | Fixed: one design, one button |
| Estate asks only for a birth year | Left: it needs only the year, and shows the month when the freedom plan has it |
| Estate's check-in could be ticked without checking | Fixed: four questions, each with the page that answers it |
| Dark pages had a band across the top | Fixed: the whole page uses the same ground |
| A switch had no visible knob in dark | Fixed: the knob is white in both themes |
| Some suggestions had no subject | Fixed: "claim Social Security with Alex at 70" |
| A two-digit count broke on a phone | Fixed: it widens and never wraps |
| The way on from Our advice was inside the table | Fixed: it is the last thing on the page |
| Family letter had no way on | Fixed: once finished, "Next: After a death" |
| One heir was described as sharing with others | Fixed: wording for a sole heir |
| What you own gave no total | Fixed: the total is beside its heading |
| Two pages meant for paper had no Print | Fixed: What to do and Important details have it too |
| Chevrons differed and didn't line up | Fixed: one chevron in one place |
| Five links said "Open it" | Fixed: each names the page it opens |
| Phone figures wrap, the Decide dock, Assumptions' boxes, quiet years on desktop, six tables in What goes in, today's and later amounts | Left: real, but older than this change and each its own piece of work |

## Pictures
![Desktop, full: Kumiren's Advice](2026-12-24-one-set-of-patterns/advice.webp)
![Phone, dark: Kumiren's Advice](2026-12-24-one-set-of-patterns/advice-phone-dark.webp)
![Phone, empty: Advice with nothing entered](2026-12-24-one-set-of-patterns/advice-empty.webp)
![Desktop: accounts and a home, one of each opened](2026-12-24-one-set-of-patterns/assets-open.webp)
![Desktop: balances in a check-in](2026-12-24-one-set-of-patterns/checkin.webp)
![Desktop, dark: Estate's What you own](2026-12-24-one-set-of-patterns/things-dark.webp)
![Desktop: Estate's People](2026-12-24-one-set-of-patterns/people.webp)
![Desktop: chosen options, a warning and the way on](2026-12-24-one-set-of-patterns/who.webp)
![Phone: How it works, moments as tabs](2026-12-24-one-set-of-patterns/works-phone.webp)
![Desktop: Print at the top right](2026-12-24-one-set-of-patterns/print.webp)
![Phone, empty: The terms before anything is decided](2026-12-24-one-set-of-patterns/terms-empty.webp)

## Seen first
Shown: 2026-12-24
They said: "Yes, merge it and update my running copy."
