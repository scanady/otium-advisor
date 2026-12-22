# Make your first plan

Go from the sample household to your own plan, then find out what to do next. About 20 minutes, ideally with both of you at one screen.

> **Already set up?** Skip to [Step 3: Read the answer](#3-read-the-answer) or [Step 4: Decide what to do next](#4-decide-what-to-do-next).

[← Back to the README](../README.md)

## Before you start

- Kumiren running: `npm start` from the project folder (see the [README quick start](../README.md#quick-start)). It opens at http://127.0.0.1:5317.
- Rough figures are fine; you can confirm them against statements later. It helps to have:
  - savings balances (retirement accounts, brokerage, cash) and what you put in each month
  - each person's take-home pay and the age you'd like to stop working
  - Social Security estimates (from your SSA statement), pensions or other income
  - your home and anything else you could sell: value, loan, what you paid

## 1. Start Set up

On first run Kumiren shows a **Sample household** with a banner: every figure is made up. Click **Set up your plan**.

On **Welcome**, choose **Just me** or **The two of us**. Starting clears the sample and begins a blank plan.

✅ You're at `#/setup/welcome` and the step list on the side shows nine steps.

![Set up, step 1 of 9: the nine steps listed on the left, and a choice between Just me and The two of us](images/setup.png)

## 2. Walk the nine steps

| Step | What you give it |
|---|---|
| Welcome | One person or two |
| About you | Names, birth dates, pay, when each of you stops working |
| Your freedom | What freedom looks like, in each of your words |
| What freedom holds | Goals (homes, travel, lifestyle, family), each a need, want or wish |
| Assets | Savings by account, your home and other assets |
| Income | Social Security with claiming age, pensions and other income |
| Built-in costs | Built-in costs: health before and on Medicare, long-term care, a cushion. On by default, adjustable |
| How cautious to be | Cautious, middle or optimistic assumptions |
| Your plan | Where you stand today, and how often to check in |

Everything saves as you type. **Finish later** leaves at any point; Set up picks up where you left off. On the last step, click **Finish setup**.

✅ You land on **Overview**, the sample banner is gone, and `data/household.json` and `data/freedom.json` now exist in the project folder.

## 3. Read the answer

**Overview** leads with one answer in two parts: **on your plan** (your assumptions applied every year: is your freedom funded?) and **off it** (1,000 made-up market histories shown as 100: what gets cut in a worse market, what is added in a better one, and how many of the 100 markets your core holds in). Beside it:

- your **freedom date**
- how much of your freedom is **funded** on your assumptions: built-in costs and needs, wants, what you leave and wishes
- **if things go differently**: what a worse and a better market would do, how you'd see a bad run coming, and what you can do now

Every figure has its definition one step away (the info button next to it).

![Overview with the freedom date, how much is funded on your plan, and what happens if things go differently](images/overview.png)

✅ Change a goal on **Goals** and come back: the answer moves with it.

## 4. Decide what to do next

Open **Decide**. It works like a sitting with an advisor:

1. It opens with where you stand and puts the first item in focus. The **agenda** lists **Now**, **Later** and **Decided**.
2. Each decision prices its options side by side (on your plan, worse market, better market, freedom date) and suggests one, with the reason and what would change it.
3. Pick an option to see its effect on the plan right there. Where there's a natural dial (freedom date and saving, Social Security ages, stock mix, spending guardrail), **Something between** gives you a live control.
4. Act on it: each of you ticks to agree, then **Decide** records the option (nothing is recorded until you both agree). Or choose **Not now**, or **Ask a pro** to hand it to a planner, tax advisor or other professional. The session moves on and says why.

![A decision with its priced choices, the advisor's suggestion, and a tick box for each partner](images/decision.png)

Want to try things without committing? **Explore freely** holds what-ifs; **Make this the plan** keeps one. **Questions to ask** collects every question to bring to your professionals, ready to print.

✅ The decided item moves under **Decided**, with its to-dos and a date to revisit it.

## 5. Keep it current

You chose a check-in rhythm (every 3, 6 or 12 months) on the last Set up step. When one is due, its steps (what changed, balances, life changes, spending, goals, assumptions) appear at the top of **Decide → Now**.

## Troubleshooting

| What you see | What to do |
|---|---|
| "The saved plan has changed since this page opened" | Another window saved, or a backup was restored. Reload the page |
| A notice listing figures that were replaced with defaults | A saved figure couldn't be used. The notice shows what was saved and what it became; fix it on the page it names |
| `npm start` stops with "Found another Vite serve process for this project" | Kumiren is already running. Use its tab at http://127.0.0.1:5317, or stop it (Ctrl+C in its terminal) first |
| You want your old plan back | See [restore a backup](your-data.md#back-up-restore-or-move-your-plan) |

## Next steps

- [A tour of Kumiren](tour.md): every page in detail.
- [How the model works](how-the-model-works.md): what the numbers are built from, and what isn't modelled.
- [Your data](your-data.md): where your plan lives, backups and restore.
