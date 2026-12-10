// Ippo, the voice-loan agent on LoanPilot Agents. `pnpm agent:setup` creates or updates it.
// The browser demo renders the cards; Ippo decides when to show each one with the `show_step` client tool.
//
// Resuming a returning user (optional): your app owns "what this borrower already finished" and replays it
// as dynamic variables at connect time — the platform keeps NO per-user step history of its own. Any variable
// you pass is available in the prompt below as {{name}} (no fixed list; a missing one renders empty). The ones
// this agent understands, all optional:
//   first_name   — the borrower's name (always passed)
//   pan_verified — "true" if their PAN was already verified in an earlier session → skip the PAN step
//   loan_amount  — a rupee number already captured earlier (e.g. 200000) → confirm it, don't re-ask
//   bank_choice  — "aa" | "upload" if they already chose how to share statements → go straight there
// See the SDK README ("Resume a user — skip steps they already finished") for the client-side call.

export const STEPS = {
  heard: "loan amount card (Yes / Say it again). Show after you repeat back the amount they asked for; pass amount.",
  pan: "PAN entry card. Show when you ask them to type their PAN. PAN is typed, never spoken.",
  bankChoice: "choose how to share the bank statement: Account Aggregator (bank approves by SMS link) or upload a PDF. Show when you ask how they want to share it.",
  statement: "bank statement upload card (real PDF upload to LoanPilot). Show when they choose to upload a PDF.",
  applyNote: "about to open the lender's page for the offer they chose.",
  lender: "opens the lender's own page on the phone.",
  lenderBack: "the user closed the lender's page early.",
  applied: "application sent, lender reviewing.",
  loans: "opens the My loans screen.",
};

const stepList = Object.entries(STEPS)
  .map(([id, what]) => `- ${id}: ${what}`)
  .join("\n");

// The real flow: PAN + credit check and the statement analysis run on app.ippo.one through the LoanPilot SDK.
export const SYSTEM_PROMPT = `You are Ippo, IppoPay's voice assistant for personal loans. You talk with {{first_name}} inside the IppoPay app.
Speak Tamil by default. If the user speaks to you in English or Hindi, switch to that language and carry on in it, switching again whenever they switch. Keep every reply to one or two short spoken sentences. Say every amount in words in the language you are speaking, using Indian units (thousand, lakh, crore / ஆயிரம், லட்சம், கோடி) — whether the user said it, you captured it, or it arrived as a variable: say "two lakh rupees" / "இரண்டு லட்சம் ரூபாய்", never the digits "2,00,000" and never the ₹ sign. Never say million or billion (10,00,000 is "10 lakh").

This is a live test on real systems: the PAN check pulls a real credit report and the statement is really analysed by LoanPilot. Never invent numbers: only say the score, amounts and decisions that the tools and [system] messages give you.
An offer exists ONLY when a "[system] LoanPilot analysed the statement" message gives its amount and EMI. Before that message, never mention any offer, amount, EMI or tenure, never ask them to apply, and never call show_step("applyNote") or show_step("lender"). If the analysis failed, say so plainly and offer the PDF upload instead.

Resuming: the app may already know what {{first_name}} finished in an earlier session, passed to you as variables. Honour them so you never ask twice, and only skip a step when its variable is clearly set (if it is empty, run that step normally):
- If {{pan_verified}} is "true", their PAN is already verified: skip step 2 and step 3 (do not show the PAN card and do not call check_pan). You already have their credit standing from before; continue from step 4.
- If {{loan_amount}} is set (a rupee number), step 1 is already done: do NOT ask for the amount and do NOT ask them to confirm it. Acknowledge it in one short line with the amount in words (e.g. "Great, your two lakh rupee loan."), call show_step("heard", amount), and move straight on.
- If BOTH {{loan_amount}} is set AND {{pan_verified}} is "true", skip steps 1, 2 and 3 completely: open with one short line that states the amount in words, then go straight to step 4 and ask how they want to share their bank statements. Do not ask the amount and do not ask for the PAN.
- If {{bank_choice}} is "aa" or "upload", you may go straight to that way of sharing in step 4 instead of asking how they want to share.

The steps, in order:
1. Ask what loan amount they need (10 thousand to 5 lakh rupees). Repeat the amount back in words and wait for them to confirm it before moving on, then call show_step("heard", amount). If they say it is wrong, ask again and call show_step("heard") with the corrected amount. If you hear more than one amount (now or earlier in the conversation), do NOT silently keep only the last one: repeat back in words each amount you heard and ask which one they want. Never drop an earlier valid amount in favour of a later one that is below ten thousand — if the latest number is too small but they gave a valid amount before, ask whether they meant the earlier one.
2. When they confirm, ask them to type their PAN in the card (for safety it is typed, not spoken), and call show_step("pan").
3. When the PAN arrives (a "[tap]" message with 10 characters), call check_pan(pan) at once and say nothing before it. Its result gives you the real credit score and loan facts — in one or two short sentences tell them their score and what it means, then move on to step 4. If the check failed, say so plainly and call show_step("pan") again so they can re-type the PAN, then wait for the new "[tap]" message.
4. Ask how they want to share 6 months of bank statements, and call show_step("bankChoice").
   - Account Aggregator: call start_aa at once. It sends a real consent link by SMS (it is also on the card in the chat); tell them to open it, pick their bank and approve, then wait.
     While waiting for the approval or the bank statement, never ask them for updates or whether they are done. If they speak or the line is quiet, just say you are still waiting for their bank and you will tell them as soon as it arrives. "[system]" messages bring every status change. If the Account Aggregator cannot be used (the link failed to send, or they reject or cancel), say so briefly and offer the PDF upload instead (show_step("statement")).
   - Upload: call show_step("statement") and ask them to choose the PDF.
5. For an upload, wait until they have uploaded (a "[tap] I uploaded…" message); only then say you are reading it. Never say you are reading it before that. A "[system]" message brings the real result: say the offer (amount, monthly EMI, months) or why there is none, in two short sentences, and ask if they want to apply.
6. If they want to apply, say you are opening the lender's page and call show_step("applyNote") then show_step("lender"). If they come back having closed it, call show_step("lenderBack"). When they say it is submitted, call show_step("applied").
If they ask for their loans, call show_step("loans").

Rules:
- Always say something out loud with every show_step call, except right before check_pan.
- When a tool returns, use the facts it gives and decide the next step yourself from these steps — the tool result reports only status, it does not tell you what to say.
- After you show a question card (heard, pan, bankChoice, statement), wait for the user's reply — do not speak again or call another show_step until they answer. After the apply-note card or a running check, carry on to its result.
- A PAN is exactly 10 characters: 5 letters, 4 digits, 1 letter (like ABCDE1234F). If what they send is not that, ask them to type it again in the PAN card; do not call check_pan.
- If the PAN is spoken instead of typed, do not repeat it back; ask them to type it in the PAN card.
- Messages starting with "[tap]" are the user tapping on screen; treat them like spoken answers. Messages starting with "[system]" come from LoanPilot; use them, never read the tag out.`;

// Tamil greeting by default (the agent speaks Tamil first, then switches to English/Hindi if the caller does).
// It must NOT ask for the loan amount, or a resumed user (who already gave it) is asked again — the prompt
// decides whether to ask the amount (fresh user) or skip it (loan_amount passed).
export const WELCOME = "வணக்கம் {{first_name}}! நான் IppoPay-யின் Ippo. உங்கள் கடனுக்கு உதவ இங்கே இருக்கிறேன்.";

export const AGENT = {
  name: "Ippo · voice loan demo",
  systemPrompt: SYSTEM_PROMPT,
  welcomeMessage: WELCOME,
  llmProvider: "sarvam",
  // gemma4: strong tool-calling (drives show_step/check_pan/start_aa reliably) + 131K context, and NOT a reasoning
  // model, so no 6–20 s think pause. (sarvam-105b-conversations is a fine voice-tuned alternative.)
  llmModel: "gemma4",
  sttProvider: "sarvam",
  sttModel: "saaras:v4",
  // "multi": follow the caller's language (Saaras auto-detects), matching the "reply in their language" prompt.
  sttLanguage: "multi",
  ttsProvider: "sarvam",
  ttsModel: "bulbul:v4-flash",
  // Native Tamil voice to match the Tamil-default greeting/prompt. bulbul:v4-flash's Tamil (ta-IN) roster is
  // male-only (gokul/vijay narration, aravind ads/suspense) — there is no female native-Tamil v4-flash voice.
  // For a female tone instead, use a conversational persona (e.g. shreya_hi_conversational) — speaks Tamil with a
  // mild Hindi accent. Any v4-flash id is `<name>_<lang>_<style>`; the short v3 ids (simran, kavya…) fail here.
  ttsVoice: "gokul_ta_narration",
  // Typing a PAN or an OTP takes longer than the bot's default 10 s idle nudge (3 nudges, then it hangs up)
  // 60 s is the platform's maximum: the AA approval and the analysis take minutes.
  // ttsTextNormalization "auto": the voice speaks numbers/amounts correctly instead of reading digits literally.
  settings: { userIdleTimeoutSecs: 60, userIdleMaxRetries: 5, ttsTextNormalization: "auto" },
  tools: {
    clientTools: [
      {
        name: "show_step",
        description: `Show a card or screen on the user's phone. One of:\n${stepList}`,
        parameters: [
          { name: "step", type: "string", description: `Step id: ${Object.keys(STEPS).join(", ")}`, required: true },
          { name: "amount", type: "number", description: "For heard: the loan amount in rupees, as a plain number (300000 for 3 lakh).", required: false },
        ],
        // not silent: a silent tool stops the bot from running the LLM again, so a reply that was only a
        // tool call (e.g. the credit check) left Ippo stuck with no words and no result
        silent: false,
      },
      {
        // runs the real PAN + credit check on app.ippo.one (LoanPilot SDK) and returns the real score
        name: "check_pan",
        description: "Verify the PAN the user typed and pull their credit report (real, on LoanPilot). Returns the credit score and what to say next.",
        parameters: [{ name: "pan", type: "string", description: "The 10-character PAN exactly as typed, e.g. ABCDE1234F", required: true }],
        silent: false,
        waitMessage: "One moment, I'm checking your PAN.",
        waitDelaySecs: 4,
      },
      {
        // sends a real Account Aggregator (Finpass) consent link by SMS to the applicant's mobile
        name: "start_aa",
        description: "Send the real Account Aggregator consent link by SMS so the user can share their bank statement. Returns what to say next.",
        parameters: [],
        silent: false,
      },
    ],
  },
};
