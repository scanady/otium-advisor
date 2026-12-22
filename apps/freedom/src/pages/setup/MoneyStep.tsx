import { ChevronDown } from "lucide-react";
import { useEffect } from "react";
import { ImportExport } from "../../components/ImportExport";
import { SavingsEditor } from "../../components/SavingsEditor";
import { AssetsEditor } from "../../components/AssetsEditor";
import { PoliciesEditor } from "../../components/PoliciesEditor";
import { setSavings, switchDetail } from "@kumiren/engine/accounts";
import { type Plan } from "@kumiren/engine/plan";
import type { UpdatePlan } from "../types";

export function MoneyStep({ plan, update }: { plan: Plan; update: UpdatePlan }) {
  // Nothing entered yet: start on the recommended level of detail.
  useEffect(() => {
    if (plan.savings.detail === "total" && plan.savings.balance === 0 && plan.savings.monthlyContribution === 0) {
      update((p) => setSavings(p, (x) => switchDetail(x, "accounts")));
    }
  }, []);
  return (
    <>
      <ImportExport plan={plan} update={update} />
      <SavingsEditor plan={plan} update={update} detailAfterFirst />
      <h3 className="su-h3">Your home and anything else you own</h3>
      <AssetsEditor plan={plan} update={update} foldGoalAssets />
      <details className="su-fold" open={plan.policies.length > 0}>
        <summary>
          Life cover, if you have it <ChevronDown size={16} strokeWidth={1.8} aria-hidden />
        </summary>
        <PoliciesEditor plan={plan} update={update} />
      </details>
    </>
  );
}
