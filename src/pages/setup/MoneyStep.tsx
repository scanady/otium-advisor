import { useEffect } from "react";
import { ImportExport } from "../../components/ImportExport";
import { SavingsEditor } from "../../components/SavingsEditor";
import { AssetsEditor } from "../../components/AssetsEditor";
import { PoliciesEditor } from "../../components/PoliciesEditor";
import { setSavings, switchDetail } from "../../accounts";
import { type Plan } from "../../plan";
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
      <SavingsEditor plan={plan} update={update} />
      <h3 className="su-h3">Your home and anything else you own</h3>
      <AssetsEditor plan={plan} update={update} />
      <h3 className="su-h3">Life insurance</h3>
      <PoliciesEditor plan={plan} update={update} />
    </>
  );
}
