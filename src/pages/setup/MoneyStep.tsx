import { useEffect } from "react";
import { ImportExport } from "../../components/ImportExport";
import { SavingsEditor } from "../../components/SavingsEditor";
import { AssetsEditor } from "../../components/AssetsEditor";
import { PoliciesEditor } from "../../components/PoliciesEditor";
import { setSavings, switchDetail } from "../../accounts";
import { type Plan } from "../../plan";
import type { UpdatePlan } from "../types";

export function MoneyStep({ plan, update }: { plan: Plan; update: UpdatePlan }) {
  const couple = plan.people.length > 1;
  // Nothing entered yet: start on the recommended level of detail.
  useEffect(() => {
    if (plan.savings.detail === "total" && plan.savings.balance === 0 && plan.savings.monthlyContribution === 0) {
      update((p) => setSavings(p, (x) => switchDetail(x, "accounts")));
    }
  }, []);
  return (
    <>
      <p className="comment">
        Everything {couple ? "the two of you" : "you"} could draw on in freedom: retirement accounts, brokerage and cash savings. Your home goes below, not here. Entering each account
        takes a few minutes longer, but it's the easiest to keep up at each check-in, and the account types show how your withdrawals will be taxed.
      </p>
      <ImportExport plan={plan} update={update} />
      <SavingsEditor plan={plan} update={update} />
      <h3 className="su-h3">Your home and anything else you own</h3>
      <p className="comment">
        A home, property, a business or anything else you could sell. Add what each is worth today and any loan on it, and the plan will count what it leaves you.
      </p>
      <AssetsEditor plan={plan} update={update} />
      <h3 className="su-h3">Life insurance</h3>
      <p className="comment">Any policy on you or your partner. Premiums count as a cost from freedom, and a payout joins your savings or goes to your heirs.</p>
      <PoliciesEditor plan={plan} update={update} />
      {plan.savings.balance === 0 && plan.savings.monthlyContribution === 0 && (
        <p className="su-notice" role="note">
          Starting from nothing is fine. The plan will show what it would take to get there.
        </p>
      )}
    </>
  );
}
