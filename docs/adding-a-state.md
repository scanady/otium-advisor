# Adding a state

The app writes papers only for states whose law has been read. A state is off until all of it is there: until then someone who lives there gets the advice, and a brief for an attorney instead of papers.

## What to read first

Read the law itself, not summaries of it. For each of these, find the section, and whether the state prints a form:

1. **Signing:** a will, a living trust, a power of attorney, health papers. How many witnesses, who can't be one, and whether a notary is needed.
2. **The state's own forms:** power of attorney, health care, living will, a will's affidavit, a notary's certificate. Use their words as they stand.
3. **A husband or wife:** what they can claim, what counts toward it, and what divorce does to each paper.
4. **The home:** who it can be left to, and what owning it as a married couple protects.
5. **Children:** the age a custodian hands over at, who can name a guardian and where, and a child born later.
6. **Trusts:** who can change one and how, what people they owe can reach, how long one may last, and who may direct a trustee.
7. **Settling:** who can do it from another state, and bonds.

## What to write

Copy the shape of `packages/engine/src/papers/northCarolina/`:

- `index.ts`: the state's rules, in the shape of `StateLaw` (`papers/law.ts`). It won't compile with anything missing.
- `forms.ts`: its power of attorney and health papers, and a paper on who raises the children if it has one. `official.ts` holds the text of any form the state prints.
- `signing.ts`: how its laws are cited, and its notary's certificate.
- `look.ts`: what to check with an attorney there.

Every point of law a shared clause rests on is listed in `POINTS`. Name the state's sections for each. If the state has no such law, leave it empty, and list it below: an empty one is a claim that somebody looked.

Then:

1. Add how its laws are cited to `CITED` in `papers/law.ts`, and where to fetch them to `rules/sources.ts` and `PAPERS` in `scripts/check-law.mjs`.
2. Run `npm run law -- --save` to keep a copy of each section. `npm run law` says when one changes.
3. Add its rules on what goes in a trust to `rules/placing.ts`, where they differ, and its facts to `rules/facts.ts`.
4. Add it to `STATE_LAWS` in `papers/states.ts`, last. That turns it on.

## What has to pass

The tests in `estateDrafts.test.ts` run for every state in `STATE_LAWS` without being told about it. They check that every pointer in every paper lands, that no other state's name or law appears, that each paper says how it is signed, and that each empty point is listed here. Add tests for what is particular to the state, and compare its printed forms with the saved law, as North Carolina's do.

For an attorney there: `node scripts/attorney-packet.mjs [folder]` prints one PDF for each state, with the questions we couldn't settle first (`scripts/attorney-questions.mjs`), a full set of papers for a made-up couple, and what differs for other families. Add the new state's questions there.

Then read a full set aloud: `node scripts/estate-drafts.mjs --long /tmp/papers`. Have someone who didn't write it try to break the clauses. **None of this makes it reviewed by an attorney, and the app goes on saying so.**

## Florida

No law of its own on these:

- `proof.taxpayer`: the page a bank asks for adds this only where the state wants it

## North Carolina

No law of its own on these, so the clause rests on the paper's own words:

- `home.inTrust`: the words say the home goes in, and the notes cite the law
- `trust.laterChild`: the law on a child born later is about wills
- `trust.signLikeWill`: a trust needs no witnesses
- `home.willLimits`: a home can be left to anyone
- `home.descends`: a home passes like anything else
- `home.toSpouse`: the same
- `home.trustRules`: the same
- `home.notTaken`: a home can be used for debts
- `debts.fromTrust`: covered by `debts.notice`
- `will.noPromise`: the paper says it
- `words.children`: the paper defines it
- `words.born`: the paper defines it
- `list.counts`: a list isn't binding
- `guardian.parent`: the paper says it
- `proof.directed`: the page a bank asks for doesn't have to say
- `health.genes`: no rule on releasing these
