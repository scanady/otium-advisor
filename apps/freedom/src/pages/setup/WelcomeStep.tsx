import { Lock, User, Users, type LucideIcon } from "lucide-react";
import { RadioCard, RadioGroup } from "@kumiren/ui/RadioGroup";
import { isBlankPlan, type Plan } from "@kumiren/engine/plan";

export function WelcomeStep({ plan, who, setWho }: { plan: Plan; who: "one" | "two"; setWho: (w: "one" | "two") => void }) {
  const facts: { icon: LucideIcon; title: string; text: string }[] = [
    { icon: Lock, title: "Private", text: "Everything you type stays on this computer. No account, no cloud, no AI." },
    who === "one"
      ? { icon: User, title: "At your own pace", text: "Answer in your own words. Everything saves as you go, so you can stop and pick it up later." }
      : { icon: Users, title: "Best together", text: "Sit side by side and take turns. Each of you answers in your own words; where you see things differently, talk it through." },
  ];
  const resuming = !plan.synthetic && !plan.setupDone;
  return (
    <>
      <ul className="su-facts">
        {facts.map(({ icon: Icon, title, text }) => (
          <li key={title}>
            <span className="su-facts__icon" aria-hidden>
              <Icon size={19} strokeWidth={1.75} />
            </span>
            <div>
              <b>{title}</b>
              <span>{text}</span>
            </div>
          </li>
        ))}
      </ul>

      <div className="su-group">
        <h3 className="su-h3">Who is this plan for?</h3>
        <RadioGroup className="su-choices su-choices--2" label="Who is this plan for?">
          {(
            [
              { value: "one", label: "Just me", icon: User, text: "One person's plan" },
              { value: "two", label: "The two of us", icon: Users, text: "A couple, planning together" },
            ] as const
          ).map(({ value, label, icon: Icon, text }) => (
            <RadioCard key={value} className="su-choice" checked={who === value} onSelect={() => setWho(value)}>
              <span className="su-choice__icon" aria-hidden>
                <Icon size={20} strokeWidth={1.75} />
              </span>
              <span className="su-choice__text">
                <b>{label}</b>
                <span>{text}</span>
              </span>
              <i className="choice__dot" aria-hidden />
            </RadioCard>
          ))}
        </RadioGroup>
      </div>

      {plan.synthetic ? (
        <p className="su-notice su-notice--amber" role="note">
          <b>You're looking at a sample household right now.</b> Starting clears it and begins a blank plan for {who === "one" ? "you" : "the two of you"}. Nothing of yours is lost; the
          sample is made up.
        </p>
      ) : resuming ? (
        isBlankPlan(plan) ? null : (
          <p className="su-notice" role="note">
            <b>Welcome back.</b> What you entered earlier is still here. Carry on from where you left off.
          </p>
        )
      ) : (
        <p className="su-notice" role="note">
          <b>You already have a plan.</b> Every step is filled in from it, so you can walk through and update what has changed. Nothing is cleared.
        </p>
      )}
    </>
  );
}
