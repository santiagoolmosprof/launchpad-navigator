import type { Phase, Task } from "@/lib/types";

const today = () => new Date();
const addDays = (d: number) => {
  const x = today();
  x.setDate(x.getDate() + d);
  return x.toISOString();
};

let tid = 0;
const t = (phaseId: string, title: string, daysOut: number, priority: Task["priority"] = "medium"): Task => ({
  id: `task_${phaseId}_${++tid}`,
  phaseId,
  title,
  description: "",
  status: "todo",
  deadline: addDays(daysOut),
  priority,
  completed: false,
  createdAt: today().toISOString(),
  updatedAt: today().toISOString(),
});

const phaseDefs: Array<{ id: string; title: string; description: string; days: number; tasks: string[] }> = [
  { id: "foundation", title: "Product Foundation", description: "Lock in positioning, customer and MVP scope.", days: 7, tasks: [
    "Define final product positioning","Choose final product name","Define target customer","Write core value proposition","Define MVP feature list","Remove unnecessary features",
  ]},
  { id: "mvp", title: "MVP Development", description: "Build the core product surface and workflows.", days: 35, tasks: [
    "Complete Dashboard","Complete Customers page","Complete Quotes system","Complete Orders workflow","Complete Invoices workflow","Complete Materials page","Complete Printers page","Complete Settings page","Implement PDF generation","Implement email sending workflow","Fix 3D model upload","Fix 3D model preview","Implement material stock management",
  ]},
  { id: "polish", title: "UI/UX Polish", description: "Refine hierarchy, states and responsiveness.", days: 45, tasks: [
    "Simplify UI hierarchy","Finalize dashboard cards","Optimize mobile layout","Optimize iPad layout","Improve empty states","Improve button hierarchy","Improve loading states","Final QA pass",
  ]},
  { id: "branding", title: "Branding & Naming", description: "Identity system and visual language.", days: 21, tasks: [
    "Choose final name","Design logo","Define color palette","Define typography","Create app icon","Create social media avatar","Create brand one-liner","Create brand guidelines",
  ]},
  { id: "legal", title: "Legal & Business Setup", description: "Company, banking and policies.", days: 30, tasks: [
    "Decide whether to register company before charging","Research UK LTD setup","Create business bank account","Set up accounting workflow","Prepare privacy policy","Prepare terms of service","Prepare cookie policy if needed","Check ICO/data protection requirements","Prepare SaaS license terms",
  ]},
  { id: "landing", title: "Landing Page & Waitlist", description: "Public site and email capture.", days: 28, tasks: [
    "Create landing page","Write hero copy","Add product screenshots","Add demo video or GIF","Add waitlist form","Connect email capture tool","Set up analytics","Publish landing page",
  ]},
  { id: "social", title: "Social Media & Content", description: "Build distribution before launch.", days: 50, tasks: [
    "Create X/Twitter account","Create LinkedIn page/profile strategy","Create Instagram account","Create TikTok account","Create YouTube Shorts account","Prepare 20 content ideas","Create first demo video","Create build-in-public posts","Create pain-point posts","Create workflow demo posts","Post consistently for 4 weeks",
  ]},
  { id: "beta", title: "Beta Testing", description: "Validate with real users.", days: 60, tasks: [
    "Recruit 10 beta users","Prepare beta feedback form","Schedule user calls","Watch users create quotes","Collect UI pain points","Fix top 10 beta issues","Validate willingness to pay","Collect testimonials",
  ]},
  { id: "pricing", title: "Pricing & Payments", description: "Plans, Stripe and checkout.", days: 55, tasks: [
    "Define Free plan","Define Maker plan","Define Studio plan","Define Farm plan","Decide founder lifetime deal","Set up Stripe","Create pricing page","Test checkout","Test subscription flow",
  ]},
  { id: "kickstarter", title: "Kickstarter Campaign", description: "Optional crowdfund campaign.", days: 75, tasks: [
    "Decide if Kickstarter is needed","Define funding goal","Define reward tiers","Write campaign story","Create campaign video script","Create product demo video","Create campaign visuals","Build pre-launch email list","Prepare FAQ","Launch campaign only after waitlist validation",
  ]},
  { id: "launch", title: "Public Launch", description: "Ship to the world.", days: 90, tasks: [
    "Prepare launch announcement","Launch on Product Hunt","Post on Reddit carefully","Email waitlist","Publish launch video","Reach out to creators","Track signups","Track conversions",
  ]},
  { id: "growth", title: "Post-Launch Growth", description: "Iterate and expand.", days: 120, tasks: [
    "Analyze first customers","Improve onboarding","Add requested features","Build integrations roadmap","Create help docs","Create tutorial videos","Create referral program","Plan next release",
  ]},
];

export function buildDefaultPhases(): Phase[] {
  return phaseDefs.map((p, idx) => {
    const tasks = p.tasks.map((title, i) => t(p.id, title, Math.round(p.days * (0.3 + (i / p.tasks.length) * 0.7))));
    return {
      id: p.id,
      title: p.title,
      description: p.description,
      status: idx === 0 ? "in_progress" : "todo",
      deadline: addDays(p.days),
      order: idx,
      tasks,
    };
  });
}

export const defaultNotes = [
  { id: "positioning", title: "Positioning", body: "Who is this for, and why is it different?\n\n• Target: …\n• Pain: …\n• Outcome: …" },
  { id: "pricing", title: "Pricing thoughts", body: "Plan structure, tier pricing, founder deals…" },
  { id: "marketing", title: "Marketing ideas", body: "Channels, hooks, content angles…" },
  { id: "kickstarter", title: "Kickstarter notes", body: "Goal, tiers, story arc…" },
  { id: "feedback", title: "User feedback", body: "Quotes, pains, requests…" },
  { id: "decisions", title: "Product decisions", body: "Big calls and tradeoffs…" },
];
