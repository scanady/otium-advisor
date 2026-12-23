# Design records

A change to a screen can't be merged without one. `npm run check:design` asks for it, and so does GitHub.

It exists because good intentions weren't enough. A page shipped twice with faults its builder could have seen, had the rules been read and the pictures looked at.

## What to do, in order

1. **Read** `DESIGN.md`, `PRODUCT.md` and the `design-ux-application` skill. Open the app's closest page and see how it does the same job. Use that pattern, or say why not.
2. **Compare** at least two layouts before building one.
3. **Build**, then photograph it: `npm run check:pages -- --shots /tmp/<name>`. Look at every state: empty, full, very long, phone, dark.
4. **Have it reviewed** by a fresh reviewer who didn't build it. Give it only the pictures and `REVIEWER.md`, never your reasons or your own list. Answer every finding.
5. **Show it** to the household as a running preview on made-up data. Only then ask to merge. Write down what they said, in their words. Never write this for them.

## The record

`docs/design-records/YYYY-MM-DD-name.md`, with its pictures (WebP, made-up households only: this repository is public) in a folder of the same name.

```md
# Name of the page
Size: full

## The job
Who is on this screen, and what they came to do.

## Layouts considered
| Layout | For | Against |
|---|---|---|

## Chosen, and why

## What the reviewer found
| Found | Answer |
|---|---|
| … | Fixed: how. Or Left: why |

## Pictures
![Desktop, full](2026-01-31-name/full.webp)
(between them, the descriptions must cover: desktop, phone, dark, empty, full)

## Seen first
Shown: 2026-01-31
They said: …
```

For 40 changed lines or fewer, `Size: small` needs only the job, a before and an after picture, and Seen first.

## What this can't do

It shows whether the work was written down, not whether it was done well. A careless record can pass. Read the pictures.
