import { Monitor, Moon, Palette, Sun } from "lucide-react";
import { useAppearance, type Theme } from "../appearance";
import { Segmented } from "./fields";

const THEME_NAME: Record<Theme, string> = { system: "System", light: "Light", dark: "Dark" };

/** Theme for this browser: System / Light / Dark. */
export function Appearance() {
  const { theme, resolved, setTheme } = useAppearance();
  return (
    <div className="appearance">
      <b>
        <Palette size={13} strokeWidth={2.2} aria-hidden /> Appearance
      </b>
      <div className="appearance__row">
        <span className="appearance__label">
          Theme <small>{theme === "system" ? `System, now ${resolved}` : THEME_NAME[theme]}</small>
        </span>
        <Segmented<Theme>
          size="sm"
          label="Theme"
          value={theme}
          onChange={setTheme}
          options={[
            { value: "system", title: "System: follow this device", label: <><Monitor size={15} aria-hidden /><span className="sr-only">System</span></> },
            { value: "light", title: "Light", label: <><Sun size={15} aria-hidden /><span className="sr-only">Light</span></> },
            { value: "dark", title: "Dark", label: <><Moon size={15} aria-hidden /><span className="sr-only">Dark</span></> },
          ]}
        />
      </div>
    </div>
  );
}
