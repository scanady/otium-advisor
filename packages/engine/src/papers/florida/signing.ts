import type { Block } from "../../estateDrafts.ts";

export const S = (section: string) => `Fla. Stat. §${section}`;
export const WITNESSES = "Two adults watch you sign, then sign themselves, all in the same room at the same time.";

/** The certificate Florida gives (§117.05). */
export const notarized = (names: string, paper: string): Block[] => [
    { is: "text", text: "STATE OF FLORIDA\nCOUNTY OF ____________________" },
    { is: "text", text: `The foregoing instrument was acknowledged before me by means of ☐ physical presence or ☐ online notarization, this ______ day of ____________________, ________, by ${names}. This certificate belongs to ${paper}.`, law: [S("117.05(13)(b)")] },
    { is: "sign", lines: ["Signature of Notary Public – State of Florida", "Print, type, or stamp commissioned name of Notary Public"] },
    { is: "text", text: "☐ Personally known   OR   ☐ Produced identification\nType of identification produced: ______________________________" },
];
