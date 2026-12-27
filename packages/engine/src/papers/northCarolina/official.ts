import type { Block } from "../../estateDrafts.ts";

/*
 * The forms North Carolina's own statutes print, word for word: the health care power of attorney (§32A-25.1), the living will
 * (§90-321(d1)) and the short form power of attorney (§32C-3-301). Built from the statutes' text, and a test compares each
 * line with the saved copy of the law, so nothing here is ours to reword. What is filled in is in forms.ts.
 */

/** The health care power of attorney, up to the names. */
export const HEALTH_OPENS: Block[] = [
  { is: "text", text: "NOTE: YOU SHOULD USE THIS DOCUMENT TO NAME A PERSON AS YOUR HEALTH CARE AGENT IF YOU ARE COMFORTABLE GIVING THAT PERSON BROAD AND SWEEPING POWERS TO MAKE HEALTH CARE DECISIONS FOR YOU. THERE IS NO LEGAL REQUIREMENT THAT ANYONE EXECUTE A HEALTH CARE POWER OF ATTORNEY." },
  { is: "text", text: "EXPLANATION: You have the right to name someone to make health care decisions for you when you cannot make or communicate those decisions. This form may be used to create a health care power of attorney, and meets the requirements of North Carolina law. However, you are not required to use this form, and North Carolina law allows the use of other forms that meet certain requirements. If you prepare your own health care power of attorney, you should be very careful to make sure it is consistent with North Carolina law." },
  { is: "text", text: "This document gives the person you designate as your health care agent broad powers to make health care decisions for you when you cannot make the decision yourself or cannot communicate your decision to other people. You should discuss your wishes concerning life-prolonging measures, mental health treatment, and other health care decisions with your health care agent. Except to the extent that you express specific limitations or restrictions in this form, your health care agent may make any health care decision you could make yourself." },
  { is: "text", text: "This form does not impose a duty on your health care agent to exercise granted powers, but when a power is exercised, your health care agent will be obligated to use due care to act in your best interests and in accordance with this document." },
  { is: "text", text: "This Health Care Power of Attorney form is intended to be valid in any jurisdiction in which it is presented, but places outside North Carolina may impose requirements that this form does not meet." },
  { is: "text", text: "If you want to use this form, you must complete it, sign it, and have your signature witnessed by two qualified witnesses and proved by a notary public. Follow the instructions about which choices you can initial very carefully. Do not sign this form until two witnesses and a notary public are present to watch you sign it. You then should give a copy to your health care agent and to any alternates you name. You should consider filing it with the Advance Health Care Directive Registry maintained by the North Carolina Secretary of State: http://www.nclifelinks.org/ahcdr/" },
];
/** From after the names to the doctors. */
export const HEALTH_NAMED = "Any successor health care agent designated shall be vested with the same power and duties as if originally named as my health care agent, and shall serve any time his or her predecessor is not reasonably available or is unwilling or unable to serve in that capacity.";
export const HEALTH_BEGINS = "My designation of a health care agent expires only when I revoke it. Absent revocation, the authority granted in this document shall become effective when and if one of the physician(s) listed below determines that I lack capacity to make or communicate decisions relating to my health care, and will continue in effect during that incapacity, or until my death, except if I authorize my health care agent to exercise my rights with respect to anatomical gifts, autopsy, or disposition of my remains, this authority will continue after my death to the extent necessary to exercise that authority.";
export const HEALTH_DOCTORS = "If I have not designated a physician, or no physician(s) named above is reasonably available, the determination that I lack capacity to make or communicate decisions relating to my health care shall be made by my attending physician.";
/** From revoking it to the signature. */
export const HEALTH_SAYS: Block[] = [
  { is: "heading", text: "3. Revocation." },
  { is: "text", text: "Any time while I am competent, I may revoke this power of attorney in a writing I sign or by communicating my intent to revoke, in any clear and consistent manner, to my health care agent or my health care provider." },
  { is: "heading", text: "4. General Statement of Authority Granted." },
  { is: "text", text: "Subject to any restrictions set forth in Section 5 below, I grant to my health care agent full power and authority to make and carry out all health care decisions for me. These decisions include, but are not limited to:" },
  { is: "item", mark: "A.", text: "Requesting, reviewing, and receiving any information, verbal or written, regarding my physical or mental health, including, but not limited to, medical and hospital records, and to consent to the disclosure of this information." },
  { is: "item", mark: "B.", text: "Employing or discharging my health care providers." },
  { is: "item", mark: "C.", text: "Consenting to and authorizing my admission to and discharge from a hospital, nursing or convalescent home, hospice, long-term care facility, or other health care facility." },
  { is: "item", mark: "D.", text: "Consenting to and authorizing my admission to and retention in a facility for the care or treatment of mental illness." },
  { is: "item", mark: "E.", text: "Consenting to and authorizing the administration of medications for mental health treatment and electroconvulsive treatment (ECT) commonly referred to as \"shock treatment.\"" },
  { is: "item", mark: "F.", text: "Giving consent for, withdrawing consent for, or withholding consent for, X-ray, anesthesia, medication, surgery, and all other diagnostic and treatment procedures ordered by or under the authorization of a licensed physician, dentist, podiatrist, or other health care provider. This authorization specifically includes the power to consent to measures for relief of pain." },
  { is: "item", mark: "G.", text: "Authorizing the withholding or withdrawal of life-prolonging measures." },
  { is: "item", mark: "H.", text: "Providing my medical information at the request of any individual acting as my attorney-in-fact under a durable power of attorney or as a Trustee or successor Trustee under any Trust Agreement of which I am a Grantor or Trustee, or at the request of any other individual whom my health care agent believes should have such information. I desire that such information be provided whenever it would expedite the prompt and proper handling of my affairs or the affairs of any person or entity for which I have some responsibility. In addition, I authorize my health care agent to take any and all legal steps necessary to ensure compliance with my instructions providing access to my protected health information. Such steps shall include resorting to any and all legal procedures in and out of courts as may be necessary to enforce my rights under the law and shall include attempting to recover attorneys' fees against anyone who does not comply with this health care power of attorney." },
  { is: "item", mark: "I.", text: "To the extent I have not already made valid and enforceable arrangements during my lifetime that have not been revoked, exercising any right I may have to authorize an autopsy or direct the disposition of my remains." },
  { is: "item", mark: "J.", text: "Taking any lawful actions that may be necessary to carry out these decisions, including, but not limited to: (i) signing, executing, delivering, and acknowledging any agreement, release, authorization, or other document that may be necessary, desirable, convenient, or proper in order to exercise and carry out any of these powers; (ii) granting releases of liability to medical providers or others; and (iii) incurring reasonable costs on my behalf related to exercising these powers, provided that this health care power of attorney shall not give my health care agent general authority over my property or financial affairs." },
  { is: "heading", text: "5. Special Provisions and Limitations." },
  { is: "text", text: "(Notice: The authority granted in this document is intended to be as broad as possible so that your health care agent will have authority to make any decisions you could make to obtain or terminate any type of health care treatment or service. If you wish to limit the scope of your health care agent's powers, you may do so in this section. If none of the following are initialed, there will be no special limitations on your agent's authority.)" },
  { is: "item", mark: "A.", text: "Limitations about Artificial Nutrition or Hydration: In exercising the authority to make health care decisions on my behalf, my health care agent:" },
  { is: "initial", text: "shall NOT have the authority to withhold artificial nutrition (such as through tubes) OR may exercise that authority only in accordance with the following special provisions:\n____________________________________________________________\n____________________________________________________________" },
  { is: "initial", text: "shall NOT have the authority to withhold artificial hydration (such as through tubes) OR may exercise that authority only in accordance with the following special provisions:\n____________________________________________________________\n____________________________________________________________" },
  { is: "text", text: "NOTE: If you initial either block but do not insert any special provisions, your health care agent shall have NO AUTHORITY to withhold artificial nutrition or hydration." },
  { is: "initial", text: "B. Limitations Concerning Health Care Decisions. In exercising the authority to make health care decisions on my behalf, the authority of my health care agent is subject to the following special provisions: (Here you may include any specific provisions you deem appropriate such as: your own definition of when life-prolonging measures should be withheld or discontinued, or instructions to refuse any specific types of treatment that are inconsistent with your religious beliefs, or are unacceptable to you for any other reason.)\n____________________________________________________________\n____________________________________________________________" },
  { is: "text", text: "NOTE: DO NOT initial unless you insert a limitation." },
  { is: "initial", text: "C. Limitations Concerning Mental Health Decisions. In exercising the authority to make mental health decisions on my behalf, the authority of my health care agent is subject to the following special provisions: (Here you may include any specific provisions you deem appropriate such as: limiting the grant of authority to make only mental health treatment decisions, your own instructions regarding the administration or withholding of psychotropic medications and electroconvulsive treatment (ECT), instructions regarding your admission to and retention in a health care facility for mental health treatment, or instructions to refuse any specific types of treatment that are unacceptable to you.)\n____________________________________________________________\n____________________________________________________________" },
  { is: "text", text: "NOTE: DO NOT initial unless you insert a limitation." },
  { is: "initial", text: "D. Advance Instruction for Mental Health Treatment. (Notice: This health care power of attorney may incorporate or be combined with an advance instruction for mental health treatment, executed in accordance with Part 2 of Article 3 of Chapter 122C of the General Statutes, which you may use to state your instructions regarding mental health treatment in the event you lack capacity to make or communicate mental health treatment decisions. Because your health care agent's decisions must be consistent with any statements you have expressed in an advance instruction, you should indicate here whether you have executed an advance instruction for mental health treatment):\n____________________________________________________________\n____________________________________________________________" },
  { is: "text", text: "NOTE: DO NOT initial unless you insert a limitation." },
  { is: "initial", text: "E. Autopsy and Disposition of Remains. In exercising the authority to make decisions regarding autopsy and disposition of remains on my behalf, the authority of my health care agent is subject to the following special provisions and limitations. (Here you may include any specific limitations you deem appropriate such as: limiting the grant of authority and the scope of authority, or instructions regarding burial or cremation):\n____________________________________________________________\n____________________________________________________________" },
  { is: "text", text: "NOTE: DO NOT initial unless you insert a limitation." },
  { is: "heading", text: "6. Organ Donation." },
  { is: "text", text: "To the extent I have not already made valid and enforceable arrangements during my lifetime that have not been revoked, my health care agent may exercise any right I may have to:" },
  { is: "initial", text: "donate any needed organs or parts; or" },
  { is: "initial", text: "donate only the following organs or parts:\n____________________________________________________________" },
  { is: "text", text: "NOTE: DO NOT INITIAL BOTH BLOCKS ABOVE." },
  { is: "initial", text: "donate my body for anatomical study if needed." },
  { is: "initial", text: "In exercising the authority to make donations, my health care agent is subject to the following special provisions and limitations: (Here you may include any specific limitations you deem appropriate such as: limiting the grant of authority and the scope of authority, or instructions regarding gifts of the body or body parts.)\n____________________________________________________________\n____________________________________________________________\n____________________________________________________________" },
  { is: "text", text: "NOTE: DO NOT initial unless you insert a limitation." },
  { is: "text", text: "NOTE: NO AUTHORITY FOR ORGAN DONATION IS GRANTED IN THIS INSTRUMENT WITHOUT YOUR INITIALS." },
  { is: "heading", text: "7. Guardianship Provision." },
  { is: "text", text: "If it becomes necessary for a court to appoint a guardian of my person, I nominate the persons designated in Section 1, in the order named, to be the guardian of my person, to serve without bond or security. The guardian shall act consistently with G.S. 35A-1201(a)(5)." },
  { is: "heading", text: "8. Reliance of Third Parties on Health Care Agent." },
  { is: "item", mark: "A.", text: "No person who relies in good faith upon the authority of or any representations by my health care agent shall be liable to me, my estate, my heirs, successors, assigns, or personal representatives, for actions or omissions in reliance on that authority or those representations." },
  { is: "item", mark: "B.", text: "The powers conferred on my health care agent by this document may be exercised by my health care agent alone, and my health care agent's signature or action taken under the authority granted in this document may be accepted by persons as fully authorized by me and with the same force and effect as if I were personally present, competent, and acting on my own behalf. All acts performed in good faith by my health care agent pursuant to this power of attorney are done with my consent and shall have the same validity and effect as if I were present and exercised the powers myself, and shall inure to the benefit of and bind me, my estate, my heirs, successors, assigns, and personal representatives. The authority of my health care agent pursuant to this power of attorney shall be superior to and binding upon my family, relatives, friends, and others." },
  { is: "heading", text: "9. Miscellaneous Provisions." },
  { is: "item", mark: "A.", text: "Revocation of Prior Powers of Attorney. I revoke any prior health care power of attorney. The preceding sentence is not intended to revoke any general powers of attorney, some of the provisions of which may relate to health care; however, this power of attorney shall take precedence over any health care provisions in any valid general power of attorney I have not revoked." },
  { is: "item", mark: "B.", text: "Jurisdiction, Severability, and Durability. This Health Care Power of Attorney is intended to be valid in any jurisdiction in which it is presented. The powers delegated under this power of attorney are severable, so that the invalidity of one or more powers shall not affect any others. This power of attorney shall not be affected or revoked by my incapacity or mental incompetence." },
  { is: "item", mark: "C.", text: "Health Care Agent Not Liable. My health care agent and my health care agent's estate, heirs, successors, and assigns are hereby released and forever discharged by me, my estate, my heirs, successors, assigns, and personal representatives from all liability and from all claims or demands of all kinds arising out of my health care agent's acts or omissions, except for my health care agent's willful misconduct or gross negligence." },
  { is: "item", mark: "D.", text: "No Civil or Criminal Liability. No act or omission of my health care agent, or of any other person, entity, institution, or facility acting in good faith in reliance on the authority of my health care agent pursuant to this Health Care Power of Attorney shall be considered suicide, nor the cause of my death for any civil or criminal purposes, nor shall it be considered unprofessional conduct or as lack of professional competence. Any person, entity, institution, or facility against whom criminal or civil liability is asserted because of conduct authorized by this Health Care Power of Attorney may interpose this document as a defense." },
  { is: "item", mark: "E.", text: "Reimbursement. My health care agent shall be entitled to reimbursement for all reasonable expenses incurred as a result of carrying out any provision of this directive." },
  { is: "text", text: "By signing here, I indicate that I am mentally alert and competent, fully informed as to the contents of this document, and understand the full import of this grant of powers to my health care agent." },
];
/** What each witness states, after the name of whoever signs. */
export const HEALTH_WITNESS = ", being of sound mind, signed (or directed another to sign on the principal's behalf) the foregoing health care power of attorney in my presence, and that I am not related to the principal by blood or marriage, and I would not be entitled to any portion of the estate of the principal under any existing will or codicil of the principal or as an heir under the Intestate Succession Act, if the principal died on this date without a will. I also state that I am not the principal's attending physician, nor a licensed health care provider or mental health treatment provider who is (1) an employee of the principal's attending physician or mental health treatment provider, (2) an employee of the health facility in which the principal is a patient, or (3) an employee of a nursing home or any adult care home where the principal resides. I further state that I do not have any claim against the principal or the estate of the principal.";

/** The living will, up to the name. */
export const LIVING_OPENS: Block[] = [
  { is: "text", text: "NOTE: YOU SHOULD USE THIS DOCUMENT TO GIVE YOUR HEALTH CARE PROVIDERS INSTRUCTIONS TO WITHHOLD OR WITHDRAW LIFE-PROLONGING MEASURES IN CERTAIN SITUATIONS. THERE IS NO LEGAL REQUIREMENT THAT ANYONE EXECUTE A LIVING WILL." },
  { is: "text", text: "GENERAL INSTRUCTIONS: You can use this Advance Directive (\"Living Will\") form to give instructions for the future if you want your health care providers to withhold or withdraw life-prolonging measures in certain situations. You should talk to your doctor about what these terms mean. The Living Will states what choices you would have made for yourself if you were able to communicate. Talk to your family members, friends, and others you trust about your choices. Also, it is a good idea to talk with professionals such as your doctors, clergypersons, and lawyers before you complete and sign this Living Will." },
  { is: "text", text: "You do not have to use this form to give those instructions, but if you create your own Advance Directive you need to be very careful to ensure that it is consistent with North Carolina law." },
  { is: "text", text: "This Living Will form is intended to be valid in any jurisdiction in which it is presented, but places outside North Carolina may impose requirements that this form does not meet." },
  { is: "text", text: "If you want to use this form, you must complete it, sign it, and have your signature witnessed by two qualified witnesses and proved by a notary public. Follow the instructions about which choices you can initial very carefully. Do not sign this form until two witnesses and a notary public are present to watch you sign it. You then should consider giving a copy to your primary physician and/or a trusted relative, and should consider filing it with the Advanced Health Care Directive Registry maintained by the North Carolina Secretary of State: http://www.nclifelinks.org/ahcdr/" },
  { is: "heading", text: "My Desire for a Natural Death" },
];
export const LIVING_WISH = ", being of sound mind, desire that, as specified below, my life not be prolonged by life-prolonging measures:";
export const LIVING_SAYS: Block[] = [
  { is: "heading", text: "1. When My Directives Apply" },
  { is: "text", text: "My directions about prolonging my life shall apply IF my attending physician determines that I lack capacity to make or communicate health care decisions and:" },
  { is: "text", text: "NOTE: YOU MAY INITIAL ANY AND ALL OF THESE CHOICES." },
  { is: "initial", text: "I have an incurable or irreversible condition that will result in my death within a relatively short period of time." },
  { is: "initial", text: "I become unconscious and my health care providers determine that, to a high degree of medical certainty, I will never regain my consciousness." },
  { is: "initial", text: "I suffer from advanced dementia or any other condition which results in the substantial loss of my cognitive ability and my health care providers determine that, to a high degree of medical certainty, this loss is not reversible." },
  { is: "heading", text: "2. These are My Directives about Prolonging My Life:" },
  { is: "text", text: "In those situations I have initialed in Section 1, I direct that my health care providers:" },
  { is: "text", text: "NOTE: INITIAL ONLY IN ONE PLACE." },
  { is: "initial", text: "may withhold or withdraw life-prolonging measures." },
  { is: "initial", text: "shall withhold or withdraw life-prolonging measures." },
  { is: "heading", text: "3. Exceptions - \"Artificial Nutrition or Hydration\"" },
  { is: "text", text: "NOTE: INITIAL ONLY IF YOU WANT TO MAKE EXCEPTIONS TO YOUR INSTRUCTIONS IN PARAGRAPH 2." },
  { is: "text", text: "EVEN THOUGH I do not want my life prolonged in those situations I have initialed in Section 1:" },
  { is: "initial", text: "I DO want to receive BOTH artificial hydration AND artificial nutrition (for example, through tubes) in those situations." },
  { is: "text", text: "NOTE: DO NOT INITIAL THIS BLOCK IF ONE OF THE BLOCKS BELOW IS INITIALED." },
  { is: "initial", text: "I DO want to receive ONLY artificial hydration (for example, through tubes) in those situations." },
  { is: "text", text: "NOTE: DO NOT INITIAL THE BLOCK ABOVE OR BELOW IF THIS BLOCK IS INITIALED." },
  { is: "initial", text: "I DO want to receive ONLY artificial nutrition (for example, through tubes) in those situations." },
  { is: "text", text: "NOTE: DO NOT INITIAL EITHER OF THE TWO BLOCKS ABOVE IF THIS BLOCK IS INITIALED." },
  { is: "heading", text: "4. I Wish to be Made as Comfortable as Possible" },
  { is: "text", text: "I direct that my health care providers take reasonable steps to keep me as clean, comfortable, and free of pain as possible so that my dignity is maintained, even though this care may hasten my death." },
  { is: "heading", text: "5. I Understand my Advance Directive" },
  { is: "text", text: "I am aware and understand that this document directs certain life-prolonging measures to be withheld or discontinued in accordance with my advance instructions." },
  { is: "heading", text: "6. If I have an Available Health Care Agent" },
  { is: "text", text: "If I have appointed a health care agent by executing a health care power of attorney or similar instrument, and that health care agent is acting and available and gives instructions that differ from this Advance Directive, then I direct that:" },
  { is: "initial", text: "Follow Advance Directive: This Advance Directive will override instructions my health care agent gives about prolonging my life." },
  { is: "initial", text: "Follow Health Care Agent: My health care agent has authority to override this Advance Directive." },
  { is: "text", text: "NOTE: DO NOT INITIAL BOTH BLOCKS. IF YOU DO NOT INITIAL EITHER BOX, THEN YOUR HEALTH CARE PROVIDERS WILL FOLLOW THIS ADVANCE DIRECTIVE AND IGNORE THE INSTRUCTIONS OF YOUR HEALTH CARE AGENT ABOUT PROLONGING YOUR LIFE." },
  { is: "heading", text: "7. My Health Care Providers May Rely on this Directive" },
  { is: "text", text: "My health care providers shall not be liable to me or to my family, my estate, my heirs, or my personal representative for following the instructions I give in this instrument. Following my directions shall not be considered suicide, or the cause of my death, or malpractice or unprofessional conduct. If I have revoked this instrument but my health care providers do not know that I have done so, and they follow the instructions in this instrument in good faith, they shall be entitled to the same protections to which they would have been entitled if the instrument had not been revoked." },
  { is: "heading", text: "8. I Want this Directive to be Effective Anywhere" },
  { is: "text", text: "I intend that this Advance Directive be followed by any health care provider in any place." },
  { is: "heading", text: "9. I have the Right to Revoke this Advance Directive" },
  { is: "text", text: "I understand that at any time I may revoke this Advance Directive in a writing I sign or by communicating in any clear and consistent manner my intent to revoke it to my attending physician. I understand that if I revoke this instrument I should try to destroy all copies of it." },
];
export const LIVING_WITNESS = ", being of sound mind, signed (or directed another to sign on declarant's behalf) the foregoing Advance Directive for a Natural Death in my presence, and that I am not related to the declarant by blood or marriage, and I would not be entitled to any portion of the estate of the declarant under any existing will or codicil of the declarant or as an heir under the Intestate Succession Act, if the declarant died on this date without a will. I also state that I am not the declarant's attending physician, nor a licensed health care provider who is (1) an employee of the declarant's attending physician, (2) nor an employee of the health facility in which the declarant is a patient, or (3) an employee of a nursing home or any adult care home where the declarant resides. I further state that I do not have any claim against the declarant or the estate of the declarant.";

/** The short form power of attorney, up to the names. */
export const POWER_OPENS: Block[] = [
  { is: "text", text: "NOTICE: THE POWERS GRANTED BY THIS DOCUMENT ARE BROAD AND SWEEPING. THEY ARE DEFINED IN CHAPTER 32C OF THE NORTH CAROLINA GENERAL STATUTES, WHICH EXPRESSLY PERMITS THE USE OF ANY OTHER OR DIFFERENT FORM OF POWER OF ATTORNEY DESIRED BY THE PARTIES CONCERNED." },
  { is: "heading", text: "IMPORTANT INFORMATION" },
  { is: "text", text: "This power of attorney authorizes another person (your agent) to make decisions concerning your property for you (the principal). Your agent will be able to make decisions and act with respect to your property (including your money) whether or not you are able to act for yourself. The meaning of authority over subjects listed on this form is explained in the North Carolina Uniform Power of Attorney Act." },
  { is: "text", text: "This power of attorney does not authorize the agent to make health care decisions for you." },
  { is: "text", text: "You should select someone you trust to serve as your agent. Unless you specify otherwise, generally the agent's authority will continue until you die or revoke the power of attorney or the agent resigns or is unable to act for you." },
  { is: "text", text: "Your agent is entitled to reasonable compensation unless you state otherwise in the Additional Provisions and Exclusions." },
  { is: "text", text: "This form provides for designation of one agent, successor agent, and second successor agent. If you wish to name more than one agent, successor agent, and second successor agent, you may name a coagent, successor coagent, or second successor coagent in the Additional Provisions and Exclusions. Coagents, successor coagents, or second successor coagents are not required to act together unless you include that requirement in the Additional Provisions and Exclusions." },
  { is: "text", text: "If your agent is unable or unwilling to act for you, your power of attorney will end unless you have named a successor agent. You may also name a second successor agent." },
  { is: "text", text: "This power of attorney becomes effective immediately." },
  { is: "text", text: "If you have questions about the power of attorney or the authority you are granting to your agent, you should seek legal advice before signing this form." },
];
export const POWER_SUBJECTS_OPEN = "I grant my agent and any successor agent general authority to act for me with respect to the following subjects as defined in the North Carolina Uniform Power of Attorney Act, Chapter 32C of the General Statutes:";
/** Every subject and special power, each for its own initials. */
export const POWER_GRANTS: Block[] = [
  { is: "text", text: "(INITIAL each subject you want to include in the agent's general authority. If you wish to grant general authority over all of the subjects you may initial \"All Preceding Subjects\" instead of initialing each subject)" },
  { is: "initial", text: "Real Property" },
  { is: "initial", text: "Tangible Personal Property" },
  { is: "initial", text: "Stocks and Bonds" },
  { is: "initial", text: "Commodities and Options" },
  { is: "initial", text: "Banks and Other Financial Institutions" },
  { is: "initial", text: "Operation of Entity or Business" },
  { is: "initial", text: "Insurance and Annuities" },
  { is: "initial", text: "Estates, Trusts, and Other Beneficial Interests" },
  { is: "initial", text: "Claims and Litigation" },
  { is: "initial", text: "Personal and Family Maintenance" },
  { is: "initial", text: "Benefits from Governmental Programs or Civil or Military Service" },
  { is: "initial", text: "Retirement Plans" }, // words-ok: the law's own words
  { is: "initial", text: "Taxes" },
  { is: "initial", text: "All Preceding Subjects" },
  { is: "heading", text: "GRANT OF SPECIFIC AUTHORITY" },
  { is: "text", text: "(OPTIONAL)" },
  { is: "text", text: "My agent MAY NOT do any of the following specific acts for me UNLESS I have INITIALED the specific authority listed below:" },
  { is: "text", text: "(CAUTION: Granting any of the following will give your agent the authority to take actions that could significantly reduce your property or change how your property is distributed at your death. INITIAL ONLY the specific authority you WANT to give your agent.)" },
  { is: "initial", text: "Make a gift, subject to the limitations provided in G.S. 32C-2-217" },
  { is: "initial", text: "Create or change rights of survivorship" },
  { is: "initial", text: "Create or change a beneficiary designation" },
  { is: "initial", text: "Authorize another person to exercise the authority granted under this power of attorney" },
  { is: "initial", text: "Waive my right to be a beneficiary of a joint and survivor annuity, including a survivor benefit under a retirement plan" }, // words-ok: the law's own words
  { is: "initial", text: "Exercise fiduciary powers that I have authority to delegate" },
  { is: "initial", text: "Disclaim or refuse an interest in property, including a power of appointment" },
  { is: "initial", text: "Access the content of electronic communications." },
  { is: "heading", text: "EXERCISE OF SPECIFIC AUTHORITY IN FAVOR OF AGENT" },
  { is: "text", text: "(OPTIONAL)" },
  { is: "initial", text: "UNLESS INITIALED, an agent MAY NOT exercise any of the grants of specific authority initialed above in favor of the agent or an individual to whom the agent owes a legal obligation of support." },
];
export const POWER_NAMER: Block[] = [
  { is: "text", text: "INITIAL below if you want to give an agent the power to name a successor agent." },
  { is: "initial", text: "I give to my acting agent the full power to appoint another to act as my agent, and full power to revoke such appointment, if no agent named by me above is willing or able to act." },
];
/** From the day it starts to the signature. */
export const POWER_CLOSES: Block[] = [
  { is: "heading", text: "EFFECTIVE DATE" },
  { is: "text", text: "This power of attorney is effective immediately." },
  { is: "heading", text: "NOMINATION OF GUARDIAN" },
  { is: "text", text: "(OPTIONAL)" },
  { is: "text", text: "INITIAL below ONLY if you WANT your acting agent to be your Guardian." },
  { is: "initial", text: "If it becomes necessary for a court to appoint a guardian of my estate or a general guardian, I nominate my agent acting under this power of attorney to be the guardian to serve without bond or other security." },
  { is: "heading", text: "RELIANCE ON THIS POWER OF ATTORNEY" },
  { is: "text", text: "Any person, including my agent, may rely upon the validity of this power of attorney or a copy of it unless that person knows it has terminated or is invalid." },
  { is: "heading", text: "MEANING AND EFFECT" },
  { is: "text", text: "The meaning and effect of this power of attorney shall for all purposes be determined by the law of the State of North Carolina." },
];
/** What the state wants every agent told. */
export const POWER_AGENT: Block[] = [
  { is: "heading", text: "IMPORTANT INFORMATION FOR AGENT" },
  { is: "heading", text: "Agent's Duties" },
  { is: "text", text: "When you accept the authority granted under this power of attorney, a special legal relationship is created between you and the principal. This relationship imposes upon you legal duties that continue until you resign or your authority is terminated or the power of attorney is terminated or revoked. You must:" },
  { is: "item", mark: "(1)", text: "Do what you know the principal reasonably expects you to do with the principal's property or, if you do not know the principal's expectations, act in the principal's best interest;" },
  { is: "item", mark: "(2)", text: "Act in good faith;" },
  { is: "item", mark: "(3)", text: "Do nothing beyond the authority granted in this power of attorney; and" },
  { is: "item", mark: "(4)", text: "Disclose your identity as an agent whenever you act for the principal by writing or printing the name of the principal and signing your own name as \"agent\" in the following manner: (Principal's Name) by (Your Signature) as Agent." },
  { is: "text", text: "Unless the Additional Provisions and Exclusions in this power of attorney state otherwise, you must also:" },
  { is: "item", mark: "(1)", text: "Act loyally for the principal's benefit;" },
  { is: "item", mark: "(2)", text: "Avoid conflicts that would impair your ability to act in the principal's best interest;" },
  { is: "item", mark: "(3)", text: "Act with care, competence, and diligence;" },
  { is: "item", mark: "(4)", text: "Keep a record of all receipts, disbursements, and transactions made on behalf of the principal;" },
  { is: "item", mark: "(5)", text: "Cooperate with any person that has authority to make health care decisions for the principal to do what you know the principal reasonably expects, or if you do not know the principal's expectations, to act in the principal's best interest; and" },
  { is: "item", mark: "(6)", text: "Attempt to preserve the principal's estate plan if you know the plan and preserving the plan is consistent with the principal's best interest." },
  { is: "heading", text: "Termination of Agent's Authority" },
  { is: "text", text: "You must stop acting on behalf of the principal if you learn of any event that terminated or revoked this power of attorney or your authority under this power of attorney. Events that terminate a power of attorney or your authority to act under a power of attorney include:" },
  { is: "item", mark: "(1)", text: "Death of a principal;" },
  { is: "item", mark: "(2)", text: "The principal's revocation of the power of attorney or the termination of your authority;" },
  { is: "item", mark: "(3)", text: "The occurrence of a termination event stated in the power of attorney;" },
  { is: "item", mark: "(4)", text: "The purpose of the power of attorney is fully accomplished; or" },
  { is: "item", mark: "(5)", text: "If you are married to the principal, your divorce from the principal, unless the Additional Provisions and Exclusions in this power of attorney state that your divorce from the principal will not terminate your authority." },
  { is: "heading", text: "Liability of Agent" },
  { is: "text", text: "The meaning of the authority granted to you is defined in the North Carolina Uniform Power of Attorney Act. If you violate the North Carolina Uniform Power of Attorney Act or act outside the authority granted, you may be liable for any damages caused by your violation." },
  { is: "text", text: "If there is anything about this document or your duties that you do not understand, you should seek legal advice." },
];
