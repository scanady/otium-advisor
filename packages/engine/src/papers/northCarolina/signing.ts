import type { Block } from "../../estateDrafts.ts";

export const S = (section: string) => `N.C.G.S. §${section}`;
export const WITNESSES = "Two adults watch you sign, then sign themselves, all in the same room at the same time.";

const official = (): Block[] => [
  { is: "sign", lines: ["Official signature of notary", "Notary's printed or typed name, Notary Public", "My commission expires"] },
  { is: "text", text: "(Official seal)" },
];
/** The certificate for a signature someone says is theirs (§10B-41). */
export const notarized = (names: string, paper: string): Block[] => [
  { is: "text", text: "______________________________ County, North Carolina" },
  { is: "text", text: `I certify that the following person(s) personally appeared before me this day, each acknowledging to me that he or she signed the foregoing document, ${paper}: ${names}.\nDate: ____________________`, law: [S("10B-41(a)")] },
  ...official(),
];
/** The certificate the health papers print: whoever signs and both witnesses, all sworn (§32A-25.1, §90-321(d1)). */
export const sworn = (name: string, law: string): Block[] => [
  { is: "text", text: "____________________ COUNTY, ____________________ STATE" },
  { is: "text", text: `Sworn to (or affirmed) and subscribed before me this day by ${name}, ______________________________ (name of witness) and ______________________________ (name of witness).\nDate: ____________________`, law: [law] },
  ...official(),
];
