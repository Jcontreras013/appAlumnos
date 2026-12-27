import type { HelpGuide } from "./help";

/**
 * El manual de familias en inglés (las familias pueden usar CONECTA en inglés). Los nombres de
 * botones y pantallas van tal como se ven en inglés. Cuando cambie el manual en español
 * (`help.ts`, clave «familias»), hay que cambiar este también.
 */
export const FAMILY_GUIDE_EN: HelpGuide = {
  key: "familias",
  title: "Families",
  intro: "See your children's grades, attendance and homework the same day, from your phone.",
  roles: ["padre"],
  sections: [
    {
      title: "Signing in",
      steps: [
        "The school gives you a letter with your username (your ID number or your email) and a temporary password.",
        "The first time you sign in, you choose your own password: at least 10 characters, with one uppercase letter and one number. Any combination works.",
        "If you forget it, ask the school office for a new one.",
      ],
    },
    {
      title: "Health and nurse's office",
      steps: [
        "On each child's page, \"Health and nurse's office\" shows the blood type, allergies, conditions and medicines the school has on file.",
        "Every time your child visits the nurse's office you get a phone notification, and there you see the reason, what was done, whether any medicine was given and how it ended.",
        "If something changed (a new allergy, a different medicine), let the nurse's office or the school office know.",
      ],
    },
    {
      title: "Payments",
      steps: [
        'In "Payments" you see what each child owes (monthly fees, enrollment…) and when it is due.',
        'CONECTA notifies your phone a few days before a payment is due and when it is overdue. If you don\'t want these, uncheck them in "Settings" → "Phone notifications" → "Payment reminders".',
        'If the school takes cards: select what you want to pay and tap "Pay by card". You pay on Tilopay\'s secure page; CONECTA never sees your card details.',
        'When you finish, you come back to CONECTA with your receipt. All your receipts also stay in "Payments".',
        'If you paid at the bank (deposit or transfer), open "Already paid by deposit or transfer? Let the school know": select what you paid, type the bank, the reference number and the date, and upload the photo or screenshot of the receipt.',
        'While the school checks it, those charges say "Under review". Once it is confirmed, your receipt appears; if the school can\'t find it, you see the reason and can let them know again.',
        'If the school issues invoices, "Invoice 000-001-01-…" appears next to each receipt. To have it issued to you or to your company with an RTN, tap "Change" under "Invoice". Otherwise it is issued to "Final consumer".',
      ],
    },
    {
      title: "Seeing your children",
      steps: [
        'In "My children", each child has a card with their photo, whether they are "Doing well" or need support, and three rings: the term average, attendance over the last 30 days and this week\'s homework. Next to it, four colored tiles: the subject to watch (or whether every subject is above passing), the newest grade, the days attended this week and payments. With several children, choose who to see at the top by their photo (a green dot means doing well; amber means they need support).',
        '"Today at school" tells you what happened today: how each child was marked in the attendance list, the grades they got today and new notices (those that ask for "Got it" say "To confirm").',
        'Tap each child\'s name or "See all".',
        "You'll see their grades by subject and term, their attendance, recent absences and this week's homework.",
        'If you see "It would help to talk with the teachers", visit the school: it is an early warning, and there is still time to help.',
        '"View report card" opens the report card, ready to print.',
        'If the school decided on a behavior measure (for example, a meeting request or a suspension), it shows under "Behavior" with the principal\'s note.',
        "Further down is the class schedule for their section.",
        'School notices appear at the top of "My children". If a notice has a "Got it" button, tap it so the school knows you read it. If it asks for permission ("I authorize / I don\'t authorize") or for your attendance ("I\'ll attend / I can\'t attend"), choose and, if you want, leave a comment; you can "Change" your answer. Tap a photo or file in the notice to see it larger or download it.',
        '"Listen" reads the notice aloud with your phone\'s voice. The notices are read as the school wrote them.',
        '"This week so far" sums up each child: days attended, new grades, homework and the next payment. On Friday afternoons you get a phone notification.',
        'If your child missed school, tap "Excuse absences" on their page (or "Excuse" next to the absence): choose the days, type the reason and upload a photo of the doctor\'s note if you have one. The teacher reviews it and you\'ll see whether it was accepted.',
        "The report card also shows the comments the teacher wrote for each term.",
      ],
    },
    {
      title: "Writing to a teacher or asking for a meeting",
      steps: [
        'In "Questions", choose your child and who you are writing to: one of their teachers or the principal\'s office.',
        "Choose whether it is a question or a meeting request, pick the topic and type your question. If you ask for a meeting, say which days and times work for you.",
        'You get an answer within 2 business days. When it arrives, we notify your phone and you\'ll see it marked "New".',
        'If you were given a meeting, the answer says the day, the time and the place (at the school, by phone call or by video call). If you can\'t make it, tap "Cancel the meeting".',
        "Each question gets one answer; for something else, write a new one. You can have up to 3 unanswered questions with each teacher.",
        "For anything urgent, call the school.",
        'Turn on "Notifications on this phone" on that same page to hear about answers and school notices.',
      ],
    },
    {
      title: "Classes, homework and tests",
      steps: [
        'In "Classes" you see the page for each of your children\'s subjects: topics, videos, guides, notices and the link to the online class. These pages are still in Spanish.',
        'Each assignment says whether it was turned in and its grade. In elementary school you can turn it in yourself: open the assignment, upload a photo of the work and tap "Entregar" (Submit).',
        "Online tests can also be taken from your phone, if the teacher says so.",
      ],
    },
    {
      title: "Library: books and guides",
      steps: [
        'In "Library" you find the textbooks, guides and readings the school shares for your children\'s grades.',
        'Tap "Read" to open a book on your phone. Use "−" and "+" to change the size; type a number in "Page" to jump to that page. Next time it offers to pick up where you left off.',
        'Tap "Save to read without internet" and the book stays on your phone: it opens even without signal or mobile data.',
        'Links (like Educatrachos) open with "Open link".',
      ],
      tip: "When you sign out, the books saved on your phone are deleted.",
    },
    {
      title: "Settings: dark mode, language and phone notifications",
      steps: [
        '"Settings" (in the menu) brings together your settings: password, appearance, language and phone notifications. In "Settings" → "Appearance" you choose "Same as my phone or computer", "Light" or "Dark" (dark mode is easier on the eyes at night).',
        'CONECTA can be used in English or Spanish: choose the language on the sign-in screen or in "Settings" → "Language · Idioma". It is remembered on that phone or computer. Notices and messages arrive as the school writes them.',
        'In "Settings" → "Phone notifications" you turn notifications on and choose what you want to hear about (school notices, answers to your questions, excuses, the weekly summary) and at what times.',
      ],
    },
  ],
};
