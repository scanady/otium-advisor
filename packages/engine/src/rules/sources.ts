/*
 * Where the advice comes from. Statutes of the states Kumiren covers are kept beside the engine (packages/engine/law), and
 * `npm run law` compares those copies with what each legislature publishes today. Everything else is read again by hand.
 */

export interface Source {
  /** As it is cited to an attorney. */
  cite: string;
  url: string;
  /** The saved copy's name, for a law the checker can fetch; absent when a person has to look. */
  copy?: string;
}

export const florida = (section: string): Source => {
  const chapter = section.split(".")[0].padStart(4, "0");
  const hundred = `${chapter.slice(0, 2)}00-${chapter.slice(0, 2)}99`;
  return { cite: `Fla. Stat. §${section}`, copy: `fl-${section}`, url: `https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=${hundred}/${chapter}/Sections/${section.padStart(section.length + 4 - section.split(".")[0].length, "0")}.html` };
};
export const northCarolina = (section: string): Source => {
  const chapter = section.split("-")[0];
  return { cite: `N.C.G.S. §${section}`, copy: `nc-${section}`, url: `https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_${chapter}/GS_${section}.html` };
};
export const unitedStates = (title: number, section: string): Source => ({ cite: `${title} U.S.C. §${section}`, url: `https://www.law.cornell.edu/uscode/text/${title}/${section.replace(/\(.*$/, "")}` });
export const other = (cite: string, url: string): Source => ({ cite, url });
